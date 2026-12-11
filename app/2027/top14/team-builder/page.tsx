import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { getPlayers } from '@/app/lib/players';
import { getAdminData } from '@/app/lib/adminData';
import { getExpectedResults } from '@/app/lib/expectedResults';
import lineups from '@/2027/top14/data/lineups';
import { getRoundOdds } from '@/app/lib/bookmakerOddsStore';
import { getFixtures } from '@/app/lib/resultsStore';
import NoPlayers from '../NoPlayers';
import {
  getShirtStarts,
  mergeLineups,
} from '../admin/backtest/shirtNumbers';
import { getShirtModel } from './shirtModifier';
import { getVenueModel } from './venueModifier';
import { getPriceMargins } from './priceMargin';
import { getLineupModel } from './lineupStrength';
import { getUsualHomeMargin } from '../admin/backtest/margins';
import TeamBuilder from './TeamBuilder';
import { getViewedRound } from './viewedRound';
import { getMatchesToSave } from '../weather';
import { getPitch } from '../pitch';
import { getActualMargins } from '../results';
import { getRoundWeather } from '@/app/lib/weather';
import { getMatchInfo } from '@/app/lib/matchInfoStore';
import { getSavedWeather } from '@/app/lib/weatherStore';
import { getSavedReferees } from '@/app/lib/refereeStore';
import { getSavedOutside } from '@/app/lib/outsideStore';
import { getRecentMinutes } from '../outside';

const Fantasy = async ({
  searchParams,
}: {
  // ?round=N looks at another round than the admin's
  searchParams: Promise<{ round?: string }>;
}) => {
  const session = await auth();
  if (!session?.user?.id)
    redirect('/signin?callbackUrl=/2027/top14/team-builder');
  const players = (await getPlayers(session.user.id)) as any[];
  if (players.length === 0) return <NoPlayers />;
  const admin = await getAdminData();
  const fixtures = await getFixtures();
  // everything below is for this round
  const currentRound = getViewedRound(
    (await searchParams).round,
    admin.currentRound,
    Object.keys(fixtures).map(Number),
  );
  const expected = await getExpectedResults(session.user.id);
  const initialResultsForRound = expected[String(currentRound)] ?? null;
  const teamsheets = admin.teamsheets[String(currentRound)] ?? {};
  const shirtModel = getShirtModel(
    getShirtStarts(
      players,
      mergeLineups(lineups as any, admin.teamsheets),
    ).starts.filter(
      (s) => s.round < currentRound,
    ),
  );
  const venueModel = getVenueModel(players, fixtures, currentRound);
  const priceMargins = getPriceMargins({
    players,
    fixtures,
    round: currentRound,
    teamsheets,
  });
  const lineupModel = getLineupModel({
    players,
    fixtures,
    round: currentRound,
    margins: priceMargins,
  });
  // a past round shows what was saved, and asks only for what is not
  const savedWeather =
    currentRound < admin.currentRound
      ? await getSavedWeather(currentRound)
      : {};
  const matches = fixtures[currentRound] ?? [];
  const matchInfo = await getMatchInfo(currentRound);
  const pitches = Object.fromEntries(
    matches.map((m) => [
      m.clubdom,
      getPitch(m.clubdom, matchInfo[m.clubdom]?.stadium),
    ]),
  );
  const weather = {
    ...savedWeather,
    ...(await getRoundWeather(
      currentRound < admin.currentRound
        ? getMatchesToSave(matches, savedWeather, false)
        : matches,
      matchInfo,
    )),
  };
  return (
    <TeamBuilder
      // another round starts afresh: margins, squad, filters
      key={currentRound}
      players={players}
      currentRound={currentRound}
      adminRound={admin.currentRound}
      initialResultsForRound={initialResultsForRound}
      teamsheets={teamsheets}
      shirtModel={shirtModel}
      venueModel={venueModel}
      recentMinutes={getRecentMinutes({
        players,
        fixtures,
        round: currentRound,
        outside: await getSavedOutside(),
      })}
      usualHomeMargin={getUsualHomeMargin(fixtures, currentRound)}
      bookmakerOdds={await getRoundOdds(currentRound)}
      weather={weather}
      pitches={pitches}
      referees={await getSavedReferees(currentRound)}
      actualMargins={getActualMargins(fixtures[currentRound] ?? [])}
      priceMargins={priceMargins}
      lineupModel={lineupModel}
    />
  );
};

export default Fantasy;
