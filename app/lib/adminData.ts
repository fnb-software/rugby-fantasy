import 'server-only';
import { put } from './blob';
import { readLatest } from './readLatest';
import { revalidateTag, unstable_cache } from 'next/cache';
import { TEAMS } from '@/app/2027/top14/bestTeams';
import { TEAMS_NO_CLUB_LIMIT } from '@/app/2027/top14/bestTeamsNoClubLimit';
import { TEAMS_SECOND_NO_CLUB_LIMIT } from '@/app/2027/top14/bestSecondTeamsNoClubLimits';
import { TEAMSHEETS, type Teamsheet } from '@/app/2027/top14/teamsheets';

export type Best = { teamIds: number[]; captainId: number } | null;

export type Variant = 'full' | 'noClubLimit' | 'secondNoClubLimit';

export type RoundTeamsheets = Record<string, Teamsheet>;

export type AdminData = {
  currentRound: number;
  teams: Best[];
  teamsNoClubLimit: Best[];
  teamsSecondNoClubLimit: Best[];
  teamsheets: Record<string, RoundTeamsheets>;
};

export const ADMIN_BLOB_KEY = 'top14-2027/admin.json'; // TODO dynamic year
export const ADMIN_TAG = 'admin:top14-2027'; // TODO dynamic year
export const ROUNDS_PER_SEASON = 29;

const padRounds = (arr: ReadonlyArray<Best>): Best[] => {
  const out: Best[] = arr.slice(0, ROUNDS_PER_SEASON) as Best[];
  while (out.length < ROUNDS_PER_SEASON) out.push(null);
  return out;
};

const seed = (): AdminData => ({
  currentRound: 1,
  teams: padRounds(TEAMS as Best[]),
  teamsNoClubLimit: padRounds(TEAMS_NO_CLUB_LIMIT as Best[]),
  teamsSecondNoClubLimit: padRounds(TEAMS_SECOND_NO_CLUB_LIMIT as Best[]),
  teamsheets: { '1': { ...TEAMSHEETS } },
});

const fetchFromBlob = async (): Promise<AdminData> => {
  const text = await readLatest(ADMIN_BLOB_KEY);
  if (text === null) {
    console.error('Could not read admin blob. Defaulting to seed');
    return seed();
  }
  const parsed = JSON.parse(text) as Partial<AdminData>;
  return { ...seed(), ...parsed };
};

export const getAdminData = (): Promise<AdminData> =>
  unstable_cache(fetchFromBlob, ['admin', ADMIN_BLOB_KEY], {
    tags: [ADMIN_TAG],
    // in case a read after a save still got an old copy
    revalidate: 60,
  })();

export const setAdminData = async (
  updater: (prev: AdminData) => AdminData,
): Promise<AdminData> => {
  const prev = await fetchFromBlob();
  const next = updater(prev);
  await put(ADMIN_BLOB_KEY, JSON.stringify(next), {
    access: 'public',
    contentType: 'application/json',
    addRandomSuffix: false,
    allowOverwrite: true,
  });
  revalidateTag(ADMIN_TAG);
  return next;
};

export const variantKey = (
  v: Variant,
): 'teams' | 'teamsNoClubLimit' | 'teamsSecondNoClubLimit' => {
  switch (v) {
    case 'full':
      return 'teams';
    case 'noClubLimit':
      return 'teamsNoClubLimit';
    case 'secondNoClubLimit':
      return 'teamsSecondNoClubLimit';
  }
};
