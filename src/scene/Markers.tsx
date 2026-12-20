import { useMemo } from 'react';
import * as THREE from 'three';
import { useLiveQuery } from 'dexie-react-hooks';
import type { ThreeEvent } from '@react-three/fiber';
import { db, type Observation, type SkyObject } from '../db/db';
import { raDecToVector, type Vec3 } from '../lib/frames';
import { objectStats } from '../lib/objectStats';
import { useClock } from '../state/clock';
import { useUi } from '../state/ui';
import { polylinesGeometry } from './geometry';
import type { Palette } from './palette';

/** Markers sit on the sky sphere (same radius as the grid), inside the camera-centred sky group. */
export const MARKER_R = 99;

const Z = new THREE.Vector3(0, 0, 1);
const dot = new THREE.CircleGeometry(0.35, 24);
const glow = new THREE.CircleGeometry(0.8, 24);
const ring = new THREE.RingGeometry(0.6, 0.8, 32);
const selectedRing = new THREE.RingGeometry(0.95, 1.1, 32);

export function placement(ra: number, dec: number): { position: Vec3; quaternion: THREE.Quaternion } {
  const v = raDecToVector(ra, dec);
  const q = new THREE.Quaternion().setFromUnitVectors(Z, new THREE.Vector3(-v[0], -v[1], -v[2]));
  return { position: [v[0] * MARKER_R, v[1] * MARKER_R, v[2] * MARKER_R], quaternion: q };
}

export const matProps = { depthWrite: false, side: THREE.DoubleSide, toneMapped: false } as const;

function Glyph({
  ra,
  dec,
  color,
  kind,
  selected,
  name,
  onClick,
}: {
  ra: number;
  dec: number;
  color: string;
  kind: 'dot' | 'ring';
  selected?: boolean;
  name: string;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
}) {
  const { position, quaternion } = useMemo(() => placement(ra, dec), [ra, dec]);
  return (
    <group position={position} quaternion={quaternion} name={name}>
      <mesh geometry={glow} renderOrder={-990} onClick={onClick}>
        <meshBasicMaterial color={color} transparent opacity={0.18} {...matProps} />
      </mesh>
      <mesh geometry={kind === 'dot' ? dot : ring} renderOrder={-989}>
        <meshBasicMaterial color={color} {...matProps} />
      </mesh>
      {selected && (
        <mesh geometry={selectedRing} renderOrder={-989}>
          <meshBasicMaterial color={color} {...matProps} />
        </mesh>
      )}
    </group>
  );
}

/** Great-circle polyline through observations in time order. */
function trackPoints(obs: Observation[]): Vec3[] {
  const pts: Vec3[] = [];
  for (let i = 0; i < obs.length; i++) {
    const a = new THREE.Vector3(...raDecToVector(obs[i].ra, obs[i].dec));
    if (i === 0) {
      pts.push(a.clone().multiplyScalar(MARKER_R).toArray() as Vec3);
      continue;
    }
    const p = new THREE.Vector3(...raDecToVector(obs[i - 1].ra, obs[i - 1].dec));
    const angle = p.angleTo(a);
    const steps = Math.max(1, Math.ceil(angle / (Math.PI / 180)));
    const axis = new THREE.Vector3().crossVectors(p, a);
    if (axis.lengthSq() < 1e-20) {
      pts.push(a.clone().multiplyScalar(MARKER_R).toArray() as Vec3);
      continue;
    }
    axis.normalize();
    for (let s = 1; s <= steps; s++) {
      const v = p.clone().applyAxisAngle(axis, (angle * s) / steps);
      pts.push(v.multiplyScalar(MARKER_R).toArray() as Vec3);
    }
  }
  return pts;
}

function Track({ obs, color }: { obs: Observation[]; color: string }) {
  const geom = useMemo(() => polylinesGeometry([trackPoints(obs)]), [obs]);
  return (
    <lineSegments geometry={geom} renderOrder={-991}>
      <lineBasicMaterial color={color} transparent opacity={0.8} depthWrite={false} />
    </lineSegments>
  );
}

/** The user's observations, estimates (Fixed) and tracks (Moving), in the world frame. */
export function Markers({ palette }: { palette: Palette }) {
  const layers = useUi((s) => s.layers);
  const selectedObs = useUi((s) => s.selectedObservationId);
  const selectObservation = useUi((s) => s.selectObservation);
  const selectObject = useUi((s) => s.selectObject);
  const setTime = useClock((s) => s.setTime);
  const objects = useLiveQuery(() => db.objects.toArray(), []);
  const observations = useLiveQuery(() => db.observations.toArray(), []);

  const groups = useMemo(() => {
    if (!objects || !observations) return [];
    const by = new Map<string, Observation[]>();
    for (const o of observations) {
      const list = by.get(o.objectId) ?? [];
      list.push(o);
      by.set(o.objectId, list);
    }
    return objects.map((obj: SkyObject) => {
      const obs = (by.get(obj.id) ?? []).sort((a, b) => a.time.localeCompare(b.time));
      return { obj, obs, stats: objectStats(obj, obs) };
    });
  }, [objects, observations]);

  return (
    <group>
      {groups.map(({ obj, obs, stats }) => (
        <group key={obj.id} name={`object-${obj.name}`}>
          {layers.tracks && obj.cls === 'moving' && obs.length > 1 && (
            <Track obs={obs} color={palette.track} />
          )}
          {layers.observations &&
            obs.map((o) => (
              <Glyph
                key={o.id}
                name={`obs-${o.id}`}
                kind="dot"
                ra={o.ra}
                dec={o.dec}
                color={palette.obs}
                selected={o.id === selectedObs}
                onClick={(e) => {
                  if (e.delta > 4) return;
                  e.stopPropagation();
                  selectObservation(obj.id, o.id);
                  setTime(Date.parse(o.time));
                }}
              />
            ))}
          {layers.estimates && stats.estimate && (
            <Glyph
              name={`estimate-${obj.name}`}
              kind="ring"
              ra={stats.estimate.ra}
              dec={stats.estimate.dec}
              color={palette.estimate}
              onClick={(e) => {
                if (e.delta > 4) return;
                e.stopPropagation();
                selectObject(obj.id);
              }}
            />
          )}
        </group>
      ))}
    </group>
  );
}
