import { useUi, type View } from '../state/ui';
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { backupOverdue, lastExport } from '../db/backup';
import { SceneClock } from './SceneClock';
import { HeaderSearch } from './HeaderSearch';

const NAV: { label: string; view?: View }[] = [
  { label: 'Globe', view: 'globe' },
  { label: 'Objects', view: 'objects' },
  { label: 'Skill', view: 'skill' },
  { label: 'Satellites', view: 'satellites' },
  { label: 'Radio', view: 'radio' },
  { label: 'Settings', view: 'settings' },
];

const toggle =
  'flex items-center gap-1 rounded border px-2 py-0.5 text-sm aria-pressed:border-accent aria-pressed:text-accent border-border';

function EyeIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden
    >
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

/** Shown when there is data and the last backup export is more than 30 days old (or never). */
function BackupReminder() {
  const setView = useUi((s) => s.setView);
  const count = useLiveQuery(async () => (await db.observations.count()) + (await db.contacts.count()), []);
  const [last, setLast] = useState(lastExport);
  useEffect(() => {
    const on = () => setLast(lastExport());
    window.addEventListener('ahl:exported', on);
    return () => window.removeEventListener('ahl:exported', on);
  }, []);
  if (!backupOverdue((count ?? 0) > 0, last)) return null;
  return (
    <button className="text-sm text-danger underline" onClick={() => setView('settings')}>
      {last ? 'Last backup over 30 days ago' : 'No backup yet'}
    </button>
  );
}

export function Header() {
  const { view, setView, night, toggleNight, brightness, setBrightness, planning, togglePlanning } = useUi();

  const fullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen();
  };

  return (
    <header className="flex flex-col gap-2 border-b border-border bg-panel px-3 py-2">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-base font-semibold">Astro &amp; Ham Logbook</h1>
        <nav className="flex gap-1" aria-label="Main">
          {NAV.map((n) => (
            <button
              key={n.label}
              className="rounded px-2 py-0.5 text-sm aria-[current=page]:bg-accent aria-[current=page]:text-accent-text disabled:text-muted disabled:opacity-60"
              aria-current={n.view && n.view === view ? 'page' : undefined}
              disabled={!n.view}
              onClick={() => n.view && setView(n.view)}
            >
              {n.label}
            </button>
          ))}
        </nav>
        <HeaderSearch />
        <BackupReminder />
        <div className="ml-auto flex items-center gap-2">
          <button
            className={toggle}
            aria-pressed={planning}
            onClick={togglePlanning}
            title="Planning mode (P)"
          >
            <EyeIcon />
            Planning
          </button>
          <button className={toggle} aria-pressed={night} onClick={toggleNight} title="Night mode (R)">
            Night
          </button>
          {night && (
            <label className="flex items-center gap-1 text-sm text-muted">
              Brightness
              <input
                type="range"
                min={0.2}
                max={1}
                step={0.05}
                value={brightness}
                aria-label="Brightness"
                onChange={(e) => setBrightness(Number(e.target.value))}
              />
            </label>
          )}
          <button className={toggle} onClick={fullscreen} title="Fullscreen">
            Fullscreen
          </button>
        </div>
      </div>
      <SceneClock />
    </header>
  );
}

/** Slim band under the header while Planning mode is on; the first time, with a one-line note. */
export function PlanningBand() {
  const planning = useUi((s) => s.planning);
  const note = useUi((s) => s.planningNote);
  if (!planning) return null;
  return (
    <div
      role="status"
      className="flex flex-wrap gap-x-4 border-b border-accent bg-accent/10 px-3 py-0.5 text-sm text-accent"
    >
      <span>Planning mode — reference data visible</span>
      {note && (
        <span className="text-muted" data-testid="planning-note">
          It shows the answers. Entries saved while it’s on don’t count toward skill stats.
        </span>
      )}
    </div>
  );
}
