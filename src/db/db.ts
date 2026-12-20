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
  notes: string;
  createdAt: string;
  updatedAt: string;
}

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

export const DB_NAME = 'astro-ham-logbook';
export const SCHEMA_VERSION = 2;

export class LogbookDb extends Dexie {
  sites!: EntityTable<Site, 'id'>;
  objects!: EntityTable<SkyObject, 'id'>;
  observations!: EntityTable<Observation, 'id'>;
  photos!: EntityTable<Photo, 'id'>;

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
  }
}

export const db = new LogbookDb();
