import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MakeTime, RotateVector, Rotation_ECL_EQJ, Vector } from 'astronomy-engine';
import { WORLD_TO_THREE_ROTATION, type Vec3 } from '../lib/frames';
import { useUi } from '../state/ui';
import { meridian, parallel, polylinesGeometry } from './geometry';
import type { Palette } from './palette';
import { Markers } from './Markers';
import { ReferenceOverlay } from './ReferenceOverlay';

/** Radius of the sky sphere. Only direction matters: it is centred on the camera and drawn first. */
const SKY_R = 100;

function eclipticCircle(): Vec3[] {
  const rot = Rotation_ECL_EQJ();
  const t = MakeTime(new Date(Date.UTC(2000, 0, 1, 12)));
  return parallel(0, SKY_R, 360).map(([x, y, z]) => {
    const v = RotateVector(rot, new Vector(x, y, z, t));
    return [v.x, v.y, v.z] as Vec3;
  });
}

const skyMaterialProps = { depthWrite: false, depthTest: false } as const;

/** The celestial sphere at infinity: follows the camera, rendered behind everything, no depth writes. */
export function Sky({ palette }: { palette: Palette }) {
  const layers = useUi((s) => s.layers);
  const group = useRef<THREE.Group>(null);

  const grid = useMemo(() => {
    const lines: Vec3[][] = [];
    for (let dec = -75; dec <= 75; dec += 15) if (dec !== 0) lines.push(parallel(dec, SKY_R));
    for (let h = 0; h < 24; h++) lines.push(meridian(h * 15, SKY_R));
    return polylinesGeometry(lines);
  }, []);
  const equator = useMemo(() => polylinesGeometry([parallel(0, SKY_R, 360)]), []);
  const ecliptic = useMemo(() => polylinesGeometry([eclipticCircle()]), []);

  useFrame(({ camera }) => {
    group.current?.position.copy(camera.position);
  });

  return (
    <group ref={group} renderOrder={-1000}>
      <group rotation={WORLD_TO_THREE_ROTATION}>
        {layers.raDecGrid && (
          <lineSegments geometry={grid} renderOrder={-1000}>
            <lineBasicMaterial color={palette['sky-grid']} {...skyMaterialProps} />
          </lineSegments>
        )}
        {layers.equator && (
          <lineSegments geometry={equator} renderOrder={-999}>
            <lineBasicMaterial color={palette.equator} {...skyMaterialProps} />
          </lineSegments>
        )}
        {layers.ecliptic && (
          <lineSegments geometry={ecliptic} renderOrder={-999}>
            <lineBasicMaterial color={palette.ecliptic} {...skyMaterialProps} />
          </lineSegments>
        )}
        <ReferenceOverlay palette={palette} />
        <Markers palette={palette} />
      </group>
    </group>
  );
}
