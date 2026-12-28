'use client';
import type { Dispatch, SetStateAction } from 'react';
import { DEFAULT_CHOICE, VARIANTS } from './experiments';
import { SECTION_GROUPS } from './ExperimentAccuracy';

const ALL_KEYS = VARIANTS.map(({ key }) => key);

const PRESETS = [
  { label: 'Default', keys: DEFAULT_CHOICE },
  { label: 'All', keys: ALL_KEYS },
  { label: 'None', keys: [] },
];

// From which round, on which players the parameter tables measure accuracy, and
// shortcuts for the tables' "Solve" boxes
const ExperimentChoice = ({
  fromRound,
  setFromRound,
  group,
  setGroup,
  chosen,
  setChosen,
  disabled,
}: {
  fromRound: number;
  setFromRound: (round: number) => void;
  group: string;
  setGroup: (group: string) => void;
  chosen: string[];
  setChosen: Dispatch<SetStateAction<string[]>>;
  disabled: boolean;
}) => (
  <div className="flex max-w-4xl flex-wrap items-center gap-x-4 gap-y-1">
    <label>
      From round{' '}
      <input
        type="number"
        min={2}
        value={fromRound}
        disabled={disabled}
        onChange={(e) => setFromRound(parseInt(e.target.value) || 2)}
        className="border rounded px-2 py-1 w-16"
      />
    </label>
    <label>
      Parameter tables&apos; accuracy on{' '}
      <select
        value={group}
        onChange={(e) => setGroup(e.target.value)}
        className="border rounded px-2 py-1"
      >
        {SECTION_GROUPS.map(({ key, label }) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </select>
    </label>
    <span className="flex items-center gap-2">
      Solve ({chosen.length} of {ALL_KEYS.length} ticked):
      {PRESETS.map(({ label, keys }) => (
        <button
          key={label}
          type="button"
          disabled={disabled}
          onClick={() => setChosen(keys)}
          className="rounded bg-slate-200 px-2 py-0.5 hover:bg-slate-300"
        >
          {label}
        </button>
      ))}
    </span>
  </div>
);

export default ExperimentChoice;
