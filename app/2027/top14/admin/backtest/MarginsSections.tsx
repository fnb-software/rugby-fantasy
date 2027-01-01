'use client';

import { useState } from 'react';
import {
  BIG_WIN,
  summarizeBigMargins,
  summarizeMargins,
  type MarginCall,
} from './margins';
import Explanation from './Explanation';
import TableScroll from './TableScroll';
import { getHalfWayCall } from './halfWayCall';

type Source = { label: string; margin: (c: MarginCall) => number | null };

const BIG_MARGINS = [15, 10];

export const MarginsSections = ({ calls }: { calls: MarginCall[] }) => {
  const [sameMatches, setSameMatches] = useState(false);
  // sources that only some fixtures have, listed once any fixture has them
  const listed = ({ margin }: Source) => calls.some((c) => margin(c) !== null);
  const guesses: Source[] = [
    { label: 'You', margin: (c: MarginCall) => c.yours },
    { label: 'Bookmakers', margin: (c: MarginCall) => c.book },
    { label: 'Line-up prices', margin: (c: MarginCall) => c.price },
  ].filter(listed);
  // "Margin accuracy" only, not "Big margins"
  const blends = [{ label: 'Half way', margin: getHalfWayCall }].filter(listed);
  const usual: Source = {
    label: 'Usual home margin',
    margin: (c) => c.homeAverage,
  };
  const sources = [...guesses, ...blends, usual];
  // each source on every fixture it covers, or all of them on the fixtures
  // that every source covers
  const covered = (source: Source) =>
    calls.filter(
      (c) =>
        source.margin(c) !== null &&
        (!sameMatches || sources.every((other) => other.margin(c) !== null)),
    );
  const pairs = (source: Source) =>
    covered(source).map((c) => ({
      predicted: source.margin(c)!,
      actual: c.actual,
    }));
  const everyHomeSide = summarizeBigMargins(
    calls
      .filter(
        (c) => !sameMatches || sources.every((s) => s.margin(c) !== null),
      )
      .map((c) => ({ predicted: 1, actual: c.actual })),
    1,
  );

  return (
    <>
      <section className="flex flex-col gap-2">
        <h2 className="font-bold">Margin accuracy</h2>
        <Explanation
          why="Predicted margins feed every player's team points, and move the solver more than any adjustment to the player formula. This shows whose margins to start from."
          read={[
            '"Winner right": how often the predicted side won. "Average miss": points between predicted and actual margin; lower is better.',
            '"Bias" is from the home side: below 0 means home sides were rated too low, above 0 too high.',
            '"Usual home margin" gives every home side the average home margin of all the results so far (the same figure in every round, so it knows a little of the later results) and nothing else. A source that does not beat it adds nothing.',
            'Small gaps are noise: over 45 matches, a gap of 0.2 in average miss is 9 points in total.',
            'Every played match counts from round 1. Each source is measured on the matches it covers, so the "Matches" column differs: "You" only has the rounds you saved, "Line-up prices" starts at round 3 (it needs earlier rounds to fit), Tick "Same matches only" to compare them all on the matches every source covers.',
            '"Line-up prices" uses the prices of those who appeared; bookmaker odds are fetched on the admin page.',
            '"Half way" is the bookmaker margin moved half way to the line-up price margin. It covers only matches with both margins.',
          ]}
        />
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={sameMatches}
            onChange={(e) => setSameMatches(e.target.checked)}
          />
          Same matches only
        </label>
        <TableScroll>
          <table className="text-right">
            <thead>
              <tr>
                <th className="text-left">Source</th>
                <th className="pl-4">Matches</th>
                <th className="pl-4">Winner right</th>
                <th className="pl-4">Average miss</th>
                <th className="pl-4">Bias</th>
              </tr>
            </thead>
            <tbody>
              {sources.map((source) => {
                const s = summarizeMargins(pairs(source));
                return (
                  <tr key={source.label}>
                    <td className="text-left">{source.label}</td>
                    <td className="pl-4">{s.matches}</td>
                    <td className="pl-4">{percent(s.winnerRight)}</td>
                    <td className="pl-4">{format(s.averageMiss)}</td>
                    <td className="pl-4">{format(s.bias)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableScroll>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="font-bold">Big margins</h2>
        <Explanation
          why={`Most of a round's best starters come from sides that win big, so what matters most is whether a predicted big margin can be trusted.`}
          read={[
            `Each row counts the matches where a source predicted at least that margin for either side, then how often that side won, and won by ${BIG_WIN} or more.`,
            'Prefer the source with the highest "Won by 10+" share, and look at how many matches it is based on: one result moves a small count a lot.',
            '"Every home side" is the share to beat. A source no better than that is not finding the big wins.',
          ]}
        />
        <TableScroll>
          <table className="text-right">
            <thead>
              <tr>
                <th className="text-left">Predicted margin</th>
                <th className="pl-4">Matches</th>
                <th className="pl-4">Won</th>
                <th className="pl-4">Won by {BIG_WIN}+</th>
              </tr>
            </thead>
            <tbody>
              {BIG_MARGINS.flatMap((threshold) =>
                guesses.map((source) => (
                  <BigMarginRow
                    key={`${source.label}:${threshold}`}
                    label={`${source.label} ${threshold}+`}
                    {...summarizeBigMargins(pairs(source), threshold)}
                  />
                )),
              )}
              <BigMarginRow label="Every home side" {...everyHomeSide} />
            </tbody>
          </table>
        </TableScroll>
      </section>
    </>
  );
};

const BigMarginRow = ({
  label,
  matches,
  won,
  wonBig,
}: {
  label: string;
  matches: number;
  won: number;
  wonBig: number;
}) => (
  <tr>
    <td className="text-left">{label}</td>
    <td className="pl-4">{matches}</td>
    <td className="pl-4">{countShare(won, matches)}</td>
    <td className="pl-4">{countShare(wonBig, matches)}</td>
  </tr>
);

const countShare = (count: number, total: number) =>
  total ? `${count} (${percent(count / total)})` : '-';

const percent = (share: number | null) =>
  share === null ? '-' : `${(share * 100).toFixed(0)}%`;

const format = (value: number | null) =>
  value === null ? '-' : value.toFixed(1);
