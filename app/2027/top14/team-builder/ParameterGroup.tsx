import type { ReactNode } from 'react';

// One role's settings under their heading, one to a line
const ParameterGroup = ({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) => (
  <fieldset className="flex flex-col items-start gap-1">
    <legend className="mb-1 font-bold">{title}</legend>
    {children}
  </fieldset>
);

export default ParameterGroup;
