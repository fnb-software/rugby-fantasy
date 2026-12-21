// Which lineups of earlier rounds the admin store lacks, for the allrugby
// import to fill. data/lineups.js is used before asking the site.
import { entryNumber, type Teamsheet } from '../teamsheets';

type Match = { clubdom: string; clubext: string; date_match: string };
type Sheets = Record<string, Teamsheet>;

export type MissingLineups<M extends Match = Match> = {
  round: number;
  // clubs found in the file
  known: Sheets;
  // fixtures to read from the site
  fixtures: M[];
};

// Rounds before `round`, once all their matches have kicked off. A club lacks
// its lineup when no saved sheet of theirs has shirt numbers.
export const getMissingLineups = <M extends Match>(
  fixturesByRound: Record<number, M[]>,
  saved: Record<string, Sheets>,
  file: Record<string, Sheets>,
  round: number,
  now: Date,
): MissingLineups<M>[] =>
  Object.entries(fixturesByRound)
    .map(([number, matches]) => ({ number: Number(number), matches }))
    .filter(
      ({ number, matches }) =>
        number < round &&
        matches.every((m) => new Date(m.date_match) < now),
    )
    .flatMap(({ number, matches }) => {
      const known: Sheets = {};
      const fixtures: M[] = [];
      for (const match of matches) {
        const lacking = [match.clubdom, match.clubext].filter(
          (club) => !isNumbered(saved[number]?.[club]),
        );
        for (const club of lacking) {
          const sheet = file[number]?.[club];
          if (sheet) known[club] = sheet;
          else if (!fixtures.includes(match)) fixtures.push(match);
        }
      }
      return Object.keys(known).length || fixtures.length
        ? [{ round: number, known, fixtures }]
        : [];
    });

// What the import found, without the clubs whose saved sheet has shirt numbers:
// those stay as saved. A sheet without numbers (a probable one) is replaced.
export const keepNumberedSheets = (found: Sheets, saved: Sheets = {}): Sheets =>
  Object.fromEntries(
    Object.entries(found).filter(([club]) => !isNumbered(saved[club])),
  );

const isNumbered = (sheet?: Teamsheet): boolean =>
  !!sheet &&
  [...sheet.starters, ...sheet.subs].some((e) => entryNumber(e) !== undefined);
