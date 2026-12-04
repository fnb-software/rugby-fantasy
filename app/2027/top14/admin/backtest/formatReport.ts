export type Cell = { text: string; colSpan: number };

export type ReportTable = { title: string; rows: Cell[][] };

// Plain text with tab-separated columns, ready to paste elsewhere
export const formatReport = (
  notes: string[],
  tables: ReportTable[],
): string =>
  [
    notes.join('\n'),
    ...tables.map(({ title, rows }) =>
      [title, ...rows.map(formatRow)].join('\n'),
    ),
  ].join('\n\n');

// a heading spanning several columns is padded so the columns stay aligned
const formatRow = (cells: Cell[]) =>
  cells
    .flatMap((c) => [c.text.trim(), ...Array(c.colSpan - 1).fill('')])
    .join('\t');
