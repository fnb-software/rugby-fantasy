'use client';

import { useRef, useState } from 'react';
import { formatReport, getCopyNotes } from './formatReport';

// Copy only the tables below the ref supplied to each page's runner.
export const useCopyResults = ({
  computed,
  scoredWith,
  running,
}: {
  computed: Record<string, boolean>;
  scoredWith?: number;
  running: boolean;
}) => {
  const pageRef = useRef<HTMLDivElement>(null);
  const [copyStatus, setCopyStatus] = useState('');

  const copyResults = async () => {
    const tables = Array.from(
      pageRef.current!.querySelectorAll('table'),
      (table) => ({
        title: table.closest('section')?.querySelector('h2')?.textContent ?? '',
        rows: Array.from(table.rows, (row) =>
          Array.from(row.cells, (cell) => ({
            text: cell.textContent ?? '',
            colSpan: cell.colSpan,
          })),
        ),
      }),
    );
    const notes = getCopyNotes({ computed, scoredWith, running });
    try {
      await navigator.clipboard.writeText(formatReport(notes, tables));
      setCopyStatus(running ? 'Copied (run not finished)' : 'Copied');
    } catch (e) {
      console.error('Copy failed', e);
      setCopyStatus('Copy failed');
    }
  };

  return { pageRef, copyResults, copyStatus };
};
