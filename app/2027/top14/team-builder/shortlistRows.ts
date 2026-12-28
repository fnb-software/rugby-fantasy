// The figures behind a shortlist row, shared by every shortlist
import { useMemo } from 'react';
import { blendAverage, getTypicalScores } from '../admin/backtest/backtest';
import type { Break } from './backAfterBreak';
import {
  estimatePoints,
  getBaselines,
  getDefaultMinutes,
  getForm,
} from './shortlist';
import type { SupersubCheck } from './supersubChecks';
import type { Weather } from '../weather';

const BLEND_WEIGHT = 3;

export type Role = 'starter' | 'sub';

// What every shortlist needs from the team builder
export type ShortlistProps = {
  // the round being picked
  round: number;
  // the round has stats
  showActual: boolean;
  // everyone, for position baselines
  players: any[];
  margins: Record<string, number>;
  // players back after a break or not seen yet, by id: marked in every table
  breaks: Map<number, Break>;
  // of each club's match, home or away
  weatherByClub: Record<string, Weather>;
  // typed expected minutes, by `role:id`
  minutes: Record<string, number>;
  onMinutes: (key: string, value: number | undefined) => void;
  checkSupersub: (player: any) => SupersubCheck[];
  selectedSupersubId?: number;
  onSetSupersub: (player: any) => void;
  onExcludeStarter: (player: any) => void;
  onExcludeSub: (player: any) => void;
};

export type ShortlistRow = ReturnType<ReturnType<typeof useShortlistRow>>;

export const useShortlistRow = ({
  players,
  minutes,
}: Pick<ShortlistProps, 'players' | 'minutes'>) => {
  const baselines = useMemo(() => getBaselines(players), [players]);
  const typical = useMemo(() => getTypicalScores(players, Infinity), [players]);

  return (p: any, role: Role) => {
    const isSub = role === 'sub';
    const baseline = baselines[p.position];
    const form = getForm(p, baseline);
    const count: number = isSub ? p.subCount : p.startCount;
    const defaultMinutes = getDefaultMinutes(p, role, baseline);
    // bench players have none
    const modifiers: number = isSub ? 0 : p.shirtModifier + p.venueModifier;
    // already part of "Blended", so only added to "Current"
    const thin: number = p.thinModifier;
    // a bench player's starts, counted in "Current" only
    const starts: number = isSub ? p.startsModifier : 0;
    const estimate = (m: number) =>
      estimatePoints({
        pointsPerMinute: form.pointsPerMinute,
        teamPoints: isSub ? p.expectedBenchTeamPoints : p.expectedTeamPoints,
        minutes: m,
      }) + modifiers;
    const blended =
      blendAverage({
        average: isSub ? p.subPlayerAverage : p.starterPlayerAverage,
        count,
        typical: typical[`${p.position}:${role}`] ?? 0,
        weight: BLEND_WEIGHT,
      }) +
      (isSub ? p.expectedSubTeamPoints : p.expectedStarterTeamPoints) +
      modifiers;
    const typed = minutes[`${role}:${p.id}`];
    // typed minutes move "current" and "blended" as they do the solver's score
    const factor: number = isSub ? p.subFactor : p.starterFactor;
    // zero unless "Rest", "Slump" or "Rain" is ticked
    const current = isSub
      ? p.subPlayerAverage +
        p.expectedSubTeamPoints +
        thin +
        starts +
        p.benchWetModifier
      : p.starterPlayerAverage +
        p.expectedStarterTeamPoints +
        modifiers +
        thin +
        p.restModifier +
        p.slumpModifier +
        p.wetModifier;
    // "current" without any adjustment
    const plain = isSub
      ? p.subPlayerAverage + p.expectedSubTeamPoints
      : p.starterPlayerAverage + p.expectedStarterTeamPoints;
    return {
      player: p,
      plain: plain * factor,
      defaultPlain: typed === undefined ? undefined : plain,
      form,
      count,
      defaultMinutes,
      typed: typed !== undefined,
      current: current * factor,
      blended: blended * factor,
      estimate: estimate(typed ?? defaultMinutes),
      // set when the minutes were typed over
      defaultEstimate:
        typed === undefined ? undefined : estimate(defaultMinutes),
      defaultCurrent: typed === undefined ? undefined : current,
    };
  };
};
