// Reads the reports of lint, tsc and the tests, and tells what the head adds to
// the base. Every parser throws when a report does not show that the check ran.
import path from 'node:path';

export interface Finding {
  // without line numbers, so that moving code adds nothing
  key: string;
  // the file the key starts with, relative to the checkout
  file: string;
  detail: string;
}

// A key is new when the head has it more times than the base
export function findNew(
  base: Finding[],
  head: Finding[],
  renames: Map<string, string> = new Map()
) {
  const baseCounts = new Map<string, number>();
  for (const { key, file } of base) {
    const renamed = renames.get(file);
    const headKey = renamed ? renamed + key.slice(file.length) : key;
    baseCounts.set(headKey, (baseCounts.get(headKey) ?? 0) + 1);
  }
  const headByKey = new Map<string, Finding[]>();
  for (const finding of head) {
    headByKey.set(finding.key, [
      ...(headByKey.get(finding.key) ?? []),
      finding,
    ]);
  }
  return [...headByKey]
    .map(([key, occurrences]) => ({
      key,
      baseCount: baseCounts.get(key) ?? 0,
      occurrences,
    }))
    .filter(({ baseCount, occurrences }) => occurrences.length > baseCount);
}

// `eslint --format json`, errors and warnings
export function parseLint(
  report: string,
  status: number | null,
  root: string
): Finding[] {
  // 2 is a crash or a bad configuration
  if (status !== 0 && status !== 1) {
    throw new Error(`eslint did not run: exit status ${status}`);
  }
  const results = JSON.parse(report);
  if (!Array.isArray(results) || results.length === 0) {
    throw new Error('eslint linted no file');
  }
  return results.flatMap(({ filePath, messages }) => {
    const file = relativeTo(root, filePath);
    return messages.map((message: LintMessage) => {
      const level = message.severity === 2 ? 'error' : 'warning';
      return {
        key: `${file} ${level} ${message.ruleId ?? 'fatal'}`,
        file,
        detail: `line ${message.line}: ${message.message}`,
      };
    });
  });
}

interface LintMessage {
  ruleId: string | null;
  severity: number;
  line?: number;
  message: string;
}

// `tsc --noEmit --pretty false`. The message is part of the key, so that a new
// error does not take the place of a fixed one. It names types, so changing a
// type can make an old error read as new: that fails, the safe way round
export function parseTsc(
  output: string,
  status: number | null,
  root: string,
  cwd: string
): Finding[] {
  const findings: Finding[] = [];
  const global: string[] = [];
  for (const line of output.split(/\r?\n/)) {
    const inFile = line.match(/^(.+?)\((\d+),\d+\): error (TS\d+): (.*)$/);
    if (inFile) {
      const [, name, row, code, message] = inFile;
      const file = relativeTo(root, path.resolve(cwd, name));
      findings.push({
        key: `${file} ${code} ${withoutRoot(message, root)}`,
        file,
        detail: `line ${row}: ${message}`,
      });
    } else if (/^error TS\d+:/.test(line)) {
      global.push(line);
    }
  }
  const failed = findings.length + global.length > 0;
  const ran =
    status === 0 ? !failed : (status === 1 || status === 2) && failed;
  if (!ran) {
    throw new Error(`tsc did not run: exit status ${status}\n${output}`);
  }
  // Outside any file: the project as a whole was not checked
  if (global.length > 0 && findings.length === 0) {
    throw new Error(`tsc checked nothing:\n${global.join('\n')}`);
  }
  return [
    ...findings,
    ...global.map((line) => ({ key: ` ${line}`, file: '', detail: line })),
  ];
}

// The lines of testReporter.mjs: the failed tests. A file that did not run all
// of them throws, as the ones missing cannot be compared
export function parseTests(
  report: string,
  status: number | null,
  root: string
): Finding[] {
  if (status !== 0 && status !== 1) {
    throw new Error(`The tests did not run: exit status ${status}`);
  }
  const events = report
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as TestEvent);
  if (events.at(-1)?.type !== 'end') {
    throw new Error('The test report is cut short');
  }

  // the names of the running test and its parents, per file
  const names = new Map<string, string[]>();
  // the files Node ran to their end
  const finished = new Set<string>();
  const failures: Finding[] = [];
  let passed = 0;
  for (const event of events) {
    if (event.type === 'end') continue;
    const absolute = event.file ?? '';
    if (event.type === 'test:summary') {
      finished.add(absolute);
      continue;
    }
    if (event.type === 'test:diagnostic') {
      // an error thrown once its test was over, which fails no test
      if (event.message?.includes('asynchronous activity after the test')) {
        throw new Error(
          `The test file ${relativeTo(root, absolute)} failed: ${event.message}`
        );
      }
      continue;
    }
    const stack = names.get(absolute) ?? [];
    names.set(absolute, stack);
    stack[event.nesting] = event.name ?? '';
    if (event.type === 'test:start') continue;
    if (event.type === 'test:pass') {
      if (event.kind !== 'suite') passed++;
      continue;
    }
    // a suite or test that failed only through those inside it
    if (event.todo || event.failureType === 'subtestsFailed') continue;
    const file = relativeTo(root, absolute);
    // The file itself failed: its tests did not all run, so none can be compared
    if (event.nesting === 0 && path.resolve(root, stack[0]) === absolute) {
      throw new Error(`The test file ${file} crashed`);
    }
    const name = stack.slice(0, event.nesting + 1).join(' > ');
    failures.push({ key: `${file} ${name}`, file, detail: name });
  }
  // A process that exits midway leaves no failure behind, and no summary either
  for (const absolute of names.keys()) {
    if (!finished.has(absolute)) {
      const file = relativeTo(root, absolute);
      throw new Error(`The test file ${file} did not finish`);
    }
  }
  if (passed + failures.length === 0) throw new Error('No test ran');
  if ((status === 1) !== failures.length > 0) {
    throw new Error(
      `Exit status ${status} with ${failures.length} failed tests in the report`
    );
  }
  return failures;
}

interface TestEvent {
  type:
    | 'test:start'
    | 'test:pass'
    | 'test:fail'
    | 'test:summary'
    | 'test:diagnostic'
    | 'end';
  name?: string;
  nesting: number;
  file?: string;
  message?: string;
  todo?: boolean | string;
  kind?: string;
  failureType?: string;
}

// `git diff --name-status -z -M`: old path to new path
export function parseRenames(output: string) {
  const renames = new Map<string, string>();
  const fields = output.split('\0');
  for (let i = 0; i < fields.length - 1; i += 2) {
    if (!/^[RC]/.test(fields[i])) continue;
    if (fields[i].startsWith('R')) renames.set(fields[i + 1], fields[i + 2]);
    i++;
  }
  return renames;
}

// tsc writes some types as import("<absolute path>"), which differs by checkout
function withoutRoot(message: string, root: string) {
  return message.replaceAll(root.split(path.sep).join('/'), '.');
}

function relativeTo(root: string, file: string) {
  return path.relative(root, file).split(path.sep).join('/');
}
