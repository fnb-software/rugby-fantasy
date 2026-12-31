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

export default ParameterGroup;
