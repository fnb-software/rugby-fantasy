import type { Pitch } from './pitch';

// Only what stands out: natural and hybrid grass get no tag
const PitchTag = ({ pitch }: { pitch?: Pitch }) => {
  if (pitch === 'synthetic') {
    return (
      <span className="rounded bg-violet-100 px-1 text-xs text-violet-800">
        synthetic
      </span>
    );
  }
  return pitch === 'unknown' ? (
    <span
      className="rounded bg-slate-100 px-1 text-xs text-slate-500"
      title="Played away from the usual grounds: surface not checked"
    >
      pitch ?
    </span>
  ) : null;
};

export default PitchTag;
