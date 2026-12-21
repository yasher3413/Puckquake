import type { CSSProperties, ReactNode } from "react";
import { TEAM_COLOR } from "../lib/teams";
import { teamPaint } from "../lib/teamColor";
import { TeamLogo } from "./TeamLogo";

/** Which logo version belongs on a team's own color. */
// eslint-disable-next-line react-refresh/only-export-components
export function bandLogo(team: string): "light" | "dark" | undefined {
  const color = TEAM_COLOR[team];
  return color ? (teamPaint(color).onDark ? "dark" : "light") : undefined;
}

/**
 * A page header painted in a team's color, with its crest running off the
 * right edge like the one at center ice. The palette is remapped inside the
 * band (.team-band in index.css), so what goes in it keeps its usual classes.
 */
export function TeamBand({ team, children }: { team?: string | null; children: ReactNode }) {
  const color = team ? TEAM_COLOR[team] : undefined;
  if (!team || !color)
    return <header className="border-b border-ice-scratch bg-ice-land">{children}</header>;
  const paint = teamPaint(color);
  return (
    <header
      className="team-band relative overflow-hidden border-b"
      style={{ "--band": paint.background, "--band-text": paint.text } as CSSProperties}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-0 mx-auto hidden w-full max-w-[1500px] items-center justify-end opacity-20 xl:flex"
      >
        <TeamLogo team={team} size={440} on={bandLogo(team)} className="-mr-16" />
      </div>
      <div className="relative">{children}</div>
    </header>
  );
}
