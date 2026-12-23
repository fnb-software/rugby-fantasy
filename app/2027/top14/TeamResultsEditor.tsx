import { formatMargin, toWholeMargin, type RoundOdds } from "./bookmakerOdds";
import MatchWeather from "./MatchWeather";
import type { Weather } from "./weather";
import PitchTag from "./PitchTag";
import RefereeTag from "./RefereeTag";
import type { Pitch } from "./pitch";
import { getMatchHints } from "./matchHints";
import { formatTime, groupByDay, sortByKickOff } from "./kickOff";

type Match = {
  clubdom: string;
  clubext: string;
  date_match?: string;
  horaire_match?: boolean;
};

type Props = {
  matches: Match[];
  teamResultsExpected: Record<string, number>;
  onChange: (teamResultsExpected: Record<string, number>) => void;
  // offered as a starting point for every fixture
  usualHomeMargin?: number | null;
  bookmakerOdds?: RoundOdds;
  // home margin from the teamsheets' player prices, keyed by home club
  priceMargins?: Record<string, number>;
  // home margin of the matches already played, keyed by home club
  actualMargins?: Record<string, number>;
  // keyed by home club
  weather?: Record<string, Weather>;
  // keyed by home club
  pitches?: Record<string, Pitch>;
  // saved from the admin page, keyed by home club
  referees?: Record<string, string>;
};

const ALLRUGBY_SLUGS: Record<string, string> = {
  Toulouse: "stade-toulousain",
  "La Rochelle": "la-rochelle",
  "Bordeaux-Bègles": "union-bordeaux-begles",
  "Racing 92": "racing-92",
  "Stade français": "stade-francais-paris",
  Toulon: "rugby-club-toulonnais",
  Clermont: "asm-clermont-auvergne",
  Lyon: "lou",
  Castres: "castres-olympique",
  Montpellier: "montpellier",
  Pau: "pau",
  Bayonne: "aviron-bayonnais",
  Perpignan: "usap",
  Vannes: "rcvannes",
};

const getFixturesWithoutMargin = (
  matches: Match[],
  margins: Record<string, number>,
) => matches.filter((m) => margins[m.clubdom] === undefined);

// An emptied box removes the margin rather than recording a draw
const setMargin = (
  margins: Record<string, number>,
  { clubdom, clubext }: Match,
  input: string,
): Record<string, number> => {
  const value = parseInt(input);
  const next = { ...margins };
  if (Number.isNaN(value)) {
    delete next[clubdom];
    delete next[clubext];
  } else {
    next[clubdom] = value;
    next[clubext] = value === 0 ? 0 : -value;
  }
  return next;
};

const clubLink = (club: string) => {
  const slug = ALLRUGBY_SLUGS[club];
  if (!slug) return <span className="font-medium">{club}</span>;
  return (
    <a
      href={`https://www.allrugby.com/clubs/${slug}/calendrier`}
      target="_blank"
      rel="noopener noreferrer"
      className="font-medium text-blue-600 hover:underline"
    >
      {club}
    </a>
  );
};

