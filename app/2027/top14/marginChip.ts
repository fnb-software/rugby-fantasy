// How the squad list flags a player's predicted margin, from their club's side
export type MarginTone = "check" | "ok" | "danger" | "plain" | "unset";

export const getMarginTone = (margin: number | undefined): MarginTone => {
  if (margin === undefined) return "unset";
  if (margin >= 15) return "check";
  if (margin >= 10) return "ok";
  return margin < 0 ? "danger" : "plain";
};
