import type { StandingsRow } from "../api/types.gen";
import { pct } from "./format";
import { GAMES_PER_TEAM } from "./season";

/**
 * Whether points alone already settle a team's playoff place. The same rule as
 * the server's (services/aftershock/tremors/clinch.py): every tie counts
 * against the team, so a race that hangs on a tiebreaker stays open.
 */
export function playoffFate(
  row: StandingsRow,
  all: StandingsRow[],
  games = GAMES_PER_TEAM,
): "in" | "out" | null {
  const best = (r: StandingsRow) => r.points + 2 * Math.max(0, games - r.gp);
  const rivals = all.filter((r) => r.conference === row.conference && r.team !== row.team);
  if (rivals.length < 8) return null;
  if (rivals.filter((r) => best(r) >= row.points).length <= 4) return "in";
  const above = rivals.filter((r) => r.points > best(row));
  if (above.length >= 8 && above.filter((r) => r.division === row.division).length >= 3)
    return "out";
  return null;
}

/**
 * Season odds for display. Every simulated season agreeing is not the same as
 * the race being over, so a clean 0% or 100% is kept for teams whose fate the
 * standings have settled.
 */
export function oddsText(
  p: number | null | undefined,
  { settled = false, digits = 1 }: { settled?: boolean; digits?: number } = {},
): string {
  if (p == null || Number.isNaN(p)) return "";
  if (!settled) {
    if (p <= 0) return "<0.1%";
    if (p >= 1) return ">99.9%";
  }
  return pct(p, digits);
}
