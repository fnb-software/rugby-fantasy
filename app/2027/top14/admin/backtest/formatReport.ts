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

// What the copied tables leave unsaid
export const getCopyNotes = ({
  computed,
  scoredWith,
  running,
}: {
  // by section name, whether its button was pressed
  computed: Record<string, boolean>;
  // "Min earlier appearances" of the team scores, once run
  scoredWith?: number;
  running: boolean;
}): string[] => {
  const missing = Object.keys(computed).filter((name) => !computed[name]);
  return [
    ...(missing.length
      ? [`Not computed, so not included: ${missing.join(', ')}.`]
      : []),
    ...(scoredWith === undefined
      ? []
      : [`Team scores: min appearances ${scoredWith}.`]),
    ...(running
      ? ['Team scores are incomplete: the run had not finished.']
      : []),
  ];
};

// a heading spanning several columns is padded so the columns stay aligned
const formatRow = (cells: Cell[]) =>
  cells
    .flatMap((c) => [c.text.trim(), ...Array(c.colSpan - 1).fill('')])
    .join('\t');
