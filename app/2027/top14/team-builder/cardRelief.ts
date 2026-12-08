// Forgives a player's first card of the season when averaging their points. With
// a red or orange card, the first such match is not counted. Otherwise the first
// yellow card's deduction is taken back. Only matches before `beforeRound` are
// read, so a replay of a past round knows nothing of later cards.

const SENDING_OFF = ['lib_carton_rouge', 'lib_carton_orange'];
const YELLOW = 'lib_carton_jaune';

type Stat = { libelle?: string; total?: number };
type Appearance = {
  numero: number;
  titulaire?: unknown;
  remplacant?: unknown;
  stats: Stat[];
};

export const relieveFirstCard = <T extends { stats: { detail: any[] } }>(
  player: T,
  beforeRound: number,
): T => {
  const detail: Appearance[] = player.stats.detail;
  const earlier = detail
    .filter((r) => r.numero < beforeRound && (r.titulaire || r.remplacant))
    .sort((a, b) => a.numero - b.numero);
  const withDetail = (next: Appearance[]): T => ({
    ...player,
    stats: { ...player.stats, detail: next },
  });

  const sentOff = earlier.find((r) => hasCard(r, SENDING_OFF));
  if (sentOff) return withDetail(detail.filter((r) => r !== sentOff));

  const booked = earlier.find((r) => hasCard(r, [YELLOW]));
  if (!booked) return player;
  return withDetail(
    detail.map((r) => (r === booked ? withoutOneYellow(r) : r)),
  );
};

// --- helpers ---

const hasCard = (r: Appearance, cards: string[]) =>
  r.stats.some((s) => cards.includes(s.libelle ?? '') && Number(s.total) > 0);

const withoutOneYellow = (r: Appearance): Appearance => ({
  ...r,
  stats: r.stats.map((s) =>
    s.libelle === YELLOW ? { ...s, total: Number(s.total) - 1 } : s,
  ),
});
