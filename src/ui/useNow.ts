import { useEffect, useState } from 'react';
import { sceneTimeMs, useClock } from '../state/clock';

/** Scene time, refreshed a few times per second for text readouts. */
export function useSceneTime(intervalMs = 250): Date {
  const clock = useClock();
  const [t, setT] = useState(() => sceneTimeMs());
  useEffect(() => {
    setT(sceneTimeMs());
    if (!clock.playing) return;
    const id = setInterval(() => setT(sceneTimeMs()), intervalMs);
    return () => clearInterval(id);
  }, [clock, intervalMs]);
  return new Date(t);
}
