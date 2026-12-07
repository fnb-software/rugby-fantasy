'use client';
import { useState } from 'react';

// Keeps the weather of past rounds in the app
const WeatherSaver = ({ currentRound }: { currentRound: number }) => {
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ text: string; error?: boolean }>();

  const save = async () => {
    setSaving(true);
    setStatus(undefined);
    try {
      const res = await fetch('/api/admin/weather', { method: 'POST' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setStatus({
        text:
          `Saved ${body.saved} matches` +
          (body.missing.length
            ? `. No weather for ${body.missing.join(', ')}`
            : ''),
        error: body.missing.length > 0,
      });
    } catch (e) {
      setStatus({
        text: e instanceof Error ? e.message : 'save_failed',
        error: true,
      });
    }
    setSaving(false);
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="font-semibold">Weather:</label>
      <button
        onClick={save}
        disabled={saving}
        className="rounded px-3 py-1 bg-emerald-500 text-white disabled:opacity-50"
      >
        {saving ? 'Saving…' : 'Save weather'}
      </button>
      <span className="text-sm text-gray-600">
        Fills in past rounds and saves round {currentRound} again.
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

export default WeatherSaver;
