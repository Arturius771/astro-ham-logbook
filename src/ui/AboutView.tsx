import { useUi } from '../state/ui';
import { btn } from './styles';

const SOURCES: { name: string; what: string; by: string; licence: string; url: string }[] = [
  {
    name: 'HYG database v4.1',
    what: 'Stars to magnitude 6.5 (J2000, with proper motion)',
    by: 'David Nash (astronexus)',
    licence: 'CC BY-SA 4.0',
    url: 'https://github.com/astronexus/HYG-Database',
  },
  {
    name: 'OpenNGC',
    what: 'NGC/IC deep-sky objects with Messier cross-reference',
    by: 'Mattia Verga',
    licence: 'CC BY-SA 4.0',
    url: 'https://github.com/mattiaverga/OpenNGC',
  },
  {
    name: 'Astronomy Engine',
    what: 'Sun, Moon and planet positions; sidereal time; precession',
    by: 'Don Cross',
    licence: 'MIT',
    url: 'https://github.com/cosinekitty/astronomy',
  },
  {
    name: 'Natural Earth (via world-atlas)',
    what: 'Land outlines, 1:110m',
    by: 'Natural Earth; Mike Bostock',
    licence: 'Public domain (data), ISC (package)',
    url: 'https://www.naturalearthdata.com/',
  },
];

export function AboutView() {
  const setView = useUi((s) => s.setView);
  return (
    <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-4 text-sm">
      <div className="flex items-center gap-3">
        <h2 className="text-lg font-semibold">About</h2>
        <button className={btn} onClick={() => setView('settings')}>
          Back to Settings
        </button>
      </div>
      <p>Astro &amp; Ham Logbook. Reference data is bundled and works offline.</p>
      <section aria-label="Attributions" className="flex flex-col gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Data sources</h3>
        <table className="text-left">
          <thead className="text-xs text-muted">
            <tr>
              <th className="pr-4 font-normal">Source</th>
              <th className="pr-4 font-normal">Used for</th>
              <th className="pr-4 font-normal">By</th>
              <th className="pr-4 font-normal">Licence</th>
            </tr>
          </thead>
          <tbody>
            {SOURCES.map((s) => (
              <tr key={s.name} className="border-t border-border">
                <td className="py-1 pr-4">
                  <a className="underline" href={s.url} target="_blank" rel="noreferrer">
                    {s.name}
                  </a>
                </td>
                <td className="pr-4">{s.what}</td>
                <td className="pr-4">{s.by}</td>
                <td className="pr-4">{s.licence}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-muted">
          The bundled star and deep-sky files are adapted from HYG and OpenNGC (subset and reformatted) and
          are shared under{' '}
          <a
            className="underline"
            href="https://creativecommons.org/licenses/by-sa/4.0/"
            target="_blank"
            rel="noreferrer"
          >
            CC BY-SA 4.0
          </a>
          .
        </p>
      </section>
    </main>
  );
}
