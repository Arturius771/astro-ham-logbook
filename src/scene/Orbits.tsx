import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { Billboard, Html, Line } from '@react-three/drei';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type OrbitSolution, type SkyObject, type Tle } from '../db/db';
import type { Vec3 } from '../lib/frames';
import { EARTH_RADIUS_KM, ellipsePoints, fadeOpacity, propagateKepler, stateToElements } from '../lib/orbit';
import { checkSolution } from '../lib/satellite';
import { tleStateJ2000 } from '../lib/tle';
import { sceneTimeMs, useClock } from '../state/clock';
import { useUi } from '../state/ui';
import { fmtEpoch } from '../ui/satellite';
import type { Palette } from './palette';

/** Orbits are drawn at true scale in the world frame: 1 scene unit = Earth's equatorial radius. */
const toScene = (p: Vec3): Vec3 => [p[0] / EARTH_RADIUS_KM, p[1] / EARTH_RADIUS_KM, p[2] / EARTH_RADIUS_KM];

const diamond = new THREE.CircleGeometry(0.04, 4);
const diamondGlow = new THREE.CircleGeometry(0.075, 4);

interface DrawnSolution {
  sol: OrbitSolution;
  obj: SkyObject;
  color: string;
  opacity: number;
  dashed: boolean;
  /** Draw the moving marker and the "valid at" label. */
  marker: boolean;
}

function Ellipse({
  r,
  v,
  color,
  opacity,
  dashed,
  name,
}: {
  r: Vec3;
  v: Vec3;
  color: string;
  opacity: number;
  dashed: boolean;
  name: string;
}) {
  const pts = useMemo(() => ellipsePoints(r, v, 256).map(toScene), [r, v]);
  if (pts.length === 0) return null;
  return (
    <Line
      name={name}
      points={pts}
      color={color}
      lineWidth={dashed ? 1.3 : 2}
      dashed={dashed}
      dashSize={0.04}
      gapSize={0.03}
      transparent
      opacity={opacity}
      depthWrite={false}
    />
  );
}

/** Satellite marker moving along the ellipse with two-body motion; fades with |t − epoch|. */
function SatMarker({ d }: { d: DrawnSolution }) {
  const group = useRef<THREE.Group>(null);
  const mats = useRef<THREE.MeshBasicMaterial[]>([]);
  const selectOrbit = useUi((s) => s.selectOrbit);
  const setTime = useClock((s) => s.setTime);
  const period = useMemo(() => stateToElements(d.sol.r, d.sol.v).period, [d.sol]);
  const epochMs = Date.parse(d.sol.epoch);
  useFrame(() => {
    const dt = (sceneTimeMs() - epochMs) / 1000;
    const s = propagateKepler(d.sol.r, d.sol.v, dt);
    if (!group.current) return;
    group.current.visible = !!s;
    if (!s) return;
    group.current.position.set(...toScene(s.r));
    const o = fadeOpacity(dt, period) * d.opacity;
    mats.current[0]?.setValues({ opacity: o });
    mats.current[1]?.setValues({ opacity: o * 0.25 });
  });
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 4) return;
    e.stopPropagation();
    selectOrbit(d.obj.id, d.sol.id);
    setTime(epochMs);
  };
  return (
    <group ref={group} name={`sat-${d.obj.name}`}>
      <Billboard>
        <mesh geometry={diamondGlow} onClick={onClick}>
          <meshBasicMaterial
            ref={(m) => {
              if (m) mats.current[1] = m;
            }}
            color={d.color}
            transparent
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
        <mesh geometry={diamond}>
          <meshBasicMaterial
            ref={(m) => {
              if (m) mats.current[0] = m;
            }}
            color={d.color}
            transparent
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      </Billboard>
    </group>
  );
}

function ValidAtLabel({ sol, name }: { sol: OrbitSolution; name: string }) {
  const p = toScene(sol.r);
  return (
    <Html
      position={p}
      pointerEvents="none"
      zIndexRange={[20, 0]}
      style={{ transform: 'translate(8px, -50%)' }}
    >
      <span
        className="pointer-events-none rounded bg-bg/70 px-1 font-mono text-xs whitespace-nowrap text-muted"
        data-testid="orbit-label"
      >
        {name} valid at {fmtEpoch(sol.epoch)}
      </span>
    </Html>
  );
}

