import type { StarterCheck } from './starterChecks';

const STYLES = {
  pass: { icon: '✓', className: 'bg-green-100 text-green-800' },
  fail: { icon: '✗', className: 'bg-red-50 text-red-700' },
  unknown: { icon: '?', className: 'bg-slate-100 text-slate-500' },
};

export const StarterChips = ({ checks }: { checks: StarterCheck[] }) => (
  <span className="inline-flex flex-wrap gap-1 text-xs">
    {checks.map(({ key, status, label, title }) => (
      <span
        key={key}
        title={title}
        className={`inline-block whitespace-nowrap rounded px-1.5 py-0.5 ${STYLES[status].className}`}
      >
        {STYLES[status].icon} {label}
      </span>
    ))}
  </span>
);
