"use client";
import { useEffect, useMemo, useState } from "react";
import fantasyModel from "../../../../2027/top14/minizinc/fantasy.mzn";
import getDzn from "../../../../2027/top14/minizinc/getDzn";
import parseResult from "../../../../2027/top14/minizinc/parseResult";
import type { Variant } from "@/app/lib/adminData";
import { solve } from "../solve";
import Team from "../Team";
import type { Match } from "../admin/backtest/backtest";
import {
  NO_TRY_OBJECTIVE_LABEL,
  getAdminObjectiveOverrides,
  getRoundCompletion,
  type RawPlayer,
  type RoundCompletion,
} from "../noTryObjective";

type SolvedRound = {
  round: number;
  teamIds: number[];
  captainId: number;
};

const Solve = ({
  players,
  startRound,
  endRound,
  isAdmin = false,
  budget,
  fixtures = {},
  fixturesUnavailable = false,
}: {
  players: any[];
  startRound: number;
  endRound: number;
  isAdmin?: boolean;
  budget?: number;
  fixtures?: Record<number, Match[]>;
  fixturesUnavailable?: boolean;
}) => {
  const [teamResult, setTeamResult] = useState<
    ReturnType<typeof parseResult> | undefined | null
  >();
  const [solved, setSolved] = useState<SolvedRound[]>([]);
  const [currentCaptainId, setCurrentCaptainId] = useState<
    number | undefined
  >();

  useEffect(() => {
    const solveAllRounds = async () => {
      let log = ``;
      for (
        let currentRound = startRound;
        currentRound <= endRound;
        currentRound++
      ) {
        try {
          const dznString = getDzn(players, currentRound, budget, "points");
          console.log(dznString);
          const { teamIds, captainId } = await solve({
            dznString,
            fantasyModel,
          });
          setCurrentCaptainId(captainId);
          const teamResult = parseResult({
            players,
            teamIds,
            captainId,
            supersubId: teamIds[15],
            round: currentRound,
          });
          log += teamResult.log + `,`;
          setTeamResult(teamResult);
          const sortedTeamIds = teamResult.team.map((p: any) => p?.id);
          setSolved((prev) => [
            ...prev,
            { round: currentRound + 1, teamIds: sortedTeamIds, captainId },
          ]);
        } catch (e) {
          console.error(`Round ${currentRound} solve failed:`, e);
          setTeamResult(null);
          break;
        }
      }
      console.log(`[${log}]`);
    };
    solveAllRounds();
  }, [players, startRound, endRound, budget]);

  const completion = useMemo(() => {
    try {
      return getRoundCompletion({
        players,
        fixtures,
        round: startRound + 1,
        fixturesUnavailable,
      });
    } catch {
      return { complete: false, reason: "unfinished matches" as const };
    }
  }, [players, fixtures, startRound, fixturesUnavailable]);
  const showNoTry = isAdmin && startRound === endRound;

  const normalContent =
    teamResult === undefined ? (
      "Solving...."
    ) : teamResult === null ? (
      "No solution"
    ) : (
      <div>
        <h1>Team</h1>
        <Team
          players={players}
          teamIds={teamResult.team.map((p: any) => p?.id)}
          round={startRound}
          captainId={currentCaptainId || teamResult.team[0]?.id}
        />
        {budget && <div>Budget limit: {budget}</div>}
        {isAdmin && solved.map((s) => <SaveBestTeam key={s.round} {...s} />)}
      </div>
    );

  if (!showNoTry) return normalContent;

  return (
    <div>
      <NoTryExperiment
        key={`${startRound}:${endRound}:${budget ?? "none"}`}
        players={players}
        startRound={startRound}
        budget={budget}
        completion={completion}
        canSolve={completion.complete}
      />
      {normalContent}
    </div>
  );
};

type NoTryExperimentProps = {
  players: RawPlayer[];
  startRound: number;
  budget?: number;
  completion: RoundCompletion;
  canSolve: boolean;
};

type NoTryResult = {
  source: unknown;
  value: { team: Array<RawPlayer | undefined> };
  captainId: number;
};

