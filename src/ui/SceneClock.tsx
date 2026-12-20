import { SPEEDS, useClock, type Speed } from '../state/clock';
import { formatLocal, formatUtc } from '../lib/format';
import { useSceneTime } from './useNow';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { useUi } from '../state/ui';

/** "YYYY-MM-DDTHH:MM:SS" in UTC, the value format of a datetime-local input. */
function toInputValue(d: Date): string {
  return d.toISOString().slice(0, 19);
}

const btn = 'rounded border border-border px-2 py-0.5 text-sm hover:border-accent disabled:opacity-40';

export function SceneClock() {
  const { playing, speed, setTime, now, setPlaying, setSpeed } = useClock();
  const time = useSceneTime();
  const selectObservation = useUi((s) => s.selectObservation);
  const selectedId = useUi((s) => s.selectedObservationId);
  const observations = useLiveQuery(() => db.observations.orderBy('time').toArray(), []);
  // Step from the selected observation; with none selected, from the scene time.
  const selected = observations?.find((o) => o.id === selectedId);
  const t = selected ? Date.parse(selected.time) : time.getTime();
  const prev = observations && [...observations].reverse().find((o) => Date.parse(o.time) < t);
  const next = observations?.find((o) => Date.parse(o.time) > t);
  const jump = (o: { id: string; objectId: string; time: string } | undefined) => {
    if (!o) return;
    setPlaying(false);
    setTime(Date.parse(o.time));
    selectObservation(o.objectId, o.id);
  };

  return (
    <div className="flex flex-wrap items-center gap-2" aria-label="Scene clock">
      <span className="font-mono text-sm" title={formatLocal(time)} data-testid="scene-time">
        {formatUtc(time)}
      </span>
      <button className={btn} onClick={now}>
        Now
      </button>
      <label className="flex items-center gap-1 text-sm text-muted">
        UTC
        <input
          type="datetime-local"
          step={1}
          aria-label="Scene time (UTC)"
          className="rounded border border-border bg-input px-1 font-mono text-sm text-text"
          value={toInputValue(time)}
          onFocus={() => setPlaying(false)}
          onChange={(e) => {
            const ms = Date.parse(`${e.target.value}Z`);
            if (Number.isFinite(ms)) setTime(ms);
          }}
        />
      </label>
      <button className={btn} onClick={() => setPlaying(!playing)} aria-pressed={playing}>
        {playing ? 'Pause' : 'Play'}
      </button>
      <select
        aria-label="Speed"
        className="rounded border border-border bg-input px-1 text-sm text-text"
        value={speed}
        onChange={(e) => setSpeed(Number(e.target.value) as Speed)}
      >
        {SPEEDS.map((s) => (
          <option key={s} value={s}>
            {s}×
          </option>
        ))}
      </select>
      <button
        className={btn}
        disabled={!prev}
        onClick={() => jump(prev)}
        title="Previous observation"
        aria-label="Previous observation"
      >
        ◀ Obs
      </button>
      <button
        className={btn}
        disabled={!next}
        onClick={() => jump(next)}
        title="Next observation"
        aria-label="Next observation"
      >
        Obs ▶
      </button>
    </div>
  );
}
