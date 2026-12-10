export const POSITION_LABELS: Record<string, string> = {
  lib_arriere: "Fullback",
  lib_34aile: "Wing",
  lib_34centre: "Centre",
  lib_ouverture: "Fly-half",
  lib_12melee: "Scrum-half",
  lib_3emeligne: "Back row",
  lib_2emeligne: "Lock",
  lib_pilier: "Prop",
  lib_talonneur: "Hooker",
};

// maxTries counts no more tries than that in a match (more is mostly luck)
export const getRoundPlayerOnlyPoints = (p, { maxTries = Infinity } = {}) => {
  const isForward = [
    "lib_3emeligne",
    "lib_2emeligne",
    "lib_pilier",
    "lib_talonneur",
  ].includes(p.position);
  const getPointsMultiplier = getStatPointsMultiplier({ isForward });
  return (r) => {
    return r.stats.reduce((totalPoints, stat) => {
      const multiplier = getPointsMultiplier(stat);
      const total = stat?.total || 0;
      const counted = stat.libelle === "lib_essai" ? Math.min(total, maxTries) : total;
      return totalPoints + multiplier * counted;
    }, 0);
  };
};

export const getStatPointsMultiplier =
  ({ isForward }) =>
  (stat) => {
    switch (stat.libelle) {
      case "lib_essai":
        return isForward ? 15 : 10;
      case "lib_transformation":
        return 2;
      case "lib_penalite":
      case "lib_drop":
        return 3;
      case "lib_coupdepied_manque":
        return -2;
      case "lib_penaliteconcedee":
        return isForward ? -3 : -5;
      case "lib_carton_jaune":
        return -10;
      case "lib_carton_orange":
        return -13;
      case "lib_carton_rouge":
        return -15;
      case "lib_placages":
        return 1;
      case "lib_placagesmanques":
        return -2;
      case "lib_franchissement":
        return isForward ? 8 : 4;
      case "lib_defenseursbattus":
        return isForward ? 4 : 2;
      case "lib_coursesballon":
        return 1;
      case "lib_enavant":
        return -1;
      case "lib_ballongratte":
        return isForward ? 3 : 5;
      case "lib_critere_interception_reussie":
        return isForward ? 5 : 3;
      case "lib_critere_offloads":
        return 2;
    }
    return 0;
  };

// Match a teamsheet name (last name, or "X. Lastname") against a player object.
// p.nom is e.g. "J. Willis", p.nomcomplet is "Jack Willis".
export const matchesName = (
  p: { nom: string; nomcomplet: string },
  name: string,
) => {
  const normalize = (s: string) =>
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/'/g, "")
      .replace(/-/g, " ");
  const nameTeamsheet = normalize(name);
  const nameWithInitial = normalize(p.nom);
  const nameFull = normalize(p.nomcomplet);
  // "R. Ntamack" style: match initial + last name against p.nom
  if (nameTeamsheet.includes(".")) {
    if (nameWithInitial === nameTeamsheet) return true;
    // Multi-letter disambiguating initial like "Pa. Boudehent" — player's
    // nom keeps a single initial "P.", so fall back to matching the prefix
    // against the first name from nomcomplet.
    // Works for both multi-letter initials ("Pa. Boudehent") and composite
    // initials where the dash has been normalized to a space ("J.-L. Joseph"
    // → "j. l. joseph"). We take the first dotted segment's letters as the
    // prefix to match against the player's first name from nomcomplet.
    const lastDotIdx = nameTeamsheet.lastIndexOf(".");
    if (nameTeamsheet[lastDotIdx + 1] !== " ") return false;
    const firstDotIdx = nameTeamsheet.indexOf(".");
    const initials = nameTeamsheet.slice(0, firstDotIdx);
    const rest = nameTeamsheet.slice(lastDotIdx + 2);
    const spaceIdx = nameFull.indexOf(" ");
    if (spaceIdx < 0) return false;
    const firstName = nameFull.slice(0, spaceIdx);
    const lastName = nameFull.slice(spaceIdx + 1);
    return firstName.startsWith(initials) && lastName === rest;
  }
  // plain last name: check nomcomplet ends with it, or it appears as a word within it
  const matchesLastName = (n: string) =>
    nameFull.endsWith(" " + n) ||
    nameFull === n ||
    nameFull.includes(" " + n + " ");
  if (matchesLastName(nameTeamsheet)) return true;
  // if teamsheet name was hyphenated, also try just the first segment
  // (e.g. "Tanga-Mangene" matching a player registered as "Tanga")
  if (!name.includes("-")) return false;
  const firstSegment = nameTeamsheet.split(" ")[0];
  return matchesLastName(firstSegment);
};

// For sources giving whole names, in either order ("Dupont Antoine")
export const matchesFullName = (
  p: { nom: string; nomcomplet: string },
  name: string,
) => {
  const words = (s: string) =>
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/'/g, "")
      .split(/[\s-]+/)
      .sort()
      .join(" ");
  return words(p.nomcomplet) === words(name) || matchesName(p, name);
};

export const getTeamPoints =({ isMatchHome, result }) => {
  const resultPoints = isMatchHome
    ? getHomeResult(result)
    : getAwayResult(result);
  const scorePoints = result / 2;
  return resultPoints + scorePoints;
};

const getHomeResult = (result) => (result > 0 ? 6 : result < 0 ? -2 : 2);
const getAwayResult = (result) => (result > 0 ? 8 : result < 0 ? 0 : 4);