// Kept separate from the normal solver state. The key remounts this panel on
// round/budget changes; the source check also hides a result from another
// player snapshot without touching the normal team.
const NoTryExperiment = ({
  players,
  startRound,
  budget,
  completion,
  canSolve,
}: NoTryExperimentProps) => {
  const [result, setResult] = useState<NoTryResult | undefined>();
  const [error, setError] = useState<
    { source: unknown; message: string } | undefined
  >();
  const [solving, setSolving] = useState(false);
  const visibleResult = result?.source === players ? result : undefined;
  const visibleError = error?.source === players ? error : undefined;

  const solveNoTry = async () => {
    if (!canSolve || solving) return;
    setSolving(true);
    setError(undefined);
    setResult(undefined);
    try {
      // Use the original player objects and the existing 0-based solver round.
      // Only getDzn's emitted value array receives the experimental override.
      const objectiveOverrides = getAdminObjectiveOverrides({
        players,
        round: startRound + 1,
      });
      const dznString = getDzn(
        players,
        startRound,
        budget,
        "points",
        objectiveOverrides,
      );
      const { teamIds, captainId } = await solve({
        dznString,
        fantasyModel,
      });
      const value = parseResult({
        players,
        teamIds,
        captainId,
        supersubId: teamIds[15],
        round: startRound,
      });
      setResult({ source: players, value, captainId });
    } catch (e) {
      setResult(undefined);
      setError({
        source: players,
        message: e instanceof Error ? e.message : "No solution",
      });
    } finally {
      setSolving(false);
    }
  };

  return (
    <div className="mt-4 p-2 border rounded flex flex-col items-start gap-2">
      <button
        className="rounded px-2 py-1 border disabled:opacity-50"
        disabled={!canSolve || solving}
        onClick={solveNoTry}
        aria-busy={solving}
      >
        {NO_TRY_OBJECTIVE_LABEL}
      </button>
      {!completion.complete && (
        <div className="text-sm text-gray-500">
          No-try objective experiment unavailable: {completion.reason}.
        </div>
      )}
      {canSolve && visibleError && (
        <div className="text-sm text-red-700">{visibleError.message}</div>
      )}
      {canSolve && visibleResult && (
        <div>
          <h2 className="font-bold">{NO_TRY_OBJECTIVE_LABEL}</h2>
          <Team
            players={players}
            teamIds={visibleResult.value.team.map((p) => p?.id as number)}
            round={startRound}
            captainId={visibleResult.captainId}
          />
        </div>
      )}
    </div>
  );
};

const SaveBestTeam = ({ round, teamIds, captainId }: SolvedRound) => {
  const [variant, setVariant] = useState<Variant>("full");
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">(
    "idle",
  );
  const [error, setError] = useState<string | null>(null);

  const onSave = async () => {
    setStatus("saving");
    setError(null);
    try {
      const res = await fetch("/api/admin/best-team", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ variant, round, teamIds, captainId }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `HTTP ${res.status}`);
      }
      setStatus("saved");
    } catch (e) {
      setStatus("error");
      setError(e instanceof Error ? e.message : "save_failed");
    }
  };

  return (
    <div className="mt-4 p-2 border rounded flex items-center gap-2">
      <span className="font-semibold">Save round {round} as:</span>
      <select
        value={variant}
        onChange={(e) => setVariant(e.target.value as Variant)}
        className="border rounded px-1"
      >
        <option value="full">Full rules</option>
        <option value="noClubLimit">No club limit</option>
        <option value="secondNoClubLimit">B - No club limit</option>
      </select>
      <button
        onClick={onSave}
        disabled={status === "saving"}
        className="rounded px-2 py-1 bg-emerald-500 text-white disabled:opacity-50"
      >
        {status === "saving" ? "Saving…" : "Save best team"}
      </button>
      {status === "saved" && <span className="text-emerald-700">Saved</span>}
      {status === "error" && <span className="text-red-700">{error}</span>}
    </div>
  );
};

export default Solve;
