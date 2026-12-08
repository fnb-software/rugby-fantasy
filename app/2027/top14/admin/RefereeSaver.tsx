'use client';
import { useState } from 'react';
import { HIGH_SCORING_REFEREES } from '../referees';

// Keeps each match's referee in the app
const RefereeSaver = ({ currentRound }: { currentRound: number }) => {
  const [saving, setSaving] = useState<number>();
  const [status, setStatus] = useState<{ text: string; error?: boolean }>();
  // the current round's, by home club
  const [referees, setReferees] = useState<Record<string, string>>();

  const save = async () => {
    setStatus(undefined);
    setReferees(undefined);
    let read = 0;
    const missing: string[] = [];
    try {
      // one call a round, so that no call runs long
      for (let round = 1; round <= currentRound; round++) {
        setSaving(round);
        const res = await fetch('/api/admin/referees', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ round }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        read += body.read;
        missing.push(...body.missing.map((club: string) => `R${round} ${club}`));
        if (round === currentRound) setReferees(body.referees);
      }
      setStatus({
        text:
          `Read ${read} matches` +
          (missing.length ? `. No referee for ${missing.join(', ')}` : ''),
        error: missing.length > 0,
      });
    } catch (e) {
      setStatus({
        text: e instanceof Error ? e.message : 'save_failed',
        error: true,
      });
    }
    setSaving(undefined);
  };

  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <label className="font-semibold">Referees:</label>
        <button
          onClick={save}
          disabled={saving !== undefined}
          className="rounded px-3 py-1 bg-emerald-500 text-white disabled:opacity-50"
        >
          {saving === undefined
            ? 'Save referees'
            : `Round ${saving}/${currentRound}…`}
        </button>
        <span className="text-sm text-gray-600">
          Fills in past rounds and reads the last two again.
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
      {referees && (
        <ul className="text-sm text-gray-600">
          {Object.entries(referees).map(([home, name]) => (
            <li
              key={home}
              className={
                HIGH_SCORING_REFEREES.includes(name) ? 'font-bold' : undefined
              }
            >
              Round {currentRound}, {home}: {name}
              {HIGH_SCORING_REFEREES.includes(name) && ' (high-scoring)'}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default RefereeSaver;
