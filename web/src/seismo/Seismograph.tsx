import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { magnitude } from "../lib/format";
import { useClock } from "../live/clock";
import { useLive } from "../live/store";
import { SPEEDS } from "../live/timeline";
import {
  clampView,
  energyTrace,
  FOLLOW_EDGE,
  followNow,
  groupSpikes,
  maxZoom,
  panView,
  tickStep,
  WHOLE,
  zoomView,
  type Spike,
  type View,
} from "./trace";

const LIVE_SPAN_MS = 3 * 3600_000;
const HEIGHT = 104;
const PAD_TOP = 16;
const PAD_BOTTOM = 38;

function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(800);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function timeLabel(ms: number): string {
  return new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export function Seismograph() {
  const navigate = useNavigate();
  const tremors = useLive((s) => s.tremors);
  const tremorById = useMemo(() => new Map(tremors.map((t) => [t.id, t])), [tremors]);
  const mode = useClock((s) => s.mode);
  const replayStart = useClock((s) => s.replayStart);
  const replayDuration = useClock((s) => s.replayDuration);
  const replayT = useClock((s) => s.replayT);
  const playing = useClock((s) => s.playing);
  const speed = useClock((s) => s.speed);
  const player = useClock((s) => s.player);
  const wallNow = useNow(mode === "live");
  const [boxRef, width] = useWidth<HTMLDivElement>();

  const replay = mode === "replay";
  const now = replay ? replayStart + replayT : wallNow;
  const full = replay
    ? { from: replayStart, to: replayStart + replayDuration }
    : { from: now - LIVE_SPAN_MS, to: now + 2 * 60_000 };

  // Zoom: the view is a slice of the full window. While "now" is in view the
  // view follows it, so a zoomed live night or playing replay never runs off
  // the edge; panning away from now stops that until it is back in view.
  const span = full.to - full.from;
  const maxZ = maxZoom(span);
  // A new night or a switch between live and replay starts unzoomed.
  const night = `${mode}:${replayStart}`;
  const [saved, setSaved] = useState({ view: WHOLE, follow: true, night });
  const stored = saved.night === night ? saved : { view: WHOLE, follow: true, night };
  const setStored = (s: { view: View; follow: boolean }) => setSaved({ ...s, night });
  const nowFrac = (now - full.from) / span;
  let view = clampView(stored.view, maxZ);
  if (stored.follow) view = followNow(view, nowFrac, maxZ);
  const win = {
    from: full.from + view.off * span,
    to: full.from + (view.off + 1 / view.z) * span,
  };
  // Follow again only once now is back inside the part of the view
  // followNow leaves alone, so panning up to now never snaps the view.
  const setView = (v: View) =>
    setStored({ view: v, follow: nowFrac >= v.off && nowFrac <= v.off + FOLLOW_EDGE / v.z });

  const spikes: Spike[] = useMemo(
    () =>
      tremors
        .filter((t) => !t.overturned)
        .map((t) => ({
          id: t.id,
          at: Date.parse(t.created_at),
          magnitude: t.magnitude,
          shift: t.total_shift,
        }))
        .filter((s) => s.at <= now),
    [tremors, now],
  );

  const plotW = Math.max(100, width);
  const x = (t: number) => ((t - win.from) / (win.to - win.from)) * plotW;
  const trace = energyTrace(spikes, win.from, win.to, now, Math.round(plotW / 3));
  const maxE = Math.max(0.02, ...trace.map((p) => p.e));
  const inner = HEIGHT - PAD_TOP - PAD_BOTTOM;
  const y = (e: number) => PAD_TOP + inner * (1 - e / maxE) * 0.9 + inner * 0.1;
  const baseY = PAD_TOP + inner;
  const path = trace
    .map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.e).toFixed(1)}`)
    .join("");

  const ticks: number[] = [];
  const pxPerMs = plotW / (win.to - win.from);
  // Whole window: a line every hour. Zoomed in: lines as fine as 5 minutes,
  // never closer than a label's width.
  const step = view.z > 1 ? tickStep(pxPerMs) : 3600_000;
  for (let t = Math.ceil(win.from / step) * step; t < win.to; t += step) ticks.push(t);
  // Label only as many lines as fit; every line keeps its gridline. A label
  // runs right from its line, or ends at the right edge when there is no room,
  // and is dropped if that would run into the label before it.
  const labelEvery = Math.max(1, Math.ceil(64 / Math.max(1, step * pxPerMs)));
  const LABEL_W = 60;
  const labels = new Map<number, { x: number; anchor: "start" | "end" }>();
  let prevEnd = -Infinity;
  ticks.forEach((t, i) => {
    if (i % labelEvery) return;
    const start = x(t) + 4;
    const fits = start + LABEL_W <= plotW - 4;
    // Pinning a label to the right edge reads well on the still, whole
    // night, but while panning it would stick and then jump.
    if (!fits && view.z > 1) return;
    const left = fits ? start : plotW - 4 - LABEL_W;
    if (left < prevEnd + 8) return;
    labels.set(t, fits ? { x: start, anchor: "start" } : { x: plotW - 4, anchor: "end" });
    prevEnd = left + LABEL_W;
  });

  const seek = (clientX: number) => {
    const el = boxRef.current;
    if (!replay || !player || !el) return;
    const r = el.getBoundingClientRect();
    const frac = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    player.seek(win.from + frac * (win.to - win.from) - replayStart);
  };

  // Gestures read the latest render through a ref, so the listeners attach
  // once. A trackpad sends several wheel events per frame, before React
  // renders, so each gesture also writes its view straight into the ref;
  // otherwise every event in a burst would start from the same stale view.
  const live = useRef({ view, maxZ, plotW, replay, seek, setView });
  useLayoutEffect(() => {
    live.current = { view, maxZ, plotW, replay, seek, setView };
  });
  const areaRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = boxRef.current;
    const area = areaRef.current;
    if (!el || !area) return;
    const apply = (v: View) => {
      live.current.view = v;
      live.current.setView(v);
    };
    const frac = (clientX: number) => {
      const r = el.getBoundingClientRect();
      return Math.min(1, Math.max(0, (clientX - r.left) / Math.max(1, r.width)));
    };
    // Ctrl or cmd + scroll (and a trackpad pinch, which arrives the same way)
    // zooms at the pointer; a sideways scroll pans once zoomed in. Plain
    // scrolling is left to the page.
    // A sideways swipe over the timeline is always kept from the browser, so
    // it never turns into a back or forward swipe.
    const onWheel = (e: WheelEvent) => {
      const c = live.current;
      // Firefox reports a mouse wheel in lines, not pixels.
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? c.plotW : 1;
      const dx = e.deltaX * unit;
      const dy = e.deltaY * unit;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const d = Math.max(-60, Math.min(60, dy));
        apply(zoomView(c.view, Math.exp(-d * 0.01), frac(e.clientX), c.maxZ));
      } else if (Math.abs(dx) > Math.abs(dy) || e.shiftKey) {
        e.preventDefault();
        // Shift + wheel arrives as deltaY in some browsers and deltaX in others.
        if (c.view.z > 1) apply(panView(c.view, dx || dy, c.plotW, c.maxZ));
      }
    };
    // A mouse seeks on press and while dragging. On a touch screen one finger
    // drags sideways to seek a replay (or pan a zoomed live night), a tap
    // seeks, two fingers pinch to zoom, and an upward swipe scrolls the page.
    const pts = new Map<number, number>();
    let pinch: { mid: number; d: number } | null = null;
    let pinched = false;
    let moved = 0;
    const onDown = (e: PointerEvent) => {
      pts.set(e.pointerId, e.clientX);
      el.setPointerCapture?.(e.pointerId);
      if (pts.size === 1) {
        moved = 0;
        pinched = false;
        if (e.pointerType === "mouse" && live.current.replay) live.current.seek(e.clientX);
      }
      pinch = null;
    };
    const onMove = (e: PointerEvent) => {
      const prev = pts.get(e.pointerId);
      if (prev === undefined) return;
      pts.set(e.pointerId, e.clientX);
      const c = live.current;
      if (pts.size >= 2) {
        const [a, b] = [...pts.values()] as [number, number];
        const mid = (a + b) / 2;
        const d = Math.abs(a - b);
        if (pinch && pinch.d > 8 && d > 8) {
          let v = zoomView(c.view, d / pinch.d, frac(mid), c.maxZ);
          v = panView(v, pinch.mid - mid, c.plotW, c.maxZ);
          apply(v);
        }
        pinch = { mid, d };
        pinched = true;
        return;
      }
      if (pinched) return;
      moved += Math.abs(e.clientX - prev);
      if (e.pointerType === "mouse" && e.buttons !== 1) return;
      if (c.replay) {
        if (e.pointerType === "mouse" || moved > 4) c.seek(e.clientX);
      } else if (c.view.z > 1 && moved > 4) {
        apply(panView(c.view, prev - e.clientX, c.plotW, c.maxZ));
      }
    };
    const onUp = (e: PointerEvent) => {
      if (
        e.type === "pointerup" &&
        e.pointerType !== "mouse" &&
        pts.size === 1 &&
        !pinched &&
        moved <= 4 &&
        live.current.replay
      )
        live.current.seek(e.clientX);
      pts.delete(e.pointerId);
      pinch = null;
    };
    area.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    return () => {
      area.removeEventListener("wheel", onWheel);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
    };
  }, [boxRef]);

  const zoomBy = (factor: number) => {
    const anchor = stored.follow && view.z > 1 ? (nowFrac - view.off) * view.z : 0.5;
    const v = zoomView(view, factor, view.z > 1 ? anchor : replay ? nowFrac : 0.85, maxZ);
    setView(v);
  };

  const visible = spikes.filter((s) => s.at >= win.from && s.at <= win.to);
  const groups = groupSpikes(visible, x, plotW);

  return (
    <section
      aria-label="Seismograph"
      className="border-t border-ice-scratch bg-surface"
      data-tour="timeline"
    >
      <header className="flex items-center justify-between gap-3 border-b border-ice-scratch px-4 py-2 md:px-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h2 className="display text-[19px] font-bold">Goal timeline</h2>
            <span className="text-[12px] font-semibold text-blue-line">
              {replay ? "Replay" : "Live"} {timeLabel(now)}
            </span>
          </div>
          <p className="mt-0.5 text-[12px] text-ink-soft">Odds moved by goals, fading over time.</p>
        </div>
        {maxZ > 1 && (
          <TimelineZoom
            zoomed={view.z > 1}
            atMax={view.z >= maxZ}
            onZoom={zoomBy}
            onReset={() => setStored({ view: WHOLE, follow: true })}
          />
        )}
      </header>
      <div className="flex flex-col items-stretch sm:flex-row">
        {replay && player && (
          <div className="flex shrink-0 items-center gap-1 border-b border-ice-scratch px-3 py-2 sm:border-r sm:border-b-0 sm:py-0">
            <button
              type="button"
              className="min-h-[44px] w-16 rounded-[var(--radius)] border border-ink text-[13px] font-semibold text-ink transition-colors hover:bg-ice-land"
              onClick={() => {
                if (playing) player.pause();
                else player.play();
                useClock.getState().setPlaying(!playing);
              }}
            >
              {playing ? "Pause" : "Play"}
            </button>
            <div role="group" aria-label="Replay speed" className="ml-1 flex">
              {SPEEDS.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={speed === s}
                  onClick={() => {
                    player.setSpeed(s);
                    useClock.getState().setSpeed(s);
                  }}
                  className={`min-h-[44px] px-2 text-[12px] tabular-nums ${
                    speed === s ? "font-semibold text-ink" : "text-ink-soft hover:text-ink"
                  }`}
                >
                  {s}x
                </button>
              ))}
            </div>
          </div>
        )}
        {/* The slider and the tremor buttons are siblings: a control may not nest another. */}
        <div ref={areaRef} className="relative min-w-0 flex-1">
          <div
            ref={boxRef}
            className={
              replay
                ? "cursor-ew-resize"
                : view.z > 1
                  ? "cursor-grab active:cursor-grabbing"
                  : undefined
            }
            // Sideways drags and pinches belong to the timeline; an upward
            // swipe still scrolls the page.
            style={{ touchAction: "pan-y" }}
            role={replay ? "slider" : undefined}
            aria-label={replay ? "Replay position" : undefined}
            aria-valuemin={replay ? 0 : undefined}
            aria-valuemax={replay ? Math.round(replayDuration / 60000) : undefined}
            aria-valuenow={replay ? Math.round(replayT / 60000) : undefined}
            aria-valuetext={replay ? timeLabel(now) : undefined}
            tabIndex={replay ? 0 : undefined}
            onKeyDown={(e) => {
              if (!replay || !player) return;
              // Steps shrink as the view zooms in, down to one minute.
              const stepMs = Math.max(60_000, (5 * 60_000) / Math.round(view.z));
              if (e.key === "ArrowRight") player.seek(replayT + stepMs);
              if (e.key === "ArrowLeft") player.seek(replayT - stepMs);
            }}
          >
            <svg width={plotW} height={HEIGHT} className="block" aria-hidden>
              {ticks.map((t) => (
                <g key={t}>
                  <line
                    x1={x(t)}
                    x2={x(t)}
                    y1={PAD_TOP}
                    y2={baseY}
                    stroke="var(--ice-scratch)"
                    strokeWidth={1}
                  />
                  {labels.has(t) && (
                    <text
                      x={labels.get(t)!.x}
                      y={HEIGHT - 5}
                      fontSize={12}
                      fill="var(--ink-soft)"
                      textAnchor={labels.get(t)!.anchor}
                    >
                      {timeLabel(t)}
                    </text>
                  )}
                </g>
              ))}
              <line x1={0} x2={plotW} y1={baseY} y2={baseY} stroke="var(--ice-scratch)" />
              {path && (
                <>
                  <path
                    d={`${path} L${x(Math.min(now, trace.at(-1)?.t ?? now)).toFixed(1)},${baseY} L${x(trace[0]?.t ?? win.from).toFixed(1)},${baseY} Z`}
                    fill="var(--ink)"
                    opacity={0.045}
                  />
                  <path
                    d={path}
                    fill="none"
                    stroke="var(--ink)"
                    strokeWidth={2}
                    strokeLinejoin="round"
                  />
                </>
              )}
              {visible.map((s) => (
                <line
                  key={s.id}
                  x1={x(s.at)}
                  x2={x(s.at)}
                  y1={baseY}
                  y2={baseY - 7}
                  stroke="var(--goal)"
                  strokeWidth={1.5}
                />
              ))}
              <line
                x1={x(now)}
                x2={x(now)}
                y1={4}
                y2={baseY}
                stroke="var(--blue-line)"
                strokeWidth={1.5}
              />
              <circle
                cx={x(now)}
                cy={path ? y(trace.at(-1)?.e ?? 0) : baseY}
                r={3.5}
                fill="var(--blue-line)"
              />
            </svg>
          </div>
          {groups.map((group) => {
            const spike = group.spikes[0]!;
            const marker = "absolute bottom-[16px] h-[24px] w-[24px] -translate-x-1/2";
            return group.spikes.length === 1 ? (
              <button
                key={spike.id}
                type="button"
                className={marker}
                style={{ left: group.x }}
                aria-label={`Open tremor, ${tremorById.get(spike.id)?.scorer?.name ?? "Goal"}, ${timeLabel(spike.at)}, magnitude ${magnitude(spike.magnitude)}`}
                title={`${tremorById.get(spike.id)?.scorer?.name ?? "Goal"} (${tremorById.get(spike.id)?.team ?? ""}), ${timeLabel(spike.at)}: magnitude ${magnitude(spike.magnitude)}`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => navigate(`/tremor/${spike.id}`)}
              >
                <span
                  aria-hidden
                  className="absolute bottom-[3px] left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-goal"
                />
              </button>
            ) : (
              <details
                key={spike.id}
                name="timeline-goals"
                className={`${marker} z-10`}
                style={{ left: group.x }}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <summary
                  aria-label={`Open tremors: ${group.spikes.length} goals near ${timeLabel(spike.at)}`}
                  title="Nearby goals: choose one to open"
                  className="relative h-full w-full cursor-pointer list-none [&::-webkit-details-marker]:hidden"
                >
                  <span className="absolute bottom-0 left-0 flex h-[20px] w-[24px] items-center justify-center rounded-[var(--radius)] bg-surface text-[12px] font-semibold text-goal ring-1 ring-ice-scratch">
                    {group.spikes.length}
                  </span>
                </summary>
                <div
                  className="absolute bottom-[32px] max-h-60 w-[220px] overflow-y-auto rounded-[var(--radius)] border border-ice-scratch bg-surface p-2"
                  style={{ left: Math.max(12 - group.x, Math.min(-98, plotW - group.x - 232)) }}
                >
                  <p className="px-2 py-1 text-[12px] text-ink-soft">Choose a goal to open</p>
                  {group.spikes.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className="block min-h-[44px] w-full rounded-[var(--radius)] px-2 py-2 text-left text-[13px] hover:bg-ice-land"
                      onClick={() => navigate(`/tremor/${s.id}`)}
                    >
                      <span className="block font-semibold">
                        {tremorById.get(s.id)?.scorer?.name ?? "Goal"}{" "}
                        {tremorById.get(s.id)?.team && `(${tremorById.get(s.id)!.team})`}
                      </span>
                      <span className="mt-1 flex justify-between gap-2 text-[12px] text-ink-soft">
                        <span>{timeLabel(s.at)}</span>
                        <span>Magnitude {magnitude(s.magnitude)}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </details>
            );
          })}
        </div>
      </div>
    </section>
  );
}

const icon = {
  width: 18,
  height: 18,
  viewBox: "0 0 20 20",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

/** Zoom buttons for the timeline, matching the map's. */
function TimelineZoom({
  zoomed,
  atMax,
  onZoom,
  onReset,
}: {
  zoomed: boolean;
  atMax: boolean;
  onZoom: (factor: number) => void;
  onReset: () => void;
}) {
  const button =
    "flex h-10 w-10 items-center justify-center bg-surface text-ink hover:bg-ice-land disabled:text-ink-soft disabled:opacity-50 sm:h-9 sm:w-9";
  return (
    <div className="flex shrink-0 gap-2">
      {zoomed && (
        <button
          type="button"
          onClick={onReset}
          aria-label="Show the whole timeline"
          title="Show the whole timeline"
          className={`${button} rounded-[var(--radius)] border border-ice-scratch`}
        >
          <svg {...icon}>
            <path d="M4 10a6 6 0 1 0 2-4.5M4 3v3.5h3.5" />
          </svg>
        </button>
      )}
      <div className="flex overflow-hidden rounded-[var(--radius)] border border-ice-scratch">
        <button
          type="button"
          onClick={() => onZoom(1 / 2)}
          disabled={!zoomed}
          aria-label="Zoom out of the timeline"
          title="Zoom out (or pinch, or hold Ctrl or ⌘ and scroll)"
          className={`${button} border-r border-ice-scratch`}
        >
          <svg {...icon}>
            <path d="M5 10h10" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => onZoom(2)}
          disabled={atMax}
          aria-label="Zoom in on the timeline"
          title="Zoom in (or pinch, or hold Ctrl or ⌘ and scroll)"
          className={button}
        >
          <svg {...icon}>
            <path d="M5 10h10M10 5v10" />
          </svg>
        </button>
      </div>
    </div>
  );
}
