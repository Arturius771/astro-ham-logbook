import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { buildBackup, mergeById, readBackup, type BackupRecords } from '../src/lib/backup';

const t = '2026-01-01T00:00:00.000Z';

function records(): BackupRecords {
  return {
    sites: [
      {
        id: 's1',
        name: 'Home',
        lat: 53.35,
        lon: -6.29,
        elevation: 50,
        isDefault: true,
        createdAt: t,
        updatedAt: t,
      },
    ],
    objects: [
      {
        id: 'o1',
        name: 'Test object',
        cls: 'fixed',
        refKey: 'star:HIP 91262',
        notes: 'n',
        status: { state: 'unknown', date: '', note: '' },
        createdAt: t,
        updatedAt: t,
      },
    ],
    observations: [
      {
        id: 'x1',
        objectId: 'o1',
        time: t,
        siteId: 's1',
        raText: '00:42:44',
        decText: '-00:30:00',
        equinox: 'J2000',
        ra: 10.68,
        dec: -0.5,
        uncertainty: 5,
        method: 'other',
        methodOther: 'test',
        instrument: '',
        conditions: { seeing: 3, transparency: null, bortle: 4, notes: '' },
        notes: 'multi\nline',
        includeInEstimate: true,
        loggedInPlanningMode: false,
        revealedAt: t,
        editedAfterReveal: false,
        createdAt: t,
        updatedAt: t,
      },
    ],
    photos: [
      {
        id: 'p1',
        observationId: 'x1',
        objectId: 'o1',
        fileName: 'a.png',
        type: 'image/png',
        blob: new Blob([new Uint8Array([1, 2, 3, 250])], { type: 'image/png' }),
        thumb: new Blob([new Uint8Array([9, 8])], { type: 'image/jpeg' }),
        caption: 'cap',
        createdAt: t,
        updatedAt: t,
      },
    ],
    orbits: [
      {
        id: 'r1',
        objectId: 'o1',
        epoch: '2026-01-01T00:00:00.123Z',
        frame: 'TEME',
        input: [6800, 0, 0, 0, 7.6, 0],
        r: [6800.1, 0.2, 0.3],
        v: [0, 7.6, 0.001],
        method: 'other',
        methodOther: 'mine',
        observationIds: ['x1'],
        notes: '',
        loggedInPlanningMode: false,
        createdAt: t,
        updatedAt: t,
      },
    ],
    tles: [
      {
        id: 't1',
        objectId: 'o1',
        name: 'ISS (ZARYA)',
        line1: '1 25544U 98067A   22033.68901067  .00005617  00000+0  10727-3 0  9995',
        line2: '2 25544  51.6448 282.6581 0006768  90.7194   6.0908 15.49740543324328',
        norad: 25544,
        epoch: '2022-02-02T16:32:10.521Z',
        createdAt: t,
        updatedAt: t,
      },
    ],
  };
}

describe('backup', () => {
  it('round-trips all records and photo bytes', async () => {
    const src = records();
    const zipBytes = await buildBackup(src, 2, t);
    const zip = await JSZip.loadAsync(zipBytes);
    expect(zip.file('data.json')).not.toBeNull();
    expect(zip.folder('photos')!.file('p1.png')).not.toBeNull();
    expect(Object.keys(zip.files)).toContain('files/');

    const back = await readBackup(zipBytes, 2);
    expect(back.schemaVersion).toBe(2);
    expect(back.records.sites).toEqual(src.sites);
    expect(back.records.objects).toEqual(src.objects);
    expect(back.records.observations).toEqual(src.observations);
    expect(back.records.orbits).toEqual(src.orbits);
    expect(back.records.tles).toEqual(src.tles);
    const p = back.records.photos[0];
    const { blob, thumb, ...rest } = p;
    const { blob: b0, thumb: t0, ...rest0 } = src.photos[0];
    expect(rest).toEqual(rest0);
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(new Uint8Array(await b0.arrayBuffer()));
    expect(new Uint8Array(await thumb.arrayBuffer())).toEqual(new Uint8Array(await t0.arrayBuffer()));
    expect(blob.type).toBe('image/png');
  });

  it('rejects non-backups and newer schemas', async () => {
    await expect(readBackup(new Uint8Array([1, 2, 3]), 2)).rejects.toThrow('Not a zip file.');
    const zipBytes = await buildBackup(records(), 3, t);
    await expect(readBackup(zipBytes, 2)).rejects.toThrow(/newer version/);
  });

  it('fills fields added in schema 3 when reading a schema 2 backup', async () => {
    const src = records();
    const { refKey: _r, ...oldObj } = src.objects[0];
    const { revealedAt: _a, editedAfterReveal: _e, ...oldObs } = src.observations[0];
    void _r;
    void _a;
    void _e;
    const old = { ...src, objects: [oldObj], observations: [oldObs] } as unknown as BackupRecords;
    const back = await readBackup(await buildBackup(old, 2, t), 3);
    expect(back.records.objects[0].refKey).toBeNull();
    expect(back.records.observations[0].revealedAt).toBeNull();
    expect(back.records.observations[0].editedAfterReveal).toBe(false);
  });

  it('fills fields and tables added in schema 4 when reading a schema 3 backup', async () => {
    const src = records();
    const { status: _s, ...oldObj } = src.objects[0];
    void _s;
    const { orbits: _o, tles: _t, ...rest } = src;
    void _o;
    void _t;
    const old = { ...rest, objects: [oldObj] } as unknown as BackupRecords;
    const zip = await JSZip.loadAsync(await buildBackup({ ...old, orbits: [], tles: [] }, 3, t));
    const data = JSON.parse(await zip.file('data.json')!.async('string'));
    delete data.orbits;
    delete data.tles;
    zip.file('data.json', JSON.stringify(data));
    const back = await readBackup(await zip.generateAsync({ type: 'uint8array' }), 4);
    expect(back.records.objects[0].status).toEqual({ state: 'unknown', date: '', note: '' });
    expect(back.records.orbits).toEqual([]);
    expect(back.records.tles).toEqual([]);
  });

  it('merges by id, newest updatedAt wins', () => {
    const a = { id: 'a', updatedAt: '2026-01-02', v: 'old' };
    const b = { id: 'b', updatedAt: '2026-01-02', v: 'keep' };
    const incoming = [
      { id: 'a', updatedAt: '2026-01-03', v: 'new' },
      { id: 'b', updatedAt: '2026-01-01', v: 'older' },
      { id: 'c', updatedAt: '2026-01-01', v: 'added' },
    ];
    expect(mergeById([a, b], incoming).map((r) => r.v)).toEqual(['new', 'added']);
  });
});
