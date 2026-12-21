"use client";
import { useMemo, useState } from "react";
import { matchesName } from "../statsUtil";
import { isRugbyramaUrl, parseProbableLineups } from "./probableLineups";
import { getPlayerTryOdds, type TryScorer } from "./tryScorerOdds";
import { getKnownForward } from "../team-builder/benchSplit";
import {
  entryForward,
  entryName,
  entryNumber,
  entryUncertain,
  type Teamsheet,
  type TeamsheetEntry,
} from "../teamsheets";

// try scorer odds under this are highlighted
const SHORT_TRY_ODDS = 3;

type EditableEntry = {
  name: string;
  uncertain: boolean;
  number?: number;
  // set by hand, for a player missing from the stats
  forward?: boolean;
};
type ClubTeamsheet = { starters: EditableEntry[]; subs: EditableEntry[] };
type Editable = Record<string, ClubTeamsheet>;

const toEditable = (ts: Teamsheet): ClubTeamsheet => ({
  starters: ts.starters.map((e) => ({
    name: entryName(e),
    uncertain: entryUncertain(e),
    number: entryNumber(e),
  })),
  subs: ts.subs.map((e) => ({
    name: entryName(e),
    uncertain: entryUncertain(e),
    number: entryNumber(e),
    forward: entryForward(e),
  })),
});

const initialFrom = (
  saved: Record<string, Teamsheet>,
  clubs: string[],
): Editable => {
  const out: Editable = {};
  for (const club of clubs) {
    const ts = saved[club];
    out[club] = ts ? toEditable(ts) : { starters: [], subs: [] };
  }
  return out;
};

