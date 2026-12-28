'use client';
import { Bar, getDatasetAtEvent, getElementAtEvent } from 'react-chartjs-2';
import {
  CategoryScale,
  Chart,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
} from 'chart.js';
import countBy from 'lodash/countBy';
import sortBy from 'lodash/sortBy';
import { TEAMS } from '../bestTeams';
import rounds from '../../../../2027/top14/data/rounds';
import getDznFromStats from '../../../../2027/top14/minizinc/getDznFromStats';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { getActualAppearance } from './actualAppearance';
import SelectedPlayers from '../SelectedPlayers';
import SavedTeamsPanel from './SavedTeamsPanel';
import { dismissTeam, saveTeam, useSavedTeams } from './savedTeamsStore';
import type { SquadSnapshot } from './compareTeams';
import { getCaptainIndex, getSquadPoints } from './squadTotal';
import { solve } from '../solve';
import fantasyModel from '../../../../2027/top14/minizinc/fantasy_total.mzn';
import WantedPlayers from '../WantedPlayers';
import { assignPlayerToSlot } from '../slots';
import { getEffectiveStarterPoints } from './getEffectiveStarterPoints';
import { getSolverPool } from './getSolverPool';
import { MAX_BENCH_TRIES, MAX_TRIES } from './projectPlayer';
import { projectRoles } from './projectRoles';
import { DEFAULT_SWITCHES } from './builderSettings';
import { MARGIN_SD } from './teamPoints';
import { getBenchSplit } from './benchSplit';
import ClubNotesPanel from './ClubNotesPanel';
import PositionShortlists from './PositionShortlists';
import { getPlayersBefore } from './playersBefore';
import ReturningPlayers from './ReturningPlayers';
import { getBenchWithStarts } from './benchStarts';
import { getBreak, type Break } from './backAfterBreak';
import type { ShortlistProps } from './shortlistRows';
import { getPositionRanks } from './positionRanks';
import { getClubNotes } from './clubNotes';
import Shortlists from './Shortlists';
import { getSupersubChecker } from './supersubChecks';
import { getBaselines, getDefaultMinutes } from './shortlist';
import {
  getMinutesFactor,
  getMinutesStorageKey,
  parseStoredMinutes,
  type TypedMinutes,
} from './minutesOverride';
import { getShirtModifier, type ShirtModel } from './shirtModifier';
import { getVenueModifier, type VenueModel } from './venueModifier';
import { getRestModifier } from './restModifier';
import { isWet, WET_POINTS } from '../matchHints';
import { sortByKickOff } from '../kickOff';
import { getBenchRecord } from './benchRecord';
import {
  getLineupAdjustment,
  getLineupModifier,
  type LineupModel,
} from './lineupStrength';
import { getRoleTypicalScores } from '../admin/backtest/backtest';
import {
  getThinRecordMinutes,
  getThinRecordModifier,
  THIN_MAX_COUNT,
  THIN_WEIGHT,
} from './thinRecord';
import {
  getPriceModels,
  getPricePrior,
  getPriceShrinkModifier,
  getPriceBefore,
  PRICE_WEIGHT,
} from './priceShrink';
import { getDisciplineRates } from './disciplineRates';
import { getSlumpHint, getSlumps } from './slump';
import { filterByOwner } from './filterByOwner';
import {
  entryName,
  entryNumber,
  entryUncertain,
  getClubsWithoutTeamsheet,
  hasEntries,
  type Teamsheet,
} from '../teamsheets';
import {
  getRoundPlayerOnlyPoints,
  matchesName,
  POSITION_LABELS,
} from '../statsUtil';
import TeamResultsEditor from '../TeamResultsEditor';
import type { RoundOdds } from '../bookmakerOdds';
import type { Weather } from '../weather';
import type { Pitch } from '../pitch';

const CLUBS = [
  'TLS',
  'RCH',
  'BAY',
  'TLN',
  'UBB',
  'LYO',
  'MOR',
  'SF',
  'CAS',
  'CLE',
  'VAN',
  'R92',
  'PAU',
  'PER',
].sort();
const POSITION_ORDER = [
  'lib_arriere',
  'lib_34aile',
  'lib_34centre',
  'lib_ouverture',
  'lib_12melee',
  'lib_3emeligne',
  'lib_2emeligne',
  'lib_talonneur',
  'lib_pilier',
];

Chart.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend);

