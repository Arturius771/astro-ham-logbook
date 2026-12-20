import Dexie, { type EntityTable } from 'dexie';
import type { Equinox } from '../lib/angles';

export interface Site {
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** Metres above sea level. */
  elevation: number;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ObjectClass = 'fixed' | 'moving' | 'satellite' | 'transient';

export const OBJECT_CLASSES: { value: ObjectClass; label: string }[] = [
  { value: 'fixed', label: 'Fixed' },
  { value: 'moving', label: 'Moving' },
  { value: 'satellite', label: 'Satellite' },
  { value: 'transient', label: 'Transient' },
];

export interface SkyObject {
  id: string;
  name: string;
  cls: ObjectClass;
  /** Linked reference entry (see lib/reference.ts), or null. */
  refKey: string | null;
  notes: string;
  /** Satellite lifecycle status, set by the user (Satellite class only; others keep the default). */
  status: SatStatus;
  createdAt: string;
  updatedAt: string;
}

export type SatState = 'active' | 'decayed' | 'lost' | 'unknown';

export const SAT_STATES: { value: SatState; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'decayed', label: 'Decayed' },
  { value: 'lost', label: 'Lost' },
  { value: 'unknown', label: 'Unknown' },
];

export interface SatStatus {
  state: SatState;
  /** "YYYY-MM-DD", or "" when not given. */
  date: string;
  note: string;
}

export const DEFAULT_STATUS: SatStatus = { state: 'unknown', date: '', note: '' };

export type Method = 'star-hop' | 'setting-circles' | 'offset' | 'transit' | 'photo' | 'other';

export const METHODS: { value: Method; label: string }[] = [
  { value: 'star-hop', label: 'Star-hop & chart' },
  { value: 'setting-circles', label: 'Setting circles' },
  { value: 'offset', label: 'Offset from reference stars' },
  { value: 'transit', label: 'Transit timing' },
  { value: 'photo', label: 'Hand-measured photo' },
  { value: 'other', label: 'Other' },
];

export interface Conditions {
  /** 1–5, or null when not given. */
  seeing: number | null;
  transparency: number | null;
  /** 1–9. */
  bortle: number | null;
  notes: string;
}

export interface Observation {
  id: string;
  objectId: string;
  /** UTC ISO 8601. */
  time: string;
  siteId: string;
  /** Raw input text, as typed. */
  raText: string;
  decText: string;
  equinox: Equinox;
  /** Normalised J2000, degrees. */
  ra: number;
  dec: number;
  /** Arcminutes, ~68% radius. */
  uncertainty: number;
  method: Method;
  /** Free text when method is "other". */
  methodOther: string;
  instrument: string;
  conditions: Conditions;
  notes: string;
  includeInEstimate: boolean;
  loggedInPlanningMode: boolean;
  /** When the reference comparison was first shown for this observation, or null. */
  revealedAt: string | null;
  /** Set when the position, time, uncertainty, method or object was edited after the reveal. */
  editedAfterReveal: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Photo {
  id: string;
  observationId: string;
  objectId: string;
  fileName: string;
  type: string;
  blob: Blob;
  /** JPEG, ~320 px on the long side. */
  thumb: Blob;
  caption: string;
  createdAt: string;
  updatedAt: string;
}

export type OrbitMethod = 'gauss' | 'laplace' | 'gibbs' | 'herrick-gibbs' | 'least-squares' | 'other';

export const ORBIT_METHODS: { value: OrbitMethod; label: string }[] = [
  { value: 'gauss', label: 'Gauss' },
  { value: 'laplace', label: 'Laplace' },
  { value: 'gibbs', label: 'Gibbs' },
  { value: 'herrick-gibbs', label: 'Herrick-Gibbs' },
  { value: 'least-squares', label: 'Least squares' },
  { value: 'other', label: 'Other' },
];

export type OrbitFrame = 'J2000' | 'TEME';

/** A state vector derived by the user, valid at its epoch (SPEC §8.2). */
export interface OrbitSolution {
  id: string;
  /** Satellite-class object. */
  objectId: string;
  /** UTC ISO 8601, millisecond precision. */
  epoch: string;
  /** Frame the vector was entered in. */
  frame: OrbitFrame;
  /** The six numbers as entered (r km, v km/s) in `frame`. */
  input: number[];
  /** J2000 Earth-centred inertial, km and km/s. */
  r: [number, number, number];
  v: [number, number, number];
  method: OrbitMethod;
  /** Free text when method is "other". */
  methodOther: string;
  /** Observations of this satellite used to derive it. */
  observationIds: string[];
  notes: string;
  loggedInPlanningMode: boolean;
  createdAt: string;
  updatedAt: string;
}

/** A TLE pasted by the user on a satellite's Reference tab (SPEC §8.3). Every pasted TLE is kept. */
export interface Tle {
  id: string;
  objectId: string;
  name: string;
  line1: string;
  line2: string;
  norad: number;
  /** UTC ISO 8601. */
  epoch: string;
  createdAt: string;
  updatedAt: string;
}

export const DB_NAME = 'astro-ham-logbook';
export const SCHEMA_VERSION = 4;

export class LogbookDb extends Dexie {
  sites!: EntityTable<Site, 'id'>;
  objects!: EntityTable<SkyObject, 'id'>;
  observations!: EntityTable<Observation, 'id'>;
  photos!: EntityTable<Photo, 'id'>;
  orbits!: EntityTable<OrbitSolution, 'id'>;
  tles!: EntityTable<Tle, 'id'>;

  constructor() {
    super(DB_NAME);
    // Schema versions are kept in order; add a new version() for each change.
    this.version(1).stores({
      sites: 'id, name',
    });
    this.version(2).stores({
      objects: 'id, name, cls',
      observations: 'id, objectId, time, method, siteId',
      photos: 'id, observationId, objectId',
    });
    this.version(3)
      .stores({ objects: 'id, name, cls, refKey' })
      .upgrade(async (tx) => {
        await tx
          .table('objects')
          .toCollection()
          .modify((o) => {
            o.refKey ??= null;
          });
        await tx
          .table('observations')
          .toCollection()
          .modify((o) => {
            o.revealedAt ??= null;
            o.editedAfterReveal ??= false;
          });
      });
    this.version(4)
      .stores({ orbits: 'id, objectId, epoch', tles: 'id, objectId, epoch, norad' })
      .upgrade(async (tx) => {
        await tx
          .table('objects')
          .toCollection()
          .modify((o) => {
            o.status ??= { ...DEFAULT_STATUS };
          });
      });
  }
}

export const db = new LogbookDb();
