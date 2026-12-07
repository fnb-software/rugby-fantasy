import ActualResult from './ActualResult';
import {
  BREAK_ROUNDS,
  getBreak,
  MIN_BREAK_PRICE,
  type Break,
} from './backAfterBreak';

// Teamsheet players the shortlists can miss for lack of a recent record. Shows
// nothing when there is none.
const ReturningPlayers = ({
  players,
  histories,
  round,
  showActual,
}: {
  // those the owner filter and the exclusions allow
  players: any[];
  // the whole snapshot by id: `players` stop before the round
  histories: Map<number, any>;
  // the round being picked
  round: number;
  // the round has stats
  showActual: boolean;
}) => {
  const returning = players
    .filter((p) => p.isTeamsheetStarter || p.isTeamsheetSub)
    .flatMap((player) => {
      const found = getBreak(histories.get(player.id) ?? player, round);
      return found ? [{ player, ...found }] : [];
    })
    .sort((a, b) => b.price - a.price);

  if (!returning.length) return null;

  return (
    <section className="rounded border border-violet-200 bg-violet-50 p-2 text-xs">
      <h2
        className="text-base font-bold"
        title={`Priced ${MIN_BREAK_PRICE} or more and no game in the last ${BREAK_ROUNDS} rounds. The price is the one their last game left, or an estimate of the opening one. A reminder: no score uses it.`}
      >
        Back after a break
      </h2>
      <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1">
        {returning.map(({ player, price, lastRound }) => (
          <li key={player.id}>
            <span className="text-sm font-medium">{player.nom}</span>{' '}
            {player.trgclub}{' '}
            <span className={player.isTeamsheetSub ? 'text-amber-700' : ''}>
              {player.isTeamsheetSub ? 'bench' : 'start'}
            </span>
            <span className="text-slate-500">
              {' '}
              · {describePrice({ price, lastRound })}
            </span>
            {showActual && (
              <span className="ml-1">
                <ActualResult actual={player.actual} />
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
};

const describePrice = ({ price, lastRound }: Break): string =>
  lastRound === undefined
    ? `~${price.toFixed(1)}, no game yet`
    : `${price.toFixed(1)}, last played round ${lastRound}`;

export default ReturningPlayers;
