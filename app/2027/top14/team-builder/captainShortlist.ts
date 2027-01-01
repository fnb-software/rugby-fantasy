// Who the captain list shows and in what order
type Row = {
  current: number;
  plain: number;
  capped: number;
  // minutes were typed over
  typed: boolean;
};

// Ordered by "current": the first `count` by it or by "plain", and anyone with
// typed minutes, so that they can be changed back. With `useCapped`, the first
// `count` by "capped" join them and it orders the list.
export const getCaptainShortlist = <T extends Row>(
  rows: T[],
  { count, useCapped }: { count: number; useCapped: boolean },
) => {
  const byCurrent = sortDown(rows, "current");
  const byCapped = sortDown(byCurrent, "capped");
  const listed = new Set([
    ...byCurrent.slice(0, count),
    ...sortDown(byCurrent, "plain").slice(0, count),
    ...byCurrent.filter((row) => row.typed),
    ...(useCapped ? byCapped.slice(0, count) : []),
  ]);
  return {
    rows: (useCapped ? byCapped : byCurrent).filter((row) => listed.has(row)),
    // each score's first pick, the same row when they agree
    first: { current: byCurrent[0], capped: byCapped[0] },
  };
};

// --- helpers ---

const sortDown = <T extends Row>(
  rows: T[],
  key: "current" | "plain" | "capped",
) => [...rows].sort((a, b) => b[key] - a[key]);
