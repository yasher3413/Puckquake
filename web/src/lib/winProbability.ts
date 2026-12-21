import type { Tremor } from "../api/types.gen";

export interface WpPoint {
  t: number;
  v: number;
}

const JUMP = 0.08;
const MATCH = 0.06;
const GAP_S = 120;

/** The home team's chance to win, from a goal's before or after odds. */
export function homeChance(w: Tremor["wp_before"]): number {
  return w.home_reg + w.home_ot + w.home_so;
}

/**
 * The home team's win probability through a game, ready to draw. When the
 * feed loses a goal for a few seconds, samples taken then price the wrong
 * score and the line saws up and down. Such a sample jumps away from the line
 * to the level of a neighboring score with no goal to explain it; it is left
 * out. Every goal that counted gets its own step.
 */
export function cleanWinProbability(samples: WpPoint[], tremors: Tremor[]): WpPoint[] {
  const goals = tremors
    .filter((t) => !t.overturned)
    .sort((a, b) => a.t_game_s - b.t_game_s)
    .map((t) => ({
      t: t.t_game_s,
      before: homeChance(t.wp_before),
      after: homeChance(t.wp_after),
    }));
  if (!goals.length || !samples.length) return samples;
  const sorted = [...samples].sort((a, b) => a.t - b.t);
  const out: WpPoint[] = [];
  let next = 0;
  let level = sorted[0]!.v;
  const push = (p: WpPoint) => {
    out.push(p);
    level = p.v;
  };
  const score = (g: (typeof goals)[number]) => {
    // After a gap in the samples, hold the last level until the goal: a slope
    // across the gap would show a swing nobody saw.
    const gap = g.t - (out.at(-1)?.t ?? g.t);
    push({ t: g.t, v: gap > GAP_S && Math.abs(g.before - level) > JUMP ? level : g.before });
    push({ t: g.t, v: g.after });
  };
  const end = sorted.at(-1)!.t;
  for (const s of sorted) {
    while (next < goals.length && goals[next]!.t <= s.t) score(goals[next++]!);
    // The goal's own step already covers this second, except at the horn.
    if (goals.some((g) => g.t === s.t) && s.t !== end) continue;
    if (Math.abs(s.v - level) > JUMP && s.t !== end) {
      const near = goals.slice(Math.max(0, next - 2), next + 1).flatMap((g) => [g.before, g.after]);
      if (near.some((v) => Math.abs(v - s.v) < MATCH)) continue;
    }
    push(s);
  }
  while (next < goals.length) score(goals[next++]!);
  return out;
}
