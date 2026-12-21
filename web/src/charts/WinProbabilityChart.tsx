import { scaleLinear } from "d3-scale";
import { area, line } from "d3-shape";
import { useId, useState } from "react";
import type { GameSummary, Tremor } from "../api/types.gen";
import { clock, magnitude, pct, periodLabel } from "../lib/format";
import { contrast, PRINT } from "../lib/teamColor";
import { TEAM_COLOR } from "../lib/teams";
import { useDarkScheme } from "../lib/useMedia";
import { cleanWinProbability, homeChance, type WpPoint } from "../lib/winProbability";

const PERIOD = 1200;

/** "2nd 7:41" at a second of game time. */
function gameTime(t: number, end: number): string {
  if (t <= 0) return "Puck drop";
  const period = Math.min(Math.ceil(t / PERIOD), Math.ceil(end / PERIOD));
  return `${periodLabel(period)} ${clock(t - (period - 1) * PERIOD)}`;
}

/**
 * Who was winning, and when it turned. The line runs between the two teams:
 * the home team owns the top half and the visitors the bottom, each filled in
 * its own color, with a dot at every goal.
 */
export function WinProbabilityChart({
  samples,
  tremors,
  game,
  width,
}: {
  samples: WpPoint[];
  tremors: Tremor[];
  game: GameSummary;
  width: number;
}) {
  const id = useId();
  const dark = useDarkScheme();
  const [hover, setHover] = useState<number | null>(null);
  const points = cleanWinProbability(samples, tremors);
  if (points.length < 2)
    return <p className="text-[14px] text-ink-soft">The line starts with the first few shifts.</p>;
  const height = width < 520 ? 220 : 280;
  const pad = { l: 44, r: 12, t: 12, b: 26 };
  const played = points.at(-1)!.t;
  const done = game.state === "FINAL" || game.state === "OFF";
  // A live game keeps the whole regulation axis, so the line has room to grow.
  const end = done ? played : Math.max(3600, played);
  const x = scaleLinear()
    .domain([0, end])
    .range([pad.l, width - pad.r]);
  const y = scaleLinear()
    .domain([0, 1])
    .range([height - pad.b, pad.t]);
  const path = line<WpPoint>()
    .x((p) => x(p.t))
    .y((p) => y(p.v))(points)!;
  const fill = area<WpPoint>()
    .x((p) => x(p.t))
    .y0(y(0.5))
    .y1((p) => y(p.v))(points)!;
  // Navy and black clubs would vanish on the dark floor, so they are lifted.
  const paint = (team: string) => {
    const color = TEAM_COLOR[team] ?? "#5b6b78";
    return dark && contrast(color, PRINT) < 3 ? `color-mix(in srgb, ${color} 55%, white)` : color;
  };
  const at =
    hover == null
      ? points.at(-1)!
      : points.reduce((b, p) => (Math.abs(p.t - hover) <= Math.abs(b.t - hover) ? p : b));
  const leader = at.v >= 0.5 ? game.home : game.away;
  const periods = Array.from({ length: Math.ceil(end / PERIOD) }, (_, i) => i);
  const goals = tremors.filter((t) => !t.overturned);
  return (
    <figure>
      <figcaption className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 text-[14px]">
        <span className="font-semibold tabular-nums">
          {done && hover == null
            ? `${leader} won`
            : `${leader} ${pct(Math.max(at.v, 1 - at.v), 0)} to win`}
        </span>
        <span className="text-ink-soft tabular-nums">
          {hover == null ? (done ? "Final" : "Now") : gameTime(at.t, end)}
        </span>
      </figcaption>
      <svg
        width={width}
        height={height}
        className="block"
        role="img"
        aria-label={`Win probability through the game. ${goals.length} goals. ${leader} ${pct(Math.max(at.v, 1 - at.v), 0)} at the end of the line.`}
        onPointerMove={(e) => {
          const t = x.invert(e.nativeEvent.offsetX);
          setHover(Math.max(0, Math.min(played, t)));
        }}
        onPointerLeave={() => setHover(null)}
      >
        <defs>
          <clipPath id={`${id}-home`}>
            <rect x={0} y={0} width={width} height={y(0.5)} />
          </clipPath>
          <clipPath id={`${id}-away`}>
            <rect x={0} y={y(0.5)} width={width} height={height} />
          </clipPath>
        </defs>
        {periods.slice(1).map((i) => (
          <line
            key={i}
            x1={x(i * PERIOD)}
            x2={x(i * PERIOD)}
            y1={pad.t}
            y2={height - pad.b}
            stroke="var(--ice-scratch)"
          />
        ))}
        {[0, 1].map((v) => (
          <line
            key={v}
            x1={pad.l}
            x2={width - pad.r}
            y1={y(v)}
            y2={y(v)}
            stroke="var(--ice-scratch)"
          />
        ))}
        <path d={fill} fill={paint(game.home)} opacity={0.28} clipPath={`url(#${id}-home)`} />
        <path d={fill} fill={paint(game.away)} opacity={0.28} clipPath={`url(#${id}-away)`} />
        <line
          x1={pad.l}
          x2={width - pad.r}
          y1={y(0.5)}
          y2={y(0.5)}
          stroke="var(--ink-soft)"
          strokeDasharray="3 4"
        />
        <g className="display" fontWeight={700} fontSize={17} fill="var(--ink)">
          <text x={0} y={y(1) + 14}>
            {game.home}
          </text>
          <text x={0} y={y(0) - 2}>
            {game.away}
          </text>
        </g>
        <text x={0} y={y(0.5) + 4} fontSize={12} fill="var(--ink-soft)">
          50%
        </text>
        {periods.map((i) => {
          const from = x(i * PERIOD);
          const to = x(Math.min(end, (i + 1) * PERIOD));
          return to - from < 24 ? null : (
            <text
              key={i}
              x={(from + to) / 2}
              y={height - 7}
              textAnchor="middle"
              fontSize={12}
              fill="var(--ink-soft)"
            >
              {periodLabel(i + 1)}
            </text>
          );
        })}
        <path d={path} fill="none" stroke="var(--ink)" strokeWidth={2} strokeLinejoin="round" />
        {goals.map((t) => (
          <circle
            key={t.id}
            cx={x(Math.min(t.t_game_s, end))}
            cy={y(homeChance(t.wp_after))}
            r={5}
            fill={paint(t.team)}
            stroke="var(--ice)"
            strokeWidth={2}
          >
            <title>
              {`${t.scorer?.name ?? "Goal"} (${t.team}), ${periodLabel(t.period, t.period_type)} ${clock(t.t_period_s)}, magnitude ${magnitude(t.magnitude)}`}
            </title>
          </circle>
        ))}
        {hover != null && (
          <g pointerEvents="none">
            <line
              x1={x(at.t)}
              x2={x(at.t)}
              y1={pad.t}
              y2={height - pad.b}
              stroke="var(--ink-soft)"
            />
            <circle cx={x(at.t)} cy={y(at.v)} r={3.5} fill="var(--ink)" />
          </g>
        )}
      </svg>
    </figure>
  );
}
