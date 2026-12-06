"use client";
import { useState } from "react";
import RoundComparison, { type Comparison } from "./RoundComparison";

const TeamsOfTheRound = ({
  teams,
  defaultRound = 1,
  bestIds = [],
  comparison,
}: {
  teams: any[];
  defaultRound?: number;
  // the best team's player ids by round, and what to compare it with (past rounds)
  bestIds?: number[][];
  comparison?: Comparison;
}) => {
  const [round, setRound] = useState(defaultRound);

  return (
    <div className="w-full flex flex-col items-center gap-3">
      <h1 className="text-xl font-bold">Fantasy team of the round</h1>
      <div className="flex flex-wrap gap-2">
        {Array.from(new Array(teams.length)).map((_, i) => (
          <button
            key={i}
            onClick={() => setRound(i + 1)}
            className={round === i + 1 ? "font-bold" : ""}
          >
            Round {i + 1}
          </button>
        ))}
      </div>
      {teams[round - 1]}
      {comparison && round < defaultRound && bestIds[round - 1] && (
        <RoundComparison
          key={round}
          round={round}
          bestIds={bestIds[round - 1]}
          comparison={comparison}
        />
      )}
    </div>
  );
};

export default TeamsOfTheRound;
