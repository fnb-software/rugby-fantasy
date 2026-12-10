'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// Paste box for a bookmaker's try scorer list, one match at a time
const TryScorerOddsEditor = ({
  currentRound,
  matches,
}: {
  currentRound: number;
  matches: { label: string; saved?: number }[];
}) => {
  const router = useRouter();
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ text: string; error?: boolean }>();

  const save = async () => {
    setSaving(true);
    setStatus(undefined);
    try {
      const res = await fetch('/api/admin/try-odds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setStatus({
        text:
          `${body.match}: saved ${body.saved} players` +
          (body.unknown.length
            ? `. Not in the stats: ${body.unknown.join(', ')}`
            : ''),
      });
      setText('');
      router.refresh();
    } catch (e) {
      setStatus({
        text: e instanceof Error ? e.message : 'save_failed',
        error: true,
      });
    }
    setSaving(false);
  };

  return (
    <div className="flex flex-col gap-1">
      <label className="font-semibold">
        Try scorer odds, round {currentRound}:
      </label>
      <span className="text-sm text-gray-600">
        Paste one match&apos;s anytime try scorer list, before it starts. Saved
        for later comparison only: no score uses it.
      </span>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={4}
        className="border rounded p-2 text-sm max-w-xl"
      />
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={save}
          disabled={saving || !text.trim()}
          className="rounded px-3 py-1 bg-emerald-500 text-white disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save try odds'}
        </button>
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
      <ul className="text-sm text-gray-600">
        {matches.map((m) => (
          <li key={m.label}>
            {m.label}: {m.saved ? `${m.saved} players` : 'none'}
          </li>
        ))}
      </ul>
    </div>
  );
};

export default TryScorerOddsEditor;
