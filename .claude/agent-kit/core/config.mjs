// The project's own settings, `agent-kit.json`: written once by `agent-kit sync`, then the project's, never overwritten.
// Anything unexpected in it throws, so that a guard blocks rather than run without a restriction a typo dropped.
import { readFileSync } from 'node:fs';

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const only = (object, keys, where) => {
  const unknown = Object.keys(object).find((k) => !keys.includes(k));
  if (unknown !== undefined) throw new Error(`${where} has an unknown key "${unknown}"`);
};
const text = (v) => typeof v === 'string' && v.trim() !== '';
// The guard compares these with the words of a command, so a value no word can equal would restrict nothing.
const scriptName = (v) => text(v) && !/\s/.test(v); // not "npm run x"
const fileName = (v) => text(v) && v === v.trim() && /[^\\/\s]\.[A-Za-z0-9]+$/.test(v); // with its extension

/**
 * `{ githubApp, leadOnlyScripts, tools? }`:
 * - githubApp: the name of the GitHub App agents write as (its files are in ~/.config/<name>), or null for none;
 * - leadOnlyScripts: scripts that write to GitHub from inside, which subagents may only run with --dry-run, each
 *   `{ npmScript, file, name? }`;
 * - tools: optional, the agent tools the project uses beside Claude Code, which it always gets: `["vibe"]`.
 */
export function loadConfig(path) {
  let config;
  try {
    config = JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
  } catch (error) {
    throw new Error(`cannot read the project config: ${error.message}`);
  }
  if (!isObject(config)) throw new Error('the project config is not a JSON object');
  only(config, ['githubApp', 'leadOnlyScripts', 'tools'], 'the project config');
  const { githubApp, leadOnlyScripts, tools } = config;
  if (tools !== undefined && !(Array.isArray(tools) && tools.every((t) => t === 'claude' || t === 'vibe'))) {
    throw new Error('"tools" in the project config is a list of "claude" and "vibe"');
  }
  if (githubApp !== null && !(typeof githubApp === 'string' && /^[A-Za-z0-9][A-Za-z0-9-]*$/.test(githubApp))) {
    throw new Error('the project config needs "githubApp": a GitHub App name, or null');
  }
  if (!Array.isArray(leadOnlyScripts)) throw new Error('the project config needs "leadOnlyScripts": a list, empty for none');
  for (const script of leadOnlyScripts) {
    if (!isObject(script) || !scriptName(script.npmScript) || !fileName(script.file) || (script.name !== undefined && !text(script.name))) {
      throw new Error('each of "leadOnlyScripts" needs "npmScript" (the script\'s name alone, no spaces) and "file" (a file name with its extension), and may have a "name"');
    }
    only(script, ['npmScript', 'file', 'name'], 'an entry of "leadOnlyScripts"');
  }
  return config;
}
