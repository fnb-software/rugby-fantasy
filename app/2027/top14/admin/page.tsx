import { Fragment } from 'react';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { getAdminData } from '@/app/lib/adminData';
import { getPlayers } from '@/app/lib/players';
import rounds from '@/2027/top14/data/rounds';
import CurrentRoundEditor from './CurrentRoundEditor';
import NoPlayers from '../NoPlayers';
import TeamsheetsEditor from './TeamsheetsEditor';
import BudgetSolverLink from './BudgetSolverLink';
import BookmakerOddsEditor from './BookmakerOddsEditor';
import WeatherSaver from './WeatherSaver';
import RefereeSaver from './RefereeSaver';
import OutsideImporter from './OutsideImporter';
import { getSavedOutside } from '@/app/lib/outsideStore';
import TryScorerOddsEditor from './TryScorerOddsEditor';
import { getMatchTryOdds } from '@/app/lib/tryOddsStore';
import { getRoundOdds } from '@/app/lib/bookmakerOddsStore';

const AdminPage = async () => {
  const session = await auth();
  if (!session?.user?.id) redirect('/signin?callbackUrl=/2027/top14/admin');
  if (session.user.role !== 'admin') {
    return <div className="p-6">403 — admin only.</div>;
  }
  const admin = await getAdminData();
  const { currentRound } = admin;
  const roundInfo = rounds.find(
    (r) => parseInt(String(r.journee.numero)) === currentRound,
  );
  const clubs = roundInfo
    ? Array.from(
        new Set(
          roundInfo.journee.matchs.flatMap((m) => [m.clubdom, m.clubext]),
        ),
      )
    : [];
  const players = (await getPlayers(session.user.id)) as {
    nom: string;
    nomcomplet: string;
    club: string;
    position: string;
  }[];
  const savedTeamsheets = admin.teamsheets[String(currentRound)] ?? {};
  const tryOddsMatches = await Promise.all(
    (roundInfo?.journee.matchs ?? []).map(async (m) => ({
      clubdom: m.clubdom,
      clubext: m.clubext,
      date_match: m.date_match,
      saved: (await getMatchTryOdds(currentRound, m.clubdom))?.players,
    })),
  );
  return (
    <div className="p-6 flex flex-col gap-6">
      <h1 className="text-xl font-bold">Top 14 admin</h1>
      {players.length === 0 && <NoPlayers variant="banner" />}
      <CurrentRoundEditor initial={currentRound} />
      <p className="text-sm text-gray-600">
        Best teams are saved from the{' '}
        <a className="underline" href="/2027/top14/solver">
          solver
        </a>{' '}
        page after solving a round.
      </p>
      <p className="text-sm text-gray-600">
        <a className="underline" href="/2027/top14/admin/backtest">
          Backtest
        </a>{' '}
        the player projection against past rounds.
      </p>
      <p className="text-sm text-gray-600">
        <a className="underline" href="/2027/top14/admin/backtest/margins">
          Margins
        </a>{' '}
        margin accuracy against past rounds.
      </p>
      <BudgetSolverLink />
      {/* another round starts these afresh: their state is of one round */}
      <Fragment key={currentRound}>
        <WeatherSaver currentRound={currentRound} />
        <RefereeSaver currentRound={currentRound} />
        <OutsideImporter importedAt={(await getSavedOutside()).importedAt} />
        <BookmakerOddsEditor
          currentRound={currentRound}
          initial={await getRoundOdds(currentRound)}
        />
        <TryScorerOddsEditor
          currentRound={currentRound}
          matches={tryOddsMatches}
          players={players}
        />
        <TeamsheetsEditor
          round={currentRound}
          clubs={clubs}
          players={players}
          initial={savedTeamsheets}
          tryOdds={Object.fromEntries(
            tryOddsMatches.flatMap((m) =>
              [m.clubdom, m.clubext].map((club) => [club, m.saved ?? []]),
            ),
          )}
        />
      </Fragment>
    </div>
  );
};

export default AdminPage;
