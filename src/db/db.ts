import Dexie, { type EntityTable } from 'dexie';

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

export const DB_NAME = 'astro-ham-logbook';

export class LogbookDb extends Dexie {
  sites!: EntityTable<Site, 'id'>;

  constructor() {
    super(DB_NAME);
    // Schema versions are kept in order; add a new version() for each change.
    this.version(1).stores({
      sites: 'id, name',
    });
  }
}

export const db = new LogbookDb();
