import { create } from 'zustand';
import type { ObjectClass } from '../db/db';

export type View = 'globe' | 'objects' | 'skill' | 'settings' | 'about';

export const LAYERS = [
  { key: 'raDecGrid', label: 'RA/Dec grid' },
  { key: 'equator', label: 'Celestial equator' },
  { key: 'ecliptic', label: 'Ecliptic' },
  { key: 'graticule', label: 'Earth graticule' },
  { key: 'terminator', label: 'Day/night terminator' },
  { key: 'observations', label: 'My observations' },
  { key: 'estimates', label: 'Estimates' },
  { key: 'tracks', label: 'Tracks' },
  { key: 'reference', label: 'Reference overlay' },
  { key: 'sites', label: 'Sites' },
] as const;

export type LayerKey = (typeof LAYERS)[number]['key'];

const NIGHT_KEY = 'ahl:night';
const BRIGHTNESS_KEY = 'ahl:brightness';
const PLANNING_KEY = 'ahl:planning';
const PLANNING_NOTE_KEY = 'ahl:planningNoteSeen';

/** Local calendar day, "YYYY-MM-DD". */
export function localDay(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Planning mode is kept through reloads on the same local day; the first launch of a new local day
 * opens in Logging mode. Stored as the day it was last switched on, or nothing.
 */
export function planningOnLaunch(stored: string | null, today: string): boolean {
  return stored === today;
}

function readPlanning(): boolean {
  try {
    return planningOnLaunch(localStorage.getItem(PLANNING_KEY), localDay());
  } catch {
    return false;
  }
}

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function readNight(): boolean {
  try {
    return localStorage.getItem(NIGHT_KEY) === '1';
  } catch {
    return false;
  }
}

function readBrightness(): number {
  try {
    const v = Number(localStorage.getItem(BRIGHTNESS_KEY));
    return v >= 0.2 && v <= 1 ? v : 1;
  } catch {
    return 1;
  }
}

/** Apply night mode to the document. Mirrors the inline script in index.html. */
export function applyNight(night: boolean, brightness: number): void {
  const root = document.documentElement;
  root.classList.toggle('night', night);
  root.style.setProperty('--night-brightness', String(night ? brightness : 1));
}

/** The observation form: closed, new (optionally for an object), or editing an observation. */
export type FormState =
  | { mode: 'closed' }
  | { mode: 'new'; objectId?: string; prefill?: NewObjectPrefill }
  | { mode: 'edit'; id: string };

/** A new object to create from a catalogue search hit. */
export interface NewObjectPrefill {
  name: string;
  cls: ObjectClass;
  ref: { key: string; label: string } | null;
}

interface UiState {
  view: View;
  selectedObjectId: string | null;
  selectedObservationId: string | null;
  form: FormState;
  night: boolean;
  brightness: number;
  planning: boolean;
  /** The first time Planning mode is switched on, a one-line note is shown. */
  planningNote: boolean;
  /** Observation whose Reveal card is open. */
  revealId: string | null;
  layers: Record<LayerKey, boolean>;
  setView: (view: View) => void;
  toggleNight: () => void;
  setBrightness: (b: number) => void;
  togglePlanning: () => void;
  toggleLayer: (key: LayerKey) => void;
  selectObject: (id: string | null) => void;
  selectObservation: (objectId: string, observationId: string | null) => void;
  setForm: (form: FormState) => void;
  setReveal: (id: string | null) => void;
}

export const useUi = create<UiState>((set, get) => ({
  view: 'globe',
  selectedObjectId: null,
  selectedObservationId: null,
  form: { mode: 'closed' },
  night: readNight(),
  brightness: readBrightness(),
  planning: readPlanning(),
  planningNote: false,
  revealId: null,
  layers: {
    raDecGrid: true,
    equator: true,
    ecliptic: true,
    graticule: true,
    terminator: true,
    observations: true,
    estimates: true,
    tracks: true,
    reference: true,
    sites: true,
  },
  setView: (view) => set({ view }),
  toggleNight: () => {
    const night = !get().night;
    localStorage.setItem(NIGHT_KEY, night ? '1' : '0');
    applyNight(night, get().brightness);
    set({ night });
  },
  setBrightness: (brightness) => {
    localStorage.setItem(BRIGHTNESS_KEY, String(brightness));
    applyNight(get().night, brightness);
    set({ brightness });
  },
  togglePlanning: () => {
    const planning = !get().planning;
    let planningNote = false;
    try {
      localStorage.setItem(PLANNING_KEY, planning ? localDay() : '');
      if (planning && !readFlag(PLANNING_NOTE_KEY)) {
        planningNote = true;
        localStorage.setItem(PLANNING_NOTE_KEY, '1');
      }
    } catch {
      // Storage unavailable: the mode still toggles for this session.
    }
    set({ planning, planningNote });
  },
  toggleLayer: (key) => set({ layers: { ...get().layers, [key]: !get().layers[key] } }),
  selectObject: (id) => set({ selectedObjectId: id, selectedObservationId: null }),
  selectObservation: (objectId, observationId) =>
    set({ selectedObjectId: objectId, selectedObservationId: observationId }),
  setForm: (form) => set({ form }),
  setReveal: (revealId) => set({ revealId }),
}));
