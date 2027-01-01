import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { getPlayers } from '@/app/lib/players';
import { getAdminData } from '@/app/lib/adminData';
import { getLeaderTeamsOf, getMyTeams } from '@/app/lib/myTeams';
import { getRoundOdds } from '@/app/lib/bookmakerOddsStore';
import { getFixtures } from '@/app/lib/resultsStore';
import { getSavedWeather } from '@/app/lib/weatherStore';
import { getSavedReferees } from '@/app/lib/refereeStore';
import NoPlayers from './NoPlayers';
import Team from './Team';
import TeamsOfTheRound from './TeamsOfTheRound';

const Fantasy = async () => {
  const session = await auth();
  if (!session?.user?.id) redirect('/signin?callbackUrl=/2027/top14');
  const players = (await getPlayers(session.user.id)) as any[];
  if (players.length === 0) return <NoPlayers />;
  const admin = await getAdminData();
  const { teams, teamsNoClubLimit, teamsSecondNoClubLimit, currentRound } =
    admin;
  // the rounds already played: what you picked, the leaders, the bookmakers
  const [myTeams, leaderTeams, bookMargins, weather, referees] =
    await Promise.all([
      getMyTeams(session.user.id),
      getLeaderTeamsOf(session.user.id, players),
      getBookMargins(currentRound),
      getByRound(currentRound - 1, getSavedWeather),
      getByRound(currentRound - 1, getSavedReferees),
    ]);
  const fixtures = await getFixtures();

  return (
    <div className="w-full">
      <TeamsOfTheRound
        defaultRound={currentRound}
        bestIds={teams.map((team) => team?.teamIds ?? [])}
        comparison={{
          players,
          fixtures,
          bookMargins,
          weather,
          referees,
          myTeams,
          leaderTeams,
        }}
        teams={teams.map((team, i) =>
          team?.teamIds ? (
            <div key={i} className="flex gap-7">
              <div>
                <h3 className="font-bold">Full rules</h3>
                <Team
                  players={players}
                  teamIds={team.teamIds}
                  round={i}
                  captainId={team.captainId}
                ></Team>
              </div>
            </div>
          ) : (
            <EmptyTeam key={i} round={i}></EmptyTeam>
          ),
        )}
      ></TeamsOfTheRound>
    </div>
  );
};

const getBookMargins = async (currentRound: number) =>
  Object.fromEntries(
    await Promise.all(
      Array.from({ length: currentRound }, async (_, i) => [
        String(i + 1),
        Object.fromEntries(
          Object.entries(await getRoundOdds(i + 1)).map(([home, o]) => [
            home,
            o.margin,
          ]),
        ),
      ]),
    ),
  );

// What `read` gives for each round up to `last`, by round
const getByRound = async <T,>(
  last: number,
  read: (round: number) => Promise<T>,
) =>
  Object.fromEntries(
    await Promise.all(
      Array.from({ length: last }, async (_, i) => [
        String(i + 1),
        await read(i + 1),
      ]),
    ),
  ) as Record<string, T>;

const EmptyTeam = (props: { round: number }) => 'Awaiting round';

export default Fantasy;
