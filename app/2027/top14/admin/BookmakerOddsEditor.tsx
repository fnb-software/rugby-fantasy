'use client';
import { useState } from 'react';
import { formatMargin, type RoundOdds } from '../bookmakerOdds';

const BookmakerOddsEditor = ({
  currentRound,
  initial,
}: {
  currentRound: number;
  initial: RoundOdds;
}) => {
  const [round, setRound] = useState(currentRound);
  const [result, setResult] = useState<{
    round: number;
    odds: RoundOdds;
    missing: string[];
  }>({ round: currentRound, odds: initial, missing: [] });
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onFetch = async () => {
    setFetching(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/odds', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ round }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setResult({ round, ...body });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'fetch_failed');
    } finally {
      setFetching(false);
    }
  };

  const fixtures = Object.entries(result.odds);
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-semibold">Bookmaker margins</h2>
      <div className="flex items-center gap-2">
        <label>
          Round{' '}
          <input
            type="number"
            min={1}
            max={26}
            value={round}
            onChange={(e) => setRound(Number(e.target.value))}
            className="border rounded px-2 py-1 w-20"
          />
        </label>
        <button
          onClick={onFetch}
          disabled={fetching}
          className="rounded px-3 py-1 bg-emerald-500 text-white disabled:opacity-50"
        >
          {fetching ? 'Fetching…' : 'Fetch bookmaker odds'}
        </button>
        {error && <span className="text-red-700">{error}</span>}
      </div>
      <p className="text-sm text-gray-600">
        Saved as soon as fetched. A past round takes up to a minute and gives the
        odds at that round&apos;s first kickoff.
      </p>
      {result.missing.length > 0 && (
        <p className="text-sm text-amber-800">
          No odds for {result.missing.join(', ')}.
        </p>
      )}
      {fixtures.length > 0 && (
        <ul className="text-sm">
          {fixtures.map(([home, o]) => (
            <li key={home}>
              Round {result.round}: {home} {formatMargin(o.margin)} (
              {Object.entries(o.books)
                .map(([book, m]) => `${book} ${formatMargin(m)}`)
                .join(', ')}
              ), fetched {o.fetchedAt.slice(0, 16).replace('T', ' ')} UTC
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export default BookmakerOddsEditor;