const TeamBuilder = ({
  players: snapshot,
  currentRound,
  adminRound,
  initialResultsForRound,
  teamsheets,
  shirtModel,
  venueModel,
  lineupModel,
  usualHomeMargin,
  bookmakerOdds,
  priceMargins,
  actualMargins,
  weather,
  pitches,
  referees,
  recentMinutes,
}: {
  // the whole snapshot: may hold the current round and later ones
  players: any[];
  // the round on screen: the admin's unless overridden
  currentRound: number;
  adminRound: number;
  initialResultsForRound: Record<string, number> | null;
  teamsheets: Record<string, Teamsheet>;
  shirtModel: ShirtModel;
  venueModel: VenueModel;
  lineupModel: LineupModel;
  usualHomeMargin: number | null;
  bookmakerOdds: RoundOdds;
  priceMargins: Record<string, number>;
  // of the matches already played, by home club; for display only
  actualMargins: Record<string, number>;
  // by home club; for display only
  weather: Record<string, Weather>;
  // by home club; for display only
  pitches: Record<string, Pitch>;
  referees: Record<string, string>;
  // by player id: minutes in the four weeks before the shown round, all competitions
  recentMinutes: Record<number, number>;
}) => {
  const players = snapshot;
  const allClubs = useMemo(() => CLUBS, [players]);
  const allPositions = useMemo(
    () =>
      [...new Set(players.map((p) => p.position as string))].sort(
        (a, b) =>
          (POSITION_ORDER.indexOf(a) + 1 || 99) -
          (POSITION_ORDER.indexOf(b) + 1 || 99),
      ),
    [players],
  );
  const allOwners = useMemo(
    () =>
      [...new Set(players.map((p) => p.proprietaire.nom as string))]
        .filter((owner) => owner !== undefined)
        .sort(),
    [players],
  );

  useEffect(() => {
    for (const [club, teamsheet] of Object.entries(teamsheets)) {
      const clubPlayers = players.filter((p) => p.club === club);
      for (const entry of [...teamsheet.starters, ...teamsheet.subs]) {
        const name = entryName(entry);
        if (!clubPlayers.some((p) => matchesName(p, name))) {
          console.warn(
            `Teamsheet player not matched in stats: ${club} / ${name}`,
          );
        }
      }
    }
  }, [players]);

  const router = useRouter();
  const pathname = usePathname();
  const [isChangingRound, startRoundChange] = useTransition();
  const changeRound = (round: number) =>
    startRoundChange(() =>
      router.push(
        round === adminRound ? pathname : `${pathname}?round=${round}`,
        { scroll: false },
      ),
    );
  const [club, setClub] = useState('');
  const [position, setPosition] = useState('');
  const [owner, setOwner] = useState('');
  const [maxRound, setMaxRound] = useState(0);
  // The coming round is picked from what came before it, even when the snapshot
  // already holds that round (or later ones). A past round viewed with "Count
  // stats until" needs the rounds after it, to show what happened.
  const seen = useMemo(
    () => (maxRound ? players : getPlayersBefore(players, currentRound)),
    [players, maxRound, currentRound],
  );
  const [player, setPlayer] = useState<any>(undefined);
  const [excludedStarterPlayers, setExcludedStarterPlayers] = useState<
    number[]
  >([]);
  const [excludedSubPlayers, setExcludedSubPlayers] = useState<number[]>([]);
  // Per-player bid-winner override for wanted players. Value is "__free__" or
  // a manager nom; absent key means the original `proprietaire` stands.
  const [bidWinners, setBidWinners] = useState<Record<number, string>>({});
  const [selectedPlayerIds, setSelectedPlayerIds] = useState<(number | null)[]>(
    Array(21).fill(null),
  );
  // the squad panel's budget and locks
  const [budget, setBudget] = useState<number | undefined>(undefined);
  const [lockedPlayerIds, setLockedPlayerIds] = useState<number[]>([]);
  const [lockedCaptainId, setLockedCaptainId] = useState<number | null>(null);
  const savedTeams = useSavedTeams().filter((t) => t.round === currentRound);
  const [popover, setPopover] = useState({
    visible: false,
    x: 0,
    y: 0,
    data: undefined as { label: any } | undefined,
    playerIndex: undefined as number | undefined,
    source: undefined as 'starter' | 'sub' | undefined,
  });
  const [searchModal, setSearchModal] = useState<{
    visible: boolean;
    position: any;
  }>({ visible: false, position: null });
  const [searchQuery, setSearchQuery] = useState('');
  // expected minutes typed in the shortlists, kept in this browser by round
  const [shortlistMinutes, setShortlistMinutes] = useState<TypedMinutes>({});
  const minutesKey = getMinutesStorageKey(currentRound);
  // after mounting: the server has no storage to render from
  useEffect(() => {
    setShortlistMinutes(parseStoredMinutes(localStorage.getItem(minutesKey)));
  }, [minutesKey]);
  const saveShortlistMinutes = (next: TypedMinutes) => {
    setShortlistMinutes(next);
    localStorage.setItem(minutesKey, JSON.stringify(next));
  };
  const setTypedMinutes = (key: string, value: number | undefined) => {
    const next = { ...shortlistMinutes };
    if (value === undefined) delete next[key];
    else next[key] = value;
    saveShortlistMinutes(next);
  };
  const baselines = useMemo(() => getBaselines(seen), [seen]);
  const [filterByTeamsheet, setFilterByTeamsheet] = useState(true);
  // off: it has not picked better teams in the backtest
  const [useShirtModifier, setUseShirtModifier] = useState(
    DEFAULT_SWITCHES.shirtModifier,
  );
  const [matchModifier, setMatchModifier] = useState(
    DEFAULT_SWITCHES.matchModifier,
  );
  // on, where not said otherwise in builderSettings.ts: it ranked players better
  // in the backtest
  const [useTryCap, setUseTryCap] = useState(DEFAULT_SWITCHES.tryCap);
  const [useBenchTryCap, setUseBenchTryCap] = useState(
    DEFAULT_SWITCHES.benchTryCap,
  );
  const [usePriceShrink, setUsePriceShrink] = useState(
    DEFAULT_SWITCHES.priceShrink,
  );
  const [useBenchPrice, setUseBenchPrice] = useState(
    DEFAULT_SWITCHES.benchPrice,
  );
  const [useThinModifier, setUseThinModifier] = useState(
    DEFAULT_SWITCHES.thinRecords,
  );
  const [useBenchThin, setUseBenchThin] = useState(
    DEFAULT_SWITCHES.benchThinRecords,
  );
  const [useBenchStarts, setUseBenchStarts] = useState(
    DEFAULT_SWITCHES.benchStarts,
  );
  const [useRest, setUseRest] = useState(DEFAULT_SWITCHES.rest);
  // off: still to be judged in the backtest, on the rounds from 12 on
  const [useWet, setUseWet] = useState(DEFAULT_SWITCHES.wet);
  const [useBenchWet, setUseBenchWet] = useState(DEFAULT_SWITCHES.benchWet);
  // off: better player predictions in the backtest, but no better teams
  const [useCardRelief, setUseCardRelief] = useState(
    DEFAULT_SWITCHES.cardRelief,
  );
  const [useBenchCardRelief, setUseBenchCardRelief] = useState(
    DEFAULT_SWITCHES.benchCardRelief,
  );
  // off: still to be judged in the backtest, on the rounds from 13 on
  const [useSlump, setUseSlump] = useState(DEFAULT_SWITCHES.slump);
  // off: it did better over 2025/26 and worse in 2026/27, by little either way
  const [useWinChance, setUseWinChance] = useState(DEFAULT_SWITCHES.winChance);
  const [useBenchWinChance, setUseBenchWinChance] = useState(
    DEFAULT_SWITCHES.benchWinChance,
  );
  const maxTries = useTryCap ? MAX_TRIES : undefined;
  const benchMaxTries = useBenchTryCap ? MAX_BENCH_TRIES : undefined;
  // the round still to be played goes by today's prices; both price functions get
  // the whole snapshot, which holds a past round's real prices
  const livePrices = currentRound >= adminRound;
  const priceModels = useMemo(
    () => getPriceModels(players, currentRound, { maxTries, live: livePrices }),
    [players, currentRound, maxTries, livePrices],
  );
  const benchPriceModels = useMemo(
    () =>
      getPriceModels(players, currentRound, {
        maxTries: benchMaxTries,
        role: 'sub',
        live: livePrices,
      }),
    [players, currentRound, benchMaxTries, livePrices],
  );
  const { thin: typicalScores, bench: benchTypicalScores } = useMemo(
    () =>
      getRoleTypicalScores(seen, currentRound, { maxTries, benchMaxTries }),
    [seen, currentRound, maxTries, benchMaxTries],
  );
  const [teamResultsExpected, setTeamResultsExpected] = useState<
    Record<string, number>
  >(initialResultsForRound ?? {});
  const [resultsSaveStatus, setResultsSaveStatus] = useState<
    'idle' | 'saving' | 'saved' | 'error'
  >('idle');
  const [resultsSaveError, setResultsSaveError] = useState<string | null>(null);

  const saveExpectedResults = async () => {
    setResultsSaveStatus('saving');
    setResultsSaveError(null);
    try {
      const res = await fetch('/api/expected-results', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          round: currentRound,
          results: teamResultsExpected,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `HTTP ${res.status}`);
      }
      setResultsSaveStatus('saved');
    } catch (e) {
      setResultsSaveStatus('error');
      setResultsSaveError(e instanceof Error ? e.message : 'save_failed');
    }
  };
  const [minSheetsPerPlayer, setMinSheetsPerPlayer] = useState(3);
  const [maxSheetsPerPlayer, setMaxSheetsPerPlayer] = useState<
    number | undefined
  >(undefined);

  const chartRef = useRef();
  const starterRef = useRef();
  const subRef = useRef();

  // Close popover if clicking outside the chart
  useEffect(() => {
    const handleClickOutside = () => setPopover({ ...popover, visible: false });
    window.addEventListener('click', handleClickOutside);
    return () => window.removeEventListener('click', handleClickOutside);
  }, [popover]);

  const openPopover = (
    event: React.MouseEvent,
    chart: any,
    source: 'starter' | 'sub',
  ) => {
    const points = chart.getElementsAtEventForMode(
      event.nativeEvent,
      'nearest',
      { intersect: true },
      true,
    );
    if (points.length > 0) {
      event.nativeEvent.stopPropagation();
      const firstPoint = points[0];
      const label = chart.data.labels[firstPoint.index];
      const { offsetLeft, offsetTop } = chart.canvas;
      setPopover({
        visible: true,
        x: offsetLeft + firstPoint.element.x,
        y: offsetTop + firstPoint.element.y,
        data: { label },
        playerIndex: firstPoint.index,
        source,
      });
    } else {
      setPopover((p) => ({ ...p, visible: false }));
    }
  };

  const onClickStarterPlayer = (event) => {
    const chart = starterRef.current;
    if (!chart) return;
    openPopover(event, chart, 'starter');
  };

  const onClickSubPlayer = (event) => {
    const chart = subRef.current;
    if (!chart) return;
    openPopover(event, chart, 'sub');
  };

  const onClickExcludeFromChart = () => {
    const idx = popover.playerIndex;
    if (idx === undefined) return;
    if (popover.source === 'sub') {
      setExcludedSubPlayers((players) =>
        players.concat([sortedSubPoints[idx].id]),
      );
    } else {
      setExcludedStarterPlayers((players) =>
        players.concat([sortedStarterPoints[idx].id]),
      );
    }
    setPopover((p) => ({ ...p, visible: false }));
  };

  const shownRound = maxRound ? maxRound + 1 : currentRound;
  // a hint unless "Slump" is ticked
  // counted as the starters' averages are, as in the backtest's "Slump"
  const slumps = useMemo(
    () => getSlumps(snapshot, shownRound, { maxTries }),
    [snapshot, shownRound, maxTries],
  );
  const roundInfo = rounds.find(
    (round) => parseInt(String(round.journee.numero)) === shownRound,
  );
  if (!roundInfo) {
    throw new Error(`Round not found ${shownRound}`);
  }
  // from the whole snapshot: `seen` stops before the round being picked
  const snapshotById = new Map(snapshot.map((p) => [p.id, p]));

  const benchSplits = Object.fromEntries(
    Object.entries(teamsheets).map(([name, sheet]) => [
      name,
      getBenchSplit(
        sheet,
        seen.filter((p) => p.club === name),
      ),
    ]),
  );

  const allPlayersWithPoints = seen.map((p) => {
    const getRoundOnlyPoints = getRoundPlayerOnlyPoints(p);
    const match = roundInfo?.journee.matchs.find(
      (match) => p.club === match.clubdom || p.club === match.clubext,
    );
    if (!match) {
      throw new Error(`Match not found ${p.club}`);
    }
    const isMatchHome = p.club === match.clubdom;
    const nextRound = maxRound
      ? p.stats.detail.find((round) => round.numero === maxRound + 1)
      : undefined;
    const nextRoundPoints = nextRound && getRoundOnlyPoints(nextRound);
    const starterNextRoundPoints = nextRound?.titulaire ? nextRoundPoints : 0;
    const subNextRoundPoints = nextRound?.remplacant ? nextRoundPoints : 0;
    const { projection, record, benchProjection } = projectRoles({
      player: p,
      round: currentRound,
      isMatchHome,
      // when looking at a past round, use its actual result
      margin: maxRound
        ? parseInt(String(isMatchHome ? match.but_dom : match.but_ext)) -
          parseInt(String(!isMatchHome ? match.but_dom : match.but_ext))
        : teamResultsExpected[p.club] ?? 0,
      maxRound: maxRound || undefined,
      starter: {
        tryCap: useTryCap,
        cardRelief: useCardRelief,
        winChance: useWinChance,
      },
      bench: {
        tryCap: useBenchTryCap,
        cardRelief: useBenchCardRelief,
        winChance: useBenchWinChance,
      },
    });
    const nextRoundMinutes = nextRound?.minutes;
    const actualTeamPoints =
      (projection.expectedTeamPoints * nextRoundMinutes) / 80;

    const teamsheet = teamsheets[p.club];
    const starterEntry = teamsheet?.starters.find((e) =>
      matchesName(p, entryName(e)),
    );
    const subEntry = teamsheet?.subs.find((e) => matchesName(p, entryName(e)));
    const isTeamsheetStarter = !!starterEntry;
    const isTeamsheetSub = !!subEntry;
    const entry = starterEntry ?? subEntry;
    const shirtNumber = entry ? entryNumber(entry) : undefined;
    const isTeamsheetUncertain =
      (!!starterEntry && entryUncertain(starterEntry)) ||
      (!!subEntry && entryUncertain(subEntry));
    const hasTeamsheet = hasEntries(teamsheet);
    // starters only, and only for the coming round. Worked out even when not
    // applied, to show as a hint.
    const shirt =
      isTeamsheetStarter && !maxRound
        ? getShirtModifier({
            model: shirtModel,
            playerId: p.id,
            position: p.position,
            number: shirtNumber,
            minutes: projection.starterMinutes,
          })
        : null;
    const shirtHint = shirt?.delta ?? 0;
    const shirtModifier = useShirtModifier ? shirtHint : 0;
    // only for the role on the teamsheet: someone not on it must not be given
    // a typical score
    const thinRole = isTeamsheetStarter
      ? 'starter'
      : isTeamsheetSub
      ? 'sub'
      : undefined;
    const thinCount =
      thinRole === 'starter' ? projection.startCount : projection.subCount;
    // a starter with a price line is pulled toward his price instead
    const priceModifier =
      usePriceShrink && thinRole === 'starter' && !maxRound
        ? getPriceShrinkModifier({
            average: projection.starterPlayerAverage,
            count: thinCount,
            prior: getPricePrior(
              priceModels,
              snapshotById.get(p.id) ?? p,
              currentRound,
              { live: livePrices },
            ),
          })
        : undefined;
    const slump = isTeamsheetSub ? undefined : slumps.get(p.id);
    // a bench player's starts count too, brought down to bench level
    const withStarts =
      useBenchStarts && thinRole === 'sub' && !maxRound
        ? getBenchWithStarts({
            projection: benchProjection,
            scale: 'position',
            typicalSub: benchTypicalScores[`${p.position}:sub`] ?? 0,
            typicalStarter: benchTypicalScores[`${p.position}:starter`] ?? 0,
            typicalSubMinutes: baselines[p.position].subMinutes,
          })
        : undefined;
    const startsModifier = withStarts
      ? withStarts.average - projection.subPlayerAverage
      : 0;
    // the bench average, starts counted, pulled toward the bench price line
    const benchCount = withStarts?.count ?? projection.subCount;
    const benchPricePull =
      useBenchPrice && thinRole === 'sub' && !maxRound
        ? getPriceShrinkModifier({
            average: withStarts?.average ?? projection.subPlayerAverage,
            count: benchCount,
            prior: getPricePrior(
              benchPriceModels,
              snapshotById.get(p.id) ?? p,
              currentRound,
              { live: livePrices },
            ),
          })
        : undefined;
    // the role's own thin-record switch
    const mixes = thinRole === 'starter' ? useThinModifier : useBenchThin;
    const mixed = mixes && thinRole && !maxRound ? thinRole : null;
    // either role's pull: it replaces the thin-record mix
    const pull = priceModifier ?? benchPricePull;
    const thinModifier =
      pull !== undefined
        ? pull
        : mixed
        ? getThinRecordModifier({
            average:
              thinRole === 'starter'
                ? projection.starterPlayerAverage
                : withStarts?.average ?? projection.subPlayerAverage,
            count: withStarts?.count ?? thinCount,
            typical: typicalScores[`${p.position}:${thinRole}`] ?? 0,
          })
        : 0;
    // what the match adds to a starter: the chosen modifier. Line-up price falls
    // back to home and margin for a match without two priced teamsheets.
    const lineup =
      matchModifier === 'lineup' && isTeamsheetStarter && !maxRound
        ? getLineupAdjustment(lineupModel, p)
        : null;
    const venueModifier =
      matchModifier === 'off' || !isTeamsheetStarter || maxRound
        ? 0
        : lineup
        ? getLineupModifier({
            adjustment: lineup,
            count: thinCount,
            weight:
              priceModifier !== undefined
                ? PRICE_WEIGHT
                : useThinModifier && thinCount <= THIN_MAX_COUNT
                ? THIN_WEIGHT
                : 0,
          })
        : getVenueModifier({
            model: venueModel,
            playerId: p.id,
            isHome: isMatchHome,
            margin: teamResultsExpected[p.club] ?? 0,
          });
    // a thin record's minutes are mixed like its points, and the team points
    // follow them
    const starterMinutes =
      mixed === 'starter'
        ? getThinRecordMinutes({
            minutes: projection.starterMinutes,
            count: thinCount,
            typical: baselines[p.position].starterMinutes,
          })
        : projection.starterMinutes;
    const subMinutes =
      mixed === 'sub'
        ? getThinRecordMinutes({
            minutes: projection.subMinutes,
            count: thinCount,
            typical: baselines[p.position].subMinutes,
          })
        : projection.subMinutes;
    const expectedStarterTeamPoints =
      mixed === 'starter'
        ? (projection.expectedTeamPoints * starterMinutes) / 80
        : projection.expectedStarterTeamPoints;
    const expectedSubTeamPoints =
      mixed === 'sub'
        ? (projection.expectedBenchTeamPoints * subMinutes) / 80
        : projection.expectedSubTeamPoints;
    // the projection with those figures: what every list and the solver read
    const expected = {
      ...projection,
      startCount: record.startCount,
      subCount: record.subCount,
      starterAverage: record.starterAverage,
      subAverage: record.subAverage,
      starterMinutes,
      subMinutes,
      expectedStarterTeamPoints,
      expectedSubTeamPoints,
      expectedStarterPoints:
        projection.starterPlayerAverage + expectedStarterTeamPoints,
      expectedSubPoints: projection.subPlayerAverage + expectedSubTeamPoints,
    };
    // minutes in the last four weeks, in every competition
    const restMinutes = recentMinutes[p.id];
    // worked out even when not applied, to show as a hint
    const restHint =
      isTeamsheetStarter && !maxRound && restMinutes !== undefined
        ? getRestModifier(restMinutes)
        : 0;
    const restModifier = useRest ? restHint : 0;
    // everyone at the clubs of a wet match, as the backtest's column "Wet"
    const wet = !maxRound && isWet(weather[match.clubdom]);
    const wetModifier = useWet && wet ? WET_POINTS : 0;
    const benchWetModifier = useBenchWet && wet ? WET_POINTS : 0;
    const slumpHint =
      slump &&
      getSlumpHint(
        slump,
        priceModifier === undefined
          ? undefined
          : { count: thinCount, weight: PRICE_WEIGHT },
      );
    const slumpModifier =
      useSlump && !maxRound ? slumpHint?.points ?? 0 : 0;
    const starterPoints =
      expected.expectedStarterPoints +
      slumpModifier +
      shirtModifier +
      venueModifier +
      restModifier +
      wetModifier +
      (thinRole === 'starter' ? thinModifier : 0);
    const subPoints =
      expected.expectedSubPoints +
      startsModifier +
      benchWetModifier +
      (thinRole === 'sub' ? thinModifier : 0);
    // a past round keeps its own figures
    const typedStarterMinutes = maxRound
      ? undefined
      : shortlistMinutes[`starter:${p.id}`];
    const typedSubMinutes = maxRound
      ? undefined
      : shortlistMinutes[`sub:${p.id}`];
    const usual = { ...p, ...expected };
    const defaultStarterMinutes = getDefaultMinutes(
      usual,
      'starter',
      baselines[p.position],
    );
    const defaultSubMinutes = getDefaultMinutes(
      usual,
      'sub',
      baselines[p.position],
    );
    const starterFactor = getMinutesFactor(
      typedStarterMinutes,
      defaultStarterMinutes,
    );
    const subFactor = getMinutesFactor(typedSubMinutes, defaultSubMinutes);

    const bidWinner = bidWinners[p.id];
    const proprietaire =
      bidWinner === undefined
        ? p.proprietaire
        : bidWinner === '__free__'
        ? { id: '', nom: undefined }
        : { id: bidWinner, nom: bidWinner };

    return {
      ...p,
      // for display only: no score or solver input may use it
      actual: getActualAppearance(snapshotById.get(p.id), shownRound),
      proprietaire,
      isTeamsheetStarter,
      isTeamsheetSub,
      shirtNumber,
      shirtModifier,
      shirtHint,
      venueModifier,
      restModifier,
      restHint,
      restMinutes,
      wetModifier,
      benchWetModifier,
      fromLineups: !!lineup,
      thinModifier,
      // which of the two mixes the modifier is
      pulledToPrice: pull !== undefined,
      // a pulled bench average counts the starts too
      thinCount: benchPricePull !== undefined ? benchCount : thinCount,
      startsModifier,
      isMatchHome,
      usualShirtNumber: shirt?.usualNumber,
      otherShirtNumbers: shirt?.otherNumbers,
      // only official lineups come with numbers
      isProbableSheet: !!entry && !shirtNumber,
      isTeamsheetUncertain,
      hasTeamsheet,
      benchSplit: benchSplits[p.club],
      benchRecord: getBenchRecord(p.stats?.detail ?? [], shownRound),
      ...expected,
      typedStarterMinutes,
      typedSubMinutes,
      defaultStarterMinutes,
      defaultSubMinutes,
      starterFactor,
      subFactor,
      expectedSubPoints: subPoints * subFactor,
      expectedStarterPoints: getEffectiveStarterPoints({
        filterByTeamsheet,
        hasTeamsheet,
        isTeamsheetStarter,
        isTeamsheetSub,
        expectedStarterPoints: starterPoints * starterFactor,
        expectedSubPoints: subPoints * subFactor,
      }),
      actualTeamPoints,
      starterNextRoundPoints,
      nextRoundMinutes,
      subNextRoundPoints,
      ...getDisciplineRates(p.stats.detail, shownRound),
      slump: slumpHint,
      slumpModifier,
      // whether the slump's averages count one try a match at most
      slumpCapped: useTryCap,
      // a past round's budget goes by the prices of the time
      valeur:
        shownRound < adminRound
          ? getPriceBefore(snapshotById.get(p.id), shownRound)
          : p.valeur,
    };
  });

  const hasActuals = allPlayersWithPoints.some((p) => p.actual);
  const actualTooltip = (p: (typeof allPlayersWithPoints)[number]) =>
    hasActuals
      ? [
          `${'Actual'.padEnd(13)}${
            p.actual
              ? `${p.actual.points} pts in ${p.actual.minutes}' (${
                  p.actual.started ? 'start' : 'bench'
                })`
              : '–'
          }`,
        ]
      : [];

  const clubsWithoutTeamsheet = getClubsWithoutTeamsheet(
    roundInfo.journee.matchs,
    teamsheets,
  );
  const unpricedClubs: string[] = roundInfo.journee.matchs
    .flatMap((m) => [m.clubdom, m.clubext])
    .filter((name) => lineupModel.next[name] === undefined);
  const filteredOwner = filterByOwner(allPlayersWithPoints, owner);
  const filteredClubPlayers = club
    ? filteredOwner.filter((p) => p.trgclub === club)
    : filteredOwner;
  const playersWithPoints = position
    ? filteredClubPlayers.filter((p) => p.position === position)
    : filteredClubPlayers;

  const playersWithPointsAndTeamsheet = filterByTeamsheet
    ? playersWithPoints.filter((p) => p.isTeamsheetStarter || p.isTeamsheetSub)
    : playersWithPoints;

  const sortedStarterPoints = sortBy(
    playersWithPointsAndTeamsheet.filter(
      (p) =>
        p.startCount >= minSheetsPerPlayer &&
        (maxSheetsPerPlayer === undefined ||
          p.startCount <= maxSheetsPerPlayer) &&
        !excludedStarterPlayers.includes(p.id) &&
        (!filterByTeamsheet || p.isTeamsheetStarter),
    ),
    (p) => -p.expectedStarterPoints,
  ).slice(0, 40);
  const sortedSubPoints = sortBy(
    playersWithPointsAndTeamsheet.filter(
      (p) =>
        p.subCount >= minSheetsPerPlayer &&
        (maxSheetsPerPlayer === undefined ||
          p.subCount <= maxSheetsPerPlayer) &&
        !excludedSubPlayers.includes(p.id) &&
        (!filterByTeamsheet || p.isTeamsheetSub),
    ),
    (p) => -p.expectedSubPoints,
  ).slice(0, 40);

  // Resolve from the unfiltered list so a player who was added (e.g. a
  // wanted player owned by another manager) still renders even if the
  // current owner/club/position filters would hide them.
  const selectedPlayers = selectedPlayerIds.map((id) =>
    id == null ? null : allPlayersWithPoints.find((p) => p.id === id) ?? null,
  );

  const checkSupersub = getSupersubChecker({
    players: allPlayersWithPoints,
    margins: teamResultsExpected,
    minutes: shortlistMinutes,
  });
  const supersub = selectedPlayers[15];

  const addPlayerToSlots = (
    ids: (number | null)[],
    player: any,
    slotIndex?: number,
  ): (number | null)[] => {
    const resolved = ids.map((id) =>
      id == null ? null : allPlayersWithPoints.find((p) => p.id === id) ?? null,
    );
    return assignPlayerToSlot({ slots: resolved, player, slotIndex }).map(
      (p: any) => p?.id ?? null,
    );
  };

  // the squad and settings on screen, as saved for comparison
  const getSnapshot = (): SquadSnapshot => {
    const picked = selectedPlayers.slice(0, 18);
    const ids = picked.map((p) => p?.id ?? null);
    const captainIndex = getCaptainIndex(selectedPlayers, lockedCaptainId);
    return {
      ids,
      points: getSquadPoints(selectedPlayers, captainIndex),
      price: picked.reduce((sum, p) => sum + (Number(p?.valeur) || 0), 0),
      settings: {
        filterByTeamsheet,
        shirtModifier: useShirtModifier,
        matchModifier,
        tryCap: useTryCap,
        benchTryCap: useBenchTryCap,
        priceShrink: usePriceShrink,
        benchPrice: useBenchPrice,
        thinRecords: useThinModifier,
        benchThinRecords: useBenchThin,
        benchStarts: useBenchStarts,
        rest: useRest,
        wet: useWet,
        benchWet: useBenchWet,
        cardRelief: useCardRelief,
        benchCardRelief: useBenchCardRelief,
        slump: useSlump,
        winChance: useWinChance,
        benchWinChance: useBenchWinChance,
        owner,
        maxRound: maxRound || 0,
        budget,
        // a lock on a player who is not in the squad does nothing
        lockedIds: lockedPlayerIds.filter((id) => ids.includes(id)),
        excludedStarterIds: excludedStarterPlayers,
        excludedSubIds: excludedSubPlayers,
        reserveIds: selectedPlayers.slice(18).flatMap((p) => (p ? [p.id] : [])),
        typedMinutes: shortlistMinutes,
        margins: teamResultsExpected,
        bidWinners: Object.fromEntries(
          Object.entries(bidWinners).filter(([id, winner]) => {
            const owner = snapshotById.get(Number(id))?.proprietaire;
            return winner === '__free__'
              ? owner?.id !== ''
              : winner !== owner?.nom;
          }),
        ),
      },
    };
  };

  const resolvePopoverPlayer = () => {
    const idx = popover.playerIndex;
    if (idx === undefined) return undefined;
    const list =
      popover.source === 'sub' ? sortedSubPoints : sortedStarterPoints;
    return playersWithPoints.find((p) => p.id === list[idx].id);
  };

  const onClickAddStarterPlayer = () => {
    const playerWithPoints = resolvePopoverPlayer();
    if (!playerWithPoints) return;
    setSelectedPlayerIds((ids) => addPlayerToSlots(ids, playerWithPoints));
    setPopover((p) => ({ ...p, visible: false }));
  };

  const onClickAddSubPlayer = () => {
    const playerWithPoints = resolvePopoverPlayer();
    if (!playerWithPoints) return;
    setSelectedPlayerIds((ids) => {
      const emptySubIdx = [16, 17].find((i) => !ids[i]);
      return emptySubIdx !== undefined
        ? addPlayerToSlots(ids, playerWithPoints, emptySubIdx)
        : ids;
    });
    setPopover((p) => ({ ...p, visible: false }));
  };

  const onClickAddSupersub = () => {
    const playerWithPoints = resolvePopoverPlayer();
    if (!playerWithPoints) return;
    setSelectedPlayerIds((ids) => addPlayerToSlots(ids, playerWithPoints, 15));
    setPopover((p) => ({ ...p, visible: false }));
  };

  const toggle = (
    label: string,
    checked: boolean,
    onChange: (checked: boolean) => void,
    title?: string,
  ) => (
    <label className="flex items-center gap-1" title={title}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
  const resettable = (text: string, count: number, reset: () => void) => (
    <span className="flex items-center gap-1">
      {count} {text}
      <button
        className="rounded bg-slate-200 px-2 py-0.5 hover:bg-slate-300 disabled:opacity-40"
        disabled={count === 0}
        onClick={reset}
      >
        Reset
      </button>
    </span>
  );

  const breaks = new Map<number, Break>(
    (maxRound ? [] : allPlayersWithPoints).flatMap((p) => {
      const found = getBreak(snapshotById.get(p.id) ?? p, currentRound);
      return found ? [[p.id, found] as const] : [];
    }),
  );
  const shortlistProps: ShortlistProps = {
    breaks,
    round: currentRound,
    showActual: hasActuals,
    players: allPlayersWithPoints,
    margins: teamResultsExpected,
    weatherByClub: Object.fromEntries(
      (roundInfo.journee.matchs as any[]).flatMap((m) =>
        weather[m.clubdom]
          ? [
              [m.clubdom, weather[m.clubdom]],
              [m.clubext, weather[m.clubdom]],
            ]
          : [],
      ),
    ),
    minutes: shortlistMinutes,
    onMinutes: setTypedMinutes,
    checkSupersub,
    selectedSupersubId: supersub?.id,
    onSetSupersub: (player) =>
      setSelectedPlayerIds((ids) =>
        // a player can only sit in one slot
        addPlayerToSlots(
          ids.map((id) => (id === player.id ? null : id)),
          player,
          15,
        ),
      ),
    onExcludeStarter: (player) =>
      setExcludedStarterPlayers((players) => players.concat([player.id])),
    onExcludeSub: (player) =>
      setExcludedSubPlayers((players) => players.concat([player.id])),
  };

  return (
    // wider than the layout's centred column, which would spill off the left
    <div className="flex w-[calc(100vw-3rem)] flex-col gap-6 lg:w-[calc(100vw-13rem)]">
      <nav className="flex flex-wrap gap-3 text-sm text-blue-700">
        {[
          ['margins', 'Margins'],
          ['charts', 'Charts'],
          ['supersub', 'Supersub'],
          ['captain', 'Captain'],
          ['squad', 'Squad'],
        ].map(([id, label]) => (
          <a key={id} href={`#${id}`} className="hover:underline">
            {label}
          </a>
        ))}
      </nav>

      <div className="flex flex-col gap-2 rounded-lg bg-white p-3 text-sm">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <label title="Look at another round. Not saved">
            Round{` `}
            <select
              className="rounded border border-slate-300 bg-white px-1 py-0.5"
              value={currentRound}
              disabled={isChangingRound}
              onChange={(e) => changeRound(Number(e.target.value))}
            >
              {rounds.map((r) => {
                const number = parseInt(String(r.journee.numero));
                return (
                  <option key={number} value={number}>
                    {number}
                    {number === adminRound ? ' (current)' : ''}
                  </option>
                );
              })}
            </select>
            {isChangingRound && (
              <span className="ml-1 text-slate-500">Loading…</span>
            )}
          </label>
          <label title="Charts only">
            Team{` `}
            <select className="rounded border border-slate-300 bg-white px-1 py-0.5" onChange={(e) => setClub(e.target.value)}>
              <option label={'All'} value={''}></option>
              {allClubs.map((club) => (
                <option label={club} value={club}></option>
              ))}
            </select>
          </label>
          <label title="Charts only">
            Position{` `}
            <select className="rounded border border-slate-300 bg-white px-1 py-0.5" onChange={(e) => setPosition(e.target.value)}>
              <option label={'All'} value={''}></option>
              {allPositions.map((position) => (
                <option
                  label={POSITION_LABELS[position] ?? position}
                  value={position}
                ></option>
              ))}
            </select>
          </label>
          <label title="Limits the charts, shortlists and solver">
            Owner{` `}
            <select className="rounded border border-slate-300 bg-white px-1 py-0.5" onChange={(e) => setOwner(e.target.value)}>
              <option label={'All'} value={''}></option>
              <option label={'Free'} value={'__free__'}></option>
              {allOwners.map((owner) => (
                <option label={owner} value={owner}></option>
              ))}
              {allOwners.map((owner) => (
                <option
                  label={`${owner} + free`}
                  value={`free__${owner}`}
                ></option>
              ))}
            </select>
          </label>
          <label>
            Count stats until{` `}
            <select
              className="rounded border border-slate-300 bg-white px-1 py-0.5"
              onChange={(e) => setMaxRound(parseInt(e.target.value))}
            >
              <option label={'All'} value={undefined}></option>
              {TEAMS.map((_, i) => (
                <option label={`Round ${i + 1}`} value={i + 1}></option>
              )).toReversed()}
            </select>
          </label>
          <span className="text-slate-500">
            {playersWithPointsAndTeamsheet.length} players
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-100 pt-2">
          {toggle(
            'Filter by teamsheet',
            filterByTeamsheet,
            setFilterByTeamsheet,
          )}
          {toggle(
            'Shirt number modifier (starters)',
            useShirtModifier,
            setUseShirtModifier,
            'Adjusts starters whose shirt number today differs from their usual one',
          )}
          <label
            className="flex items-center gap-1"
            title="Adjusts starters for the match. Home and margin: playing at home or away and your predicted margin, compared with their earlier starts. Line-up price: what the two teamsheets are worth, with each earlier start corrected for the line-ups of that match"
          >
            Match modifier (starters)
            <select
              className="rounded border border-slate-300 bg-white px-1 py-0.5"
              value={matchModifier}
              onChange={(e) =>
                setMatchModifier(e.target.value as typeof matchModifier)
              }
            >
              <option value="off">Off</option>
              <option value="venue">Home and margin</option>
              <option value="lineup">Line-up price</option>
            </select>
          </label>
          {toggle(
            'Try cap (starters)',
            useTryCap,
            setUseTryCap,
            'Counts no more than one try per match in a starter’s average: more is mostly luck. Team points are unchanged',
          )}
          {toggle(
            'Try cap (bench)',
            useBenchTryCap,
            setUseBenchTryCap,
            'Counts no more than half a try per match in a bench score: a try in a few minutes inflates a short record. Team points are unchanged',
          )}
          {toggle(
            'Price pull (starters)',
            usePriceShrink,
            setUsePriceShrink,
            'Mixes a starter’s average with what his price implies for his position, counted as 5 matches: a cheap player doing well is mostly luck. Replaces the thin-record mix for starters with a price',
          )}
          {toggle(
            'Price pull (bench)',
            useBenchPrice,
            setUseBenchPrice,
            'Mixes a bench player’s average, starts included, with what the price implies for a bench player of that position, counted as 5 matches. Replaces the thin-record mix for bench players with a price',
          )}
          {toggle(
            'Blending for thin records (starters)',
            useThinModifier,
            setUseThinModifier,
            'Mixes the average of a starter with 0 or 1 earlier start with the typical score for their position',
          )}
          {toggle(
            'Blending for thin records (bench)',
            useBenchThin,
            setUseBenchThin,
            'Mixes the average of a bench player with 0 or 1 earlier appearance, starts counted with “Bench starts”, with the typical score for their position',
          )}
          {toggle(
            'Bench starts',
            useBenchStarts,
            setUseBenchStarts,
            'A bench player’s average takes in their starts too, each counted for the typical bench score over the typical start score of the position',
          )}
          {toggle(
            'Rest, minutes in the last 28 days (starters)',
            useRest,
            setUseRest,
            'Takes a point from a starter for each 80 minutes above 120 played in the four weeks before the match, in the Top 14, Europe and internationals (run “Import matches” on the admin page for the last two), and gives it for fewer: players with a heavy load scored a little less than projected',
          )}
          {toggle(
            `Rain, ${WET_POINTS} in a wet match (starters)`,
            useWet,
            setUseWet,
            'Takes points from every starter of a match with 0.5 mm of rain or more (the forecast, for a match to come)',
          )}
          {toggle(
            `Rain, ${WET_POINTS} in a wet match (bench)`,
            useBenchWet,
            setUseBenchWet,
            'Takes points from every bench player of a match with 0.5 mm of rain or more (the forecast, for a match to come)',
          )}
          {toggle(
            'Forgive the first card (starters)',
            useCardRelief,
            setUseCardRelief,
            'With a red or orange card this season, the first such match is left out of the player’s average as a starter. Otherwise the first yellow card’s 10 points are given back',
          )}
          {toggle(
            'Forgive the first card (bench)',
            useBenchCardRelief,
            setUseBenchCardRelief,
            'The same for the player’s bench score, starts counted in it included',
          )}
          {toggle(
            'Slump, 3/4 on the last 2 starts (starters)',
            useSlump,
            setUseSlump,
            'Takes points from a starter in the best tenth of their position whose last 2 starts average 60% of their average or less: three quarters of the gap, after the price pull',
          )}
          {toggle(
            'Win bonus by chance of winning (starters)',
            useWinChance,
            setUseWinChance,
            `Weights the team points of a win, draw or loss by their chance around the margin (spread of ${MARGIN_SD} points), instead of giving a side predicted to win by 1 the whole win bonus`,
          )}
          {toggle(
            'Win bonus by chance of winning (bench)',
            useBenchWinChance,
            setUseBenchWinChance,
            'The same for bench scores',
          )}
          {resettable(
            'starters excluded',
            excludedStarterPlayers.length,
            () => setExcludedStarterPlayers([]),
          )}
          {resettable('subs excluded', excludedSubPlayers.length, () =>
            setExcludedSubPlayers([]),
          )}
          {resettable(
            'with typed minutes',
            Object.keys(shortlistMinutes).length,
            () => saveShortlistMinutes({}),
          )}
        </div>
      </div>
      {currentRound !== adminRound && (
        <div className="rounded border border-sky-300 bg-sky-50 p-3 text-sm text-sky-900">
          <strong>
            Looking at round {currentRound}, not the current round {adminRound}.
          </strong>{' '}
          {currentRound < adminRound
            ? 'Owners are today’s. Prices are those of the round, estimated for a player who had not played for a while.'
            : 'Prices and owners are today’s.'}
        </div>
      )}
      {matchModifier === 'lineup' && !maxRound && unpricedClubs.length > 0 && (
        <div
          role="alert"
          className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
        >
          <strong>No line-up price for {unpricedClubs.join(', ')}.</strong> Their
          starters get the home and margin modifier instead.
        </div>
      )}
      {filterByTeamsheet && clubsWithoutTeamsheet.length > 0 && (
        <div
          role="alert"
          className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
        >
          <strong>No teamsheet for {clubsWithoutTeamsheet.join(', ')}.</strong>{' '}
          Their players are left out of the charts and the solver unless locked.
        </div>
      )}
      {!maxRound && (
        <section id="margins" className="flex scroll-mt-16 flex-col gap-2">
          <h2 className="text-base font-bold">Match margins</h2>
          <TeamResultsEditor
            matches={roundInfo.journee.matchs}
            teamResultsExpected={teamResultsExpected}
            usualHomeMargin={usualHomeMargin}
            bookmakerOdds={bookmakerOdds}
            priceMargins={priceMargins}
            actualMargins={actualMargins}
            weather={weather}
            pitches={pitches}
            referees={referees}
            onChange={(next) => {
              setTeamResultsExpected(next);
              setResultsSaveStatus('idle');
            }}
          />
          <div className="flex items-center gap-2">
            <button
              onClick={saveExpectedResults}
              disabled={resultsSaveStatus === 'saving'}
              className="rounded px-3 py-1 bg-emerald-500 text-white disabled:opacity-50"
            >
              {resultsSaveStatus === 'saving'
                ? 'Saving…'
                : `Save expected results for round ${currentRound}`}
            </button>
            {resultsSaveStatus === 'saved' && (
              <span className="text-emerald-700 text-sm">Saved</span>
            )}
            {resultsSaveStatus === 'error' && (
              <span className="text-red-700 text-sm">{resultsSaveError}</span>
            )}
          </div>
        </section>
      )}
      <section id="charts" className="scroll-mt-16">
      <details className="rounded border border-slate-200 p-2">
      <summary className="cursor-pointer text-base font-bold">Charts</summary>
      <div className="mt-2 flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <label>
          Min teamsheets per player{` `}
          <input
            type="number"
            min={0}
            value={minSheetsPerPlayer}
            onChange={(e) =>
              setMinSheetsPerPlayer(parseInt(e.target.value) || 0)
            }
            className="border border-slate-200 rounded px-2 py-1 w-16 text-sm"
          />
        </label>
        {` `}
        <label>
          Max{` `}
          <input
            type="number"
            min={0}
            value={maxSheetsPerPlayer ?? ''}
            onChange={(e) =>
              setMaxSheetsPerPlayer(
                e.target.value ? parseInt(e.target.value) : undefined,
              )
            }
            className="border border-slate-200 rounded px-2 py-1 w-16 text-sm"
          />
        </label>
      </div>
      <h3 className="text-sm font-medium">Starters</h3>
      <div className="h-[500px] w-full rounded-lg bg-white p-2">
        <Bar
          ref={starterRef}
          onClick={onClickStarterPlayer}
          data={{
            labels: sortedStarterPoints.map(
              (player) =>
                `${player.nom}${
                  player.hasTeamsheet &&
                  !player.isTeamsheetStarter &&
                  !player.isTeamsheetSub
                    ? ' ⚠️'
                    : ''
                }${player.isTeamsheetUncertain ? ' ❓' : ''} - ${
                  player.proprietaire?.id === ''
                    ? '🟢'
                    : player.proprietaire?.nom ?? ''
                }`,
            ),
            datasets: maxRound
              ? [
                  {
                    label: 'Max round starter player points',
                    data: sortedStarterPoints.map(
                      (p) => p.starterNextRoundPoints,
                    ),
                    borderWidth: 1,
                  },
                  {
                    label: 'Actual team points',
                    data: sortedStarterPoints.map((p) => p.actualTeamPoints),
                    borderWidth: 1,
                    backgroundColor: 'yellow',
                  },
                ]
              : [
                  {
                    label: 'Starter player points',
                    data: sortedStarterPoints.map(
                      (p) => p.starterPlayerAverage * p.starterFactor,
                    ),
                    borderWidth: 1,
                  },
                  {
                    label: 'Expected team points',
                    data: sortedStarterPoints.map(
                      (p) => p.expectedStarterTeamPoints * p.starterFactor,
                    ),
                    borderWidth: 1,
                    backgroundColor: 'yellow',
                  },
                  {
                    label: 'Shirt number modifier',
                    data: sortedStarterPoints.map(
                      (p) => p.shirtModifier * p.starterFactor,
                    ),
                    borderWidth: 1,
                    backgroundColor: 'green',
                  },
                  {
                    label: 'Match modifier',
                    data: sortedStarterPoints.map(
                      (p) => p.venueModifier * p.starterFactor,
                    ),
                    borderWidth: 1,
                    backgroundColor: 'orange',
                  },
                  {
                    label: 'Price / thin record modifier',
                    data: sortedStarterPoints.map((p) =>
                      p.isTeamsheetStarter ? p.thinModifier * p.starterFactor : 0,
                    ),
                    borderWidth: 1,
                    backgroundColor: 'gray',
                  },
                  {
                    label: 'Rest',
                    data: sortedStarterPoints.map(
                      (p) => p.restModifier * p.starterFactor,
                    ),
                    borderWidth: 1,
                    backgroundColor: 'purple',
                  },
                  {
                    label: 'Slump',
                    data: sortedStarterPoints.map(
                      (p) => p.slumpModifier * p.starterFactor,
                    ),
                    borderWidth: 1,
                    backgroundColor: 'goldenrod',
                  },
                  {
                    label: 'Rain',
                    data: sortedStarterPoints.map(
                      (p) => p.wetModifier * p.starterFactor,
                    ),
                    borderWidth: 1,
                    backgroundColor: 'steelblue',
                  },
                ],
          }}
          options={{
            maintainAspectRatio: false,
            scales: {
              x: {
                stacked: true, // Groups the bars together
              },
              y: {
                stacked: true, // Stacks the values vertically
              },
            },
            plugins: {
              legend: { display: true },
              tooltip: {
                callbacks: {
                  title: (items) => {
                    const p = sortedStarterPoints[items[0].dataIndex];
                    const f = (k: string) => k.padEnd(13);
                    return [
                      p.nom,
                      `${f('Position')}${
                        POSITION_LABELS[p.position] ?? p.position
                      }`,
                      `${f('Club')}${p.trgclub}`,
                      `${f('Owner')}${
                        p.proprietaire?.id === ''
                          ? '🟢 free'
                          : p.proprietaire?.nom ?? ''
                      }`,
                      `${f('Starts')}${p.startCount}`,
                      `${f('Avg minutes')}${Math.round(p.starterMinutes)}`,
                      ...actualTooltip(p),
                      ...(p.avgPenalties
                        ? [`${f('Pen/80min')}${p.avgPenalties}`]
                        : []),
                      ...(p.avgYellowCards
                        ? [`${f('Yellow/80min')}${p.avgYellowCards}`]
                        : []),
                      ...(p.avgOrangeCards
                        ? [`${f('Orange/80min')}${p.avgOrangeCards}`]
                        : []),
                      ...(p.avgRedCards
                        ? [`${f('Red/80min')}${p.avgRedCards}`]
                        : []),
                    ];
                  },
                },
              },
            },
          }}
        />
      </div>
      <h3 className="text-sm font-medium">Bench</h3>
      <div className="h-[500px] w-full rounded-lg bg-white p-2">
        <Bar
          ref={subRef}
          onClick={onClickSubPlayer}
          data={{
            labels: sortedSubPoints.map(
              (player) =>
                `${player.nom}${
                  player.hasTeamsheet &&
                  !player.isTeamsheetStarter &&
                  !player.isTeamsheetSub
                    ? ' ⚠️'
                    : ''
                }${player.isTeamsheetUncertain ? ' ❓' : ''} - ${
                  player.proprietaire?.id === ''
                    ? '🟢'
                    : player.proprietaire?.nom ?? ''
                }`,
            ),
            datasets: maxRound
              ? [
                  {
                    label: 'Max round sub player points',
                    data: sortedSubPoints.map((p) => p.subNextRoundPoints),
                    borderWidth: 1,
                  },
                  {
                    label: 'Actual team points',
                    data: sortedSubPoints.map((p) => p.actualTeamPoints),
                    borderWidth: 1,
                    backgroundColor: 'yellow',
                  },
                ]
              : [
                  {
                    label: 'Sub player points',
                    data: sortedSubPoints.map(
                      (p) => p.subPlayerAverage * p.subFactor,
                    ),
                    borderWidth: 1,
                  },
                  {
                    label: 'Expected team points',
                    data: sortedSubPoints.map(
                      (p) => p.expectedSubTeamPoints * p.subFactor,
                    ),
                    borderWidth: 1,
                    backgroundColor: 'yellow',
                  },
                  {
                    label: 'Starts / thin record modifier',
                    data: sortedSubPoints.map((p) =>
                      p.isTeamsheetStarter
                        ? 0
                        : (p.startsModifier + p.thinModifier) * p.subFactor,
                    ),
                    borderWidth: 1,
                    backgroundColor: 'gray',
                  },
                  {
                    label: 'Rain',
                    data: sortedSubPoints.map(
                      (p) => p.benchWetModifier * p.subFactor,
                    ),
                    borderWidth: 1,
                    backgroundColor: 'steelblue',
                  },
                ],
          }}
          options={{
            maintainAspectRatio: false,
            scales: {
              x: {
                stacked: true, // Groups the bars together
              },
              y: {
                stacked: true, // Stacks the values vertically
              },
            },
            plugins: {
              legend: { display: true },
              tooltip: {
                callbacks: {
                  title: (items) => {
                    const p = sortedSubPoints[items[0].dataIndex];
                    const f = (k: string) => k.padEnd(13);
                    return [
                      p.nom,
                      `${f('Position')}${
                        POSITION_LABELS[p.position] ?? p.position
                      }`,
                      `${f('Club')}${p.trgclub}`,
                      `${f('Owner')}${
                        p.proprietaire?.id === ''
                          ? '🟢 free'
                          : p.proprietaire?.nom ?? ''
                      }`,
                      `${f('Subs')}${p.subCount}`,
                      `${f('Avg minutes')}${Math.round(p.subMinutes)}`,
                      ...actualTooltip(p),
                      ...(p.avgPenalties
                        ? [`${f('Pen/80min')}${p.avgPenalties}`]
                        : []),
                      ...(p.avgYellowCards
                        ? [`${f('Yellow/80min')}${p.avgYellowCards}`]
                        : []),
                      ...(p.avgOrangeCards
                        ? [`${f('Orange/80min')}${p.avgOrangeCards}`]
                        : []),
                      ...(p.avgRedCards
                        ? [`${f('Red/80min')}${p.avgRedCards}`]
                        : []),
                    ];
                  },
                },
              },
            },
          }}
        />
      </div>
      </div>
      </details>
      </section>
      {!maxRound && (
        <ClubNotesPanel
          notes={sortByKickOff(roundInfo.journee.matchs)
            .flatMap((m: any) => [m.clubdom, m.clubext])
            .map((club: string) =>
              getClubNotes(
                allPlayersWithPoints as any,
                club,
                hasEntries(teamsheets[club]),
              ),
            )}
        />
      )}
      {!maxRound && (
        <ReturningPlayers
          {...shortlistProps}
          availablePlayers={filteredOwner.filter(
            (p) =>
              !(p.isTeamsheetStarter
                ? excludedStarterPlayers
                : excludedSubPlayers
              ).includes(p.id),
          )}
        />
      )}
      {!maxRound && (
        <PositionShortlists
          {...shortlistProps}
          availablePlayers={filteredOwner.filter(
            (p) => !excludedStarterPlayers.includes(p.id),
          )}
          selectedIds={selectedPlayerIds}
        />
      )}
      <Shortlists
        {...shortlistProps}
        availablePlayers={filteredOwner}
        excludedStarterIds={excludedStarterPlayers}
        excludedSubIds={excludedSubPlayers}
      />
      <section id="squad" className="flex scroll-mt-16 flex-col gap-2">
        <h2 className="text-base font-bold">Squad</h2>
        <SelectedPlayers
          players={selectedPlayers}
          ranks={getPositionRanks(allPlayersWithPoints)}
          margins={teamResultsExpected}
          supersubChecks={supersub ? checkSupersub(supersub) : undefined}
          filterByTeamsheet={filterByTeamsheet}
          showActual={hasActuals}
          onMinutes={setTypedMinutes}
          budget={budget}
          setBudget={setBudget}
          lockedPlayerIds={lockedPlayerIds}
          setLockedPlayerIds={setLockedPlayerIds}
          lockedCaptainId={lockedCaptainId}
          setLockedCaptainId={setLockedCaptainId}
          onSave={() => saveTeam(currentRound, getSnapshot())}
          // a past round keeps its own figures
          minutesDisabled={!!maxRound}
          removePlayer={(player) => {
            setSelectedPlayerIds((ids) =>
              ids.map((id) => (id === player.id ? null : id)),
            );
          }}
          onSolveTeam={async ({ lockedPlayers, budget }) => {
            const reservePlayers = selectedPlayers
              .slice(18, 21)
              .filter((p): p is NonNullable<typeof p> => !!p);
            const teamLockedPlayers = lockedPlayers.filter(
              ({ index }) => index < 18,
            );
            const adjustedBudget =
              budget != null
                ? budget -
                  reservePlayers.reduce((sum, p) => sum + (p.valeur || 0), 0)
                : undefined;
            const { teamIds, captainId } = await solve({
              fantasyModel,
              dznString: getDznFromStats({
                maxCost: adjustedBudget,
                players: getSolverPool({
                  players: allPlayersWithPoints,
                  owner,
                  filterByTeamsheet,
                  lockedIds: teamLockedPlayers.map(({ player }) => player.id),
                  reserveIds: reservePlayers.map((p) => p.id),
                  excludedStarterIds: excludedStarterPlayers,
                  excludedSubIds: excludedSubPlayers,
                }),
                lockedPlayers: teamLockedPlayers,
                reservePlayers,
              }),
            });
            const reserveSlots: (number | null)[] = [
              ...reservePlayers.map((p) => p.id),
              ...Array(3 - reservePlayers.length).fill(null),
            ];
            setSelectedPlayerIds([
              ...teamIds.map((id: number) => id ?? null),
              ...reserveSlots,
            ]);
            return { captainId };
          }}
          excludeStarter={(player) =>
            setExcludedStarterPlayers((players) => players.concat([player.id]))
          }
          excludeSub={(player) =>
            setExcludedSubPlayers((players) => players.concat([player.id]))
          }
          onSearchPlayer={(slotIndex) => {
            setSearchQuery('');
            setSearchModal({ visible: true, position: slotIndex });
          }}
        />
        {savedTeams.length > 0 && (
          <SavedTeamsPanel
            teams={savedTeams}
            screen={getSnapshot()}
            screenIds={selectedPlayerIds}
            nameOf={(id) => snapshotById.get(id)?.nom ?? `#${id}`}
            clubs={roundInfo.journee.matchs.map((m): [string, string] => [
              m.clubdom,
              m.clubext,
            ])}
            onLoad={setSelectedPlayerIds}
            onDismiss={dismissTeam}
          />
        )}
      </section>
      <div>
        <WantedPlayers
          players={allPlayersWithPoints}
          owners={allOwners}
          excludePlayer={(player) =>
            setExcludedStarterPlayers((players) => players.concat([player.id]))
          }
          setBidWinner={(playerId, winner) =>
            setBidWinners((current) => ({ ...current, [playerId]: winner }))
          }
        />
      </div>

      {player && (
        <div>
          {TEAMS.map((team, index) => {
            const inTeam = team.teamIds?.some((id) => id === player.id);
            const stats = player.stats.detail.find(
              (detail) => detail.numero === index + 1,
            );
            return { round: index + 1, inTeam, stats };
          }, [])
            .filter((round) => round.stats?.points !== undefined)
            .map((round) => {
              return (
                <div className={round.inTeam && 'font-bold'}>
                  Round {round.round} - Score {round.stats.points} vs{' '}
                  {round.stats.adversaire.trg}
                </div>
              );
            })}
        </div>
      )}

      {popover.visible && (
        <div
          className="absolute z-50 animate-in fade-in zoom-in duration-150"
          style={{
            left: popover.x,
            top: popover.y,
            transform: 'translate(-50%, -120%)',
          }}
          onClick={(e) => e.stopPropagation()} // Prevent closing when clicking inside popover
        >
          <div className="bg-white border border-slate-200 shadow-2xl rounded-xl p-3 min-w-[160px] flex flex-col gap-1">
            <div className="px-2 py-1 mb-1 border-b border-slate-100">
              <p className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                {popover.data.label}
              </p>
            </div>

            <button
              onClick={() => onClickAddStarterPlayer()}
              className="flex items-center w-full px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 rounded-lg transition-colors group"
            >
              <span className="w-2 h-2 rounded-full bg-indigo-500 mr-2" />
              Add to team
            </button>

            <button
              onClick={() => onClickAddSubPlayer()}
              className="flex items-center w-full px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 rounded-lg transition-colors group"
            >
              <span className="w-2 h-2 rounded-full bg-indigo-500 mr-2" />
              Add to team subs
            </button>

            <button
              onClick={() => onClickAddSupersub()}
              className="flex items-center w-full px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 rounded-lg transition-colors group"
            >
              <span className="w-2 h-2 rounded-full bg-indigo-500 mr-2" />
              Set as supersub
            </button>

            <button
              onClick={() => onClickExcludeFromChart()}
              className="flex items-center w-full px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 rounded-lg transition-colors"
            >
              <span className="w-2 h-2 rounded-full bg-red-500 mr-2" />
              Exclude from chart
            </button>
          </div>

          {/* Popover Arrow */}
          <div className="absolute left-1/2 -translate-x-1/2 bottom-[-6px] w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent border-t-[6px] border-t-white" />
        </div>
      )}
      {searchModal.visible && (
        <div
          className="fixed inset-0 bg-black/50 z-50 flex items-start justify-center pt-24"
          onClick={() => setSearchModal({ visible: false, position: null })}
        >
          <div
            className="bg-white rounded-xl shadow-2xl w-96 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-3 border-b border-slate-100">
              <input
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search player…"
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-indigo-400"
              />
            </div>
            <div className="overflow-y-auto max-h-72 flex flex-col">
              {(typeof searchModal.position === 'number' &&
              searchModal.position >= 18
                ? playersWithPoints
                : playersWithPointsAndTeamsheet
              )
                .filter((p) =>
                  p.nom.toLowerCase().includes(searchQuery.toLowerCase()),
                )
                .slice(0, 15)
                .map((p) => (
                  <button
                    key={p.id}
                    className="text-left px-4 py-2 text-sm hover:bg-slate-50 flex justify-between"
                    onClick={() => {
                      setSelectedPlayerIds((ids) =>
                        addPlayerToSlots(ids, p, searchModal.position),
                      );
                      setSearchModal({ visible: false, position: null });
                    }}
                  >
                    <span>{p.nom}</span>
                    <span className="text-slate-400 text-xs">
                      {p.trgclub} · {POSITION_LABELS[p.position] ?? p.position}
                    </span>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default TeamBuilder;