/**
 * Orbit solutions as osculating two-body ellipses at their epochs, reference (TLE) orbits dashed,
 * moving satellite markers, the Archive layer and the Evolution view's gradient (SPEC §8.5–8.7).
 */
export function Orbits({ palette }: { palette: Palette }) {
  const layers = useUi((s) => s.layers);
  const planning = useUi((s) => s.planning);
  const selectedObjectId = useUi((s) => s.selectedObjectId);
  const evolution = useUi((s) => s.evolution);
  const selectedOrbitId = useUi((s) => s.selectedOrbitId);
  const objects = useLiveQuery(() => db.objects.where('cls').equals('satellite').toArray(), []);
  const orbits = useLiveQuery(() => db.orbits.toArray(), []);
  const tles = useLiveQuery(() => db.tles.toArray(), []);

  const drawn = useMemo<DrawnSolution[]>(() => {
    if (!objects || !orbits) return [];
    const evoId = evolution && evolution.objectId === selectedObjectId ? evolution.objectId : null;
    const out: DrawnSolution[] = [];
    for (const obj of objects) {
      const sols = orbits.filter((o) => o.objectId === obj.id).sort((a, b) => a.epoch.localeCompare(b.epoch));
      if (sols.length === 0) continue;
      const muted = obj.status.state === 'decayed' || obj.status.state === 'lost';
      if (obj.id === evoId && sols.length >= 2) {
        const hi = sols.find((x) => x.id === selectedOrbitId)?.id ?? sols[sols.length - 1].id;
        const old = new THREE.Color(palette['orbit-old']);
        const neu = new THREE.Color(palette['orbit-new']);
        sols.forEach((sol, k) => {
          const c = old.clone().lerp(neu, k / (sols.length - 1));
          out.push({
            sol,
            obj,
            color: `#${c.getHexString()}`,
            opacity: sol.id === hi ? 1 : 0.3,
            dashed: muted,
            marker: sol.id === hi,
          });
        });
        continue;
      }
      const list = layers.archive ? sols : layers.myOrbits ? [sols[sols.length - 1]] : [];
      for (const sol of list)
        out.push({
          sol,
          obj,
          color: muted ? palette.muted : palette.orbit,
          opacity: muted ? 0.6 : 1,
          dashed: muted,
          marker: true,
        });
    }
    return out;
  }, [
    objects,
    orbits,
    layers.archive,
    layers.myOrbits,
    evolution,
    selectedObjectId,
    selectedOrbitId,
    palette,
  ]);

  /** Reference orbits: each drawn solution's TLE state at its epoch; in Planning mode every stored TLE. */
  const refs = useMemo(() => {
    if (!tles) return [];
    const out: { key: string; r: Vec3; v: Vec3 }[] = [];
    if (layers.refOrbits) {
      const byObject = new Map<string, Tle[]>();
      for (const t of tles) byObject.set(t.objectId, [...(byObject.get(t.objectId) ?? []), t]);
      for (const d of drawn) {
        const c = checkSolution(d.sol, byObject.get(d.obj.id) ?? []);
        if (c.kind === 'ok') out.push({ key: `ref-${d.sol.id}`, r: c.ref.r, v: c.ref.v });
      }
    }
    if (planning)
      for (const t of tles) {
        const s = tleStateJ2000(t.line1, t.line2, new Date(t.epoch));
        if (s) out.push({ key: `tle-${t.id}`, r: s.r, v: s.v });
      }
    return out;
  }, [tles, drawn, layers.refOrbits, planning]);

  return (
    <group name="orbits">
      {drawn.map((d) => (
        <group key={d.sol.id}>
          <Ellipse
            name={`orbit-${d.sol.id}`}
            r={d.sol.r}
            v={d.sol.v}
            color={d.color}
            opacity={d.opacity}
            dashed={d.dashed}
          />
          {d.marker && <SatMarker d={d} />}
          {d.marker && <ValidAtLabel sol={d.sol} name={d.obj.name} />}
        </group>
      ))}
      {refs.map((r) => (
        <Ellipse key={r.key} name={r.key} r={r.r} v={r.v} color={palette.ref} opacity={0.8} dashed />
      ))}
    </group>
  );
}
