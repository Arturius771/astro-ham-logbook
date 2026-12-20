import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { useCatalogue } from '../data/catalogue';
import { refLabel, searchCatalogue, type RefEntry } from '../lib/reference';
import { useUi } from '../state/ui';
import { classLabel } from './ObjectPanel';
import { parseNorad, RefResult } from './reference';
import { noradOf } from '../db/orbits';

/**
 * Header search: the user's objects, then reference entries by name and ID. In Logging mode the
 * reference hits show names and IDs only. Choosing an object opens its panel; choosing a reference
 * entry opens its linked object, or starts a new observation of it.
 */
export function HeaderSearch() {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const { view, setView, selectObject, setForm } = useUi();
  const objects = useLiveQuery(() => db.objects.orderBy('name').toArray(), []);
  const cat = useCatalogue();
  const term = q.trim().toLowerCase();
  const norad = parseNorad(q);
  const hits = term
    ? (objects ?? [])
        .filter((o) => o.name.toLowerCase().includes(term) || (norad !== null && noradOf(o.refKey) === norad))
        .slice(0, 6)
    : [];
  const refHits = term && cat ? searchCatalogue(cat, q, { limit: 6 }) : [];

  const done = () => {
    setQ('');
    setOpen(false);
  };
  const choose = (id: string) => {
    selectObject(id);
    if (view !== 'globe' && view !== 'objects') setView('objects');
    done();
  };
  const chooseRef = (e: RefEntry) => {
    const existing =
      objects?.find((o) => o.refKey === e.key) ??
      objects?.find((o) => o.name.toLowerCase() === e.name.toLowerCase());
    if (existing) return choose(existing.id);
    setForm({
      mode: 'new',
      prefill: {
        name: e.name,
        cls: e.kind === 'body' ? 'moving' : 'fixed',
        ref: { key: e.key, label: refLabel(e) },
      },
    });
    done();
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
          if (e.key === 'Enter') {
            if (hits[0]) choose(hits[0].id);
            else if (refHits[0]) chooseRef(refHits[0]);
          }
          if (e.key === 'Escape') setOpen(false);
        }}
      />
      {open && term && (
        <ul
          role="listbox"
          aria-label="Search results"
          className="absolute top-full left-0 z-30 mt-1 w-72 rounded border border-border bg-panel py-1 text-sm"
        >
          {hits.length === 0 && refHits.length === 0 && <li className="px-2 text-muted">No match</li>}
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
          {refHits.length > 0 && (
            <li className="px-2 pt-1 text-xs text-muted" role="presentation">
              Reference
            </li>
          )}
          {refHits.map((e) => (
            <li key={e.key} role="option" aria-selected={false}>
              <button
                className="w-full px-2 py-0.5 text-left hover:bg-accent/15"
                onMouseDown={(ev) => ev.preventDefault()}
                onClick={() => chooseRef(e)}
              >
                <RefResult entry={e} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
