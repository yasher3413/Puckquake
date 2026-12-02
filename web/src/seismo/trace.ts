/** League energy over a night: the tremors' total shift, smoothed in time. */

export interface Spike {
  id: number;
  at: number; // epoch ms
  magnitude: number;
  shift: number;
}

export const KERNEL_MS = 4 * 60 * 1000;

/**
 * Energy sampled at `n` points between `from` and `to`: each tremor adds a
 * Gaussian bump of width KERNEL_MS scaled by its total shift. Only the past
 * is drawn (nothing after `now`).
 */
export function energyTrace(
  spikes: Spike[],
  from: number,
  to: number,
  now: number,
  n: number,
): { t: number; e: number }[] {
  const out: { t: number; e: number }[] = [];
  const step = (to - from) / Math.max(1, n - 1);
  for (let i = 0; i < n; i++) {
    const t = from + i * step;
    if (t > now) break;
    let e = 0;
    for (const s of spikes) {
      if (s.at > t) continue;
      const d = (t - s.at) / KERNEL_MS;
      if (d < 4) e += s.shift * Math.exp(-0.5 * d * d);
    }
    out.push({ t, e });
  }
  return out;
}

/** Time window for a night: from 15 minutes before first puck drop to the later of now or the last expected end. */
export function nightWindow(starts: number[], now: number): { from: number; to: number } {
  if (!starts.length) return { from: now - 3 * 3600_000, to: now + 15 * 60_000 };
  const first = Math.min(...starts);
  const last = Math.max(...starts) + 2.75 * 3600_000;
  return { from: first - 15 * 60_000, to: Math.max(last, now + 5 * 60_000) };
}

/** Keep nearby goals in one reachable marker instead of overlapping hit
 * areas. A marker sits on its first goal, so it moves with the plot when the
 * view pans rather than snapping between fixed slots. */
export function groupSpikes(
  spikes: Spike[],
  position: (at: number) => number,
  width: number,
): { x: number; spikes: Spike[] }[] {
  const groups: { x: number; spikes: Spike[] }[] = [];
  if (width < 24) return groups;
  for (const spike of [...spikes].sort((a, b) => a.at - b.at)) {
    const x = Math.max(12, Math.min(width - 12, position(spike.at)));
    const previous = groups.at(-1);
    if (previous && x - previous.x < 28) previous.spikes.push(spike);
    else groups.push({ x, spikes: [spike] });
  }
  return groups;
}

/**
 * A zoomed view of the timeline: `z` is the zoom factor (1 shows the whole
 * window) and `off` is where the view starts, as a fraction of the window.
 */
export interface View {
  z: number;
  off: number;
}

export const WHOLE: View = { z: 1, off: 0 };

/** The deepest zoom for a window: about 20 minutes across, at most 24x. */
export function maxZoom(spanMs: number): number {
  return Math.min(24, Math.max(1, spanMs / (20 * 60_000)));
}

export function clampView(v: View, maxZ: number): View {
  const z = Math.min(maxZ, Math.max(1, v.z));
  return { z, off: Math.min(1 - 1 / z, Math.max(0, v.off)) };
}

/** Zoom by `factor`, keeping the point at `anchor` (0 to 1 across the view) still. */
export function zoomView(v: View, factor: number, anchor: number, maxZ: number): View {
  const at = v.off + anchor / v.z;
  const z = Math.min(maxZ, Math.max(1, v.z * factor));
  return clampView({ z, off: at - anchor / z }, maxZ);
}

/** Move the view by `dx` pixels of a plot `width` pixels wide (positive moves later). */
export function panView(v: View, dx: number, width: number, maxZ: number): View {
  return clampView({ z: v.z, off: v.off + dx / Math.max(1, width) / v.z }, maxZ);
}

/** How far across the view `now` may get before the view moves on. */
export const FOLLOW_EDGE = 0.95;

/** Keep `now` (a fraction of the window) in view: once it nears the right
 * edge, the view moves so it sits three quarters across. */
export function followNow(v: View, now: number, maxZ: number): View {
  if (v.z <= 1) return v;
  const right = v.off + FOLLOW_EDGE / v.z;
  if (now >= v.off && now <= right) return v;
  return clampView({ z: v.z, off: now - 0.75 / v.z }, maxZ);
}

/** Gridline spacing in ms: the finest of 5, 10, 15, 30, and 60 minutes, then
 * whole hours, that leaves at least `minPx` between lines. */
export function tickStep(pxPerMs: number, minPx = 64): number {
  for (const m of [5, 10, 15, 30, 60, 120, 180]) {
    if (m * 60_000 * pxPerMs >= minPx) return m * 60_000;
  }
  return 360 * 60_000;
}
