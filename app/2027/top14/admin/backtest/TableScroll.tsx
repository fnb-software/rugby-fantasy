import type { ReactNode } from 'react';
import styles from './TableScroll.module.css';

// to mark a column of a table inside a TableScroll
export const REFERENCE_COLUMN = styles.reference;
export const COLUMN_GROUP = styles.group;

// Gives the table its look. A wide one scrolls sideways in place instead of
// widening the whole page.
const TableScroll = ({ children }: { children: ReactNode }) => (
  <div className={styles.frame}>{children}</div>
);

export default TableScroll;