const TeamsheetsEditor = ({
  round,
  clubs,
  players,
  initial,
  tryOdds,
}: {
  round: number;
  clubs: string[];
  players: {
    nom: string;
    nomcomplet: string;
    club: string;
    position: string;
  }[];
  initial: Record<string, Teamsheet>;
  // saved try scorer odds of each club's match
  tryOdds: Record<string, TryScorer[]>;
}) => {
  const [data, setData] = useState<Editable>(() =>
    initialFrom(initial, clubs),
  );
  const [input, setInput] = useState("");
  const [extractStatus, setExtractStatus] = useState<
    "idle" | "extracting" | "error"
  >("idle");
  const [extractError, setExtractError] = useState<string | null>(null);
  const [attempts, setAttempts] = useState<
    {
      provider: string;
      status: "trying" | "success" | "fail" | "skipped";
      reason?: string;
    }[]
  >([]);
  const [fetchErrors, setFetchErrors] = useState<
    { url: string; reason: string }[]
  >([]);
  const [saveStatus, setSaveStatus] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");
  const [saveError, setSaveError] = useState<string | null>(null);

  const playersByClub = useMemo(() => {
    const map = new Map<string, typeof players>();
    for (const p of players) {
      if (!map.has(p.club)) map.set(p.club, []);
      map.get(p.club)!.push(p);
    }
    return map;
  }, [players]);

  const isMatched = (club: string, name: string): boolean => {
    if (!name.trim()) return false;
    const list = playersByClub.get(club) ?? [];
    return list.some((p) => matchesName(p, name));
  };

  const getKind = (club: string, name: string): boolean | undefined =>
    getKnownForward(name, playersByClub.get(club) ?? []);

  const updateEntry = (
    club: string,
    section: "starters" | "subs",
    index: number,
    patch: Partial<EditableEntry>,
  ) => {
    setSaveStatus("idle");
    setData((prev) => {
      const cur = prev[club] ?? { starters: [], subs: [] };
      const next = [...cur[section]];
      next[index] = { ...next[index], ...patch };
      return { ...prev, [club]: { ...cur, [section]: next } };
    });
  };

  const addEntry = (club: string, section: "starters" | "subs") => {
    setSaveStatus("idle");
    setData((prev) => {
      const cur = prev[club] ?? { starters: [], subs: [] };
      return {
        ...prev,
        [club]: {
          ...cur,
          [section]: [...cur[section], { name: "", uncertain: false }],
        },
      };
    });
  };

  const removeEntry = (
    club: string,
    section: "starters" | "subs",
    index: number,
  ) => {
    setSaveStatus("idle");
    setData((prev) => {
      const cur = prev[club] ?? { starters: [], subs: [] };
      return {
        ...prev,
        [club]: {
          ...cur,
          [section]: cur[section].filter((_, i) => i !== index),
        },
      };
    });
  };

  const onExtract = async () => {
    const trimmed = input.trim();
    if (!trimmed) {
      setExtractStatus("error");
      setExtractError("Paste URLs or content first");
      return;
    }
    const firstLine = trimmed.split(/\r?\n/, 1)[0]!.trim();
    const isUrlMode = /^https?:\/\//i.test(firstLine);
    const urlList = isUrlMode
      ? trimmed
          .split(/\s+/)
          .map((u) => u.trim())
          .filter(Boolean)
      : [];
    const textList = isUrlMode ? [] : [trimmed];
    setExtractStatus("extracting");
    setExtractError(null);
    setFetchErrors([]);
    setAttempts([]);
    try {
      const res = await fetch("/api/admin/teamsheets/extract", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ urls: urlList, texts: textList, round }),
      });
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `HTTP ${res.status}`);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finalError: string | null = null;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const msg = JSON.parse(line) as
            | {
                type: "attempt";
                phase: "start" | "fail" | "success" | "skip";
                provider: string;
                reason?: string;
              }
            | {
                type: "done";
                teamsheets: Record<
                  string,
                  {
                    starters: { name: string; uncertain: boolean }[];
                    subs: { name: string; uncertain: boolean }[];
                  }
                >;
                fetchErrors: { url: string; reason: string }[];
              }
            | { type: "error"; message: string };
          if (msg.type === "attempt") {
            setAttempts((prev) => {
              if (msg.phase === "start") {
                return [...prev, { provider: msg.provider, status: "trying" }];
              }
              if (msg.phase === "skip") {
                return [
                  ...prev,
                  {
                    provider: msg.provider,
                    status: "skipped",
                    reason: msg.reason,
                  },
                ];
              }
              const i = prev.findLastIndex((a) => a.provider === msg.provider);
              if (i < 0) return prev;
              const next = [...prev];
              next[i] = {
                provider: msg.provider,
                status: msg.phase === "success" ? "success" : "fail",
                reason: msg.reason,
              };
              return next;
            });
          } else if (msg.type === "done") {
            setFetchErrors(msg.fetchErrors);
            setData((prev) => {
              const next = { ...prev };
              for (const [club, ts] of Object.entries(msg.teamsheets)) {
                next[club] = {
                  starters: ts.starters.map(({ name, uncertain }) => ({
                    name,
                    uncertain,
                  })),
                  subs: ts.subs.map(({ name, uncertain }) => ({
                    name,
                    uncertain,
                  })),
                };
              }
              return next;
            });
          } else if (msg.type === "error") {
            finalError = msg.message;
          }
        }
      }
      if (finalError) throw new Error(finalError);
      setExtractStatus("idle");
      setSaveStatus("idle");
    } catch (e) {
      setExtractStatus("error");
      setExtractError(e instanceof Error ? e.message : "extract_failed");
    }
  };

  const [probableStatus, setProbableStatus] = useState("");

  // With an empty box the server finds the round's article, with an address it
  // reads that one; pasted text or page source is read here
  const readProbables = async () => {
    const url = input.trim() || undefined;
    if (url && !isRugbyramaUrl(url)) return parseProbableLineups(input, clubs);
    const res = await fetch("/api/admin/teamsheets/rugbyrama", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url, round }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
    return body as ReturnType<typeof parseProbableLineups>;
  };

  const onProbable = async () => {
    setProbableStatus("Reading…");
    try {
      const { teamsheets, missing, warnings, round: of } = await readProbables();
      const found = Object.keys(teamsheets);
      if (!found.length) {
        setProbableStatus("No probable line-up found");
        return;
      }
      setData((prev) => ({ ...prev, ...teamsheets }));
      setSaveStatus("idle");
      setProbableStatus(
        [
          `Filled ${found.length} clubs. Check the red names, then save.`,
          of === "other" ? "These are not this round's matches!" : "",
          missing.length ? `Not found: ${missing.join(", ")}.` : "",
          warnings.length ? `Check: ${warnings.join(", ")}.` : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
    } catch (e) {
      setProbableStatus(e instanceof Error ? e.message : "read_failed");
    }
  };

  const [importStatus, setImportStatus] = useState("");

  const onImport = async () => {
    setImportStatus("Importing…");
    try {
      const res = await fetch("/api/admin/teamsheets/allrugby", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ round }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      // a sheet already shown with shirt numbers (saved) stays: only the
      // clubs without one, or with a probable one, are filled
      setData((prev) => ({
        ...prev,
        ...Object.fromEntries(
          Object.entries(body.teamsheets as Editable).filter(
            ([club]) =>
              ![...(prev[club]?.starters ?? []), ...(prev[club]?.subs ?? [])].some(
                (e) => e.number !== undefined,
              ),
          ),
        ),
      }));
      setSaveStatus("idle");
      const { saved, incomplete } = body.earlier;
      setImportStatus(
        [
          body.missing.length
            ? `No lineup for: ${body.missing.join(", ")}.`
            : "Imported. Check, then save.",
          saved.length ? `Saved earlier rounds ${saved.join(", ")}.` : "",
          incomplete.length
            ? `Still missing in rounds ${incomplete.join(", ")}: try again later.`
            : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
    } catch (e) {
      setImportStatus(e instanceof Error ? e.message : "import_failed");
    }
  };

  const onSave = async () => {
    setSaveStatus("saving");
    setSaveError(null);
    const payload: Record<string, Teamsheet> = {};
    for (const [club, ts] of Object.entries(data)) {
      const toEntries = (entries: EditableEntry[]) =>
        entries
          .filter((e) => e.name.trim())
          .map((e): TeamsheetEntry => {
            const name = e.name.trim();
            // a known player's kind comes from the stats, so is not kept
            const forward = isMatched(club, name) ? undefined : e.forward;
            if (!e.uncertain && e.number === undefined && forward === undefined)
              return name;
            return {
              name,
              uncertain: e.uncertain,
              number: e.number,
              ...(forward === undefined ? {} : { forward }),
            };
          });
      const starters = toEntries(ts.starters);
      const subs = toEntries(ts.subs);
      if (starters.length === 0 && subs.length === 0) continue;
      payload[club] = { starters, subs };
    }
    try {
      const res = await fetch("/api/admin/teamsheets", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ round, teamsheets: payload }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `HTTP ${res.status}`);
      }
      setSaveStatus("saved");
    } catch (e) {
      setSaveStatus("error");
      setSaveError(e instanceof Error ? e.message : "save_failed");
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-lg font-bold">Teamsheets — round {round}</h2>

      <div className="flex items-center gap-2">
        <button
          onClick={onImport}
          disabled={importStatus === "Importing…"}
          className="rounded px-3 py-1 bg-indigo-500 text-white disabled:opacity-50"
        >
          Import from allrugby
        </button>
        <span role="status" className="text-sm">
          {importStatus}
        </span>
      </div>

      <div className="flex flex-col gap-2 border rounded p-3 bg-slate-50">
        <label className="text-sm font-semibold">
          Paste URLs (one per line) — or paste lineup text directly if the
          source is paywalled
        </label>
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          rows={6}
          className="border rounded p-2 text-sm font-mono"
          placeholder="https://www.midi-olympique.fr/...&#10;https://www.allrugby.com/...&#10;&#10;…or paste the lineup text directly (anything that doesn&rsquo;t start with http(s):// is treated as content)."
        />
        <div className="flex items-center gap-2">
          <button
            onClick={onExtract}
            disabled={extractStatus === "extracting"}
            className="rounded px-3 py-1 bg-indigo-500 text-white disabled:opacity-50"
          >
            {extractStatus === "extracting" ? "Extracting…" : "Extract"}
          </button>
          <button
            onClick={onProbable}
            disabled={probableStatus === "Reading…"}
            className="rounded px-3 py-1 bg-indigo-500 text-white disabled:opacity-50"
            title="With an empty box, finds this round's 'compositions probables' on rugbyrama; or paste an article's address or text. No AI"
          >
            Read rugbyrama probables
          </button>
          <span role="status" className="text-sm">
            {probableStatus}
          </span>
          {extractStatus === "error" && (
            <span className="text-red-700 text-sm">{extractError}</span>
          )}
        </div>
        {attempts.length > 0 && (
          <ul className="flex flex-wrap gap-1 text-xs">
            {attempts.map((a, i) => {
              const colors =
                a.status === "trying"
                  ? "bg-indigo-100 text-indigo-700 border-indigo-300"
                  : a.status === "success"
                  ? "bg-emerald-100 text-emerald-700 border-emerald-300"
                  : a.status === "skipped"
                  ? "bg-amber-50 text-amber-700 border-amber-200 italic"
                  : "bg-slate-100 text-slate-500 border-slate-300";
              const icon =
                a.status === "trying"
                  ? "⏳"
                  : a.status === "success"
                  ? "✓"
                  : a.status === "skipped"
                  ? "⤳"
                  : "✗";
              return (
                <li
                  key={i}
                  className={`border rounded px-2 py-0.5 font-mono ${colors}`}
                  title={a.reason ?? a.status}
                >
                  {icon} {a.provider}
                  {(a.status === "fail" || a.status === "skipped") && a.reason
                    ? ` — ${a.reason.slice(0, 40)}`
                    : ""}
                </li>
              );
            })}
          </ul>
        )}
        {fetchErrors.length > 0 && (
          <div className="text-sm text-amber-700">
            <div className="font-semibold">Could not fetch:</div>
            <ul className="list-disc pl-5">
              {fetchErrors.map((fe, i) => (
                <li key={i}>
                  <span className="font-mono">{fe.url}</span> — {fe.reason}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {clubs.map((club) => (
          <ClubCard
            key={club}
            club={club}
            data={data[club] ?? { starters: [], subs: [] }}
            isMatched={(name) => isMatched(club, name)}
            getKind={(name) => getKind(club, name)}
            getTryOdds={(name) =>
              getPlayerTryOdds(
                name,
                playersByClub.get(club) ?? [],
                tryOdds[club] ?? [],
              )
            }
            onChange={(section, index, patch) =>
              updateEntry(club, section, index, patch)
            }
            onAdd={(section) => addEntry(club, section)}
            onRemove={(section, index) => removeEntry(club, section, index)}
          />
        ))}
      </div>

      <div className="flex items-center gap-2">
        <button
          onClick={onSave}
          disabled={saveStatus === "saving"}
          className="rounded px-3 py-1 bg-emerald-500 text-white disabled:opacity-50"
        >
          {saveStatus === "saving" ? "Saving…" : "Save teamsheets"}
        </button>
        {saveStatus === "saved" && (
          <span className="text-emerald-700 text-sm">Saved</span>
        )}
        {saveStatus === "error" && (
          <span className="text-red-700 text-sm">{saveError}</span>
        )}
      </div>
    </div>
  );
};

const ClubCard = ({
  club,
  data,
  isMatched,
  getKind,
  getTryOdds,
  onChange,
  onAdd,
  onRemove,
}: {
  club: string;
  data: ClubTeamsheet;
  isMatched: (name: string) => boolean;
  getKind: (name: string) => boolean | undefined;
  getTryOdds: (name: string) => number | undefined;
  onChange: (
    section: "starters" | "subs",
    index: number,
    patch: Partial<EditableEntry>,
  ) => void;
  onAdd: (section: "starters" | "subs") => void;
  onRemove: (section: "starters" | "subs", index: number) => void;
}) => (
  <div className="border rounded p-3 bg-white flex flex-col gap-2">
    <div className="font-semibold">{club}</div>
    <Section
      label="Starters"
      entries={data.starters}
      isMatched={isMatched}
      getTryOdds={getTryOdds}
      onChange={(i, p) => onChange("starters", i, p)}
      onAdd={() => onAdd("starters")}
      onRemove={(i) => onRemove("starters", i)}
    />
    <Section
      label="Subs"
      entries={data.subs}
      isMatched={isMatched}
      getKind={getKind}
      getTryOdds={getTryOdds}
      onChange={(i, p) => onChange("subs", i, p)}
      onAdd={() => onAdd("subs")}
      onRemove={(i) => onRemove("subs", i)}
    />
  </div>
);

const Section = ({
  label,
  entries,
  isMatched,
  getKind,
  getTryOdds,
  onChange,
  onAdd,
  onRemove,
}: {
  label: string;
  entries: EditableEntry[];
  isMatched: (name: string) => boolean;
  // bench only: forward (true) or back of a known player
  getKind?: (name: string) => boolean | undefined;
  getTryOdds: (name: string) => number | undefined;
  onChange: (index: number, patch: Partial<EditableEntry>) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
}) => (
  <div className="flex flex-col gap-1">
    <div className="text-xs font-semibold uppercase text-slate-500">
      {label}
    </div>
    {entries.map((e, i) => {
      const matched = isMatched(e.name);
      const empty = !e.name.trim();
      const odds = getTryOdds(e.name);
      return (
        <div key={i} className="flex items-center gap-1">
          <span className="w-6 text-right text-xs text-slate-500">
            {e.number}
          </span>
          {getKind && (
            <ForwardSelect
              known={getKind(e.name)}
              value={e.forward}
              onChange={(forward) => onChange(i, { forward })}
            />
          )}
          <input
            type="text"
            value={e.name}
            onChange={(ev) => onChange(i, { name: ev.target.value })}
            className={`border rounded px-2 py-1 text-sm flex-1 ${
              empty
                ? "border-slate-200"
                : matched
                ? "border-emerald-400"
                : "border-red-400 bg-red-50"
            }`}
          />
          <span
            className={`w-10 rounded px-0.5 text-right text-xs tabular-nums ${
              odds !== undefined && odds < SHORT_TRY_ODDS
                ? "bg-amber-200 font-semibold text-amber-900"
                : "text-slate-500"
            }`}
            title={odds === undefined ? undefined : "Try scorer odds"}
          >
            {odds?.toFixed(2)}
          </span>
          <label
            className="text-xs flex items-center gap-1 select-none"
            title="Uncertain (probable / 'ou X')"
          >
            <input
              type="checkbox"
              checked={e.uncertain}
              onChange={(ev) => onChange(i, { uncertain: ev.target.checked })}
            />
            ?
          </label>
          <button
            type="button"
            onClick={() => onRemove(i)}
            className="text-slate-400 hover:text-red-600 px-1"
            title="Remove"
          >
            ✕
          </button>
        </div>
      );
    })}
    <button
      type="button"
      onClick={onAdd}
      className="text-xs text-indigo-600 hover:underline self-start mt-1"
    >
      + add {label.toLowerCase()}
    </button>
  </div>
);

// F or B. A known player's kind comes from their position and is fixed; for
// another it is chosen by hand.
const ForwardSelect = ({
  known,
  value,
  onChange,
}: {
  known: boolean | undefined;
  value: boolean | undefined;
  onChange: (forward: boolean | undefined) => void;
}) => {
  const shown = known ?? value;
  return (
    <select
      value={shown === undefined ? "" : shown ? "F" : "B"}
      disabled={known !== undefined}
      onChange={(ev) =>
        onChange(ev.target.value === "" ? undefined : ev.target.value === "F")
      }
      title={
        known !== undefined
          ? "From the player's position"
          : "Forward or back: not in the stats, so set it by hand"
      }
      className={`border rounded px-1 py-1 text-xs ${
        shown === undefined ? "border-amber-400 bg-amber-50" : "border-slate-300"
      }`}
    >
      <option value="">?</option>
      <option value="F">F</option>
      <option value="B">B</option>
    </select>
  );
};

export default TeamsheetsEditor;
