'use client';
import { useState } from 'react';

// Brings in who played in Europe and for their country
const OutsideImporter = ({ importedAt }: { importedAt?: string }) => {
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState<{ text: string; error?: boolean }>();

  const run = async () => {
    setRunning(true);
    setStatus(undefined);
    try {
      const res = await fetch('/api/admin/outside', { method: 'POST' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setStatus({
        text:
          `Read ${body.read} new European matches (${body.europe} saved), ` +
          `${body.tests} international appearances` +
          (body.left
            ? `. ${body.left} matches left: press again in a minute`
            : '') +
          (body.failed.length ? `. Failed: ${body.failed.join(', ')}` : ''),
        error: body.failed.length > 0,
      });
    } catch (e) {
      setStatus({
        text: e instanceof Error ? e.message : 'import_failed',
        error: true,
      });
    }
    setRunning(false);
  };

  // the rest idea reads these minutes: an old import hides recent matches
  const stale =
    !importedAt || Date.now() - Date.parse(importedAt) > 7 * 24 * 3600 * 1000;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="font-semibold">Europe and tests:</label>
      <button
        onClick={run}
        disabled={running}
        className="rounded px-3 py-1 bg-emerald-500 text-white disabled:opacity-50"
      >
        {running ? 'Reading…' : 'Import matches'}
      </button>
      <span className="text-sm text-gray-600">
        Run after European or international matches.
      </span>
      <span
        className={`text-sm ${stale ? 'font-semibold text-amber-700' : 'text-gray-600'}`}
      >
        {importedAt
          ? `Last import: ${importedAt.slice(0, 10)}${
              stale ? ' — a player back from Europe or a test may look rested' : ''
            }`
          : 'Never imported — players back from Europe or a test may look rested'}
      </span>
      {status && (
        <span
          className={`text-sm ${
            status.error ? 'text-red-700' : 'text-emerald-700'
          }`}
        >
          {status.text}
        </span>
      )}
    </div>
  );
};

export default OutsideImporter;
