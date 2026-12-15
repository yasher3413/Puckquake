import { useEffect, useState } from "react";
import { useMyTeam } from "../lib/myTeam";
import { TeamLogo } from "../components/TeamLogo";
import { Link } from "react-router";
import type { GameSummary } from "../api/types.gen";
import { arrow, direction, duration, liveClock, localTime, pct, pp } from "../lib/format";
import { useClock, nowMs } from "../live/clock";
import { useLive } from "../live/store";

const LIVE = new Set(["LIVE", "CRIT"]);
const DONE = new Set(["FINAL", "OFF"]);

function homeWin(g: GameSummary): number | null {
  const p = g.wp ?? g.pregame;
  if (!p) return null;
  return p.home_reg + p.home_ot + p.home_so;
}

function status(g: GameSummary): string {
  if (LIVE.has(g.state)) {
    return liveClock(g);
  }
  if (DONE.has(g.state))
    return g.last_period_type && g.last_period_type !== "REG"
      ? `Final/${g.last_period_type}`
      : "Final";
  if (g.state === "PPD") return "Postponed";
  return localTime(g.start_utc);
}

function StakesMeter({ value, max }: { value: number | null | undefined; max: number }) {
  const level = value == null || max <= 0 ? 0 : Math.max(1, Math.round((value / max) * 5));
  return (
    <span
      className="inline-flex items-end gap-[2px]"
      aria-label={`Stakes ${level} of 5`}
      role="img"
    >
      {[1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          className={i <= level ? "bg-ink" : "bg-ice-scratch"}
          style={{ width: 3, height: 4 + i * 2 }}
        />
      ))}
    </span>
  );
}

/** A finished game's line: each team's playoff odds now and how far they
 * moved since the start of the day. The win bar of a final is always 100/0
 * and tells a fan nothing; this is what the game did to the race. */
function FinalOdds({
  away,
  home,
  odds,
  start,
}: {
  away: string;
  home: string;
  odds: Record<string, { p_playoffs: number }>;
  start: Record<string, { p_playoffs: number }>;
}) {
  const side = (team: string, right: boolean) => {
    const now = odds[team]?.p_playoffs;
    if (now == null) return <span />;
    const before = start[team]?.p_playoffs;
    const d = before == null ? 0 : now - before;
    const dir = direction(d);
    return (
      <span className={`whitespace-nowrap tabular-nums ${right ? "text-right" : ""}`}>
        <span className="text-ink">
          {team} {pct(now, 0)}
        </span>{" "}
        {dir !== "flat" && (
          <span className={dir === "up" ? "text-blue-line" : "text-goal"}>
            {arrow(d)} {pp(d)}
          </span>
        )}
      </span>
    );
  };
  return (
    <div
      className="mt-1.5 flex items-center justify-between gap-2 text-[12px] text-ink-soft"
      aria-label="Playoff odds now and change today"
    >
      {side(away, false)}
      {side(home, true)}
    </div>
  );
}

