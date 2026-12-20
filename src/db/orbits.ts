import { db, type OrbitFrame, type OrbitMethod, type OrbitSolution, type SatStatus } from './db';
import type { Vec3 } from '../lib/frames';
import { temeToJ2000 } from '../lib/orbit';
import { parseTle } from '../lib/tle';

export interface OrbitInput {
  objectId: string;
  epoch: string;
  frame: OrbitFrame;
  /** r (km) then v (km/s), in `frame`. */
  input: number[];
  method: OrbitMethod;
  methodOther: string;
  observationIds: string[];
  notes: string;
}

/** The J2000 state for an entered vector; TEME is converted at the epoch. */
export function toJ2000State(frame: OrbitFrame, input: number[], epoch: string): { r: Vec3; v: Vec3 } {
  const r: Vec3 = [input[0], input[1], input[2]];
  const v: Vec3 = [input[3], input[4], input[5]];
  if (frame === 'J2000') return { r, v };
  const d = new Date(epoch);
  return { r: temeToJ2000(r, d), v: temeToJ2000(v, d) };
}

export async function saveOrbit(input: OrbitInput, planning: boolean): Promise<string> {
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const { r, v } = toJ2000State(input.frame, input.input, input.epoch);
  const rec: OrbitSolution = {
    ...input,
    id,
    r,
    v,
    loggedInPlanningMode: planning,
    createdAt: now,
    updatedAt: now,
  };
  await db.orbits.add(rec);
  return id;
}

export async function deleteOrbit(id: string): Promise<void> {
  await db.transaction('rw', db.orbits, db.downlinks, async () => {
    await db.orbits.delete(id);
    await db.downlinks.filter((d) => d.orbitId === id).modify({ orbitId: null });
  });
}

export const noradKey = (n: number) => `norad:${n}`;

/** NORAD number from a satellite's refKey, or null. */
export function noradOf(refKey: string | null): number | null {
  const m = refKey?.match(/^norad:(\d+)$/);
  return m ? Number(m[1]) : null;
}

/**
 * Store a pasted TLE on a satellite. If the satellite is linked to another NORAD number the TLE is
 * refused; if it is not linked yet, it is linked to the TLE's number. Throws with a short message.
 */
export async function addTle(objectId: string, text: string): Promise<string> {
  const t = parseTle(text);
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  await db.transaction('rw', db.objects, db.tles, async () => {
    const obj = await db.objects.get(objectId);
    if (!obj) throw new Error('Satellite not found.');
    const linked = noradOf(obj.refKey);
    if (linked !== null && linked !== t.norad)
      throw new Error(`This TLE is for NORAD ${t.norad}; the satellite is linked to NORAD ${linked}.`);
    if (linked === null) await db.objects.update(objectId, { refKey: noradKey(t.norad), updatedAt: now });
    await db.tles.add({ id, objectId, ...t, createdAt: now, updatedAt: now });
  });
  return id;
}

export async function deleteTle(id: string): Promise<void> {
  await db.tles.delete(id);
}

export async function setStatus(objectId: string, status: SatStatus): Promise<void> {
  await db.objects.update(objectId, { status, updatedAt: new Date().toISOString() });
}
