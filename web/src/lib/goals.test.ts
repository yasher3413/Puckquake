import type { Tremor } from "../api/types.gen";
import { linescore, withoutRepeats } from "./goals";
import { cleanWinProbability } from "./winProbability";

const wp = (home: number) => ({
  home_reg: home,
  home_ot: 0,
  home_so: 0,
  away_reg: 1 - home,
  away_ot: 0,
  away_so: 0,
});
const goal = (o: Partial<Tremor>) =>
  ({
    game_id: 1,
    team: "COL",
    period: 1,
    period_type: "REG",
    t_period_s: 100,
    t_game_s: 100,
    overturned: false,
    shootout: false,
    wp_before: wp(0.5),
    wp_after: wp(0.7),
    ...o,
  }) as Tremor;

describe("withoutRepeats", () => {
  it("drops an overturned copy of a goal that counted", () => {
    const good = goal({ id: 1 });
    expect(withoutRepeats([good, goal({ id: 2, overturned: true })])).toEqual([good]);
  });
  it("keeps a goal that really was overturned", () => {
    const off = goal({ id: 3, overturned: true, t_period_s: 400 });
    expect(withoutRepeats([goal({ id: 1 }), off])).toContain(off);
  });
});

describe("linescore", () => {
  const goals = [
    goal({ id: 1 }),
    goal({ id: 2, team: "SEA", period: 2 }),
    goal({ id: 3, period: 4, period_type: "OT" }),
  ];
  const game = { home: "COL", away: "SEA", home_score: 2, away_score: 1, period: 4 };
  it("counts goals by period", () => {
    const line = linescore(goals, game)!;
    expect(line.periods.map((p) => p.label)).toEqual(["1", "2", "3", "OT"]);
    expect(line.periods.map((p) => p.home)).toEqual([1, 0, 0, 1]);
  });
  it("labels the regular season's fifth period as the shootout", () => {
    const so = [goal({ id: 1, period: 5, period_type: "SO", shootout: true })];
    const line = linescore(so, { ...game, home_score: 1, away_score: 0, period: 5 })!;
    expect(line.periods.at(-1)!.label).toBe("SO");
  });
  it("shows nothing when a goal is missing", () => {
    expect(linescore(goals.slice(1), game)).toBeNull();
  });
});

describe("cleanWinProbability", () => {
  const first = goal({ t_game_s: 100, wp_before: wp(0.5), wp_after: wp(0.7) });
  it("removes samples priced at the wrong score", () => {
    const out = cleanWinProbability(
      [
        { t: 0, v: 0.5 },
        { t: 110, v: 0.7 },
        { t: 120, v: 0.5 },
        { t: 130, v: 0.71 },
        { t: 200, v: 0.72 },
      ],
      [first],
    );
    expect(out.filter((p) => p.t > 100).map((p) => p.v)).toEqual([0.7, 0.71, 0.72]);
  });
  it("holds level through a gap instead of sloping across it", () => {
    const late = goal({ t_game_s: 900, wp_before: wp(0.7), wp_after: wp(0.71) });
    const out = cleanWinProbability(
      [
        { t: 0, v: 0.5 },
        { t: 950, v: 0.71 },
      ],
      [late],
    );
    expect(out).toContainEqual({ t: 900, v: 0.5 });
  });
  it("steps at the goal and keeps moves a goal does not explain", () => {
    const out = cleanWinProbability(
      [
        { t: 0, v: 0.5 },
        { t: 150, v: 0.85 },
        { t: 200, v: 1 },
      ],
      [first],
    );
    expect(out).toContainEqual({ t: 100, v: 0.5 });
    expect(out).toContainEqual({ t: 100, v: 0.7 });
    expect(out).toContainEqual({ t: 150, v: 0.85 });
    expect(out.at(-1)).toEqual({ t: 200, v: 1 });
  });
});
