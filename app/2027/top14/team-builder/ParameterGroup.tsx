import type { ReactNode } from 'react';
import { PROMISING_TITLE } from './builderSettings';

// One role's settings under their heading, one to a line
const ParameterGroup = ({
  title,
  children,
  promising,
}: {
  title: string;
  children: ReactNode;
  promising?: ReactNode;
}) => (
  <fieldset className="flex flex-col items-start gap-1">
    <legend className="mb-1 font-bold">{title}</legend>
    {children}
    {promising && (
      <fieldset className="ml-4 flex flex-col items-start gap-1 rounded border border-dashed border-slate-300 bg-slate-50 p-2">
        <legend className="px-1 text-sm font-semibold text-slate-600">
          {PROMISING_TITLE}
        </legend>
        {promising}
      </fieldset>
    )}
  </fieldset>
);

// A Promising override. `disabledTitle` is set while its checkbox is off.
export const PromisingSelect = <T extends string>({
  label,
  value,
  options,
  title,
  disabledTitle,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  title?: string;
  disabledTitle?: string;
  onChange: (value: T) => void;
}) => (
  <label className="flex items-center gap-1" title={title}>
    {label}
    <select
      className="rounded border border-slate-300 bg-white px-1 py-0.5 disabled:opacity-50"
      value={value}
      disabled={!!disabledTitle}
      title={disabledTitle}
      onChange={(e) => onChange(e.target.value as T)}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  </label>
);

export default ParameterGroup;
