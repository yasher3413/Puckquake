import type { StandingsRow } from "../api/types.gen";
import { oddsText, playoffFate } from "./odds";

const row = (team: string, division: string, points: number, gp: number) =>
  ({ team, division, conference: "Eastern", points, gp }) as StandingsRow;

/** Sixteen teams in two divisions; `points` lists each division from the top. */
const conference = (a: number[], b: number[], gp: number) => [
  ...a.map((p, i) => row(`A${i + 1}`, "Atlantic", p, gp)),
  ...b.map((p, i) => row(`M${i + 1}`, "Metropolitan", p, gp)),
];

describe("oddsText", () => {
  it("never calls an open race over", () => {
    expect(oddsText(1)).toBe(">99.9%");
    expect(oddsText(0)).toBe("<0.1%");
    expect(oddsText(0, { digits: 0 })).toBe("<0.1%");
  });
  it("says 100% and 0% once the standings settle it", () => {
    expect(oddsText(1, { settled: true })).toBe("100.0%");
    expect(oddsText(0, { settled: true })).toBe("0.0%");
  });
  it("leaves ordinary odds alone", () => {
    expect(oddsText(0.4567)).toBe("45.7%");
    expect(oddsText(null)).toBe("");
  });
});

describe("playoffFate", () => {
  it("keeps everyone alive in December", () => {
    const rows = conference([57, 54, 41, 39, 36, 36, 33, 33], [51, 47, 44, 43, 41, 39, 31, 10], 37);
    for (const r of rows) expect(playoffFate(r, rows)).toBeNull();
  });
  it("settles the clear cases after the final game", () => {
    const rows = conference(
      [120, 110, 105, 100, 98, 80, 70, 60],
      [118, 108, 104, 96, 90, 82, 72, 50],
      84,
    );
    expect(playoffFate(rows[0]!, rows)).toBe("in");
    expect(playoffFate(rows.at(-1)!, rows)).toBe("out");
  });
  it("leaves a tie at the line open", () => {
    const rows = conference(
      [120, 110, 105, 100, 95, 80, 70, 60],
      [118, 108, 104, 95, 90, 82, 72, 50],
      84,
    );
    expect(playoffFate(rows[4]!, rows)).toBeNull();
  });
});
