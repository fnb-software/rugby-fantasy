import { summarizeMargins, type MarginCall } from "./margins";

const SOURCES: { label: string; margin: (c: MarginCall) => number }[] = [
  { label: "You", margin: (c) => c.yours },
  { label: "Results rating", margin: (c) => c.rating },
  { label: "You and rating, halved", margin: (c) => (c.yours + c.rating) / 2 },
  { label: "Usual home margin", margin: (c) => c.homeAverage },
];
// by the home margin you entered
const BUCKETS: { label: string; has: (margin: number) => boolean }[] = [
  { label: "Away win", has: (m) => m < 0 },
  { label: "Draw", has: (m) => m === 0 },
  { label: "Home by 1-9", has: (m) => m > 0 && m < 10 },
  { label: "Home by 10+", has: (m) => m >= 10 },
];

export const MarginsSections = ({ calls }: { calls: MarginCall[] }) => {
  // with odds saved, compare every source on the same fixtures
  const priced = calls.filter((c) => c.book !== null);
  const compared = priced.length ? priced : calls;
  const sources = priced.length
    ? [...SOURCES, { label: "Bookmakers", margin: (c: MarginCall) => c.book! }]
    : SOURCES;
  return (
    <>
      <section className="flex flex-col gap-2">
        <h2 className="font-bold">Margin accuracy</h2>
        <p className="max-w-2xl text-gray-600">
          Fixtures with a saved margin. &quot;Results rating&quot; rates each
          club from earlier results of this season only, plus home advantage.
          Bias above 0 means home sides were rated too high. Once bookmaker odds
          are saved (admin page), only fixtures that have them are compared
          here.
        </p>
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
            {sources.map(({ label, margin }) => {
              const s = summarizeMargins(
                compared.map((c) => ({
                  predicted: margin(c),
                  actual: c.actual,
                })),
              );
              return (
                <tr key={label}>
                  <td className="text-left">{label}</td>
                  <td>{s.matches}</td>
                  <td>{percent(s.winnerRight)}</td>
                  <td>{format(s.averageMiss)}</td>
                  <td>{format(s.bias)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="font-bold">What happened after your calls</h2>
        <p className="max-w-2xl text-gray-600">
          Margins are from the home side&apos;s point of view. If
          &quot;Actual&quot; is far from &quot;You entered&quot;, enter
          something closer to it.
        </p>
        <table className="text-right">
          <thead>
            <tr>
              <th className="text-left">Your call</th>
              <th className="pl-4">Matches</th>
              <th className="pl-4">Home won</th>
              <th className="pl-4">You entered</th>
              <th className="pl-4">Actual</th>
            </tr>
          </thead>
          <tbody>
            {BUCKETS.map(({ label, has }) => {
              const s = summarizeMargins(
                calls
                  .filter((c) => has(c.yours))
                  .map((c) => ({ predicted: c.yours, actual: c.actual })),
              );
              return (
                <tr key={label}>
                  <td className="text-left">{label}</td>
                  <td>{s.matches}</td>
                  <td>{percent(s.homeWon)}</td>
                  <td>{format(s.predicted)}</td>
                  <td>{format(s.actual)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </>
  );
};

const percent = (share: number | null) =>
  share === null ? "-" : `${(share * 100).toFixed(0)}%`;

const format = (value: number | null) =>
  value === null ? "-" : value.toFixed(1);
