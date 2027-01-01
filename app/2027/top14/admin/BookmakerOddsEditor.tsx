'use client';
import { useState } from 'react';
import {
  formatBookmakerMargin,
  type MissingOdds,
  type OddsGap,
  type RoundOdds,
} from '../bookmakerOdds';

const GAP_REASONS: Record<OddsGap, string> = {
  noHandicap: 'no handicap found; if the match is under way, fetch again once it is finished',
  afterDeadline:
    "bookmakers have handicaps, but none from before the round's first kickoff; fetching again will not fill it",
  oneSided: 'the handicaps are too one-sided to read a margin from',
  roundStarted:
    'the round has started, so current odds are not used; fetch again once the match has been played',
};

const BookmakerOddsEditor = ({
  currentRound,
  initial,
}: {
  currentRound: number;
  initial: RoundOdds;
}) => {
  const [result, setResult] = useState<{
    odds: RoundOdds;
    missing: MissingOdds[];
    noOdds?: string[];
  }>({ odds: initial, missing: [] });
  // the round being fetched
  const [fetching, setFetching] = useState<number | null>(null);
  const [gaps, setGaps] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Earlier rounds first, one request each; a complete one asks OddsPapi nothing
  const onFetch = async () => {
    setError(null);
    setGaps([]);
    let current = 1;
    try {
      for (; current <= currentRound; current++) {
        setFetching(current);
        const res = await fetch('/api/admin/odds', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ round: current, backfill: current < currentRound }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        if (current === currentRound) setResult(body);
        else if (body.missing.length) {
          const found = (body.missing as MissingOdds[]).map(
            (m) => `Round ${current}, ${describeGap(m)}.`,
          );
          setGaps((prev) => [...prev, ...found]);
        }
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : 'fetch_failed';
      setError(`Round ${current}: ${message}`);
    } finally {
      setFetching(null);
    }
  };

  const fixtures = Object.entries(result.odds);
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-semibold">Bookmaker margins — round {currentRound}</h2>
      <div className="flex items-center gap-2">
        <button
          onClick={onFetch}
          disabled={fetching !== null}
          className="rounded px-3 py-1 bg-emerald-500 text-white disabled:opacity-50"
        >
          {fetching !== null
            ? `Fetching round ${fetching}…`
            : 'Fetch bookmaker odds'}
        </button>
        {error && <span className="text-red-700">{error}</span>}
      </div>
      <p className="text-sm text-gray-600">
        Saved as soon as fetched, earlier rounds that lack odds included. A past
        round takes up to a minute and gives the odds at that round&apos;s first
        kickoff.
      </p>
      {!!result.noOdds?.length && (
        <p className="text-sm text-amber-800">
          No round {currentRound} odds from: {result.noOdds.join(', ')}.
        </p>
      )}
      {result.missing.length > 0 && (
        <p className="whitespace-pre-line text-sm text-amber-800">
          {result.missing.map((m) => `No odds for ${describeGap(m)}.`).join('\n')}
        </p>
      )}
      {gaps.length > 0 && (
        <p className="whitespace-pre-line text-sm text-amber-800">
          {['Still no odds in earlier rounds.', ...gaps].join('\n')}
        </p>
      )}
      {fixtures.length > 0 && (
        <ul className="text-sm">
          {fixtures.map(([home, o]) => (
            <li key={home}>
              {home} {formatBookmakerMargin(o.margin)} (
              {Object.entries(o.books)
                .map(([book, m]) => `${book} ${formatBookmakerMargin(m)}`)
                .join(', ')}
              ), fetched {o.fetchedAt.slice(0, 16).replace('T', ' ')} UTC
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

const describeGap = ({ match, reason }: MissingOdds): string =>
  `${match}: ${GAP_REASONS[reason]}`;

export default BookmakerOddsEditor;
