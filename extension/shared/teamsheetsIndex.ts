import { entryName, type Teamsheet } from '../../app/2027/top14/teamsheets';

export const buildTeamsheetIndex = (
  teamsheets: Record<string, Teamsheet>,
): Map<string, string[]> | null => {
  const byClub = new Map<string, string[]>();
  for (const [club, ts] of Object.entries(teamsheets)) {
    const names = [...ts.starters, ...ts.subs].map(entryName);
    if (names.length > 0) byClub.set(club, names);
  }
  return byClub.size > 0 ? byClub : null;
};
