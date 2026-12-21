'use client';
import type { Dispatch, SetStateAction } from 'react';
import { EXPERIMENTS, REFERENCE, type Variant } from './experiments';

export const ALL_KEYS = EXPERIMENTS.map(({ key }) => key);

// The reference always runs, to compare with
export const getVariants = (chosen: string[]): Variant[] => [
  REFERENCE,
  ...EXPERIMENTS.filter(({ key }) => chosen.includes(key)),
];

// Which experiments, from which round: shown in the experiments section, and
// used by its solver run and by "Measure accuracy"
const ExperimentChoice = ({
  fromRound,
  setFromRound,
  chosen,
  setChosen,
  disabled,
}: {
  fromRound: number;
  setFromRound: (round: number) => void;
  chosen: string[];
  setChosen: Dispatch<SetStateAction<string[]>>;
  disabled: boolean;
}) => (
  <fieldset
    className="flex max-w-4xl flex-wrap items-center gap-x-4 gap-y-1"
    disabled={disabled}
  >
    <legend className="font-bold">
      Experiments ({chosen.length} of {ALL_KEYS.length}), from round{' '}
      <input
        type="number"
        min={2}
        value={fromRound}
        onChange={(e) => setFromRound(parseInt(e.target.value) || 2)}
        className="border rounded px-2 py-1 w-16 font-normal"
      />
    </legend>
    {EXPERIMENTS.map(({ key, label }) => (
      <label key={key} className="flex items-center gap-1">
        <input
          type="checkbox"
          checked={chosen.includes(key)}
          onChange={(e) =>
            setChosen((keys) =>
              e.target.checked
                ? [...keys, key]
                : keys.filter((other) => other !== key),
            )
          }
        />
        {label}
      </label>
    ))}
    <button
      type="button"
      onClick={() => setChosen(ALL_KEYS)}
      className="rounded bg-slate-200 px-2 py-0.5 hover:bg-slate-300"
    >
      All
    </button>
    <button
      type="button"
      onClick={() => setChosen([])}
      className="rounded bg-slate-200 px-2 py-0.5 hover:bg-slate-300"
    >
      None
    </button>
  </fieldset>
);

export default ExperimentChoice;
