// Expected minutes for one player in one role. Applied on leaving the box, so
// rows don't jump mid-typing; the usual figure or an empty box clears it.
const MinutesInput = ({
  name,
  storageKey,
  typed,
  defaultMinutes,
  onMinutes,
  disabled,
}: {
  name: string;
  // `role:id`
  storageKey: string;
  typed: number | undefined;
  defaultMinutes: number;
  onMinutes: (key: string, value: number | undefined) => void;
  disabled?: boolean;
}) => (
  <input
    type="number"
    min={0}
    max={80}
    aria-label={`Expected minutes for ${name}`}
    key={`${storageKey}:${typed ?? defaultMinutes}`}
    defaultValue={typed ?? defaultMinutes}
    disabled={disabled}
    onBlur={(e) => {
      const value = parseInt(e.target.value);
      onMinutes(
        storageKey,
        Number.isNaN(value) || value === defaultMinutes ? undefined : value,
      );
    }}
    onKeyDown={(e) => {
      if (e.key === 'Enter') e.currentTarget.blur();
    }}
    className={`w-12 rounded border px-1 text-center ${
      typed === undefined ? 'border-slate-300' : 'border-amber-400 bg-amber-100'
    }`}
  />
);

export default MinutesInput;
