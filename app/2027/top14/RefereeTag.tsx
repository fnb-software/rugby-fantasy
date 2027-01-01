import { HIGH_SCORING_REFEREES, REFEREE_POINTS } from './referees';

// Only what stands out: other referees get no tag
const RefereeTag = ({
  referee,
  included,
}: {
  referee?: string;
  // whether the starters' expected points count it
  included?: boolean;
}) =>
  referee && HIGH_SCORING_REFEREES.includes(referee) ? (
    <span
      className="rounded bg-emerald-100 px-1 text-xs text-emerald-800"
      title={`Referee ${referee}: players in their matches have scored more than expected (2025/26 and to round 11 of 2026/27). ${
        included
          ? `Starters’ expected points include +${REFEREE_POINTS}.`
          : 'The expected points do not include it.'
      }`}
    >
      high-scoring ref
    </span>
  ) : null;

export default RefereeTag;
