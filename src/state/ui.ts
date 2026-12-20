import { create } from 'zustand';
import type { ObjectClass } from '../db/db';

export type View = 'globe' | 'objects' | 'skill' | 'satellites' | 'radio' | 'settings' | 'about';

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
  { key: 'myOrbits', label: 'My orbits' },
  { key: 'refOrbits', label: 'Reference orbits' },
  { key: 'archive', label: 'Archive' },
  { key: 'sites', label: 'Sites' },
  { key: 'qsoPins', label: 'QSO pins' },
  { key: 'qsoPaths', label: 'QSO paths' },
  { key: 'grids', label: 'Grids' },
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

/** The orbit solution form: closed, or new (optionally for a satellite). */
export type OrbitFormState = { mode: 'closed' } | { mode: 'new'; objectId?: string };

/** The contact form: closed, new (optionally via a satellite), or editing a contact. */
export type ContactFormState =
  { mode: 'closed' } | { mode: 'new'; satId?: string } | { mode: 'edit'; id: string };

/** The downlink form: closed, new (optionally for a satellite), or editing a downlink. */
export type DownlinkFormState =
  { mode: 'closed' } | { mode: 'new'; objectId?: string } | { mode: 'edit'; id: string };

/** Evolution view open for a satellite. The highlighted solution is the selected orbit (or the latest). */
export interface EvolutionState {
  objectId: string;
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
  orbitForm: OrbitFormState;
  /** Orbit solution whose result card (elements and comparison) is open. */
  orbitRevealId: string | null;
  selectedOrbitId: string | null;
  evolution: EvolutionState | null;
  contactForm: ContactFormState;
  downlinkForm: DownlinkFormState;
  selectedContactId: string | null;
  /** While picking a contact's location on the globe: the view to return to. */
  picking: { returnTo: View } | null;
  /** The last point clicked while picking (lat, lon), read by the contact form. */
  picked: { lat: number; lon: number } | null;
  setContactForm: (f: ContactFormState) => void;
  setDownlinkForm: (f: DownlinkFormState) => void;
  selectContact: (id: string | null) => void;
  startPicking: () => void;
  finishPicking: (p: { lat: number; lon: number } | null) => void;
  setOrbitForm: (f: OrbitFormState) => void;
  setOrbitReveal: (id: string | null) => void;
  /** Select an orbit solution (and its satellite). */
  selectOrbit: (objectId: string, orbitId: string | null) => void;
  setEvolution: (e: EvolutionState | null) => void;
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
    myOrbits: true,
    refOrbits: true,
    archive: false,
    sites: true,
    qsoPins: true,
    qsoPaths: false,
    grids: false,
  },
  orbitForm: { mode: 'closed' },
  orbitRevealId: null,
  selectedOrbitId: null,
  evolution: null,
  contactForm: { mode: 'closed' },
  downlinkForm: { mode: 'closed' },
  selectedContactId: null,
  picking: null,
  picked: null,
  setContactForm: (contactForm) => set({ contactForm, picked: null, picking: null }),
  setDownlinkForm: (downlinkForm) => set({ downlinkForm }),
  selectContact: (selectedContactId) =>
    set(selectedContactId ? { selectedContactId, selectedObjectId: null } : { selectedContactId }),
  startPicking: () => set({ picking: { returnTo: get().view }, picked: null, view: 'globe' }),
  finishPicking: (picked) => {
    const p = get().picking;
    if (!p) return;
    set({ picking: null, picked, view: p.returnTo });
  },
  setOrbitForm: (orbitForm) => set({ orbitForm }),
  setOrbitReveal: (orbitRevealId) => set({ orbitRevealId }),
  selectOrbit: (objectId, orbitId) =>
    set({
      selectedObjectId: objectId,
      selectedObservationId: null,
      selectedOrbitId: orbitId,
      selectedContactId: null,
    }),
  setEvolution: (evolution) => set({ evolution }),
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
  selectObject: (id) =>
    set((s) => ({
      selectedObjectId: id,
      selectedContactId: id ? null : s.selectedContactId,
      selectedObservationId: null,
      selectedOrbitId: id === s.selectedObjectId ? s.selectedOrbitId : null,
      evolution: id === s.selectedObjectId ? s.evolution : null,
    })),
  selectObservation: (objectId, observationId) =>
    set({ selectedObjectId: objectId, selectedObservationId: observationId, selectedContactId: null }),
  setForm: (form) => set({ form }),
  setReveal: (revealId) => set({ revealId }),
}));
