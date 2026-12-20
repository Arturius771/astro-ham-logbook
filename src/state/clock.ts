import { create } from 'zustand';

export const SPEEDS = [1, 60, 600, 3600] as const;
export type Speed = (typeof SPEEDS)[number];

interface ClockState {
  /** Scene time (ms since epoch) at `anchorReal`. */
  anchorScene: number;
  /** performance.now() when the anchor was taken. */
  anchorReal: number;
  playing: boolean;
  speed: Speed;
  setTime: (ms: number) => void;
  now: () => void;
  setPlaying: (playing: boolean) => void;
  setSpeed: (speed: Speed) => void;
}

function current(
  s: Pick<ClockState, 'anchorScene' | 'anchorReal' | 'playing' | 'speed'>,
  real: number,
): number {
  return s.playing ? s.anchorScene + (real - s.anchorReal) * s.speed : s.anchorScene;
}

export const useClock = create<ClockState>((set, get) => ({
  anchorScene: Date.now(),
  anchorReal: performance.now(),
  playing: true,
  speed: 1,
  setTime: (ms) => set({ anchorScene: ms, anchorReal: performance.now() }),
  now: () => set({ anchorScene: Date.now(), anchorReal: performance.now() }),
  setPlaying: (playing) => {
    const real = performance.now();
    set({ anchorScene: current(get(), real), anchorReal: real, playing });
  },
  setSpeed: (speed) => {
    const real = performance.now();
    set({ anchorScene: current(get(), real), anchorReal: real, speed });
  },
}));

/** Current scene time in ms. Cheap; call it every frame. */
export function sceneTimeMs(): number {
  return current(useClock.getState(), performance.now());
}
