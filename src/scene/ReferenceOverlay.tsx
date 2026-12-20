import { useMemo } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Observation, type Site } from '../db/db';
import { useCatalogue } from '../data/catalogue';
import { formatSeparation, separation } from '../lib/angles';
import { raDecToVector, type Vec3 } from '../lib/frames';
import { weightedEstimate } from '../lib/estimate';
import { BODIES, bodyAt, refPosition, type Catalogue, type RefEntry } from '../lib/reference';
import { useUi } from '../state/ui';
import { useSceneTime } from '../ui/useNow';
import { greatCircleArc, polylinesGeometry } from './geometry';
import { MARKER_R, matProps, placement } from './Markers';
import type { Palette } from './palette';

/** Reference glyph: a small square outline, drawn muted. */
const square = new THREE.RingGeometry(0.45, 0.58, 4, 1, Math.PI / 4);

function RefGlyph({ ra, dec, color, name }: { ra: number; dec: number; color: string; name: string }) {
  const { position, quaternion } = useMemo(() => placement(ra, dec), [ra, dec]);
  return (
    <mesh geometry={square} position={position} quaternion={quaternion} renderOrder={-992} name={name}>
      <meshBasicMaterial color={color} transparent opacity={0.85} {...matProps} />
    </mesh>
  );
}

function Label({ ra, dec, text, testId }: { ra: number; dec: number; text: string; testId: string }) {
  const v = raDecToVector(ra, dec);
  return (
    <Html
      position={[v[0] * MARKER_R, v[1] * MARKER_R, v[2] * MARKER_R]}
      center
      pointerEvents="none"
      zIndexRange={[20, 0]}
    >
      <span
        className="pointer-events-none rounded bg-bg/70 px-1 font-mono text-xs whitespace-nowrap text-muted"
        data-testid={testId}
      >
        {text}
      </span>
    </Html>
  );
}

/** Connector from a measured position to its reference, labelled with the separation. */
function Connector({
  from,
  to,
  color,
}: {
  from: { ra: number; dec: number };
  to: { ra: number; dec: number };
  color: string;
}) {
  const pts = useMemo(
    () => greatCircleArc(from.ra, from.dec, to.ra, to.dec, MARKER_R),
    [from.ra, from.dec, to.ra, to.dec],
  );
  const geom = useMemo(() => polylinesGeometry([pts]), [pts]);
  const mid = useMemo(() => {
    const m = pts[Math.floor(pts.length / 2)];
    const r = Math.hypot(...m);
    const z = m[2] / r;
    let ra = (Math.atan2(m[1], m[0]) * 180) / Math.PI;
    if (ra < 0) ra += 360;
    return { ra, dec: (Math.asin(z) * 180) / Math.PI };
  }, [pts]);
  const sep = separation(from.ra, from.dec, to.ra, to.dec);
  return (
    <>
      <lineSegments geometry={geom} renderOrder={-992}>
        <lineBasicMaterial color={color} transparent opacity={0.8} depthWrite={false} />
      </lineSegments>
      <Label ra={mid.ra} dec={mid.dec} text={formatSeparation(sep)} testId="connector-label" />
    </>
  );
}

interface Linked {
  id: string;
  name: string;
  cls: string;
  ref: RefEntry;
  obs: Observation[];
}

/**
 * Overlay for linked objects. In Logging mode only objects with at least one observation are drawn.
 * Fixed: reference glyph and a connector from the estimate. Moving: a reference glyph at the
 * ephemeris for each observation's time and site, with a connector from the observation.
 */
