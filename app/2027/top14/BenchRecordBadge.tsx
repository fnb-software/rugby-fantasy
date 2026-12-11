import {
  BIG_GAME_POINTS,
  isBigOffTheBench,
  type BenchRecord,
} from './team-builder/benchRecord';

// Green when he has often scored big as a replacement: big games / bench games
const BenchRecordBadge = ({ record }: { record: BenchRecord | undefined }) =>
  record && isBigOffTheBench(record) ? (
    <span
      className="whitespace-nowrap rounded bg-emerald-100 px-1.5 py-0.5 font-medium text-emerald-800"
      title={`${record.big} of ${record.games} games as a replacement at ${BIG_GAME_POINTS} points or more. Such players scored well, but no more than the builder expected`}
    >
      {BIG_GAME_POINTS}+ {record.big}/{record.games}
    </span>
  ) : null;

export default BenchRecordBadge;
