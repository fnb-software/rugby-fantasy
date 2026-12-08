import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fetchRoundReferees, parseReferee, toSlug } from './lnrReferees';

const SEASON = '2026-2027';
const block = (name: string, role: string) => `
  <div class="player-block__bottom">
    <p class="player-block__name">${name}</p>
    <p class="player-block__position">${role}</p>
  </div>`;
const sheet = (referee: string) =>
  block('Jo TOUCHE', 'Juge de touche') + block(referee, 'Arbitre Central');
const link = (id: number, name: string) =>
  `<a href="https://top14.lnr.fr/feuille-de-match/${SEASON}/j3/${id}-${name}">`;
const getPage = async (url: string): Promise<string> => {
  if (url.endsWith('/calendrier-et-resultats/2026-2027/j3')) {
    return link(1, 'paris-bordeaux-begles') + link(2, 'lyon-castres');
  }
  return url.includes('1-paris') ? sheet('Ann ARBITRE') : block('X', 'Autre');
};
const matches = [
  { clubdom: 'Stade français', clubext: 'Bordeaux-Bègles' },
  { clubdom: 'Lyon', clubext: 'Castres' },
];

describe('fetchRoundReferees', () => {
  it('keys referees by home club and leaves out matches without one', async () => {
    const referees = await fetchRoundReferees({
      season: SEASON,
      round: 3,
      matches,
      getPage,
    });
    assert.deepEqual(referees, { 'Stade français': 'Ann ARBITRE' });
  });

  it('asks only for the matches wanted', async () => {
    const asked: string[] = [];
    await fetchRoundReferees({
      season: SEASON,
      round: 3,
      matches: [matches[1]!],
      getPage: (url) => {
        asked.push(url);
        return getPage(url);
      },
    });
    assert.equal(asked.length, 2);
  });

  it('fails when the round page lists no match', async () => {
    await assert.rejects(
      fetchRoundReferees({
        season: SEASON,
        round: 3,
        matches,
        getPage: async () => '',
      }),
    );
  });
});

describe('toSlug', () => {
  it('writes a club as the league addresses do', () => {
    assert.equal(toSlug('Racing 92'), 'racing-92');
    assert.equal(toSlug('Bordeaux-Bègles'), 'bordeaux-begles');
  });
});

describe('parseReferee', () => {
  it('takes the central referee, not the other officials', () => {
    assert.equal(parseReferee(sheet('Ann O&#039;NEIL')), "Ann O'NEIL");
  });

  it('is null before a referee is named', () => {
    assert.equal(parseReferee(block('Jo', 'Juge de touche')), null);
  });
});
