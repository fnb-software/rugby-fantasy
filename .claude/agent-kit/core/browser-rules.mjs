// The browser guard, for every session, the main one included: a browser started from the shell can sign in and sync the
// user's account whoever starts it. It refuses any launch of Microsoft Edge, a launch of Chrome, Chromium or Brave without
// its own --user-data-dir and --disable-sync, and a node script that git does not track (or inline node code) that names
// Edge, or starts another of these browsers without naming both flags. A tool adapter calls `refusal`. Tested by `npm test`.
// It reads the command text to catch mistakes. It is not a sandbox. Among what gets past: a tracked script, a shell or
// Python script, a script written and run by the same command, a browser path built from parts or found by a loop, a
// variable set in an earlier command, an encoded command, the Monitor tool, a Start-Process that hands a command line to
// cmd, the default browser (`start http://...`), an unreadable command that does not name Edge, a command inside bash
// `[[ ]]`, other Chromium browsers (Opera, Vivaldi) and an edit of this file. Unreviewed node code is only searched for
// Chrome, Chromium and Brave when it uses child_process or executablePath and writes the program's name out: Playwright's
// own launch, a path taken from the environment or a command line in one string (`execSync('chrome --headless')`) pass,
// and so does code that mentions both flags anywhere. It can also refuse what launches nothing: a browser path listed
// in parentheses, a PowerShell `switch` case named after a browser, or inline node code that only mentions Edge.
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import { enter, KEYWORDS, name, parse, WRAPPERS } from './shell.mjs';

