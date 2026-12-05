import type { ReactNode } from 'react';

// Wide tables scroll sideways in place instead of widening the whole page
const TableScroll = ({ children }: { children: ReactNode }) => (
  <div className="w-full overflow-x-auto [&_.text-left]:whitespace-nowrap">
    {children}
  </div>
);

export default TableScroll;
