import type { Tremor } from "../api/types.gen";

/**
 * A night's goals without feed noise. The NHL feed sometimes drops a goal for
 * a moment and posts it again, which leaves an overturned copy beside the goal
 * that counted. A real overturned goal has no such twin and stays.
 */
export function withoutRepeats(tremors: Tremor[]): Tremor[] {
  return tremors.filter(
    (t) =>
      !t.overturned ||
      !tremors.some(
        (o) =>
          !o.overturned &&
          o.game_id === t.game_id &&
          o.team === t.team &&
          o.period === t.period &&
          Math.abs(o.t_period_s - t.t_period_s) <= 5,
      ),
  );
}

export interface Linescore {
  periods: { label: string; away: number; home: number }[];
  away: number;
  home: number;
}

/**
 * Goals by period, as on a scoreboard. Null when the goals on record do not
 * add up to the score, rather than showing a wrong line.
 */
export function linescore(
  tremors: Tremor[],
  game: {
    home: string;
    away: string;
    home_score?: number | null;
    away_score?: number | null;
    period?: number | null;
  },
): Linescore | null {
  if (game.home_score == null || game.away_score == null) return null;
  const goals = tremors.filter((t) => !t.overturned);
  const played = Math.max(3, game.period ?? 3, ...goals.map((g) => g.period));
  const periods = Array.from({ length: played }, (_, i) => {
    const of = goals.filter((g) => g.period === i + 1);
    const shootout = of.some((g) => g.shootout || g.period_type === "SO");
    const label = i < 3 ? String(i + 1) : shootout ? "SO" : i === 3 ? "OT" : `${i - 2}OT`;
    return {
      label,
      away: of.filter((g) => g.team === game.away).length,
      home: of.filter((g) => g.team === game.home).length,
    };
  });
  // The regular season's fifth period is the shootout.
  const sum = (k: "away" | "home") => periods.reduce((n, p) => n + p[k], 0);
  if (sum("away") !== game.away_score || sum("home") !== game.home_score) return null;
  return { periods, away: game.away_score, home: game.home_score };
}