function LinkedOverlay({
  palette,
  cat,
  sites,
}: {
  palette: Palette;
  cat: Catalogue;
  sites: Map<string, Site>;
}) {
  const layers = useUi((s) => s.layers);
  const objects = useLiveQuery(() => db.objects.toArray(), []);
  const observations = useLiveQuery(() => db.observations.toArray(), []);

  const linked = useMemo<Linked[]>(() => {
    if (!objects || !observations) return [];
    const out: Linked[] = [];
    for (const o of objects) {
      const ref = o.refKey ? cat.byKey.get(o.refKey) : undefined;
      if (!ref) continue;
      const obs = observations
        .filter((x) => x.objectId === o.id)
        .sort((a, b) => a.time.localeCompare(b.time));
      if (obs.length === 0) continue;
      out.push({ id: o.id, name: o.name, cls: o.cls, ref, obs });
    }
    return out;
  }, [objects, observations, cat]);

  return (
    <group name="reference-overlay">
      {linked.map((l) => {
        if (l.cls === 'fixed') {
          const used = l.obs.filter((o) => o.includeInEstimate);
          const latest = used.at(-1) ?? l.obs.at(-1)!;
          const p = refPosition(l.ref, new Date(latest.time), sites.get(latest.siteId));
          const est = weightedEstimate(used.map((o) => ({ ra: o.ra, dec: o.dec, sigma: o.uncertainty })));
          return (
            <group key={l.id} name={`ref-${l.name}`}>
              <RefGlyph ra={p.ra} dec={p.dec} color={palette.ref} name={`refglyph-${l.name}`} />
              {est && layers.estimates && <Connector from={est} to={p} color={palette.connector} />}
            </group>
          );
        }
        return (
          <group key={l.id} name={`ref-${l.name}`}>
            {l.obs.map((o) => {
              const p = refPosition(l.ref, new Date(o.time), sites.get(o.siteId));
              return (
                <group key={o.id}>
                  <RefGlyph ra={p.ra} dec={p.dec} color={palette.ref} name={`refglyph-${o.id}`} />
                  {layers.observations && <Connector from={o} to={p} color={palette.connector} />}
                </group>
              );
            })}
          </group>
        );
      })}
    </group>
  );
}

function pointsGeometry(entries: RefEntry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  for (const e of entries) {
    const v: Vec3 = raDecToVector(e.ra, e.dec);
    pos.push(v[0] * MARKER_R, v[1] * MARKER_R, v[2] * MARKER_R);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

/** Planning mode: the full catalogue sky and all solar-system bodies at the scene time. */
function PlanningSky({ palette, cat, site }: { palette: Palette; cat: Catalogue; site: Site | null }) {
  const time = useSceneTime(1000);
  const buckets = useMemo(() => {
    const stars = cat.entries.filter((e) => e.kind === 'star');
    return {
      bright: pointsGeometry(stars.filter((e) => (e.mag ?? 9) < 2)),
      mid: pointsGeometry(stars.filter((e) => (e.mag ?? 9) >= 2 && (e.mag ?? 9) < 4)),
      faint: pointsGeometry(stars.filter((e) => (e.mag ?? 9) >= 4)),
      dso: pointsGeometry(cat.entries.filter((e) => e.kind === 'dso')),
    };
  }, [cat]);
  const minute = Math.floor(time.getTime() / 60_000);
  const bodies = useMemo(
    () => BODIES.map((b) => ({ name: b, ...bodyAt(b, new Date(minute * 60_000), site) })),
    [minute, site],
  );
  const pts = (g: THREE.BufferGeometry, size: number, color: string) => (
    <points geometry={g} renderOrder={-995}>
      <pointsMaterial
        color={color}
        size={size}
        sizeAttenuation={false}
        depthWrite={false}
        toneMapped={false}
      />
    </points>
  );
  return (
    <group name="planning-sky">
      {pts(buckets.dso, 2, palette.dso)}
      {pts(buckets.faint, 1.5, palette.catalogue)}
      {pts(buckets.mid, 2.5, palette.catalogue)}
      {pts(buckets.bright, 3.5, palette.catalogue)}
      {bodies.map((b) => (
        <group key={b.name}>
          <RefGlyph ra={b.ra} dec={b.dec} color={palette.body} name={`body-${b.name}`} />
          <Label ra={b.ra} dec={b.dec - 1.2} text={b.name} testId="body-label" />
        </group>
      ))}
    </group>
  );
}

export function ReferenceOverlay({ palette }: { palette: Palette }) {
  const show = useUi((s) => s.layers.reference);
  const planning = useUi((s) => s.planning);
  const cat = useCatalogue();
  const siteList = useLiveQuery(() => db.sites.toArray(), []);
  const sites = useMemo(() => new Map((siteList ?? []).map((s) => [s.id, s])), [siteList]);
  const defaultSite = siteList?.find((s) => s.isDefault) ?? null;
  if (!show || !cat || !siteList) return null;
  return (
    <>
      {planning && <PlanningSky palette={palette} cat={cat} site={defaultSite} />}
      <LinkedOverlay palette={palette} cat={cat} sites={sites} />
    </>
  );
}
