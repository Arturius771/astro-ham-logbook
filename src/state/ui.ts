import { create } from 'zustand';

export type View = 'globe' | 'objects' | 'settings';

export const LAYERS = [
  { key: 'raDecGrid', label: 'RA/Dec grid' },
  { key: 'equator', label: 'Celestial equator' },
  { key: 'ecliptic', label: 'Ecliptic' },
  { key: 'graticule', label: 'Earth graticule' },
  { key: 'terminator', label: 'Day/night terminator' },
  { key: 'observations', label: 'My observations' },
  { key: 'estimates', label: 'Estimates' },
  { key: 'tracks', label: 'Tracks' },
  { key: 'sites', label: 'Sites' },
] as const;

export type LayerKey = (typeof LAYERS)[number]['key'];

const NIGHT_KEY = 'ahl:night';
const BRIGHTNESS_KEY = 'ahl:brightness';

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
  { mode: 'closed' } | { mode: 'new'; objectId?: string } | { mode: 'edit'; id: string };

interface UiState {
  view: View;
  selectedObjectId: string | null;
  selectedObservationId: string | null;
  form: FormState;
  night: boolean;
  brightness: number;
  planning: boolean;
  layers: Record<LayerKey, boolean>;
  setView: (view: View) => void;
  toggleNight: () => void;
  setBrightness: (b: number) => void;
  togglePlanning: () => void;
  toggleLayer: (key: LayerKey) => void;
  selectObject: (id: string | null) => void;
  selectObservation: (objectId: string, observationId: string | null) => void;
  setForm: (form: FormState) => void;
}

export const useUi = create<UiState>((set, get) => ({
  view: 'globe',
  selectedObjectId: null,
  selectedObservationId: null,
  form: { mode: 'closed' },
  night: readNight(),
  brightness: readBrightness(),
  planning: false,
  layers: {
    raDecGrid: true,
    equator: true,
    ecliptic: true,
    graticule: true,
    terminator: true,
    observations: true,
    estimates: true,
    tracks: true,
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
  togglePlanning: () => set({ planning: !get().planning }),
  toggleLayer: (key) => set({ layers: { ...get().layers, [key]: !get().layers[key] } }),
  selectObject: (id) => set({ selectedObjectId: id, selectedObservationId: null }),
  selectObservation: (objectId, observationId) =>
    set({ selectedObjectId: objectId, selectedObservationId: observationId }),
  setForm: (form) => set({ form }),
}));
