'use client';
import { useState } from 'react';
import {
  getTestableRounds,
  getTypicalScores,
  mean,
  predictRound,
  withHindsight,
  type Margins,
  type Match,
} from './backtest';
import { getVenueModel, getVenueModifier } from '../../team-builder/venueModifier';
import { THIN_MAX_COUNT, THIN_WEIGHT } from '../../team-builder/thinRecord';
import Explanation from './Explanation';
import TableScroll from './TableScroll';
import { format, percent, solveAndScore } from './teamScore';

// New ideas are tried here against the settled strategy, so the proven backtest
// above doesn't need to run each time. Once an idea has proved itself, move it to
// the team builder's defaults and drop it from this list.
type Variant = { key: string; label: string; maxTries?: number; fade?: number };

const REFERENCE: Variant = { key: 'reference', label: 'Team builder' };
const EXPERIMENTS: Variant[] = [
  { key: 'tries1', label: 'Max 1 try a match', maxTries: 1 },
  { key: 'fade90', label: 'Fade 0.9', fade: 0.9 },
  { key: 'fade80', label: 'Fade 0.8', fade: 0.8 },
  { key: 'both', label: 'Max 1 try + fade 0.9', maxTries: 1, fade: 0.9 },
];
const VARIANTS = [REFERENCE, ...EXPERIMENTS];

type Result = {
  round: number;
  scores: Record<string, number>;
  best?: number;
  error?: string;
};

const ExperimentRunner = ({
  players,
  fixtures,
  clubMargins,
}: {
  players: any[];
  fixtures: Record<number, Match[]>;
  // bookmaker margins by club, per round (rounds without odds are missing)
  clubMargins: Record<string, Margins>;
}) => {
  const [fromRound, setFromRound] = useState(2);
  const [results, setResults] = useState<Result[]>([]);
  const [running, setRunning] = useState(false);

  const rounds = getTestableRounds(players).filter(
    (round) => round >= fromRound && clubMargins[String(round)],
  );

  const run = async () => {
    setRunning(true);
    setResults([]);
    for (const round of rounds) {
      const result: Result = { round, scores: {} };
      try {
        const matches = fixtures[round] ?? [];
        const margins = clubMargins[String(round)];
        const venueModel = getVenueModel(players, fixtures, round);
        const everyone = predictRound({ players, matches, round, margins: {} });
        result.best = await solveAndScore(withHindsight(everyone), everyone);
        for (const { key, maxTries, fade } of VARIANTS) {
          // same settings as the team builder: home and thin records
          const predictions = predictRound({
            players,
            matches,
            round,
            margins,
            maxTries,
            fade,
            blend: {
              typical: getTypicalScores(players, round, { maxTries }),
              weight: THIN_WEIGHT,
              maxCount: THIN_MAX_COUNT,
            },
            starterAdjustment: (p, _minutes, fixture) =>
              getVenueModifier({ model: venueModel, playerId: p.id, ...fixture }),
          });
          result.scores[key] = await solveAndScore(predictions, predictions);
        }
      } catch (e) {
        console.error(`Experiment on round ${round} failed`, e);
        result.error = 'No team found';
      }
      setResults((previous) => [...previous, result]);
    }
    setRunning(false);
  };

  const complete = results.filter(
    (r) => r.best && VARIANTS.every(({ key }) => r.scores[key] !== undefined),
  );
  const averageShare = (key: string) =>
    percent(mean(complete.map((r) => r.scores[key] / r.best!)));
  const averageGain = (key: string) => {
    const gain = mean(
      complete.map((r) => r.scores[key] - r.scores[REFERENCE.key]),
    );
    return gain === null ? '-' : `${gain > 0 ? '+' : ''}${gain.toFixed(1)}`;
  };
  const wins = (key: string) =>
    complete.filter((r) => r.scores[key] > r.scores[REFERENCE.key]).length;

  return (
    <section className="flex flex-col gap-2 items-start">
      <h2 className="font-bold">Experiments: solver team score</h2>
      <Explanation
        why="Tries new ideas against the settled strategy without running the whole backtest. Only the ideas listed here are replayed, each with the team builder's defaults (bookmaker margins, home adjustment, thin records) underneath."
        read={[
          '"Team builder" is the reference, the same column as in the full backtest above. Each other column changes one thing about the individual points projected.',
          '"Max 1 try a match" counts no more than one try per match when averaging a player\'s points. Team points and the game\'s real scores are untouched.',
          '"Fade" weights each earlier appearance in a role by that factor per appearance since: with 0.9 the latest counts 1, the one before 0.9, then 0.81. Someone who plays every week fades fast; someone who rarely plays barely does.',
          '"Gain" is the average points per round against the reference, and "Rounds won" how many rounds beat it. A gain that comes from one round, or flips sign, is luck.',
          'Nothing here changes the team builder or the round solver. An idea that proves itself still has to be switched on there.',
        ]}
      />
      <label>
        From round{' '}
        <input
          type="number"
          min={2}
          value={fromRound}
          onChange={(e) => setFromRound(parseInt(e.target.value) || 2)}
          className="border rounded px-2 py-1 w-16"
        />
      </label>
      <p className="max-w-2xl text-gray-600">
        Each round needs {VARIANTS.length + 1} solves.
      </p>
      <button
        onClick={run}
        disabled={running || rounds.length === 0}
        className="rounded px-3 py-1 bg-emerald-500 text-white disabled:opacity-50"
      >
        {running
          ? `Solving round ${results.length + 1}/${rounds.length}…`
          : 'Run experiments'}
      </button>
      {results.length > 0 && (
        <TableScroll>
          <table className="text-right">
            <thead>
              <tr>
                <th className="text-left">Round</th>
                {VARIANTS.map(({ key, label }) => (
                  <th key={key} className="pl-4">
                    {label}
                  </th>
                ))}
                <th className="pl-4">Best possible</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.round}>
                  <td className="text-left">
                    {r.round} {r.error}
                  </td>
                  {VARIANTS.map(({ key }) => (
                    <td key={key}>{format(r.scores[key])}</td>
                  ))}
                  <td>{format(r.best)}</td>
                </tr>
              ))}
              <tr className="font-bold">
                <td className="text-left">
                  Average share of best ({complete.length} rounds)
                </td>
                {VARIANTS.map(({ key }) => (
                  <td key={key}>{averageShare(key)}</td>
                ))}
                <td></td>
              </tr>
              <tr>
                <td className="text-left">Gain on reference, per round</td>
                {VARIANTS.map(({ key }) => (
                  <td key={key}>
                    {key === REFERENCE.key ? '' : averageGain(key)}
                  </td>
                ))}
                <td></td>
              </tr>
              <tr>
                <td className="text-left">Rounds won against reference</td>
                {VARIANTS.map(({ key }) => (
                  <td key={key}>
                    {key === REFERENCE.key
                      ? ''
                      : `${wins(key)}/${complete.length}`}
                  </td>
                ))}
                <td></td>
              </tr>
            </tbody>
          </table>
        </TableScroll>
      )}
    </section>
  );
};

export default ExperimentRunner;
