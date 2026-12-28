import { SLUMP_GAMES, type SlumpHintData } from './slump';

// A top player whose latest starts fell well short of their own average.
// In the score only with "Slump" ticked.
const SlumpHint = ({
  slump,
  applied,
  capped,
}: {
  slump: SlumpHintData;
  applied: boolean;
  // the averages count one try a match at most
  capped: boolean;
}) => (
  <span
    className="whitespace-nowrap text-xs text-amber-700"
    title={`In the best tenth of their position, but the last ${SLUMP_GAMES} starts averaged ${slump.recent.toFixed(0)} individual points against ${slump.average.toFixed(0)} over all starts${capped ? ' (one try a match counted)' : ''}. The score would change by this much with three quarters on those ${SLUMP_GAMES} starts. ${applied ? 'Included' : 'Not included'} in the score`}
  >
    slump: {slump.points.toFixed(1)}
    {!applied && ' (hint)'}
  </span>
);

export default SlumpHint;
