import { useState } from "react";

// The league draws every logo on a 960 by 640 canvas with a wide margin, so
// one fitted to a square box fills only half of it. This crops the margin; the
// widest marks (Kings, Capitals) then just reach the sides of the box.
const CROP = "scale(1.32)";

/**
 * A team's logo, loaded from the NHL's public asset server (never copied
 * into this repo). Follows the color scheme, and falls back to the team code
 * in the display face if the image cannot load. `on` fixes the version for a
 * surface that keeps its color in both schemes, such as a team header.
 */
export function TeamLogo({
  team,
  size = 24,
  className = "",
  on,
}: {
  team: string;
  size?: number;
  className?: string;
  on?: "light" | "dark";
}) {
  const [failed, setFailed] = useState(false);
  if (failed || !team)
    return (
      <span
        className={`display inline-flex items-center justify-center font-bold ${className}`}
        style={{ width: size, height: size, fontSize: Math.max(9, size * 0.42) }}
        aria-hidden
      >
        {team}
      </span>
    );
  const base = `https://assets.nhle.com/logos/nhl/svg/${team}`;
  return (
    <picture className={`inline-flex shrink-0 ${className}`} style={{ width: size, height: size }}>
      {!on && <source srcSet={`${base}_dark.svg`} media="(prefers-color-scheme: dark)" />}
      <img
        src={`${base}_${on ?? "light"}.svg`}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        className="h-full w-full object-contain"
        style={{ transform: CROP }}
        onError={() => setFailed(true)}
      />
    </picture>
  );
}
