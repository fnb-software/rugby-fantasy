import type { ReactNode } from 'react';
import { getMarginTone, type MarginTone } from './marginChip';

const STYLES: Record<MarginTone, { icon: string; className: string }> = {
  check: { icon: '✅', className: 'bg-green-100 text-green-800 font-medium' },
  ok: { icon: '👍', className: 'bg-sky-100 text-sky-800' },
  danger: { icon: '⚠️', className: 'bg-red-100 text-red-800 font-medium' },
  plain: { icon: '', className: 'bg-slate-100 text-slate-600' },
  unset: { icon: '', className: 'bg-slate-100 text-slate-400' },
};

const MarginBadge = ({
  margin,
  children,
}: {
  margin: number | undefined;
  // shown before the margin, in the same chip
  children?: ReactNode;
}) => {
  const { icon, className } = STYLES[getMarginTone(margin)];
  return (
    <span
      className={`px-1.5 py-0.5 rounded whitespace-nowrap ${className}`}
      title="Predicted margin for the player's club"
    >
      {children}
      {icon && `${icon} `}
      {margin === undefined ? '?' : margin > 0 ? `+${margin}` : margin}
    </span>
  );
};

export default MarginBadge;
