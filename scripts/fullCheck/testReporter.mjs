// A node:test reporter: one JSON line per test event, then an "end" line, read by
// parseTests in compare.ts
export default async function* report(source) {
  for await (const { type, data } of source) {
    const isTest = ['test:start', 'test:pass', 'test:fail'].includes(type);
    // those of one file, not the run's own
    const ofFile =
      data.file && ['test:summary', 'test:diagnostic'].includes(type);
    if (!isTest && !ofFile) continue;
    yield JSON.stringify({
      type,
      name: data.name,
      nesting: data.nesting,
      file: data.file,
      message: data.message,
      todo: data.todo,
      kind: data.details?.type,
      failureType: data.details?.error?.failureType,
    }) + '\n';
  }
  yield '{"type":"end"}\n';
}
