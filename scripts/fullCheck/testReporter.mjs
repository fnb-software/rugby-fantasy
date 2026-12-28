// A node:test reporter: one JSON line per test event, then an "end" line, read by
// parseTests in compare.ts
export default async function* report(source) {
  for await (const { type, data } of source) {
    if (!['test:start', 'test:pass', 'test:fail'].includes(type)) continue;
    yield JSON.stringify({
      type,
      name: data.name,
      nesting: data.nesting,
      file: data.file,
      todo: data.todo,
      kind: data.details?.type,
      failureType: data.details?.error?.failureType,
    }) + '\n';
  }
  yield '{"type":"end"}\n';
}
