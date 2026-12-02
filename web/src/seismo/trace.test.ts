import {
  clampView,
  energyTrace,
  followNow,
  groupSpikes,
  KERNEL_MS,
  maxZoom,
  nightWindow,
  panView,
  tickStep,
  WHOLE,
  zoomView,
} from "./trace";

it("draws nothing after now and peaks at a tremor", () => {
  const spikes = [{ id: 1, at: 1000_000, magnitude: 4, shift: 0.05 }];
  const tr = energyTrace(spikes, 0, 3000_000, 2000_000, 301);
  expect(tr.at(-1)!.t).toBeLessThanOrEqual(2000_000);
  const peak = tr.reduce((a, b) => (b.e > a.e ? b : a));
  expect(Math.abs(peak.t - 1000_000)).toBeLessThanOrEqual(10_000);
  const later = tr.find((p) => p.t >= 1000_000 + 2 * KERNEL_MS)!;
  expect(later.e).toBeLessThan(peak.e * 0.2);
  expect(tr[0]!.e).toBe(0);
});

it("covers the night from before the first puck drop", () => {
  const w = nightWindow([10_000_000, 12_000_000], 11_000_000);
  expect(w.from).toBe(10_000_000 - 15 * 60_000);
  expect(w.to).toBeGreaterThan(12_000_000 + 2 * 3600_000);
});

it("groups crowded goals into distinct markers without losing a goal", () => {
  const spikes = [0, 10, 70, 100].map((at, i) => ({ id: i + 1, at, magnitude: i, shift: 0.01 }));
  const groups = groupSpikes(spikes, (at) => at, 120);
  expect(groups.map((g) => g.spikes.map((s) => s.id))).toEqual([[1, 2], [3], [4]]);
  expect(groups.map((g) => g.x)).toEqual([12, 70, 100]);
  // Panning moves every marker by the same amount.
  const panned = groupSpikes(spikes, (at) => at + 7, 120);
  expect(panned.map((g) => g.x)).toEqual([12, 77, 107]);
});

it("keeps edge markers inside the chart and merges a narrow final bin", () => {
  const spikes = [0, 39, 40].map((at, i) => ({ id: i + 1, at, magnitude: 2, shift: 0.01 }));
  const groups = groupSpikes(spikes, (at) => at, 40);
  expect(groups).toHaveLength(1);
  expect(groups[0]!.spikes.map((s) => s.id)).toEqual([1, 2, 3]);
  expect(groups[0]!.x).toBe(12);
});

describe("timeline zoom", () => {
  const MAX = 12;

  it("keeps the anchor still while zooming and stays inside the window", () => {
    const v = zoomView(WHOLE, 4, 0.25, MAX);
    expect(v.z).toBe(4);
    // The point a quarter across the whole window is still a quarter across.
    expect(v.off + 0.25 / v.z).toBeCloseTo(0.25);
    const edge = zoomView(WHOLE, 4, 1, MAX);
    expect(edge.off).toBeCloseTo(0.75);
    expect(zoomView(edge, 1 / 10, 0.5, MAX)).toEqual(WHOLE);
    expect(zoomView(WHOLE, 100, 0.5, MAX).z).toBe(MAX);
  });

  it("pans by pixels and stops at the ends", () => {
    const v = { z: 2, off: 0.25 };
    expect(panView(v, 100, 1000, MAX).off).toBeCloseTo(0.3);
    expect(panView(v, -5000, 1000, MAX).off).toBe(0);
    expect(panView(v, 5000, 1000, MAX).off).toBe(0.5);
    expect(panView(WHOLE, 300, 1000, MAX)).toEqual(WHOLE);
  });

  it("follows now only when it leaves the view", () => {
    const v = { z: 4, off: 0.5 };
    expect(followNow(v, 0.6, MAX)).toBe(v);
    expect(followNow(v, 0.74, MAX).off).toBeCloseTo(0.74 - 0.75 / 4);
    expect(followNow(v, 1, MAX).off).toBe(0.75);
    expect(followNow(WHOLE, 0.99, MAX)).toBe(WHOLE);
  });

  it("caps zoom near 20 minutes across and picks readable gridlines", () => {
    expect(maxZoom(5 * 3600_000)).toBe(15);
    expect(maxZoom(10 * 60_000)).toBe(1);
    expect(clampView({ z: 50, off: 2 }, 6)).toEqual({ z: 6, off: 1 - 1 / 6 });
    // 1000 px across 3 hours: 15 minutes is 83 px, 10 is 56.
    expect(tickStep(1000 / (3 * 3600_000))).toBe(15 * 60_000);
    expect(tickStep(1000 / (20 * 60_000))).toBe(5 * 60_000);
  });
});
