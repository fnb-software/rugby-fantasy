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
