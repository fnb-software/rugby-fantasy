import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  findProbableArticles,
  isRugbyramaUrl,
  parseProbableLineups,
} from './probableLineups';

const CLUBS = ['La Rochelle', 'Stade français'];
// invented names, with the quirks of the real articles
const starters = (first: string) =>
  `15.${first} ; 14.J.Alpha, 13. Bravo ou Charlie, 12. Delta, 11. Echo ;` +
  ' 10. Fox, 9. Golf : 7. Hotel (cap.), 8. India, 6. Juliet ;' +
  ' 5. Kilo, 5. Lima ; 3. Mike, 2. November, 1. Oscar.';
const SUBS =
  'Remplaçants : 16. Papa, 17. Quebec, 18.Romeo, 19. O’Sierra,' +
  ' 20. Pi.Tango, 21. Uniform, ou Victor, 22. Whisky, 23. Xray.';
const article = [
  'Stade français - La Rochelle',
  `Le XV de départ probable du Stade français : ${starters('Zulu')}`,
  SUBS,
  `Le XV de départ probable de La Rochelle : ${starters('Yankee')}`,
  SUBS,
].join('\n\n');
const parsed = () => parseProbableLineups(article, CLUBS);
const names = (list: { name: string }[]) => list.map((e) => e.name);

describe('parseProbableLineups', () => {
  it('finds each club of the round', () => {
    assert.deepEqual(parsed().missing, []);
    assert.deepEqual(parsed().warnings, []);
  });

  it('orders starters by shirt, without captain marks', () => {
    const { starters: list } = parsed().teamsheets['La Rochelle']!;
    assert.deepEqual(names(list).slice(0, 4), [
      'Oscar',
      'November',
      'Mike',
      'Kilo',
    ]);
    assert.equal(list[list.length - 1]!.name, 'Yankee');
    assert.ok(names(list).includes('Hotel'));
  });

  it('marks both names of an alternative as uncertain', () => {
    const { starters: list } = parsed().teamsheets['Stade français']!;
    assert.deepEqual(
      list.filter((e) => e.uncertain).map((e) => e.name),
      ['Bravo', 'Charlie'],
    );
  });

  it('writes initials and apostrophes as names are matched', () => {
    const sheet = parsed().teamsheets['La Rochelle']!;
    assert.ok(names(sheet.starters).includes('J. Alpha'));
    assert.ok(names(sheet.subs).includes("O'Sierra"));
    assert.ok(names(sheet.subs).includes('Pi. Tango'));
    assert.ok(names(sheet.subs).includes('Victor'));
  });

  it('reads the page source through its article body', () => {
    const source = `<script>{"articleBody":${JSON.stringify(article)}}</script>`;
    assert.deepEqual(parseProbableLineups(source, CLUBS), parsed());
  });

  it('takes unnamed headings from the match title, home first', () => {
    const unnamed = article.replace(/probable (du|de) [^:]+:/g, 'probable :');
    assert.deepEqual(parseProbableLineups(unnamed, CLUBS), parsed());
  });

  it('reads the short names of titles', () => {
    const result = parseProbableLineups(
      'Paris - UBB\nLe XV de départ probable : 15. Alpha.',
      ['Stade français', 'Bordeaux-Bègles'],
    );
    assert.deepEqual(Object.keys(result.teamsheets), ['Stade français']);
    assert.equal(result.round, 'same');
  });

  it('reads the short names of headings', () => {
    for (const name of ["de l'UBB", 'de Bordeaux']) {
      const result = parseProbableLineups(
        `Le XV de départ probable ${name} : 15. Alpha.`,
        ['Bordeaux-Bègles'],
      );
      assert.deepEqual(result.missing, [], name);
    }
  });

  it('warns when a list is short, and names the clubs not found', () => {
    const result = parseProbableLineups(
      'Le XV de départ probable de La Rochelle : 15. Alpha, 14. Bravo.',
      CLUBS,
    );
    assert.deepEqual(result.warnings, ['La Rochelle: 2 starters']);
    assert.deepEqual(result.missing, ['Stade français']);
  });
});

describe('isRugbyramaUrl', () => {
  it('accepts only the site itself, over https', () => {
    assert.ok(isRugbyramaUrl('https://www.rugbyrama.fr/2026/a.php'));
    assert.ok(!isRugbyramaUrl('http://www.rugbyrama.fr/a'));
    assert.ok(!isRugbyramaUrl('https://www.rugbyrama.fr.example.com/a'));
    assert.ok(!isRugbyramaUrl('Le XV de départ probable'));
  });
});

describe("the round of an article", () => {
  const round = (clubs: string[]) =>
    parseProbableLineups(article, clubs).round;

  it('is recognised by its match titles', () => {
    assert.equal(round(['Stade français', 'La Rochelle']), 'same');
  });

  it('differs when the same clubs meet the other way round', () => {
    assert.equal(round(['La Rochelle', 'Stade français']), 'other');
  });

  it('is unknown without titles', () => {
    assert.equal(parseProbableLineups(SUBS, CLUBS).round, 'unknown');
  });
});

describe('findProbableArticles', () => {
  it('lists the probable line-up articles once, newest first', () => {
    const page = `
      <a href="/2026/12/03/les-compositions-probables-j11-100.php">
      <a href="https://www.rugbyrama.fr/2026/12/10/les-compos-probables-j12-200.php">
      <a href="/2026/12/03/les-compositions-probables-j11-100.php">
      <a href="/2026/12/11/un-autre-article-300.php">`;
    assert.deepEqual(findProbableArticles(page), [
      'https://www.rugbyrama.fr/2026/12/10/les-compos-probables-j12-200.php',
      'https://www.rugbyrama.fr/2026/12/03/les-compositions-probables-j11-100.php',
    ]);
  });
});