export function TonightPanel() {
  const [details, setDetails] = useState(false);
  const games = useLive((s) => s.games);
  const myTeam = useMyTeam((s) => s.team);
  const tonight = useLive((s) => s.tonight);
  const got = useLive((s) => s.gameOfTheNight);
  const scenarios = useLive((s) => s.clinchScenarios);
  const odds = useLive((s) => s.odds);
  const oddsDayStart = useLive((s) => s.oddsDayStart);
  const mode = useClock((s) => s.mode);
  const replay = mode === "replay";
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  const list = tonight.map((id) => games[id]).filter((g): g is GameSummary => !!g);
  const now = nowMs();
  const started = list.some((g) => !["FUT", "PRE"].includes(g.state));
  const firstStart = Math.min(...list.map((g) => Date.parse(g.start_utc)));
  const byStart = (a: GameSummary, b: GameSummary) =>
    Date.parse(a.start_utc) - Date.parse(b.start_utc);
  // Live games lead, then what is still to come, then the night's finals,
  // so a fan never scrolls past finished games to find the ones on now.
  const groups: { key: string; label: string; games: GameSummary[] }[] = started
    ? [
        {
          key: "live",
          label: replay ? "In progress" : "Live",
          games: list.filter((g) => LIVE.has(g.state)).sort(byStart),
        },
        {
          key: "later",
          label: replay ? "Later" : "Later tonight",
          games: list.filter((g) => !LIVE.has(g.state) && !DONE.has(g.state)).sort(byStart),
        },
        {
          key: "final",
          label: "Final",
          games: list.filter((g) => DONE.has(g.state)).sort(byStart),
        },
      ].filter((grp) => grp.games.length > 0)
    : [
        {
          key: "later",
          label: "",
          games: [...list].sort((a, b) => (b.stakes ?? 0) - (a.stakes ?? 0)),
        },
      ];
  const maxStakes = Math.max(0, ...list.map((g) => g.stakes ?? 0));

  return (
    <section aria-labelledby="tonight-h" className="px-4 py-4 lg:px-5" data-tour="games">
      <div className="flex flex-wrap items-center gap-2 justify-between">
        <h2 id="tonight-h" className="display text-[24px] font-bold">
          {/* The tab above already says Tonight; the heading gives the date. */}
          {list[0]
            ? new Date(`${list[0].night_date}T12:00:00Z`).toLocaleDateString(undefined, {
                ...(replay ? {} : { weekday: "long" }),
                month: "long",
                day: "numeric",
                timeZone: "UTC",
              })
            : "Tonight"}
        </h2>
        {list.length > 0 && (
          <button
            type="button"
            aria-pressed={details}
            onClick={() => setDetails(!details)}
            className="min-h-10 text-[13px] font-semibold text-blue-line hover:underline"
          >
            {details ? "Hide odds" : "Odds & stakes"} <span aria-hidden>{details ? "−" : "+"}</span>
          </button>
        )}
      </div>
      {details && (
        <div>
          <details className="relative text-right text-[12px] text-ink-soft">
            <summary className="min-h-8 cursor-pointer py-1">Playoff stakes</summary>
            <p className="absolute right-0 z-20 mt-1 w-60 rounded-[var(--radius)] border border-ice-scratch bg-surface p-3 text-left text-ink shadow-[0_6px_24px_rgba(10,20,30,0.14)]">
              Taller bars mean this game has more potential to change playoff odds, relative to
              tonight's other games.{" "}
              <Link to="/method#stakes" className="font-semibold text-blue-line underline">
                How stakes work
              </Link>
            </p>
          </details>
        </div>
      )}
      {!started && list.length > 0 && (
        <div className="mt-1 flex items-center justify-between gap-2 text-[12px] text-ink-soft">
          {details && <span>Win chance</span>}
          {Number.isFinite(firstStart) && firstStart > now && (
            <span className="text-[13px]">
              {firstStart - now < 90_000
                ? "Puck drop any minute"
                : `First puck drop in ${duration(firstStart - now)}`}
            </span>
          )}
        </div>
      )}
      {list.length === 0 && (
        <p className="mt-2 text-[13px] text-ink-soft">
          No games tonight.{" "}
          <Link to="/nights" className="font-semibold text-blue-line underline">
            Replay a past night
          </Link>
          .
        </p>
      )}
      {scenarios.length > 0 && (
        <ul className="mt-2 text-[13px]">
          {scenarios.map((s) => (
            <li key={s} className="font-semibold">
              {s}
            </li>
          ))}
        </ul>
      )}
      {groups.map((grp) => (
        <div key={grp.key} className="mt-3">
          {grp.label && (
            <h3 className="flex items-center gap-1.5 border-b border-ice-scratch pb-1 text-[13px] font-semibold text-ink-soft">
              {grp.key === "live" && !replay && (
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-goal" aria-hidden />
              )}
              {grp.label}
              {details && (
                <span className="ml-auto font-normal">
                  {grp.key === "final" ? "Playoff odds, change today" : "Win chance"}
                </span>
              )}
            </h3>
          )}
          <ul className="divide-y divide-ice-scratch">
            {grp.games.map((g) => {
              const done = DONE.has(g.state);
              const p = done ? null : homeWin(g);
              const isGot = g.id === got;
              return (
                <li
                  key={g.id}
                  className={`py-3 ${(details && isGot) || g.home === myTeam || g.away === myTeam ? "-mx-4 bg-surface px-4" : ""}`}
                >
                  <Link
                    to={`/game/${g.id}`}
                    className="block rounded-[var(--radius)] focus-visible:outline-offset-4"
                  >
                    {details && isGot && (
                      <div className="mb-0.5 text-[12px] font-semibold text-blue-line">
                        Game of the night
                      </div>
                    )}
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                      <div className="display grid grid-cols-[1fr_auto_1fr] items-center gap-1 text-[21px] font-bold leading-none sm:text-[24px]">
                        <span className="flex items-center gap-1 sm:gap-2">
                          <TeamLogo team={g.away} size={28} />
                          {g.away}
                        </span>
                        {g.home_score != null &&
                        g.away_score != null &&
                        (done || LIVE.has(g.state)) ? (
                          <span className="whitespace-nowrap tabular-nums">
                            {g.away_score} – {g.home_score}
                          </span>
                        ) : (
                          <span className="text-[16px] font-normal text-ink-soft">at</span>
                        )}
                        <span className="flex items-center justify-end gap-1 sm:gap-2">
                          {g.home}
                          <TeamLogo team={g.home} size={28} />
                        </span>
                      </div>
                      <div className="flex w-[86px] items-center justify-end gap-2 text-right text-[13px] tabular-nums sm:w-[128px]">
                        <span
                          className={
                            LIVE.has(g.state) && !replay
                              ? "font-semibold text-goal"
                              : "text-ink-soft"
                          }
                        >
                          {status(g)}
                        </span>
                        {details && !done && <StakesMeter value={g.stakes} max={maxStakes} />}
                      </div>
                    </div>
                    {details && p != null && (
                      <div className="mt-2 flex items-center gap-2 text-[12px] text-ink-soft">
                        <span className="w-[68px] whitespace-nowrap tabular-nums">
                          {g.away} {pct(1 - p, 0)}
                        </span>
                        <div
                          className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-ice-scratch"
                          aria-label={`${g.home} win probability ${pct(p)}`}
                          role="img"
                        >
                          <div
                            className="h-full bg-ink-soft/40"
                            style={{ width: `${(1 - p) * 100}%` }}
                          />
                          <div className="h-full bg-ink" style={{ width: `${p * 100}%` }} />
                        </div>
                        <span className="w-[68px] whitespace-nowrap text-right tabular-nums">
                          {g.home} {pct(p, 0)}
                        </span>
                      </div>
                    )}
                    {details && done && (
                      <FinalOdds away={g.away} home={g.home} odds={odds} start={oddsDayStart} />
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
