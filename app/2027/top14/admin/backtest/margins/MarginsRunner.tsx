'use client';

import { useMemo, useState } from 'react';
import BacktestNav from '../BacktestNav';
import ComputeButton from '../ComputeButton';
import { MarginsSections } from '../MarginsSections';
import { getMarginCalls } from '../margins';
import type { Margins, Match } from '../backtest';
import { useCopyResults } from '../useCopyResults';
import { getPlayedPriceMargins } from '../../../team-builder/priceMargin';

const MarginsRunner = ({
  players,
  fixtures,
  savedMargins,
  bookMargins,
}: {
  players: Parameters<typeof getPlayedPriceMargins>[0];
  fixtures: Record<number, Match[]>;
  savedMargins: Record<string, Margins>;
  bookMargins: Record<string, Margins>;
}) => {
  const [computed, setComputed] = useState(false);
  const { pageRef, copyResults, copyStatus } = useCopyResults({
    computed: { Margins: computed },
    running: false,
  });
  const marginCalls = useMemo(
    () =>
      computed
        ? getMarginCalls(
            fixtures,
            savedMargins,
            bookMargins,
            getPlayedPriceMargins(players, fixtures),
          )
        : [],
    [computed, players, fixtures, savedMargins, bookMargins],
  );
  return (
    <div
      ref={pageRef}
      className="w-[calc(100vw-4rem)] lg:w-[calc(100vw-13rem)] p-6 flex flex-col gap-6 text-sm"
    >
      <h1 className="text-xl font-bold">Margins</h1>
      <BacktestNav current="margins" />
      <p className="max-w-2xl text-gray-600">
        Compare predicted margins with the results. Nothing is worked out until
        you press &quot;Compute margins&quot;.
      </p>
      <div className="flex items-center gap-2">
        <button
          onClick={copyResults}
          className="rounded px-3 py-1 bg-slate-200 hover:bg-slate-300"
        >
          Copy results
        </button>
        <span role="status">{copyStatus}</span>
      </div>

      {computed ? (
        <MarginsSections calls={marginCalls} />
      ) : (
        <ComputeButton
          label="Compute margins"
          onCompute={() => setComputed(true)}
        />
      )}
    </div>
  );
};

export default MarginsRunner;
