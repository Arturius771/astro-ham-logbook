import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useLiveQuery } from 'dexie-react-hooks';
import type { ThreeEvent } from '@react-three/fiber';
import { db, type Contact } from '../db/db';
import { contactPosition } from '../db/radio';
import { latLonToVector, type Vec3 } from '../lib/frames';
import { bandColour } from '../lib/ham';
import { useUi } from '../state/ui';
import { meridian, parallel, polylinesGeometry } from './geometry';
import type { Palette } from './palette';

/** A pin: a thin stem along +Y with a round head, base at the origin. Sized in Earth radii. */
function pinGeometry(): THREE.BufferGeometry {
  const stem = new THREE.CylinderGeometry(0.0012, 0.0012, 0.022, 4, 1, true);
  stem.translate(0, 0.011, 0);
  const head = new THREE.SphereGeometry(0.0055, 8, 6);
  head.translate(0, 0.024, 0);
  return mergeGeometries([stem.toNonIndexed(), head.toNonIndexed()]);
}

const PIN = pinGeometry();
const UP = new THREE.Vector3(0, 1, 0);

interface Pinned {
  contact: Contact;
  pos: { lat: number; lon: number };
}

function bandColours(palette: Palette): THREE.Color[] {
  return Array.from({ length: 8 }, (_, i) => new THREE.Color(palette[`band-${i}` as keyof Palette]));
}

/** Instanced QSO pins (one draw call), coloured by band. */
function Pins({ pinned, palette }: { pinned: Pinned[]; palette: Palette }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const selectContact = useUi((s) => s.selectContact);
  const picking = useUi((s) => s.picking);
  const selected = useUi((s) => s.selectedContactId);
  const colours = useMemo(() => bandColours(palette), [palette]);
  const capacity = Math.max(1, pinned.length);

  useEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const mat = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    for (let i = 0; i < pinned.length; i++) {
      const { pos, contact } = pinned[i];
      const v = latLonToVector(pos.lat, pos.lon);
      p.set(v[0], v[1], v[2]);
      q.setFromUnitVectors(UP, p);
      const s = contact.id === selected ? 1.8 : 1;
      mat.compose(p, q, new THREE.Vector3(s, s, s));
      m.setMatrixAt(i, mat);
      m.setColorAt(i, colours[bandColour(contact.band)]);
    }
    m.count = pinned.length;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
  }, [pinned, colours, selected]);

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (picking || e.instanceId === undefined) return;
    e.stopPropagation();
    selectContact(pinned[e.instanceId].contact.id);
  };

  return (
    <instancedMesh
      key={capacity}
      ref={mesh}
      args={[PIN, undefined, capacity]}
      name="qso-pins"
      onClick={onClick}
      frustumCulled={false}
    >
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
}

/** Great-circle arc between two Earth-fixed points, lifted slightly above the surface in the middle. */
function pathPoints(a: Vec3, b: Vec3): Vec3[] {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const angle = va.angleTo(vb);
  const axis = new THREE.Vector3().crossVectors(va, vb);
  if (angle < 1e-6) return [];
  if (axis.lengthSq() < 1e-12) {
    // Antipodal: pick any perpendicular axis.
    axis.set(0, 0, 1).cross(va);
    if (axis.lengthSq() < 1e-12) axis.set(1, 0, 0);
  }
  axis.normalize();
  const steps = Math.max(2, Math.ceil(angle / (Math.PI / 45)));
  const pts: Vec3[] = [];
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const r = 1.003 + 0.02 * (angle / Math.PI) * Math.sin(Math.PI * t);
    pts.push(
      va
        .clone()
        .applyAxisAngle(axis, angle * t)
        .multiplyScalar(r)
        .toArray() as Vec3,
    );
  }
  return pts;
}

/** All QSO paths from my site in one line-segments geometry with per-vertex band colours. */
function Paths({ pinned, palette }: { pinned: Pinned[]; palette: Palette }) {
  const sites = useLiveQuery(() => db.sites.toArray(), []);
  const colours = useMemo(() => bandColours(palette), [palette]);
  const geom = useMemo(() => {
    const pos: number[] = [];
    const col: number[] = [];
    const siteBy = new Map((sites ?? []).map((s) => [s.id, s]));
    for (const { contact, pos: p } of pinned) {
      const site = contact.siteId ? siteBy.get(contact.siteId) : undefined;
      if (!site) continue;
      const pts = pathPoints(latLonToVector(site.lat, site.lon), latLonToVector(p.lat, p.lon));
      const c = colours[bandColour(contact.band)];
      for (let i = 0; i < pts.length - 1; i++) {
        pos.push(...pts[i], ...pts[i + 1]);
        col.push(c.r, c.g, c.b, c.r, c.g, c.b);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  }, [pinned, sites, colours]);
  useEffect(() => () => geom.dispose(), [geom]);
  return (
    <lineSegments geometry={geom} name="qso-paths">
      <lineBasicMaterial vertexColors toneMapped={false} />
    </lineSegments>
  );
}

/** Maidenhead grid: field boundaries (20° of longitude × 10° of latitude). */
function Grids({ palette }: { palette: Palette }) {
  const fields = useMemo(() => {
    const f: Vec3[][] = [];
    for (let lon = -180; lon < 180; lon += 20) f.push(meridian(lon, 1.0012));
    for (let lat = -80; lat < 90; lat += 10) f.push(parallel(lat, 1.0012));
    return polylinesGeometry(f);
  }, []);
  return (
    <lineSegments geometry={fields} name="grids">
      <lineBasicMaterial color={palette.grid} />
    </lineSegments>
  );
}

/** QSO pins, paths and Maidenhead grids, in the Earth-fixed frame. */
export function Contacts({ palette }: { palette: Palette }) {
  const layers = useUi((s) => s.layers);
  const contacts = useLiveQuery(() => db.contacts.toArray(), []);
  const pinned = useMemo(() => {
    const out: Pinned[] = [];
    for (const contact of contacts ?? []) {
      const pos = contactPosition(contact);
      if (pos) out.push({ contact, pos });
    }
    return out;
  }, [contacts]);
  return (
    <>
      {layers.grids && <Grids palette={palette} />}
      {layers.qsoPaths && <Paths pinned={pinned} palette={palette} />}
      {layers.qsoPins && <Pins pinned={pinned} palette={palette} />}
    </>
  );
}
