import { Fragment } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { linkObject } from '../db/observations';
import { useCatalogue } from '../data/catalogue';
import { formatSeparation } from '../lib/angles';
import { nearbyEntries, refLabel } from '../lib/reference';
import { compare, formatOffset, median, refForObservation, skillPoints } from '../lib/reveal';
import { useUi } from '../state/ui';
import { methodLabel } from './ObjectPanel';
import { linkedRef, useSiteMap } from './reference';
import { btn } from './styles';

/**
 * Shown after saving an observation: the Reveal card when the object is linked, or up to three
 * nearby reference entries as one-click links after the first save of an unlinked Fixed object.
 */
export function RevealCard() {
  const id = useUi((s) => s.revealId);
  const setReveal = useUi((s) => s.setReveal);
  const cat = useCatalogue();
  const sites = useSiteMap();
  const obs = useLiveQuery(() => (id ? db.observations.get(id) : undefined), [id]);
  const obj = useLiveQuery(() => (obs ? db.objects.get(obs.objectId) : undefined), [obs?.objectId]);
  const objectCount = useLiveQuery(
    () => (obs ? db.observations.where('objectId').equals(obs.objectId).count() : 0),
    [obs?.objectId],
  );
  const allObjects = useLiveQuery(() => db.objects.toArray(), []);
  const allObs = useLiveQuery(() => db.observations.toArray(), []);

  if (!id || !obs || !obj || !cat || !sites || !allObjects || !allObs) return null;
  const close = () => setReveal(null);
  const ref = linkedRef(cat, obj);
  const shell = (label: string, body: React.ReactNode) => (
    <div
      role="dialog"
      aria-label={label}
      className="fixed right-4 bottom-4 z-30 w-[24rem] rounded border border-border bg-panel p-3 text-sm"
    >
      {body}
    </div>
  );

  if (!ref) {
    if (obj.cls !== 'fixed' || obj.refKey || objectCount !== 1) return null;
    const near = nearbyEntries(cat, obs.ra, obs.dec, new Date(obs.time));
    if (near.length === 0) return null;
    return shell(
      'Link suggestions',
      <div className="flex flex-col gap-2">
        <p>Link {obj.name} to a reference?</p>
        <ul className="flex flex-col gap-1">
          {near.map((e) => (
            <li key={e.key}>
              <button className={`${btn} w-full text-left`} onClick={() => void linkObject(obj.id, e.key)}>
                {refLabel(e)}
              </button>
            </li>
          ))}
        </ul>
        <button className={btn} onClick={close}>
          Not now
        </button>
      </div>,
    );
  }

  const c = compare(obs, refForObservation(ref, obs, sites));
  const same = skillPoints(allObjects, allObs, cat, sites).filter((p) => p.method === obs.method);
  const med = median(same.map((p) => p.error));
  const rows: [string, string][] = [
    ['Separation', formatSeparation(c.sep)],
    ['ΔRA·cos δ', formatOffset(c.dRaCosDec)],
    ['ΔDec', formatOffset(c.dDec)],
    ['Within stated uncertainty', `${c.within ? 'Yes' : 'No'} (${obs.uncertainty}′)`],
    [`Median error, ${methodLabel(obs)}`, med === null ? '—' : `${formatSeparation(med)} (${same.length})`],
  ];
  return shell(
    'Reveal',
    <div className="flex flex-col gap-2">
      <h2 className="font-semibold">
        {obj.name} vs {refLabel(ref)}
      </h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
        {rows.map(([k, v]) => (
          <Fragment key={k}>
            <dt className="text-muted">{k}</dt>
            <dd className="font-mono" data-testid={`reveal-${k.split(/[ ,]/)[0].toLowerCase()}`}>
              {v}
            </dd>
          </Fragment>
        ))}
      </dl>
      {(obs.loggedInPlanningMode || obs.editedAfterReveal) && (
        <p className="text-muted">
          Not counted in skill stats ({obs.loggedInPlanningMode ? 'Planning mode' : 'edited after reveal'}).
        </p>
      )}
      <button className={btn} onClick={close}>
        Close
      </button>
    </div>,
  );
}