const EDGE = /^(msedge(_proxy)?|microsoft[- ]edge([- ](stable|beta|dev|canary))?)$/;
const EDGE_URL = /^microsoft-edge(-holographic)?:/i;
const CHROMIUM = /^(chrome(_proxy)?|google[- ]chrome([- ](stable|beta|dev|unstable|canary))?|chromium(-browser)?|brave([- ]browser([- ](stable|beta|nightly))?)?)$/;
/** Programs that start what their arguments name. */
const LAUNCHERS = new Set(['start', 'start-process', 'saps', 'invoke-item', 'ii', 'explorer', 'open', 'xdg-open', 'rundll32']);
/** Where the user's own profiles live: not a throwaway one. */
const OWN_PROFILE = /user data|application support[\\/](google|chromium|bravesoftware)|\.config[\\/](google-chrome|chromium|bravesoftware)/i;
const SCRIPT_NAMES_EDGE = /msedge|microsoft-edge|microsoft edge\.app/i;
/** A browser program written out in code: `'.../chrome.exe'`, `"/usr/bin/chromium"`, `spawn('chrome', ...)`. */
const SCRIPT_NAMES_CHROMIUM = /["'`\\/](chrome\.exe|chromium\.exe|brave\.exe|google-chrome(-stable)?|chromium(-browser)?|brave-browser|Google Chrome|Brave Browser)["'`]|\b(spawn|execFile)(Sync)?\(\s*["'`](chrome|brave)["'`]/i;
/** A browser named to end its processes, not to start it: `'/im', 'chrome.exe'`, `'pkill', ['chromium']`. */
const ENDED = /["'`]\/{1,2}im["'`]\s*,\s*["'`][^"'`]*["'`]|\b(pkill|killall)["'`]\s*,\s*\[[^\]]*\]/gi;
const EDGE_REFUSED = 'it starts Microsoft Edge';

const browser = (word) => {
  if (EDGE_URL.test(word)) return 'edge';
  const program = name(word.replace(/^-filepath:/i, '').replace(/[\\/]+$/, '')).replace(/\.app$/, '');
  return EDGE.test(program) ? 'edge' : CHROMIUM.test(program) ? 'chromium' : null;
};

/** Why this launch is refused, or null. `line` holds every word of the command line, for flags kept in a variable or a list. */
function launch(kind, args, line) {
  if (kind === 'edge' || args.some((a) => EDGE_URL.test(a))) return EDGE_REFUSED;
  const flags = (args.some((a) => /^[@$]/.test(a)) ? [...args, ...line] : args)
    .flatMap((a) => a.split(/[\s,]+(?=["']*--)/)).map((a) => a.replace(/^["']+|["']+$/g, ''));
  const profile = flags.find((a) => /^--user-data-dir=./.test(a));
  if (!profile) return 'the browser would open without its own --user-data-dir';
  if (OWN_PROFILE.test(profile)) return `${profile} is the user's own profile`;
  // In a PowerShell list the flag keeps the comma, and what follows it.
  return flags.some((a) => /^--disable-sync(,|$)/.test(a)) ? null : 'the browser would open without --disable-sync';
}

function tracked(file) {
  try {
    execFileSync('git', ['-C', dirname(file), 'ls-files', '--error-unmatch', '--', basename(file)], { stdio: 'ignore' });
    return true;
  } catch { return false; }
}

/** The code node would run that nobody reviewed: inline, on standard input, or in a file git does not track. */
function unreviewed(args, cmd, state) {
  if (args.includes('--check') || args.includes('-c')) return [];
  const inline = args.findIndex((a) => /^(-e|-p|-pe|--eval|--print)(=|$)/.test(a));
  if (inline >= 0) return [args[inline].includes('=') ? args[inline].slice(args[inline].indexOf('=') + 1) : args[inline + 1] ?? ''];
  const script = args.find((a) => a === '-' || !a.startsWith('-'));
  if (script === undefined || script === '-') return cmd.heredocs;
  const file = enter(state.dir, script);
  try {
    if (!file || statSync(file).size > 1_000_000 || tracked(file)) return [];
    return [readFileSync(file, 'utf8')];
  } catch { return []; } // no such file yet
}

/** Why node may not run this unreviewed code, or null. */
function judgeCode(code) {
  if (SCRIPT_NAMES_EDGE.test(code)) return 'this node code names Microsoft Edge, and git does not track it';
  const flagged = /--user-data-dir|userDataDir/.test(code) && code.includes('--disable-sync');
  return !flagged && /child_process|executablePath/.test(code) && SCRIPT_NAMES_CHROMIUM.test(code.replace(ENDED, ''))
    ? 'this node code, which git does not track, starts a browser without --user-data-dir and --disable-sync' : null;
}

function judgeWords(input, cmd, line, state, ps) {
  const value = (w) => state.vars.get(/^\$\{?([\w:]+)\}?$/.exec(w)?.[1].toLowerCase()) ?? w;
  const assign = (variable, text) => state.vars.set(variable.toLowerCase(), text);
  let words = input;
  let n = 0;
  for (;;) {
    const w = words[n];
    if (w === undefined) return null;
    const bash = /^([A-Za-z_]\w*)\+?=(.*)$/s.exec(w);
    const inPs = ps && /^\$([\w:]+)=(.*)$/s.exec(w);
    if (bash) { assign(bash[1], bash[2]); n++; }
    else if (KEYWORDS.has(w) || ['export', 'local', 'declare', 'readonly'].includes(w)) n++;
    else if (ps && w.startsWith('$') && words[n + 1] === '=') {
      // `$x = "C:\...\chrome.exe"` only keeps the path; `$x = msedge` runs it.
      const rest = words.slice(n + 2);
      if (rest.length === 1 && /[\\/ ]/.test(rest[0])) { assign(w.slice(1), rest[0]); return null; }
      n += 2;
    } else if (inPs) {
      if (n === words.length - 1 && /[\\/ ]/.test(inPs[2])) { assign(inPs[1], inPs[2]); return null; }
      words = [...words];
      words[n] = inPs[2];
    } else if (!LAUNCHERS.has(name(w)) && Object.hasOwn(WRAPPERS, name(w))) {
      const wrapper = name(w);
      for (n++; /^(-|\d+(\.\d+)?[smhd]?$|\{\}$)/.test(words[n] ?? ''); n++) {
        const option = words[n];
        if (wrapper === 'command' && /^-[vV]$/.test(option)) return null; // only looks the program up
        if (wrapper === 'env' && /^(-S|--split-string)/.test(option)) return judge(option.replace(/^(-S|--split-string=?)/, '') || words[n + 1] || '', state, ps);
        if (WRAPPERS[wrapper]?.test(option)) n++;
      }
      if (wrapper === 'watch') return judge(words.slice(n).join(' '), state, ps);
    } else break;
  }
  const first = value(words[n]);
  const args = words.slice(n + 1).map(value);
  // In PowerShell a variable alone prints its value: `& $x`, `& ($x)` and `iex` run it.
  const variable = ps && first !== words[n] && /^\$\{?([\w:]+)/.exec(words[n])?.[1];
  if (variable && !state.evaluated && !new RegExp(`&[\\s("']*\\$\\{?${variable}(?![\\w:])`, 'i').test(cmd.text)) return null;
  if (first.startsWith('-')) return null; // an item of a list, not a program
  const kind = browser(first);
  if (kind) return launch(kind, args, line);
  const program = name(first);

  if (LAUNCHERS.has(program)) {
    const target = args.find(browser);
    if (target) return launch(browser(target), args, line);
    const shell = args.findIndex((a) => ['cmd', 'powershell', 'pwsh', 'bash', 'sh', 'node', 'npx'].includes(name(a)));
    return shell >= 0 ? judgeWords(args.slice(shell), cmd, line, state, ps) : null;
  }
  if (['cd', 'pushd', 'chdir', 'set-location', 'sl', 'push-location'].includes(program)) {
    state.dir = enter(state.dir, args.find((a) => !a.startsWith('-')));
    return null;
  }
  if (['bash', 'sh', 'zsh', 'dash'].includes(program)) {
    const c = args.findIndex((a) => /^-[a-z]*c$/.test(a));
    for (const text of c >= 0 ? [args[c + 1] ?? ''] : cmd.heredocs) { const reason = judge(text, state, false); if (reason) return reason; }
    return null;
  }
  if (program === 'powershell' || program === 'pwsh') {
    if (args.some((a) => /^-f(ile)?$/i.test(a))) return null;
    const c = args.findIndex((a) => /^-c(ommand)?$/i.test(a));
    return judge((c >= 0 ? args.slice(c + 1) : args.filter((a) => !a.startsWith('-'))).join(' '), state, true);
  }
  if (program === 'cmd') {
    const c = args.findIndex((a) => /^\/{1,2}[ck]$/i.test(a));
    if (c < 0) return null;
    const rest = args.slice(c + 1);
    // The quotes were taken off: they go back on, or a path with spaces would fall apart.
    return judge(rest.length === 1 ? rest[0] : rest.map((a) => (a === '' || /[\s&|;()<>]/.test(a) ? `"${a}"` : a)).join(' '), state, false);
  }
  if (['eval', 'iex', 'invoke-expression'].includes(program)) return judge(args.join(' '), { ...state, evaluated: true }, ps);
  if (program === 'find') {
    const e = args.findIndex((a) => a === '-exec' || a === '-execdir');
    return e >= 0 ? judgeWords(args.slice(e + 1), cmd, line, state, ps) : null;
  }
  if (program === 'node' || program === 'nodejs') {
    return unreviewed(args, cmd, state).map(judgeCode).find(Boolean) ?? null;
  }
  if (['npx', 'playwright'].includes(program) || (program === 'npm' && args[0] === 'exec')) {
    return args.some((a) => /(^|=)msedge(-(beta|dev|canary))?$/i.test(a)) ? EDGE_REFUSED : null;
  }
  return null;
}

/** Why this command may not run, or null. */
function judge(text, state, ps) {
  let commands;
  // What would read as commands and is not: a PowerShell block comment, a bash `[[ a =~ (b|c) ]]` test.
  const code = ps ? text.replace(/<#[\s\S]*?#>/g, ' ') : text.replace(/\[\[\s[^\n]*?\s\]\]/g, '[[ ]]');
  try {
    commands = parse(code, ps);
  } catch (error) {
    // The reader does not know every syntax, so only a text that names Edge is refused.
    return /msedge|microsoft-edge/i.test(code) ? `the command cannot be read (${error.message})` : null;
  }
  const line = commands.flatMap((c) => c.words);
  for (const cmd of commands) {
    cmd.text = code;
    const reason = judgeWords(cmd.words, cmd, line, state, ps);
    if (reason) return reason;
  }
  return null;
}

/** The text that refuses this command, or null to let it run. */
export function refusal({ command, cwd, ps }) {
  const reason = judge(command, { dir: cwd, vars: new Map() }, ps);
  return reason && `Blocked: ${reason}. Never launch Microsoft Edge; start another Chromium browser only with --user-data-dir=<a new empty folder> and --disable-sync.`;
}
