import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { useUi } from '../state/ui';
import { classLabel } from './ObjectPanel';

/** Header search: object names only. Choosing one opens its panel. */
export function HeaderSearch() {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const { view, setView, selectObject } = useUi();
  const objects = useLiveQuery(() => db.objects.orderBy('name').toArray(), []);
  const term = q.trim().toLowerCase();
  const hits = term ? (objects ?? []).filter((o) => o.name.toLowerCase().includes(term)).slice(0, 8) : [];

  const choose = (id: string) => {
    selectObject(id);
    if (view === 'settings') setView('objects');
    setQ('');
    setOpen(false);
  };

  return (
    <div className="relative">
      <input
        type="search"
        placeholder="Search"
        aria-label="Search"
        className="w-40 rounded border border-border bg-input px-2 py-0.5 text-sm text-text placeholder:text-muted"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && hits[0]) choose(hits[0].id);
          if (e.key === 'Escape') setOpen(false);
        }}
      />
      {open && term && (
        <ul
          role="listbox"
          aria-label="Search results"
          className="absolute top-full left-0 z-30 mt-1 w-64 rounded border border-border bg-panel py-1 text-sm"
        >
          {hits.length === 0 && <li className="px-2 text-muted">No match</li>}
          {hits.map((o) => (
            <li key={o.id} role="option" aria-selected={false}>
              <button
                className="flex w-full justify-between px-2 py-0.5 text-left hover:bg-accent/15"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(o.id)}
              >
                <span>{o.name}</span>
                <span className="text-muted">{classLabel(o.cls)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
