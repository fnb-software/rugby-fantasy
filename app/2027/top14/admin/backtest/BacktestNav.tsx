'use client';

import Link from 'next/link';

const BacktestNav = ({
  current,
  marginsDisabled = false,
}: {
  current: 'backtest' | 'margins';
  marginsDisabled?: boolean;
}) => (
  <nav aria-label="Backtest pages" className="flex gap-4">
    <Link
      href="/2027/top14/admin/backtest"
      aria-current={current === 'backtest' ? 'page' : undefined}
      className="underline"
    >
      Backtest
    </Link>
    <Link
      href="/2027/top14/admin/backtest/margins"
      aria-current={current === 'margins' ? 'page' : undefined}
      aria-disabled={marginsDisabled || undefined}
      tabIndex={marginsDisabled ? -1 : undefined}
      onClick={(event) => {
        if (marginsDisabled) event.preventDefault();
      }}
      className={`underline ${marginsDisabled ? 'opacity-50 cursor-not-allowed' : ''}`}
    >
      Margins
    </Link>
  </nav>
);

export default BacktestNav;
