// Adds the lineups, with shirt numbers, of played rounds to data/lineups.js.
// Rounds already stored are not fetched again.
import fs from "fs/promises";
import * as prettier from "prettier";
import { fetchLineups } from "../../../app/lib/allrugby";
import rounds from "../data/rounds.js";
import stored from "../data/lineups.js";

const SEASON = "2026-2027";
const file = `./data/lineups.js`;

const main = async () => {
  const lineups: Record<string, any> = { ...stored };
  for (const { journee } of rounds as any[]) {
    const played = journee.matchs.every(
      (m: any) => m.statut !== "lib_match_a_venir",
    );
    if (!played || lineups[journee.numero]) continue;
    const { teamsheets, missing } = await fetchLineups(SEASON, journee.matchs);
    if (missing.length) {
      console.warn(`Round ${journee.numero}: no lineup for ${missing}`);
      // left out, so a later run tries again
      continue;
    }
    lineups[journee.numero] = teamsheets;
    console.log(`Round ${journee.numero} OK`);
    await write(lineups);
  }
};

const write = async (lineups: Record<string, any>) => {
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
