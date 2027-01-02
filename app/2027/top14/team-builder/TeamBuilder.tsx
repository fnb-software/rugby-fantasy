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
import { MAX_BENCH_TRIES } from './projectPlayer';
import { projectRoles } from './projectRoles';
import {
  BENCH_STARTS_LABEL,
  BENCH_STARTS_SCALE_DISABLED_TOOLTIP,
  BENCH_STARTS_SCALE_LABEL,
  BENCH_STARTS_SCALE_LABELS,
  BENCH_STARTS_TOOLTIPS,
  BENCH_TITLE,
  DEFAULT_SWITCHES,
  FADE_LABEL,
  FADE_LABELS,
  getBenchStartsScale,
  getPriceWeight,
  getStarterFade,
  PRICE_PULL_LABEL,
  PRICE_WEIGHT_DISABLED_TOOLTIP,
  PRICE_WEIGHT_LABEL,
  PRICE_WEIGHT_LABELS,
  REFEREE_LABEL,
  SLUMP_LABEL,
  SLUMP_WEIGHT_TEXT,
  STARTER_FORMULA,
  STARTER_THIN_LABEL,
  STARTERS_TITLE,
  toOptions,
  WET_LABEL,
} from './builderSettings';
import { getStarterScore } from './starterScore';
import { getCappedStarterPoints } from './marginCap';
import MissingInputsNote from '../MissingInputsNote';
import { getWetClubs, WET_POINTS } from '../matchHints';
import { getHighScoringClubs, REFEREE_POINTS } from '../referees';
import ParameterGroup, { PromisingSelect } from './ParameterGroup';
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
import { getVenueModifier, type VenueModel } from './venueModifier';
import { sortByKickOff } from '../kickOff';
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
  matches,
  adminRound,
  initialResultsForRound,
  teamsheets,
  venueModel,
  usualHomeMargin,
  bookmakerOdds,
  priceMargins,
  actualMargins,
  weather,
  pitches,
  referees,
}: {
  // the whole snapshot: may hold the current round and later ones
  players: any[];
  // the round on screen: the admin's unless overridden
  currentRound: number;
  // of that round, with the kick-offs saved since data/rounds.js
  matches: (typeof rounds)[number]['journee']['matchs'][number][];
  adminRound: number;
  initialResultsForRound: Record<string, number> | null;
  teamsheets: Record<string, Teamsheet>;
  venueModel: VenueModel;
  usualHomeMargin: number | null;
  bookmakerOdds: RoundOdds;
  priceMargins: Record<string, number>;
  // of the matches already played, by home club; for display only
  actualMargins: Record<string, number>;
  // by home club
  weather: Record<string, Weather>;
  // by home club; for display only
  pitches: Record<string, Pitch>;
  referees: Record<string, string>;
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
  const [matchModifier, setMatchModifier] = useState(
    DEFAULT_SWITCHES.matchModifier,
  );
  // on, as set in builderSettings.ts: it ranked players better in the backtest
  const [useBenchTryCap, setUseBenchTryCap] = useState(
    DEFAULT_SWITCHES.benchTryCap,
  );
  const [usePriceShrink, setUsePriceShrink] = useState(
    DEFAULT_SWITCHES.priceShrink,
  );
  const [useSlump, setUseSlump] = useState(DEFAULT_SWITCHES.slump);
  const [useStarterThin, setUseStarterThin] = useState(
    DEFAULT_SWITCHES.starterThinRecords,
  );
  const [useWet, setUseWet] = useState(DEFAULT_SWITCHES.wet);
  const [useReferee, setUseReferee] = useState(DEFAULT_SWITCHES.referee);
  const [priceWeightOverride, setPriceWeightOverride] = useState(
    DEFAULT_SWITCHES.priceWeightOverride,
  );
  const priceWeight = getPriceWeight(priceWeightOverride);
  const [fadeOverride, setFadeOverride] = useState(
    DEFAULT_SWITCHES.fadeOverride,
  );
  const [useBenchPrice, setUseBenchPrice] = useState(
    DEFAULT_SWITCHES.benchPrice,
  );
  const [useBenchThin, setUseBenchThin] = useState(
    DEFAULT_SWITCHES.benchThinRecords,
  );
  const [useBenchStarts, setUseBenchStarts] = useState(
    DEFAULT_SWITCHES.benchStarts,
  );
  const [benchStartsOverride, setBenchStartsOverride] = useState(
    DEFAULT_SWITCHES.benchStartsOverride,
  );
  const benchStartsScale = getBenchStartsScale({
    enabled: useBenchStarts,
    override: benchStartsOverride,
  });
  const benchMaxTries = useBenchTryCap ? MAX_BENCH_TRIES : undefined;
  // the round still to be played goes by today's prices; both price functions get
  // the whole snapshot, which holds a past round's real prices
  const livePrices = currentRound >= adminRound;
  const priceModels = useMemo(
    () => getPriceModels(players, currentRound, { live: livePrices }),
    [players, currentRound, livePrices],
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
    () => getRoleTypicalScores(seen, currentRound, { benchMaxTries }),
    [seen, currentRound, benchMaxTries],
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
  // in the score with "Slump" on, else only a hint
  const slumps = useMemo(
    () => getSlumps(snapshot, shownRound),
    [snapshot, shownRound],
  );
  // "Count stats until" takes its results from data/rounds.js
  const shownMatches = maxRound
    ? rounds.find(
        (round) => parseInt(String(round.journee.numero)) === shownRound,
      )?.journee.matchs
    : matches;
  if (!shownMatches?.length) {
    throw new Error(`Round not found ${shownRound}`);
  }
  const wetClubs = getWetClubs(shownMatches, weather);
  const refereeClubs = getHighScoringClubs(shownMatches, referees);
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
    const match = shownMatches.find(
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
    const fixture = {
      player: p,
      isMatchHome,
      // when looking at a past round, use its actual result
      margin: maxRound
        ? parseInt(String(isMatchHome ? match.but_dom : match.but_ext)) -
          parseInt(String(!isMatchHome ? match.but_dom : match.but_ext))
        : teamResultsExpected[p.club] ?? 0,
      maxRound: maxRound || undefined,
      benchTryCap: useBenchTryCap,
      starterFade: getStarterFade(fadeOverride),
    };
    const { projection, benchProjection } = projectRoles(fixture);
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
    // only for the role on the teamsheet: someone not on it must not be given
    // a typical score
    const thinRole = isTeamsheetStarter
      ? 'starter'
      : isTeamsheetSub
      ? 'sub'
      : undefined;
    const thinCount =
      thinRole === 'starter' ? projection.startCount : projection.subCount;
    // the starters' formula: teamsheet starters only, and not for a past round
    // looked at with "Count stats until"
    const starts = thinRole === 'starter' && !maxRound;
    // a starter with a price line is pulled toward his price
    const pricePrior =
      usePriceShrink && starts
        ? getPricePrior(
            priceModels,
            snapshotById.get(p.id) ?? p,
            currentRound,
            { live: livePrices },
          )
        : undefined;
    const slump = thinRole === 'sub' ? undefined : slumps.get(p.id);
    // a bench player's starts count too, brought down to bench level
    const withStarts =
      benchStartsScale && thinRole === 'sub' && !maxRound
        ? getBenchWithStarts({
            projection: benchProjection,
            scale: benchStartsScale,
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
    // the bench's thin-record mix; the starters' is in getStarterScore
    const mixed = useBenchThin && thinRole === 'sub' && !maxRound;
    // the bench's: the price pull replaces the thin-record mix
    const benchModifier =
      benchPricePull !== undefined
        ? benchPricePull
        : mixed
        ? getThinRecordModifier({
            average: withStarts?.average ?? projection.subPlayerAverage,
            count: withStarts?.count ?? thinCount,
            typical: typicalScores[`${p.position}:sub`] ?? 0,
          })
        : 0;
    // what the match adds to a starter
    const wetPoints =
      useWet && starts && wetClubs.includes(p.club) ? WET_POINTS : 0;
    const refereePoints =
      useReferee && starts && refereeClubs.includes(p.club)
        ? REFEREE_POINTS
        : 0;
    const venue =
      matchModifier === 'off' || !isTeamsheetStarter || maxRound
        ? undefined
        : { model: venueModel, playerId: p.id, isHome: isMatchHome };
    const venueModifier = venue
      ? getVenueModifier({ ...venue, margin: fixture.margin })
      : 0;
    // a thin record's minutes are mixed like its points, and the team points
    // follow them
    const subMinutes = mixed
      ? getThinRecordMinutes({
          minutes: projection.subMinutes,
          count: thinCount,
          typical: baselines[p.position].subMinutes,
        })
      : projection.subMinutes;
    const expectedSubTeamPoints = mixed
      ? (projection.expectedBenchTeamPoints * subMinutes) / 80
      : projection.expectedSubTeamPoints;
    const slumpIncluded = useSlump && starts;
    // what goes into a starter's score whatever the margin
    const starterParts = {
      price: usePriceShrink && starts
        ? { prior: pricePrior, weight: priceWeight }
        : undefined,
      thin:
        useStarterThin && starts
          ? {
              weight: THIN_WEIGHT,
              maxCount: THIN_MAX_COUNT,
              typical: typicalScores[`${p.position}:starter`] ?? 0,
              typicalMinutes: baselines[p.position].starterMinutes,
            }
          : undefined,
      slump:
        slumpIncluded && slump
          ? STARTER_FORMULA.slump.weight * (slump.recent - slump.average)
          : 0,
      wet: wetPoints,
      referee: refereePoints,
    };
    const starter = getStarterScore({
      ...starterParts,
      projection,
      venue: venueModifier,
    });
    const thinModifier =
      thinRole === 'starter' ? starter.mixModifier : benchModifier;
    // the projection with those figures: what every list and the solver read
    const expected = {
      ...projection,
      starterMinutes: starter.starterMinutes,
      expectedStarterTeamPoints: starter.expectedStarterTeamPoints,
      subMinutes,
      expectedSubTeamPoints,
      // the captain list's "plain": without the thin-record minutes
      plainStarterTeamPoints: projection.expectedStarterTeamPoints,
      expectedSubPoints: projection.subPlayerAverage + expectedSubTeamPoints,
    };
    const slumpHint = slump && {
      ...getSlumpHint(
        slump,
        pricePrior === undefined
          ? undefined
          : { count: thinCount, weight: priceWeight },
      ),
      included: slumpIncluded,
    };
    const starterPoints = starter.points;
    const subPoints =
      expected.expectedSubPoints +
      startsModifier +
      (thinRole === 'sub' ? thinModifier : 0);
    // a past round keeps its own figures
    const typedStarterMinutes = maxRound
      ? undefined
      : shortlistMinutes[`starter:${p.id}`];
    const typedSubMinutes = maxRound
      ? undefined
      : shortlistMinutes[`sub:${p.id}`];
    const usual = { ...p, ...expected };
    const defaultStarterMinutes = getDefaultMinutes(usual, 'starter');
    const defaultSubMinutes = getDefaultMinutes(usual, 'sub');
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
      venueModifier,
      thinModifier,
      // for the captain list only: no total or solver input may use it
      cappedStarterPoints: isTeamsheetStarter
        ? getCappedStarterPoints({ fixture, venue, score: starterParts })
        : starter.points,
      slumpModifier: starter.slumpModifier,
      wetPoints,
      refereePoints,
      // which of the two mixes the modifier is
      pulledToPrice: (pricePrior ?? benchPricePull) !== undefined,
      // a pulled bench average counts the starts too
      thinCount: benchPricePull !== undefined ? benchCount : thinCount,
      startsModifier,
      isMatchHome,
      // only official lineups come with numbers
      isProbableSheet: !!entry && !shirtNumber,
      isTeamsheetUncertain,
      hasTeamsheet,
      benchSplit: benchSplits[p.club],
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
    shownMatches,
    teamsheets,
  );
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
        matchModifier,
        benchTryCap: useBenchTryCap,
        priceShrink: usePriceShrink,
        slump: useSlump,
        starterThinRecords: useStarterThin,
        wet: useWet,
        referee: useReferee,
        priceWeightOverride,
        fadeOverride,
        benchPrice: useBenchPrice,
        benchThinRecords: useBenchThin,
        benchStarts: useBenchStarts,
        benchStartsOverride,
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
                <option key={club} label={club} value={club}></option>
              ))}
            </select>
          </label>
          <label title="Charts only">
            Position{` `}
            <select className="rounded border border-slate-300 bg-white px-1 py-0.5" onChange={(e) => setPosition(e.target.value)}>
              <option label={'All'} value={''}></option>
              {allPositions.map((position) => (
                <option
                  key={position}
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
                <option key={owner} label={owner} value={owner}></option>
              ))}
              {allOwners.map((owner) => (
                <option
                  key={`free__${owner}`}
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
                <option key={i} label={`Round ${i + 1}`} value={i + 1}></option>
              )).toReversed()}
            </select>
          </label>
          {toggle(
            'Filter by teamsheet',
            filterByTeamsheet,
            setFilterByTeamsheet,
          )}
          <span className="text-slate-500">
            {playersWithPointsAndTeamsheet.length} players
          </span>
        </div>
        <div className="flex flex-col gap-3 border-t border-slate-100 pt-2">
          <ParameterGroup
            title={STARTERS_TITLE}
            promising={
              <>
                <PromisingSelect
                  label={PRICE_WEIGHT_LABEL}
                  value={priceWeightOverride}
                  options={toOptions(PRICE_WEIGHT_LABELS)}
                  disabledTitle={
                    usePriceShrink ? undefined : PRICE_WEIGHT_DISABLED_TOOLTIP
                  }
                  onChange={setPriceWeightOverride}
                />
                <PromisingSelect
                  label={FADE_LABEL}
                  value={fadeOverride}
                  options={toOptions(FADE_LABELS)}
                  title="Counts a starter’s recent starts for more in their average. Fade 0.9: each start counts 0.9 of the one after it. Last 3 flat, then halving: the latest three count almost the same, then each older one half as much. Starters only"
                  onChange={setFadeOverride}
                />
              </>
            }
          >
            <label
              className="flex items-center gap-1"
              title="Adjusts starters for the match. Home and margin: playing at home or away and your predicted margin, compared with their earlier starts"
            >
              Match modifier
              <select
                className="rounded border border-slate-300 bg-white px-1 py-0.5"
                value={matchModifier}
                onChange={(e) =>
                  setMatchModifier(e.target.value as typeof matchModifier)
                }
              >
                <option value="off">Off</option>
                <option value="venue">Home and margin</option>
              </select>
            </label>
            {toggle(
              PRICE_PULL_LABEL,
              usePriceShrink,
              setUsePriceShrink,
              `Mixes a starter’s average with what his price implies for his position, counted as ${priceWeight} matches: a cheap player doing well is mostly luck`,
            )}
            {toggle(
              SLUMP_LABEL,
              useSlump,
              setUseSlump,
              `A starter well above the others of their position whose last 2 starts fell far short: their average counts ${SLUMP_WEIGHT_TEXT.prose} on those 2`,
            )}
            {toggle(
              STARTER_THIN_LABEL,
              useStarterThin,
              setUseStarterThin,
              'Mixes the expected minutes of a starter with 0 or 1 earlier start with the typical ones for their position, and their average too where there is no price pull',
            )}
            {toggle(
              WET_LABEL,
              useWet,
              setUseWet,
              'Takes points off the starters of a wet match (rain of 0.5 mm or more, by the forecast for a match to come)',
            )}
            {toggle(
              REFEREE_LABEL,
              useReferee,
              setUseReferee,
              'Adds points to the starters of a match under a high-scoring referee',
            )}
          </ParameterGroup>
          <ParameterGroup
            title={BENCH_TITLE}
            promising={
              <PromisingSelect
                label={BENCH_STARTS_SCALE_LABEL}
                value={benchStartsOverride}
                options={toOptions(BENCH_STARTS_SCALE_LABELS)}
                disabledTitle={
                  useBenchStarts
                    ? undefined
                    : BENCH_STARTS_SCALE_DISABLED_TOOLTIP
                }
                onChange={setBenchStartsOverride}
              />
            }
          >
            {toggle(
              'Price pull',
              useBenchPrice,
              setUseBenchPrice,
              'Mixes a bench player’s average, starts included, with what the price implies for a bench player of that position, counted as 5 matches. Replaces the thin-record blending for bench players with a price',
            )}
            {toggle(
              'Try cap (half a try)',
              useBenchTryCap,
              setUseBenchTryCap,
              'Counts no more than half a try per match in a bench score: a try in a few minutes inflates a short record. Team points are unchanged',
            )}
            {toggle(
              'Blending for thin records',
              useBenchThin,
              setUseBenchThin,
              'Mixes the average of a bench player with 0 or 1 earlier appearance, starts counted with “Bench starts”, with the typical score for their position',
            )}
            {toggle(
              BENCH_STARTS_LABEL,
              useBenchStarts,
              setUseBenchStarts,
              BENCH_STARTS_TOOLTIPS[benchStartsOverride],
            )}
          </ParameterGroup>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-100 pt-2">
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
            matches={shownMatches}
            teamResultsExpected={teamResultsExpected}
            usualHomeMargin={usualHomeMargin}
            bookmakerOdds={bookmakerOdds}
            priceMargins={priceMargins}
            actualMargins={actualMargins}
            weather={weather}
            pitches={pitches}
            referees={referees}
            refereeIncluded={useReferee}
            onChange={(next) => {
              setTeamResultsExpected(next);
              setResultsSaveStatus('idle');
            }}
          />
          <MissingInputsNote
            matches={shownMatches}
            weather={useWet ? weather : undefined}
            referees={useReferee ? referees : undefined}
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
                    label: 'Match modifier',
                    data: sortedStarterPoints.map(
                      (p) => p.venueModifier * p.starterFactor,
                    ),
                    borderWidth: 1,
                    backgroundColor: 'orange',
                  },
                  {
                    label: 'Price pull / thin record',
                    data: sortedStarterPoints.map((p) =>
                      p.isTeamsheetStarter ? p.thinModifier * p.starterFactor : 0,
                    ),
                    borderWidth: 1,
                    backgroundColor: 'gray',
                  },
                  {
                    label: 'Slump',
                    data: sortedStarterPoints.map(
                      (p) => p.slumpModifier * p.starterFactor,
                    ),
                    borderWidth: 1,
                    backgroundColor: 'brown',
                  },
                  {
                    label: 'Wet and referee',
                    data: sortedStarterPoints.map(
                      (p) =>
                        (p.wetPoints + p.refereePoints) * p.starterFactor,
                    ),
                    borderWidth: 1,
                    backgroundColor: 'teal',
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
          notes={sortByKickOff(shownMatches)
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
            clubs={shownMatches.map((m): [string, string] => [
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
                <div
                  key={round.round}
                  className={round.inTeam && 'font-bold'}
                >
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
