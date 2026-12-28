import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  findNew,
  parseLint,
  parseRenames,
  parseTests,
  parseTsc,
} from './compare';

const root = path.resolve('checkout');
const inRoot = (file: string) => path.join(root, file);

const makeFinding = (file = 'a.ts', rule = 'r', detail = 'line 1') => ({
  key: `${file} ${rule}`,
  file,
  detail,
});

describe('findNew', () => {
  it('accepts what the base already has, on other lines', () => {
    const head = [makeFinding('a.ts', 'r', 'line 9')];
    assert.deepEqual(findNew([makeFinding()], head), []);
  });

  it('accepts a head with fewer findings', () => {
    assert.deepEqual(findNew([makeFinding(), makeFinding()], []), []);
  });

  it('reports one more of the same rule in a file', () => {
    const added = findNew([makeFinding()], [makeFinding(), makeFinding()]);
    assert.equal(added.length, 1);
  });

  it('reports a finding moved to another file', () => {
    assert.equal(findNew([makeFinding()], [makeFinding('b.ts')]).length, 1);
  });

  it('follows a renamed file', () => {
    const renames = new Map([['a.ts', 'b.ts']]);
    const head = [makeFinding('b.ts')];
    assert.deepEqual(findNew([makeFinding()], head, renames), []);
  });
});

describe('parseRenames', () => {
  it('keeps the renames among the other changes', () => {
    const output = 'M\0x.ts\0R087\0a.ts\0b.ts\0A\0y.ts\0';
    assert.deepEqual([...parseRenames(output)], [['a.ts', 'b.ts']]);
  });
});

describe('parseLint', () => {
  const report = JSON.stringify([
    {
      filePath: inRoot('app/a.ts'),
      messages: [{ ruleId: 'no-var', severity: 2, line: 3, message: 'm' }],
    },
  ]);

  it('keys a finding by file, severity and rule', () => {
    const [finding] = parseLint(report, 1, root);
    assert.equal(finding.key, 'app/a.ts error no-var');
  });

  it('throws when eslint crashed', () => {
    assert.throws(() => parseLint(report, 2, root));
  });

  it('throws when no file was linted', () => {
    assert.throws(() => parseLint('[]', 0, root));
  });

  it('throws on an empty report', () => {
    assert.throws(() => parseLint('', 0, root));
  });
});

describe('parseTsc', () => {
  const parse = (output: string, status: number | null) =>
    parseTsc(output, status, root, inRoot('extension'));

  it('keys an error by file from the checkout, code and message', () => {
    const [finding] = parse('../app/a.ts(3,1): error TS2322: Nope.\n  more', 2);
    assert.equal(finding.key, 'app/a.ts TS2322 Nope.');
  });

  it('leaves the checkout out of a message', () => {
    const type = `import("${root.split(path.sep).join('/')}/app/b").B`;
    const [finding] = parse(`a.ts(1,1): error TS2322: ${type}`, 2);
    assert.match(finding.key, /import\("\.\/app\/b"\)/);
  });

  it('reports an error that took the place of another with its code', () => {
    const of = (name: string) =>
      parse(`a.ts(1,1): error TS2339: No property '${name}'.`, 2);
    assert.equal(findNew(of('old'), of('new')).length, 1);
  });

  it('accepts a clean run', () => {
    assert.deepEqual(parse('', 0), []);
  });

  it('throws when tsc failed without reporting an error', () => {
    assert.throws(() => parse('Cannot find module', 1));
  });

  it('throws when tsc was stopped', () => {
    assert.throws(() => parse('a.ts(1,1): error TS1005: x', null));
  });

  it('throws when the only error is about the project', () => {
    assert.throws(() => parse('error TS18003: No inputs were found.', 2));
  });
});

describe('parseTests', () => {
  const file = inRoot('app/a.test.ts');
  const event = (type: string, name: string, nesting = 0, extra = {}) => ({
    type,
    name,
    nesting,
    file,
    ...extra,
  });
  const makeReport = (...events: object[]) =>
    [...events, { type: 'end' }].map((e) => JSON.stringify(e)).join('\n');
  const summary = event('test:summary', '');
  const failing = makeReport(
    event('test:start', 'suite'),
    event('test:start', 'adds', 1),
    event('test:fail', 'adds', 1, { failureType: 'testCodeFailure' }),
    event('test:fail', 'suite', 0, {
      kind: 'suite',
      failureType: 'subtestsFailed',
    }),
    summary
  );

  it('names a failed test with its suite', () => {
    const keys = parseTests(failing, 1, root).map((f) => f.key);
    assert.deepEqual(keys, ['app/a.test.ts suite > adds']);
  });

  it('throws when a test file crashed', () => {
    const report = makeReport(
      event('test:fail', path.join('app', 'a.test.ts'), 0, {
        failureType: 'testCodeFailure',
      })
    );
    assert.throws(() => parseTests(report, 1, root), /crashed/);
  });

  it('throws when a file exits after a failed test', () => {
    const report = makeReport(
      event('test:fail', 'known', 0, { failureType: 'testCodeFailure' })
    );
    assert.throws(() => parseTests(report, 1, root), /did not finish/);
  });

  it('throws on an error from after a test ended', () => {
    const report = makeReport(
      event('test:fail', 'known', 0, { failureType: 'testCodeFailure' }),
      event('test:diagnostic', '', 0, {
        message: 'Test "t" generated asynchronous activity after the test ended',
      }),
      summary
    );
    assert.throws(() => parseTests(report, 1, root), /after the test/);
  });

  it('throws on a report without its end line', () => {
    const report = JSON.stringify(event('test:pass', 'adds'));
    assert.throws(() => parseTests(report, 0, root), /cut short/);
  });

  it('throws when no test ran', () => {
    assert.throws(() => parseTests(makeReport(), 0, root), /No test/);
  });

  it('throws when the run failed but no test did', () => {
    const report = makeReport(event('test:pass', 'adds'), summary);
    assert.throws(() => parseTests(report, 1, root), /Exit status/);
  });

  it('throws when the run was stopped', () => {
    assert.throws(() => parseTests(failing, null, root));
  });
});
