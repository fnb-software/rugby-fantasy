import { SLUMP_WEIGHT_TEXT } from './builderSettings';
import { SLUMP_GAMES, type SlumpHintData } from './slump';

// A top player whose latest starts fell well short of their own average, and
// what that takes off the score, or would with "Slump" on.
const SlumpHint = ({ slump }: { slump: SlumpHintData }) => (
  <span
    className="whitespace-nowrap text-xs text-amber-700"
    title={`In the best tenth of their position, but the last ${SLUMP_GAMES} starts averaged ${slump.recent.toFixed(0)} individual points against ${slump.average.toFixed(0)} over all starts. ${
      slump.included
        ? `Included in the score: ${SLUMP_WEIGHT_TEXT.prose} on those ${SLUMP_GAMES} starts`
        : `The score would change by this much with ${SLUMP_WEIGHT_TEXT.prose} on those ${SLUMP_GAMES} starts. Not included in the score`
    }`}
  >
    slump: {slump.points.toFixed(1)}
    {slump.included ? '' : ' (hint)'}
  </span>
);

export default SlumpHint;
