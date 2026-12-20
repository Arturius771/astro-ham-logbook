import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { backupOverdue, exportBackup, importBackup, lastExport, type ImportMode } from '../db/backup';
import { formatLocal, formatUtc } from '../lib/format';
import { btn, input } from './styles';

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

/** Storage used vs the browser quota; warns above 80%. */
export function StorageUsage() {
  const photoCount = useLiveQuery(() => db.photos.count(), []);
  const [est, setEst] = useState<{ usage: number; quota: number } | null>(null);
  useEffect(() => {
    void navigator.storage?.estimate?.().then((e) => setEst({ usage: e.usage ?? 0, quota: e.quota ?? 0 }));
  }, [photoCount]);
  if (!est) return <p className="text-sm text-muted">Storage estimate not available.</p>;
  const share = est.quota > 0 ? est.usage / est.quota : 0;
  return (
    <div className="text-sm" data-testid="storage">
      <p>
        {formatBytes(est.usage)} used of {formatBytes(est.quota)} ({(share * 100).toFixed(1)}%)
      </p>
      {share > 0.8 && (
        <p role="alert" className="text-danger">
          Storage is above 80% of the browser quota. Export a backup and remove old photos.
        </p>
      )}
    </div>
  );
}

export function BackupSettings() {
  const count = useLiveQuery(() => db.observations.count(), []);
  const [last, setLast] = useState(lastExport);
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<ImportMode>('merge');
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const doExport = async () => {
    setBusy(true);
    setError(null);
    try {
      await exportBackup();
      setLast(lastExport());
      setStatus('Backup exported.');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const doImport = async () => {
    if (!file) return;
    if (mode === 'replace' && !confirmReplace) {
      setConfirmReplace(true);
      return;
    }
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      const n = await importBackup(file, mode);
      setStatus(`Imported ${n} ${n === 1 ? 'record' : 'records'} (${mode}).`);
      setFile(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      setConfirmReplace(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <button className={btn} onClick={() => void doExport()} disabled={busy}>
          Export backup
        </button>
        <span className="text-muted" data-testid="last-export">
          {last ? (
            <>
              Last export: <span title={formatLocal(new Date(last))}>{formatUtc(new Date(last))}</span>
            </>
          ) : (
            'Never exported.'
          )}
        </span>
        {backupOverdue((count ?? 0) > 0, last) && (
          <span className="text-danger">
            {last ? 'Last backup is more than 30 days old.' : 'No backup yet.'}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2">
          <span className={btn}>Choose backup…</span>
          <input
            type="file"
            accept=".zip,application/zip"
            aria-label="Backup file"
            className="sr-only"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setConfirmReplace(false);
              setStatus(null);
              e.target.value = '';
            }}
          />
        </label>
        <span className="text-muted">{file ? file.name : 'No file chosen.'}</span>
        <select
          className={input}
          aria-label="Import mode"
          value={mode}
          onChange={(e) => {
            setMode(e.target.value as ImportMode);
            setConfirmReplace(false);
          }}
        >
          <option value="merge">Merge (newest wins)</option>
          <option value="replace">Replace all data</option>
        </select>
        <button className={btn} onClick={() => void doImport()} disabled={!file || busy}>
          {confirmReplace ? 'Confirm replace' : 'Import backup'}
        </button>
        {confirmReplace && <span className="text-danger">This deletes all data in this browser first.</span>}
      </div>
      {status && <p role="status">{status}</p>}
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
