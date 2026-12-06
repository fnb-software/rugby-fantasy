import {
  isForwardPosition,
  USUAL_BENCH_FORWARDS,
  type BenchSplit,
} from './team-builder/benchSplit';

// Green when the split is in the player's favour: a forward has fewer rivals with
// 5 or fewer forwards on the bench, a back with 6 or more forwards (so fewer backs)
export const isFavourableSplit = (position: string, split: BenchSplit) =>
  isForwardPosition(position)
    ? split.forwards <= USUAL_BENCH_FORWARDS
    : split.forwards > USUAL_BENCH_FORWARDS;

// Forwards / backs on the bench of the player's club
const BenchSplitBadge = ({
  split,
  position,
}: {
  split: BenchSplit | undefined;
  position: string | undefined;
}) =>
  split ? (
    <span
      className={`whitespace-nowrap rounded px-1.5 py-0.5 ${
        position && isFavourableSplit(position, split)
          ? 'bg-emerald-100 font-medium text-emerald-800'
          : 'bg-slate-100 text-slate-600'
      }`}
      title={`Bench of the player's club: ${split.forwards} forwards, ${
        split.backs
      } backs${
        split.guessed.length
          ? `. Guessed from the shirt number (not in the stats): #${split.guessed.join(', #')}`
          : ''
      }`}
    >
      {split.forwards}/{split.backs}
      {split.guessed.length > 0 && '?'}
    </span>
  ) : null;

export default BenchSplitBadge;
