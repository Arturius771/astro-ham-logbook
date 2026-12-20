import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Body, GeoVector } from 'astronomy-engine';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { earthRotationAngle, latLonToVector, vectorToRaDec, type Vec3 } from '../lib/frames';
import type { ThreeEvent } from '@react-three/fiber';
import { Contacts } from './Contacts';
import { sceneTimeMs } from '../state/clock';
import { useUi } from '../state/ui';
import { latLonSphere, meridian, parallel, polylinesGeometry } from './geometry';
import { coastlines, drawLand } from './earthData';
import type { Palette } from './palette';

const TEX_W = 4096;
const TEX_H = 2048;

function useLandTexture(palette: Palette): THREE.CanvasTexture {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = TEX_W;
    canvas.height = TEX_H;
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, []);
  useEffect(() => {
    const canvas = texture.image as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = palette.ocean;
    ctx.fillRect(0, 0, TEX_W, TEX_H);
    drawLand(ctx, TEX_W, TEX_H, palette.land, palette.coast);
    texture.needsUpdate = true;
  }, [texture, palette]);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

const rimVertex = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;
const rimFragment = /* glsl */ `
  uniform vec3 color;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    float f = 1.0 - abs(dot(vNormal, vView));
    gl_FragColor = vec4(color * pow(f, 3.0) * 0.9, 1.0);
  }
`;

const shadeVertex = /* glsl */ `
  // position is in the world frame (J2000, Z-up): this mesh sits directly in the world-frame group.
  varying vec3 vPos;
  void main() {
    vPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const shadeFragment = /* glsl */ `
  uniform vec3 sunDir;
  varying vec3 vPos;
  void main() {
    float d = dot(normalize(vPos), sunDir);
    float a = (1.0 - smoothstep(-0.15, 0.05, d)) * 0.55;
    gl_FragColor = vec4(0.0, 0.0, 0.0, a);
  }
`;

/** Sun direction in the world frame (J2000 equatorial). */
function sunDirection(date: Date): Vec3 {
  const v = GeoVector(Body.Sun, date, true);
  const r = Math.hypot(v.x, v.y, v.z);
  return [v.x / r, v.y / r, v.z / r];
}

/** Terminator circle (world frame) for a given sun direction, slightly above the surface. */
function terminatorPoints(sun: Vec3, radius: number, steps = 180): Vec3[] {
  const helper: Vec3 = Math.abs(sun[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const u = normalize(cross(sun, helper));
  const w = cross(sun, u);
  const pts: Vec3[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    pts.push([
      radius * (Math.cos(t) * u[0] + Math.sin(t) * w[0]),
      radius * (Math.cos(t) * u[1] + Math.sin(t) * w[1]),
      radius * (Math.cos(t) * u[2] + Math.sin(t) * w[2]),
    ]);
  }
  return pts;
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function normalize(a: Vec3): Vec3 {
  const r = Math.hypot(...a);
  return [a[0] / r, a[1] / r, a[2] / r];
}

/** The stylised Earth, rotated about world +Z by GAST. Children are in the Earth-fixed frame. */
export function Earth({ palette }: { palette: Palette }) {
  const layers = useUi((s) => s.layers);
  const rotating = useRef<THREE.Group>(null);
  const terminatorLine = useRef<THREE.LineLoop>(null);
  const sites = useLiveQuery(() => db.sites.toArray(), []);
  const picking = useUi((s) => s.picking);
  const finishPicking = useUi((s) => s.finishPicking);

  /** While picking a contact's location: the clicked point in the Earth-fixed frame → lat/lon. */
  const onEarthClick = (e: ThreeEvent<MouseEvent>) => {
    if (!picking || !rotating.current) return;
    e.stopPropagation();
    const local = rotating.current.worldToLocal(e.point.clone());
    const { ra, dec } = vectorToRaDec([local.x, local.y, local.z]);
    finishPicking({ lat: dec, lon: ra > 180 ? ra - 360 : ra });
  };

  const sphere = useMemo(() => latLonSphere(1), []);
  const rim = useMemo(() => latLonSphere(1.06, 96, 48), []);
  const shadeSphere = useMemo(() => latLonSphere(1.001, 96, 48), []);
  const coast = useMemo(() => polylinesGeometry(coastlines(1.0015)), []);
  const graticule = useMemo(() => {
    const lines = [];
    for (let lat = -75; lat <= 75; lat += 15) lines.push(parallel(lat, 1.001));
    for (let lon = -180; lon < 180; lon += 15) lines.push(meridian(lon, 1.001));
    return polylinesGeometry(lines);
  }, []);
  const land = useLandTexture(palette);

  const rimUniforms = useMemo(() => ({ color: { value: new THREE.Color() } }), []);
  rimUniforms.color.value.set(palette.rim);
  const shadeUniforms = useMemo(() => ({ sunDir: { value: new THREE.Vector3(1, 0, 0) } }), []);
  const terminatorGeom = useMemo(() => new THREE.BufferGeometry(), []);

  useFrame(() => {
    const date = new Date(sceneTimeMs());
    if (rotating.current) rotating.current.rotation.z = earthRotationAngle(date);
    if (layers.terminator) {
      const sun = sunDirection(date);
      shadeUniforms.sunDir.value.set(sun[0], sun[1], sun[2]);
      terminatorGeom.setFromPoints(terminatorPoints(sun, 1.002).map((p) => new THREE.Vector3(...p)));
    }
  });

  return (
    <group>
      <group ref={rotating}>
        <mesh geometry={sphere} name="earth" onClick={onEarthClick}>
          <meshBasicMaterial map={land} />
        </mesh>
        <lineSegments geometry={coast}>
          <lineBasicMaterial color={palette.coast} transparent opacity={0.9} />
        </lineSegments>
        {layers.graticule && (
          <lineSegments geometry={graticule}>
            <lineBasicMaterial color={palette.graticule} transparent opacity={0.8} />
          </lineSegments>
        )}
        {layers.sites &&
          sites?.map((s) => {
            const v = latLonToVector(s.lat, s.lon);
            return (
              <mesh key={s.id} position={[v[0] * 1.004, v[1] * 1.004, v[2] * 1.004]} name={`site-${s.name}`}>
                <sphereGeometry args={[s.isDefault ? 0.014 : 0.01, 12, 12]} />
                <meshBasicMaterial color={palette.site} />
              </mesh>
            );
          })}
        <Contacts palette={palette} />
      </group>
      {layers.terminator && (
        <>
          <mesh geometry={shadeSphere}>
            <shaderMaterial
              uniforms={shadeUniforms}
              vertexShader={shadeVertex}
              fragmentShader={shadeFragment}
              transparent
              depthWrite={false}
            />
          </mesh>
          <lineLoop ref={terminatorLine} geometry={terminatorGeom}>
            <lineBasicMaterial color={palette.terminator} transparent opacity={0.7} />
          </lineLoop>
        </>
      )}
      <mesh geometry={rim}>
        <shaderMaterial
          uniforms={rimUniforms}
          vertexShader={rimVertex}
          fragmentShader={rimFragment}
          side={THREE.BackSide}
          blending={THREE.AdditiveBlending}
          transparent
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}
