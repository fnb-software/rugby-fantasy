// Margins held within a cap, as the backtest's "Margins capped at ±5" column
// and the captain list's "Capped" do
import type { Margins } from "../admin/backtest/backtest";
import { projectRoles } from "./projectRoles";
import { getStarterScore } from "./starterScore";
import { getVenueModifier, type VenueModel } from "./venueModifier";

export const MARGIN_CAP = 5;

// A starter's score with their margin held within the cap, for the team points
// and for the home and margin modifier
export const getCappedStarterPoints = ({
  fixture,
  venue,
  score,
}: {
  // with the margin as predicted
  fixture: Parameters<typeof projectRoles>[0];
  // left out with the modifier off
  venue?: { model: VenueModel; playerId: number; isHome: boolean };
  // what else goes into the score: nothing here depends on the margin
  score: Omit<Parameters<typeof getStarterScore>[0], "projection" | "venue">;
}): number => {
  const margin = clipMargin(fixture.margin, MARGIN_CAP);
  return getStarterScore({
    ...score,
    projection: projectRoles({ ...fixture, margin }).projection,
    venue: venue ? getVenueModifier({ ...venue, margin }) : 0,
  }).points;
};

// Margins held within [-cap, cap]: the size of a big favourite's margin is the
// least reliable part of it, and the squads built on it fell together on an upset
export const clipMargins = (margins: Margins, cap: number): Margins =>
  Object.fromEntries(
    Object.entries(margins).map(([club, margin]) => [
      club,
      clipMargin(margin, cap),
    ]),
  );

// --- helpers ---

const clipMargin = (margin: number, cap: number) =>
  Math.max(-cap, Math.min(cap, margin));
