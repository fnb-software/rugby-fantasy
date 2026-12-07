// Penalties and cards per 80 minutes, from the matches before `round`. The
// game's season totals are not used: they cannot be cut to a round.
export const getDisciplineRates = (detail: any[], round: number) => {
  const before = detail.filter((r) => r.numero < round);
  const minutes = before.reduce((sum, r) => sum + (r.minutes ?? 0), 0);
  const per80 = (libelle: string) => {
    if (!minutes) return 0;
    const total = before.reduce(
      (sum, r) =>
        sum + (r.stats?.find((s: any) => s.libelle === libelle)?.total || 0),
      0,
    );
    return Math.round((total / minutes) * 80 * 10) / 10;
  };
  return {
    avgPenalties: per80('lib_penaliteconcedee'),
    avgYellowCards: per80('lib_carton_jaune'),
    avgOrangeCards: per80('lib_carton_orange'),
    avgRedCards: per80('lib_carton_rouge'),
  };
};
