import {
  countPasses,
  isValidChoice,
  MIN_MARGIN,
  MIN_PASSES,
  MIN_TRIES_PER_80,
  TOP_RATE,
  type SupersubCheck,
} from './supersubChecks';

const STYLES = {
  pass: { icon: '✓', className: 'bg-green-100 text-green-800' },
  fail: { icon: '✗', className: 'bg-red-50 text-red-700' },
  unknown: { icon: '?', className: 'bg-slate-100 text-slate-500' },
};
const TIE_BREAK_MISSED = { icon: '–', className: 'text-slate-400' };

const TITLES: Record<SupersubCheck['key'], string> = {
  home: 'Plays at home',
  margin: `Predicted margin of ${MIN_MARGIN} or more`,
  rate: `In the top ${TOP_RATE} of teamsheet bench players by rate`,
  tries: `${MIN_TRIES_PER_80} tries or more per 80 minutes`,
  backRow: 'Tie-break only',
};

// One check; `text` is the full label, or just the value in a table column
export const CheckChip = ({
  check: { key, status, tieBreak },
  text,
}: {
  check: SupersubCheck;
  text: string;
}) => {
  const { icon, className } =
    tieBreak && status !== 'pass' ? TIE_BREAK_MISSED : STYLES[status];
  return (
    <span
      title={TITLES[key]}
      className={`inline-block whitespace-nowrap rounded px-1.5 py-0.5 ${className}`}
    >
      {icon} {text}
    </span>
  );
};

// Main checks passed, green once enough make the player a valid choice
export const PassBadge = ({ checks }: { checks: SupersubCheck[] }) => {
  const valid = isValidChoice(checks);
  return (
    <span
      title={
        valid
          ? 'A valid choice'
          : `Under ${MIN_PASSES} of the four main checks`
      }
      className={`inline-block whitespace-nowrap rounded px-1.5 py-0.5 font-bold ${
        valid ? 'bg-green-600 text-white' : 'bg-slate-100 text-slate-600'
      }`}
    >
      {countPasses(checks)}/4
    </span>
  );
};

export const SupersubChips = ({ checks }: { checks: SupersubCheck[] }) => (
  <span className="inline-flex flex-wrap gap-1 text-xs">
    {checks.map((check) => (
      <CheckChip key={check.key} check={check} text={check.label} />
    ))}
  </span>
);

export const SupersubGuide = () => (
  <>
    <p className="font-medium">Supersub checklist</p>
    <p>
      <strong>{MIN_PASSES} out of 4 is a valid choice.</strong> Bench players
      passing {MIN_PASSES} or more averaged 44 points as supersub, against 26
      for any bench player (those passing the most: 50). The top league&apos;s
      leaders often take a 3/4 player. Choose among them on what you know.
    </p>
    <ol className="list-decimal pl-5">
      <li>
        <strong>Home side, favoured by {MIN_MARGIN} or more.</strong> The top
        league&apos;s leaders nearly always take a home supersub, from a side
        favoured by about 14: the bigger the better.
      </li>
      <li>
        <strong>Top {TOP_RATE} by rate.</strong> A filter, not an order: its
        first choice did no better than the plain projection. Among bench players
        of 10+ favourites, those in the top {TOP_RATE} averaged 46 points as
        supersub, the others 27.
      </li>
      <li>
        <strong>{MIN_TRIES_PER_80} tries or more per 80 minutes.</strong> 46
        points against 32.
      </li>
      <li>
        <strong>Back row, when it is close.</strong> 44 points against 32. Usual
        minutes off the bench and usually starting made no difference.
      </li>
    </ol>
    <p>
      From rounds 2–10 only, after trying several traits, so some of it is luck:
      retest later. It does not change the solver.
    </p>
  </>
);
