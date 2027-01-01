'use client';
import { useCallback, useEffect, useState } from 'react';
import { PLAIN, REFERENCE, VARIANTS, type Variant } from './experiments';
import {
  getRoundPairs,
  getSavedScores,
  getSeasonInputs,
  getColumnUnavailable,
  LAST_SEASON_YEAR,
  makeRoundPredictor,
  type RoundScores,
  type SeasonInputs,
  type SeasonPlayer,
} from './lastSeason';
import { SECTION_GROUPS } from './ExperimentAccuracy';
import { solveAndScore } from './teamScore';
import {
  createResultsCache,
  experimentColumn,
  type ResultsCache,
  type SavedResults,
} from './savedResults';
import type { PastSeason } from './ParameterSections';
import type { Match } from './backtest';
import type { Lineups } from './shirtNumbers';

type Loaded = {
  inputs: SeasonInputs;
  cache: ResultsCache;
  measured: PastSeason['measured'];
  savedUnreadable: boolean;
};

// Last season's figures for the parameter and bench tables, read when asked: its snapshot
// is large, and only its solved scores are kept between visits. Whether it is
// solving is the page's to hold: no other run may start meanwhile.
export const useLastSeason = ({
  running,
  setRunning,
}: {
  running: boolean;
  setRunning: (running: boolean) => void;
}) => {
  const [loaded, setLoaded] = useState<Loaded>();
  const [results, setResults] = useState<RoundScores[]>([]);
  // what is being done, empty when idle
  const [progress, setProgress] = useState('');
  const [message, setMessage] = useState('');
  const [saveFailed, setSaveFailed] = useState(false);

  // stable, so that the memoized bench tables can take it
  const load = useCallback(async () => {
    setMessage('');
    setProgress('Reading last season…');
    try {
      const response = await fetch('/api/admin/backtest-last-season');
      if (!response.ok) throw new Error(`Read answered ${response.status}`);
      const data: {
        problem?: 'missing' | 'untranslated';
        key: string;
        players: SeasonPlayer[];
        fixtures: Record<number, Match[]>;
        lineups: Lineups;
        saved: SavedResults | null;
        savedUnreadable: boolean;
      } = await response.json();
      if (data.problem) {
        setMessage(PROBLEMS[data.problem](data.key));
        return;
      }
      const inputs = getSeasonInputs(
        data.players,
        data.fixtures,
        data.lineups,
      );
      const columns = [REFERENCE, PLAIN, ...VARIANTS];
      const pairs: PastSeason['measured']['pairs'] = {};
      for (const [i, round] of inputs.rounds.entries()) {
        setProgress(
          `Measuring accuracy: round ${i + 1} of ${inputs.rounds.length}…`,
        );
        // lets the page breathe between rounds
        await new Promise((resolve) => setTimeout(resolve));
        pairs[round] = getRoundPairs(inputs, round, columns, SECTION_GROUPS);
      }
      setResults(getSavedScores(data.saved, inputs.rounds, columns));
      setLoaded({
        inputs,
        cache: createResultsCache({
          initial: data.saved,
          statuses: inputs.statuses,
          send: sendResults,
          onSaved: (ok) => setSaveFailed(!ok),
        }),
        measured: { pairs, rounds: inputs.rounds },
        savedUnreadable: data.savedUnreadable,
      });
    } catch (e) {
      console.error('Loading last season failed', e);
      setMessage('Last season could not be read.');
    } finally {
      setProgress('');
    }
  }, []);

  // solves what the chosen columns lack; at most one write a round
  const run = async (variants: Variant[]) => {
    if (!loaded) return;
    const { inputs, cache } = loaded;
    const columns = variants.filter(
      (variant) => !getColumnUnavailable(variant),
    );
    setRunning(true);
    setMessage('');
    const saving = cache.startRun();
    const failed: number[] = [];
    for (const [i, round] of inputs.rounds.entries()) {
      const scores: Record<string, number> = {};
      try {
        // lets the page repaint before this round's predictions block it
        await new Promise((resolve) => setTimeout(resolve));
        const predict = makeRoundPredictor(inputs, round);
        for (const [j, variant] of columns.entries()) {
          scores[variant.key] = await saving.score(
            round,
            experimentColumn(variant),
            () => {
              setProgress(
                `Round ${i + 1} of ${inputs.rounds.length}: ${variant.label} (solve ${j + 1} of ${columns.length})`,
              );
              const predictions = predict(variant);
              return solveAndScore(predictions, predictions);
            },
          );
        }
      } catch (e) {
        console.error(`Last season's round ${round} failed`, e);
        failed.push(round);
      }
      setResults((previous) =>
        previous.map((row) =>
          row.round === round
            ? { round, scores: { ...row.scores, ...scores } }
            : row,
        ),
      );
      // not waited for: the next round can be solved meanwhile
      void saving.save();
    }
    if (failed.length) {
      setMessage(`No team found for round ${failed.join(', ')}.`);
    }
    setProgress('');
    setRunning(false);
  };

  return {
    past: loaded && { measured: loaded.measured, results },
    loaded: !!loaded,
    // what the bench tables replay, the same object between renders
    inputs: loaded?.inputs,
    savedUnreadable: !!loaded?.savedUnreadable,
    saveFailed,
    progress,
    message,
    running,
    load,
    run,
  };
};

export type LastSeason = ReturnType<typeof useLastSeason>;

// Last season's rounds as `predict` sees them, worked out one at a time once it
// has been read. `predict` must be the same function between renders.
export const usePastRounds = <T,>(
  past: SeasonInputs | undefined,
  predict: (past: SeasonInputs, round: number) => T,
) => {
  const [rounds, setRounds] = useState<T[]>();
  useEffect(() => {
    if (!past) return;
    let cancelled = false;
    const run = async () => {
      const done: T[] = [];
      for (const round of past.rounds) {
        // lets the page repaint between rounds
        await new Promise((resolve) => setTimeout(resolve));
        if (cancelled) return;
        done.push(predict(past, round));
      }
      setRounds(done);
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [past, predict]);
  return rounds;
};

// --- helpers ---

const PROBLEMS = {
  missing: (key: string) =>
    `No player snapshot of last season is stored under ${key}.`,
  untranslated: (key: string) =>
    `The snapshot under ${key} has last season's stat names, not this season's lib_ keys, so it is not used.`,
};

const sendResults = async (results: SavedResults) => {
  const response = await fetch(
    `/api/admin/backtest-results?season=${LAST_SEASON_YEAR}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(results),
    },
  );
  if (!response.ok) throw new Error(`Save answered ${response.status}`);
};
