import { useEffect, useState } from 'react';
import { buildCatalogue, type Catalogue, type DsoJson, type StarsJson } from '../lib/reference';

let loading: Promise<Catalogue> | null = null;
let loaded: Catalogue | null = null;

async function fetchJson<T>(name: string): Promise<T> {
  const res = await fetch(`${import.meta.env.BASE_URL}data/${name}`);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** Load the bundled reference catalogue once (it is precached for offline use). */
export function loadCatalogue(): Promise<Catalogue> {
  loading ??= Promise.all([fetchJson<StarsJson>('stars.json'), fetchJson<DsoJson>('dso.json')]).then(
    ([s, d]) => (loaded = buildCatalogue(s, d)),
  );
  return loading;
}

/** The reference catalogue, or null while it loads. */
export function useCatalogue(): Catalogue | null {
  const [cat, setCat] = useState<Catalogue | null>(loaded);
  useEffect(() => {
    if (cat) return;
    let live = true;
    void loadCatalogue().then((c) => live && setCat(c));
    return () => {
      live = false;
    };
  }, [cat]);
  return cat;
}
