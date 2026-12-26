// Reading a command line, shared by the three guards beside it (git-rules.mjs, project-rules.mjs, browser-rules.mjs). It is
// not a shell: it splits well enough to catch mistakes.
import { homedir } from 'node:os';
import { resolve } from 'node:path';

// ---- Reading the shell text --------------------------------------------------------------------------------------

/** The escapes of `$'...'`: hexadecimal, octal, control character, or one character. */
const ANSI = /^\\(?:(x[0-9a-fA-F]{1,2}|u[0-9a-fA-F]{1,4}|U[0-9a-fA-F]{1,8})|([0-7]{1,3})|c([a-zA-Z])|([\s\S]))/;
const ESCAPED = { a: '\x07', b: '\b', e: '\x1b', E: '\x1b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v', '\\': '\\', "'": "'", '"': '"', '?': '?' };

/** Splits a command line into simple commands `{ words, heredocs, redirects, scope }`, those of substitutions and groups
 * included. `redirects` are the files the command's output goes to; `scope` names the subshells it stands in. */
export function parse(src, ps) {
  const out = [];
  let i = 0;
  let groups = 0;
  const escape = ps ? '`' : '\\';

  function scan(end, scope) {
    const empty = () => ({ words: [], heredocs: [], redirects: [], scope });
    let cmd = empty();
    let word = null;
    let dropNext = false;
    let written = false; // the dropped word is a file that gets written
    const pending = [];
    const add = (s) => { word = (word ?? '') + s; };
    const endWord = () => {
      if (word !== null && !dropNext) cmd.words.push(word);
      if (word !== null && dropNext && written) cmd.redirects.push(word);
      if (word !== null) dropNext = false;
      word = null;
    };
    const endCommand = () => {
      endWord();
      if (cmd.words.length || cmd.heredocs.length || cmd.redirects.length) out.push(cmd);
      cmd = empty();
    };
    /** `$( )` or backticks: its commands are judged too, its text stays part of the word. */
    const substitution = (open, close) => {
      const start = i;
      i += open;
      scan(close, [...scope, ++groups]);
      add(src.slice(start, i));
    };
    const readHeredocs = () => {
      for (const doc of pending.splice(0)) {
        const lines = [];
        let closed = false;
        while (i < src.length && !closed) {
          const next = src.indexOf('\n', i);
          const stop = next < 0 ? src.length : next;
          let line = src.slice(i, stop).replace(/\r$/, '');
          i = stop + 1;
          if (doc.strip) line = line.replace(/^\t+/, '');
          if (line === doc.delimiter) closed = true;
          else lines.push(line);
        }
        const body = lines.join('\n');
        doc.cmd.heredocs.push(body);
        if (!doc.quoted) {
          for (const m of body.matchAll(/\$\(([^()]*)\)|`([^`]*)`/g)) out.push(...parse(m[1] ?? m[2], ps).map((c) => ({ ...c, scope: [...scope, ++groups] })));
        }
      }
    };

    /** bash's `$'...'`: unlike '...', a backslash escapes there, so `\'` does not close it. */
    const ansiString = () => {
      let text = '';
      for (i += 2; src[i] !== "'"; ) {
        if (i >= src.length) throw new Error('unclosed quote');
        const m = src[i] === '\\' && ANSI.exec(src.slice(i, i + 10));
        if (!m) { text += src[i++]; continue; }
        const [all, hex, octal, control, char] = m;
        const code = hex ? parseInt(hex.slice(1), 16) : octal ? parseInt(octal, 8) : null;
        if (code !== null) text += code <= 0x10ffff ? String.fromCodePoint(code) : all;
        else if (control) text += String.fromCharCode(control.charCodeAt(0) & 31);
        else text += ESCAPED[char] ?? all;
        i += all.length;
      }
      i++;
      add(text);
    };

    while (i < src.length) {
      const c = src[i];
      const rest = src.slice(i);
      if (end && c === end) { i++; endCommand(); return; }
      if (ps && (rest.startsWith("@'") || rest.startsWith('@"')) && /^@['"]\r?\n/.test(rest)) {
        const close = src.indexOf(`\n${c === '@' ? src[i + 1] : ''}@`, i + 2);
        if (close < 0) throw new Error('unclosed here-string');
        add(src.slice(src.indexOf('\n', i) + 1, close));
        i = close + 3;
      } else if (c === "'") {
        let text = '';
        for (i++; ; i++) {
          if (i >= src.length) throw new Error('unclosed quote');
          if (src[i] !== "'") text += src[i];
          else if (ps && src[i + 1] === "'") { text += "'"; i++; } else break;
        }
        i++;
        add(text);
      } else if (c === '"') {
        add('');
        for (i++; ; ) {
          if (i >= src.length) throw new Error('unclosed quote');
          const d = src[i];
          if (d === '"') break;
          if (d === escape && (ps || '$`"\\\n'.includes(src[i + 1]))) { add(src[i + 1] === '\n' ? '' : src[i + 1] ?? ''); i += 2; }
          else if (d === '$' && src[i + 1] === '(') substitution(2, ')');
          else if (d === '`') substitution(1, '`');
          else { add(d); i++; }
        }
        i++;
      } else if (c === escape) {
        if (src[i + 1] === '\r' && src[i + 2] === '\n') i += 3;
        else { if (src[i + 1] !== '\n') add(src[i + 1] ?? ''); i += 2; }
      } else if (c === '$' && src[i + 1] === '(') substitution(2, ')');
      // `$$` is the shell's own number, so a quote after it is a plain one.
      else if (!ps && c === '$' && src[i + 1] === '$') { add('$$'); i += 2; }
      else if (!ps && c === '$' && src[i + 1] === "'") ansiString();
      else if (c === '`') substitution(1, '`');
      else if (c === '#' && word === null) { while (i < src.length && src[i] !== '\n') i++; }
      else if (c === '\n') { i++; endCommand(); readHeredocs(); }
      else if (c === ' ' || c === '\t' || c === '\r') { i++; endWord(); }
      else if (c === '<' || c === '>' || (c === '&' && src[i + 1] === '>')) {
        if (word !== null && /^\d$/.test(word)) word = null;
        endWord();
        const doc = /^<<(-?)[ \t]*(\\?)(['"]?)([A-Za-z0-9_.-]+)\3/.exec(rest);
        if (rest.startsWith('<<<')) i += 3;
        else if (doc) {
          pending.push({ cmd, strip: doc[1] === '-', quoted: !!(doc[2] || doc[3]), delimiter: doc[4] });
          i += doc[0].length;
        } else {
          const operator = /^(&>>?|>>|>&|<&|>\||<>|<|>)/.exec(rest)[0];
          i += operator.length;
          dropNext = true;
          // `>(...)` is a process substitution, and `>&2` or `>&-` name no file.
          written = operator.includes('>') && src[i] !== '(' && !(operator === '>&' && /^[ \t]*(\d|-)/.test(src.slice(i)));
        }
      } else if (c === '(') { i++; endCommand(); scan(')', [...scope, ++groups]); }
      else if (';&|)'.includes(c) || (ps && '{}'.includes(c))) { i++; endCommand(); }
      else { add(c); i++; }
    }
    if (end) throw new Error('unclosed substitution');
    endCommand();
    readHeredocs();
  }

  scan(null, []);
  return out;
}

// ---- Words -------------------------------------------------------------------------------------------------------

/** `dir` after `cd target`, or null when the text does not say where that is. */
export function enter(dir, target) {
  if (!target || target === '-' || /[$`*?%]/.test(target)) return null;
  const path = target.replace(/^~(?=$|[\\/])/, homedir()).replace(process.platform === 'win32' ? /^\/([a-z])(?=\/|$)/i : /(?!)/, '$1:');
  return dir === null && !/^([a-z]:)?[\\/]/i.test(path) ? null : resolve(dir ?? '.', path);
}

export const KEYWORDS = new Set(['then', 'do', 'else', 'elif', 'if', 'while', 'until', '!', '{', '}']);
/** Programs that run the command after them, with their options that take the next word as a value. */
export const WRAPPERS = {
  env: /^(-[a-z]*[uCS]|--unset|--chdir|--split-string)$/i, sudo: /^(-[a-zA-Z]*[ugpCDhrtTUR]|--user|--group|--prompt|--chdir|--host|--role|--type)$/,
  timeout: /^(-[a-z]*[sk]|--signal|--kill-after)$/, nice: /^(-n|--adjustment)$/, xargs: /^(-[a-z0-9]*[InPLdEsa]|--max-args|--max-procs|--delimiter|--arg-file)$/,
  stdbuf: /^-[ioe]$/, time: /^-[of]$/, exec: /^-a$/, watch: /^(-[a-z]*[nq]|--interval)$/,
  command: null, builtin: null, nohup: null, setsid: null, winpty: null, call: null, start: null,
};
export const name = (w) => w.split(/[\\/]/).pop().toLowerCase().replace(/\.(exe|cmd|bat)$/, '');
