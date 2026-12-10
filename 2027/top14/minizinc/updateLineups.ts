// Adds the lineups, with shirt numbers, of played rounds to data/lineups.js.
// Rounds already stored are not fetched again.
// `npm run update:lineups -- 2026` does the 2025/26 season instead, into
// 2026/top14/data/lineups.js.
import { existsSync } from "fs";
import fs from "fs/promises";
import path from "path";
import { pathToFileURL } from "url";
import * as prettier from "prettier";
import { CALENDAR_URL, fetchLineups } from "../../../app/lib/allrugby";

// the later rounds of a season are play-offs
const REGULAR_ROUNDS = 26;
// by the year the season ends; paths from 2027/top14, where npm runs this
const SEASONS: Record<string, { season: string; calendar: string; data: string }> =
  {
    "2027": { season: "2026-2027", calendar: CALENDAR_URL, data: "./data" },
    "2026": {
      season: "2025-2026",
      calendar: CALENDAR_URL.replace("/top-14/", "/top-14-2026/"),
      data: "../../2026/top14/data",
    },
  };

const year = process.argv[2] ?? "2027";

const main = async () => {
  const config = SEASONS[year];
  if (!config) throw new Error(`Unknown season ${year}`);
  const file = `${config.data}/lineups.js`;
  const rounds = await load(`${config.data}/rounds.js`);
  const lineups: Record<string, any> = { ...((await load(file)) ?? {}) };
  for (const { journee } of rounds as any[]) {
    if (Number(journee.numero) > REGULAR_ROUNDS) continue;
    const played = journee.matchs.every(
      (m: any) => m.statut !== "lib_match_a_venir",
    );
    if (!played || lineups[journee.numero]) continue;
    const { teamsheets, missing } = await fetchLineups(
      config.season,
      journee.matchs,
      config.calendar,
    );
    if (missing.length) {
      console.warn(`Round ${journee.numero}: no lineup for ${missing}`);
      // left out, so a later run tries again
      continue;
    }
    lineups[journee.numero] = teamsheets;
    console.log(`Round ${journee.numero} OK`);
    await write(file, lineups);
  }
};

// a data file's default export, null before it exists
const load = async (file: string): Promise<any> => {
  const url = pathToFileURL(path.resolve(file));
  if (!existsSync(url)) return null;
  const module = await import(url.href);
  return module.default?.default ?? module.default;
};

const write = async (file: string, lineups: Record<string, any>) => {
  const code = await prettier.format(
    `export default ${JSON.stringify(lineups)};`,
    { parser: "babel", singleQuote: true },
  );
  await fs.writeFile(file, code);
};

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