const TeamResultsEditor = ({
  matches: fixtures,
  teamResultsExpected,
  onChange,
  usualHomeMargin,
  bookmakerOdds,
  priceMargins,
  actualMargins,
  weather,
  pitches,
  referees,
}: Props) => {
  const matches = sortByKickOff(fixtures);
  const unset = getFixturesWithoutMargin(matches, teamResultsExpected);
  const homeMargin =
    usualHomeMargin == null ? null : Math.round(usualHomeMargin);
  const priced = matches.filter((m) => bookmakerOdds?.[m.clubdom]);
  const linedUp = matches.filter((m) => priceMargins?.[m.clubdom] !== undefined);
  return (
    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
      {(homeMargin !== null || priced.length > 0 || linedUp.length > 0) && (
        <div className="col-span-full flex flex-wrap gap-2">
          {priced.length > 0 && (
            <button
              type="button"
              onClick={() =>
                onChange(
                  priced.reduce(
                    (margins, m) =>
                      setMargin(
                        margins,
                        m,
                        String(
                          toWholeMargin(bookmakerOdds![m.clubdom]!.margin),
                        ),
                      ),
                    teamResultsExpected,
                  ),
                )
              }
              className="rounded px-3 py-1 text-sm bg-slate-200 hover:bg-slate-300"
              title="Replaces the boxes of matches with bookmaker odds; nothing is saved until you save."
            >
              Use bookmaker margins
              {priced.length < matches.length &&
                ` (${priced.length} of ${matches.length})`}
            </button>
          )}
          {linedUp.length > 0 && (
            <button
              type="button"
              onClick={() =>
                onChange(
                  linedUp.reduce(
                    (margins, m) =>
                      setMargin(
                        margins,
                        m,
                        String(toWholeMargin(priceMargins![m.clubdom]!)),
                      ),
                    teamResultsExpected,
                  ),
                )
              }
              className="rounded px-3 py-1 text-sm bg-slate-200 hover:bg-slate-300"
              title="Replaces the boxes of matches with two teamsheets by the margin from their player prices; nothing is saved until you save."
            >
              Use line-up price margins
              {linedUp.length < matches.length &&
                ` (${linedUp.length} of ${matches.length})`}
            </button>
          )}
          {homeMargin !== null && (
            <button
              type="button"
              onClick={() =>
                onChange(
                  matches.reduce(
                    (margins, m) => setMargin(margins, m, String(homeMargin)),
                    teamResultsExpected,
                  ),
                )
              }
              className="rounded px-3 py-1 text-sm bg-slate-200 hover:bg-slate-300"
              title="The average home margin so far this season. Replaces what is in the boxes; nothing is saved until you save."
            >
              Set every match to home {homeMargin > 0 ? "+" : ""}
              {homeMargin}
            </button>
          )}
        </div>
      )}
      {unset.length > 0 && (
        <div
          role="alert"
          className="col-span-full rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
        >
          <strong>
            No margin for{" "}
            {unset.map((m) => `${m.clubdom} - ${m.clubext}`).join(", ")}.
          </strong>{" "}
          They count as draws. Enter 0 if that is what you expect.
        </div>
      )}
      {Object.values(weather ?? {}).some((w) => !w.indoor) && (
        <p className="col-span-full order-last text-xs text-slate-400">
          Weather at the home club&apos;s ground, from{" "}
          <a
            href="https://open-meteo.com/"
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            Open-Meteo
          </a>
        </p>
      )}
      {groupByDay(matches).map((day) => (
        <section key={day.day} className="col-span-full flex flex-col gap-1">
          <h3 className="border-b border-slate-200 text-sm font-semibold text-slate-600">
            {day.day}
          </h3>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {day.matches.map((match) => {
            // empty, not 0, so an unset match can be told from a predicted draw
            const homeResult = teamResultsExpected[match.clubdom] ?? "";
            const odds = bookmakerOdds?.[match.clubdom];
            const priceMargin = priceMargins?.[match.clubdom];
            const actualMargin = actualMargins?.[match.clubdom];
            const time = formatTime(match);
            return (
              <div
                key={match.clubdom}
                className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm bg-white border border-slate-200 rounded-lg px-3 py-2"
              >
                {time && (
                  <time
                    dateTime={match.date_match}
                    className="text-xs tabular-nums text-slate-500"
                    title="French time"
                  >
                    {time}
                  </time>
                )}
                {clubLink(match.clubdom)}
                <span className="text-slate-400">vs</span>
                {clubLink(match.clubext)}
                <MatchWeather weather={weather?.[match.clubdom]} />
                <PitchTag pitch={pitches?.[match.clubdom]} />
                <RefereeTag referee={referees?.[match.clubdom]} />
                <input
                  aria-label={`Margin for ${match.clubdom} against ${match.clubext}`}
                  type="number"
                  value={homeResult}
                  placeholder="?"
                  onChange={(e) =>
                    onChange(setMargin(teamResultsExpected, match, e.target.value))
                  }
                  className="ml-auto w-16 border border-slate-300 rounded px-2 py-1 text-center text-sm"
                />
                {(odds ||
                  priceMargin !== undefined ||
                  actualMargin !== undefined) && (
                  // stacked, so a card with long club names stays on one line
                  <span className="w-20 text-xs leading-tight">
                    {actualMargin !== undefined && (
                      <span
                        className="block font-bold text-slate-900"
                        title="The home side's real margin"
                      >
                        actual {formatMargin(actualMargin)}
                      </span>
                    )}
                    {odds && (
                      <span
                        className="block text-slate-600"
                        title="Bookmaker margin for the home side"
                      >
                        book {formatMargin(odds.margin)}
                      </span>
                    )}
                    {priceMargin !== undefined && (
                      <span
                        className="block text-slate-400"
                        title="Home side's margin from the player prices on both teamsheets. A cross-check: it has not improved on the bookmakers."
                      >
                        price {formatMargin(toWholeMargin(priceMargin))}
                      </span>
                    )}
                  </span>
                )}
                {getMatchHints(weather?.[match.clubdom]).map((hint) => (
                  <p
                    key={hint.text}
                    className="basis-full text-xs text-amber-700"
                    title={hint.detail}
                  >
                    {hint.text}
                  </p>
                ))}
              </div>
            );
          })}
          </div>
        </section>
      ))}
    </div>
  );
};

export default TeamResultsEditor;
