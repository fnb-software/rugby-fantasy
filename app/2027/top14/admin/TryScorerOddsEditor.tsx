'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { matchesFullName } from '../statsUtil';
import {
  findMatch,
  parseTryScorers,
  type TryScorer,
} from './tryScorerOdds';

// Lists the coming matches; each match page has its try scorer list
const UNIBET_TOP14 =
  'https://www.unibet.fr/paris-rugby/france/top-14/3365210/top-14-2026-27';

type Match = {
  clubdom: string;
  clubext: string;
  date_match: string;
  saved?: TryScorer[];
};
type Player = { nom: string; nomcomplet: string; club: string };
// the price as typed, so that "2," can be on the way to "2,5"
type Row = { name: string; odds: string };

// Paste box for a bookmaker's try scorer list, one match at a time, then a list
// to correct before saving
const TryScorerOddsEditor = ({
  currentRound,
  matches,
  players,
}: {
  currentRound: number;
  matches: Match[];
  players: Player[];
}) => {
  const router = useRouter();
  const [text, setText] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ text: string; error?: boolean }>();

  const filled = rows.filter((r) => r.name.trim() || r.odds.trim());
  const scorers = filled.map((r) => ({
    name: r.name.trim(),
    odds: parseFloat(r.odds.replace(',', '.')),
  }));
  const match = findMatch(
    scorers.filter((s) => s.name),
    matches,
    players,
  )?.match;
  // names are checked against the two squads, or the round's while no match fits
  const clubs = (match ? [match] : matches).flatMap((m) => [
    m.clubdom,
    m.clubext,
  ]);
  const squad = players.filter((p) => clubs.includes(p.club));
  const isMatched = (name: string) =>
    squad.some((p) => matchesFullName(p, name));
  const complete =
    scorers.length > 0 && scorers.every((s) => s.name && s.odds >= 1);

  const edit = (next: Row[]) => {
    setRows(next);
    setStatus(undefined);
  };
  const open = (list: TryScorer[]) =>
    edit(list.map((s) => ({ name: s.name, odds: String(s.odds) })));
  const updateRow = (index: number, patch: Partial<Row>) =>
    edit(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));

  const read = () => {
    const found = parseTryScorers(text);
    if (!found.length) {
      setStatus({ text: 'No name with a price found', error: true });
      return;
    }
    open(found);
    setText('');
  };

  const save = async () => {
    setSaving(true);
    setStatus(undefined);
    try {
      const res = await fetch('/api/admin/try-odds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ players: scorers }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setRows([]);
      setStatus({ text: `${body.match}: saved ${body.saved} players` });
      router.refresh();
    } catch (e) {
      setStatus({
        text: e instanceof Error ? e.message : 'save_failed',
        error: true,
      });
    }
    setSaving(false);
  };

  return (
    <div className="flex flex-col gap-1">
      <label className="font-semibold">
        Try scorer odds, round {currentRound}:
      </label>
      <span className="text-sm text-gray-600">
        Paste one match&apos;s anytime try scorer list, before it starts, then
        read it, check the red names and save. Saved for later comparison only:
        no score uses it.
      </span>
      <a
        href={UNIBET_TOP14}
        target="_blank"
        rel="noopener noreferrer"
        className="underline text-sm self-start"
      >
        Unibet Top 14 matches ↗
      </a>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={4}
        className="border rounded p-2 text-sm max-w-xl"
      />
      <button
        onClick={read}
        disabled={!text.trim()}
        className="rounded px-3 py-1 bg-indigo-500 text-white disabled:opacity-50 self-start"
      >
        Read
      </button>
      {rows.length > 0 && (
        <div className="flex flex-col gap-1 max-w-xl border rounded p-3">
          <div className="text-sm font-semibold">
            {match
              ? `${match.clubdom} - ${match.clubext}`
              : `No match of round ${currentRound} fits these names`}
          </div>
          <datalist id="try-odds-squad">
            {squad.map((p) => (
              <option key={`${p.club} ${p.nomcomplet}`} value={p.nomcomplet}>
                {p.club}
              </option>
            ))}
          </datalist>
          {rows.map((r, i) => (
            <div key={i} className="flex items-center gap-1">
              <input
                type="text"
                list="try-odds-squad"
                aria-label="Name"
                value={r.name}
                onChange={(e) => updateRow(i, { name: e.target.value })}
                className={`border rounded px-2 py-1 text-sm flex-1 ${
                  !r.name.trim()
                    ? 'border-slate-200'
                    : isMatched(r.name)
                    ? 'border-emerald-400'
                    : 'border-red-400 bg-red-50'
                }`}
              />
              <input
                type="text"
                inputMode="decimal"
                aria-label="Odds"
                value={r.odds}
                onChange={(e) => updateRow(i, { odds: e.target.value })}
                className="border border-slate-200 rounded px-2 py-1 text-sm w-20"
              />
              <button
                type="button"
                onClick={() => edit(rows.filter((_, j) => j !== i))}
                className="text-slate-400 hover:text-red-600 px-1"
                title="Remove"
              >
                ✕
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => edit([...rows, { name: '', odds: '' }])}
            className="text-xs text-indigo-600 hover:underline self-start mt-1"
          >
            + add player
          </button>
          <button
            onClick={save}
            disabled={saving || !match || !complete}
            className="rounded px-3 py-1 bg-emerald-500 text-white disabled:opacity-50 self-start"
          >
            {saving ? 'Saving…' : 'Save try odds'}
          </button>
        </div>
      )}
      {status && (
        <span
          role="status"
          className={`text-sm ${
            status.error ? 'text-red-700' : 'text-emerald-700'
          }`}
        >
          {status.text}
        </span>
      )}
      <ul className="text-sm text-gray-600">
        {matches.map((m) => (
          <li key={m.clubdom}>
            {m.clubdom} - {m.clubext}:{' '}
            {m.saved ? `${m.saved.length} players` : 'none'}
            {m.saved && (
              <button
                type="button"
                onClick={() => open(m.saved!)}
                className="ml-2 text-indigo-600 hover:underline"
              >
                edit
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
};

export default TryScorerOddsEditor;
