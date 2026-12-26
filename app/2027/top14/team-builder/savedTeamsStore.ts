'use client';

import { useSyncExternalStore } from 'react';
import {
  addSavedTeam,
  type SavedTeam,
  type SquadSnapshot,
} from './compareTeams';

// Kept in the module, not in a component: a change of round remounts the
// builder. In memory only, so a reload loses them. Written from clicks only,
// so the server's copy stays empty.
let savedTeams: SavedTeam[] = [];
const NONE: SavedTeam[] = [];
const listeners = new Set<() => void>();

export const useSavedTeams = () =>
  useSyncExternalStore(
    subscribe,
    () => savedTeams,
    () => NONE,
  );

export const saveTeam = (round: number, snapshot: SquadSnapshot) =>
  update(addSavedTeam(savedTeams, round, snapshot));

export const dismissTeam = (team: SavedTeam) =>
  update(savedTeams.filter((t) => t !== team));

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const update = (next: SavedTeam[]) => {
  savedTeams = next;
  listeners.forEach((listener) => listener());
};
