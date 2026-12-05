import { USUAL_BENCH_FORWARDS, type BenchSplit } from './team-builder/benchSplit';

// Forwards / backs on the bench of the player's club, standing out when there
// are more forwards than usual
const BenchSplitBadge = ({ split }: { split: BenchSplit | undefined }) =>
  split ? (
    <span
      className={`whitespace-nowrap rounded px-1.5 py-0.5 ${
        split.forwards > USUAL_BENCH_FORWARDS
          ? 'bg-violet-100 font-medium text-violet-800'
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
