const BASE = "https://lagrandemelee.midi-olympique.fr/v1/private";

const COMMON_HEADERS: Record<string, string> = {
  Accept: "application/json",
  "Accept-Language": "en-US,en;q=0.9,fr-FR;q=0.8",
  "Content-Type": "application/json",
  "X-Access-Key": "740@18.23@@d50f0d9f-4343-4b7c-ba53-41852dc2ec1a",
};

const headers = (token: string) => ({
  ...COMMON_HEADERS,
  Authorization: `Token ${token}`,
});

export type Player = {
  id: number;
  nom: string;
  nomcomplet: string;
  club: string;
  [k: string]: unknown;
};

export const searchPlayersPage = async (
  token: string,
  round: string,
  pageIndex: number,
): Promise<Player[]> => {
  const res = await fetch(`${BASE}/searchjoueurs?lg=en`, {
    method: "POST",
    headers: headers(token),
    body: JSON.stringify({
      filters: {
        nom: "",
        club: "",
        position: "",
        budget_ok: false,
        valeur_max: 25,
        engage: false,
        partant: false,
        dreamteam: false,
        quota: "",
        idj: round,
        pageIndex,
        pageSize: 10,
        loadSelect: 0,
        searchonly: 1,
      },
    }),
  });
  if (!res.ok) throw new Error(`searchjoueurs ${pageIndex}: HTTP ${res.status}`);
  const data = await res.json();
  return data.joueurs ?? [];
};

// The round the game is on, and the token's own fantasy team id
export type Journee = { round: number; idjg: number | null };

export const fetchJournee = async (token: string): Promise<Journee> => {
  const res = await fetch(`${BASE}/journee?lg=fr`, {
    headers: headers(token),
  });
  if (!res.ok) throw new Error(`journee: HTTP ${res.status}`);
  const data = await res.json();
  const round = Number(data?.journee?.numero);
  if (!round) throw new Error("journee: no round number");
  return { round, idjg: data.idjg ?? null };
};

// The matches of a round, with their scores once played. Team names must be the
// English ones, as in the app's fixtures.
export const fetchRoundMatches = async (
  token: string,
  round: number,
): Promise<any[]> => {
  const path = `journeecalendrier/${round}`;
  const res = await fetch(`${BASE}/${path}?lg=en`, { headers: headers(token) });
  const matches = (await res.json().catch(() => null))?.journee?.matchs;
  if (!res.ok || !Array.isArray(matches) || !matches.length) {
    throw new Error(`${path}: HTTP ${res.status}, no fixtures`);
  }
  return matches;
};

export const fetchTeamSheet = async (
  token: string,
  round: number,
  idjg: number,
): Promise<{ status: number; body: unknown }> => {
  const res = await fetch(`${BASE}/feuillematch/${round}/${idjg}?lg=fr`, {
    headers: headers(token),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
};

const getJson = async (token: string, path: string): Promise<any> => {
  const res = await fetch(`${BASE}/${path}?lg=fr`, { headers: headers(token) });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
};

export type Leader = { groupId: number; rank: number; idjg: number };

const LEADERS_PER_GROUP = 10;

// The first players of the general ranking of the user's first and last groups.
// The game ignores the id in the ranking's URL: it ranks the group of the token.
// Selecting a group returns a token for it and leaves the token used as it was,
// but also changes the selection saved on the account, which is put back after.
// Your own team (`ownIdjg`) is skipped: the others are what you compare with.
export const fetchLeaders = async (
  token: string,
  ownIdjg?: number,
): Promise<Leader[]> => {
  const user = (await getJson(token, "user"))?.user;
  const groups: any[] = user?.groupes ?? [];
  const original = groups.find((g) => g.id === user.idg);
  // without it the selection could not be restored
  if (!original) throw new Error("user: no selected group");

  const leaders: Leader[] = [];
  try {
    for (const group of new Set([groups[0], groups[groups.length - 1]])) {
      const groupToken = await selectGroup(token, group);
      leaders.push(...(await fetchRanking(groupToken, group.id, ownIdjg)));
    }
  } finally {
    await restoreGroup(token, original);
  }
  return leaders;
};

type Group = { id: number; idjg: number; libelle: string };

// Returns the token of that group
const selectGroup = async (token: string, group: Group): Promise<string> => {
  const path = `usergroup/${group.id}/${group.idjg}`;
  const res = await fetch(`${BASE}/${path}?lg=fr`, {
    method: "POST",
    headers: headers(token),
    body: "{}",
  });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  const selected = (await res.json())?.user;
  if (selected?.idg !== group.id || !selected.token) {
    throw new Error(`${path}: not selected`);
  }
  return selected.token;
};

// The game can answer that a group is selected without saving it, so the saved
// selection is read back
const restoreGroup = async (token: string, group: Group) => {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise((resolve) => setTimeout(resolve, 1000));
    try {
      await selectGroup(token, group);
      if ((await getJson(token, "user"))?.user?.idg === group.id) return;
    } catch {
      // try again
    }
  }
  throw new Error(
    `could not select your group again: pick "${group.libelle}" on the site`,
  );
};

// With the token of that group
const fetchRanking = async (
  token: string,
  groupId: number,
  ownIdjg?: number,
): Promise<Leader[]> => {
  const ranking = await getJson(token, `classementgeneral/${groupId}`);
  const all: any[] = ranking?.joueurs ?? [];
  // the rank counts you, so the others keep the rank they have in the game
  const players = all
    .map((player, i) => ({ player, rank: i + 1 }))
    .filter(({ player }) => Number(player?.idjg) !== ownIdjg)
    .slice(0, LEADERS_PER_GROUP);
  if (!players.length) {
    throw new Error(`classementgeneral/${groupId}: no player`);
  }
  return players.map(({ player, rank }) => {
    const idjg = Number(player?.idjg);
    if (!idjg) throw new Error(`classementgeneral/${groupId}: no idjg`);
    return { groupId, rank, idjg };
  });
};

export const fetchPlayerStats = async (
  token: string,
  round: string,
  playerId: number,
): Promise<unknown> => {
  const res = await fetch(`${BASE}/statsjoueur?lg=en`, {
    method: "POST",
    headers: headers(token),
    body: JSON.stringify({
      credentials: { idj: round, idf: playerId, detail: true },
    }),
  });
  if (!res.ok) throw new Error(`statsjoueur ${playerId}: HTTP ${res.status}`);
  return res.json();
};
