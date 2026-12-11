import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getRecentMinutes,
  NO_OUTSIDE,
  parseEuropeanMatch,
  parseTestLineups,
  readPlayedMatches,
} from './outside';

// invented names
const WIKI = `{{rugbybox
|date = 7 November 2026
}}
|FB ||'''15'''||[[Jean Exemple]]
|SH ||'''9''' ||[[Paul Testeur (rugby union)|Paul Testeur]] || || {{suboff|55}}
|HK ||'''16'''||[[Marc Modele]] || || {{subon|64}}
|PR ||'''17'''||[[Luc Banc]]
`;

const makePlayer = (id: number, nomcomplet: string, minutes: number[] = []) => ({
  id,
  club: 'Pau',
  nom: nomcomplet,
  nomcomplet,
  stats: { detail: minutes.map((m, i) => ({ numero: i + 1, minutes: m })) },
});

const makeMatch = (date_match: string) => ({
  clubdom: 'Pau',
  clubext: 'Lyon',
  date_match,
});

// round 1 is more than four weeks before round 3
const fixtures = {
  1: [makeMatch('2026-10-01T15:00:00Z')],
  2: [makeMatch('2026-11-01T15:00:00Z')],
  3: [makeMatch('2026-11-14T15:00:00Z')],
};

describe('parseTestLineups', () => {
  it('reads the minutes of those who played, at the match date', () => {
    assert.deepEqual(parseTestLineups(WIKI), [
      { date: '2026-11-07', name: 'Jean Exemple', minutes: 80 },
      { date: '2026-11-07', name: 'Paul Testeur', minutes: 55 },
      { date: '2026-11-07', name: 'Marc Modele', minutes: 16 },
    ]);
  });
});

// the page's flat list: objects and lists hold the positions of their values
const makePage = (minutes: number) => {
  const data = [
    // a summary of the match comes first, without players
    { date: 1, status: 2, homeTeam: 3 },
    '2026-10-16T19:00:00.000Z',
    'result',
    { name: 4, players: 5 },
    'Section Paloise',
    null,
    { date: 1, status: 2, homeTeam: 7, awayTeam: 14 },
    { name: 4, players: 8 },
    [9],
    { firstName: 10, lastName: 11, stats: 12 },
    'Jean',
    'Exemple',
    { minutesPlayedTotal: 13 },
    minutes,
    { name: 4, players: 15 },
    [],
  ];
  return `<script id="__NUXT_DATA__">${JSON.stringify(data)}</script>`;
};

describe('parseEuropeanMatch', () => {
  it('reads the minutes from the full lineup, not the summary', () => {
    assert.deepEqual(parseEuropeanMatch(makePage(55)), [
      {
        date: '2026-10-16',
        name: 'Jean Exemple',
        team: 'Section Paloise',
        minutes: 55,
      },
    ]);
  });

  it('keeps nothing of a match without minutes, to read it again', () => {
    assert.equal(parseEuropeanMatch(makePage(0)), null);
  });
});

describe('readPlayedMatches', () => {
  const entry = (id: number, date: string) =>
    `<url><loc>https://www.epcrugby.com/champions-cup/matches/${id}/lineups</loc>
     <lastmod>${date}</lastmod></url>`;

  it('keeps only the matches already over', () => {
    const sitemap =
      entry(1, '2026-10-16T19:00:00Z') + entry(2, '2026-12-12T19:00:00Z');
    const played = readPlayedMatches(sitemap, new Date('2026-12-12T20:00:00Z'));
    assert.deepEqual(
      played.map((m) => m.id),
      ['1'],
    );
  });
});

describe('getRecentMinutes', () => {
  const players = [makePlayer(1, 'Jean Exemple', [80, 70])];

  it('counts Top 14 minutes of the four weeks before the match', () => {
    const minutes = getRecentMinutes({
      players,
      fixtures,
      round: 3,
      outside: NO_OUTSIDE,
    });
    assert.equal(minutes[1], 70);
  });

  it('adds Europe for the same club, and tests', () => {
    const play = { date: '2026-11-07', name: 'Exemple Jean', minutes: 60 };
    const minutes = getRecentMinutes({
      players,
      fixtures,
      round: 3,
      outside: {
        europe: {
          a: [{ ...play, team: 'Section Paloise' }],
          // another club's namesake does not count
          b: [{ ...play, team: 'Leinster Rugby' }],
        },
        tests: { page: [{ ...play, minutes: 5 }] },
      },
    });
    assert.equal(minutes[1], 70 + 60 + 5);
  });
});
