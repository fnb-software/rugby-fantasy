// The bench columns on last season, from what lastSeason.ts reads: its own
// snapshot, fixtures, lineups and line-up price margins. Nothing here may read
// this season's data, and nothing is pooled with it.
import { BENCH_COLUMNS, predictBench } from './benchExperiments';
import { getUnavailable, type SeasonInputs } from './lastSeason';
import { getTopPick } from './picks';

// why the season has nothing to say about a column, else undefined
export const getBenchUnavailable = (key: string): string | undefined =>
  getUnavailable(BENCH_COLUMNS.find((column) => column.key === key)!.settings);

// A whole formula can be replayed without inputs the season lacks, provided its
// missing effects are labelled as absent. Individual wet/referee columns cannot:
// showing them as zero would pretend that their effect was measured.
export const isBenchPastColumn = (key: string): boolean => {
  const column = BENCH_COLUMNS.find((candidate) => candidate.key === key);
  return !!column && (!!column.pastOverall || !getBenchUnavailable(key));
};

// Each replayed round's predictions and supersub picks
export const predictBenchSeason = (inputs: SeasonInputs) =>
  inputs.rounds.map((round) => predictBenchPastRound(inputs, round));

// One of those rounds, so that the page can breathe between them. A column the
// season cannot measure is left out: it would show as an idea with no effect.
export const predictBenchPastRound = (
  { players, fixtures, clubMargins, lineups }: SeasonInputs,
  round: number,
) => {
  const predictions = Object.fromEntries(
    Object.entries(
      predictBench({
        players,
        fixtures,
        round,
        margins: clubMargins[String(round)]!,
        lineups,
      }),
    ).filter(([key]) => isBenchPastColumn(key)),
  );
  const picks = Object.fromEntries(
    Object.entries(predictions).map(([key, column]) => [
      key,
      getTopPick(column, 'supersub'),
    ]),
  );
  return { round, predictions, picks };
};
