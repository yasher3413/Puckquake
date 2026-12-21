import { Link, useParams } from "react-router";
import type { CSSProperties } from "react";
import { useGame, useStateQuery, useTeam, isNotFound } from "../api/client";
import type { GamePreview, RecentGame, Tremor } from "../api/types.gen";
import { Rink } from "../charts/Rink";
import { useWidth } from "../charts/useWidth";
import { WinProbabilityChart } from "../charts/WinProbabilityChart";
import { clock, liveClock, localTime, magnitude, pct, periodLabel, pp } from "../lib/format";
import { TeamLogo } from "../components/TeamLogo";
import { linescore, withoutRepeats, type Linescore } from "../lib/goals";
import { oddsText } from "../lib/odds";
import { teamPaint } from "../lib/teamColor";
import { TEAM_COLOR, TEAMS } from "../lib/teams";
import { useDocumentMeta } from "../lib/meta";
import { PageLoading } from "../components/PageLoading";
import { PageMessage, Unreachable } from "../components/PageMessage";
import { ShareMenu, type ShareSpec } from "../components/ShareMenu";
import { fetchCard } from "../lib/fetchCard";
import type { GameSummary } from "../api/types.gen";

/** What the share menu posts for a game: the score and its biggest goal. */
function gameShare(g: GameSummary, biggest: Tremor | undefined): ShareSpec {
  const started = g.home_score != null && g.state !== "FUT" && g.state !== "PRE";
  const live = g.state === "LIVE" || g.state === "CRIT";
  const lead = biggest
    ? `, led by ${biggest.scorer?.name ?? `a ${biggest.team} goal`} at magnitude ${magnitude(biggest.magnitude)}`
    : "";
  return {
    label: "Share game",
    tweet: started
      ? `${g.away} ${g.away_score}, ${g.home} ${g.home_score}${live ? " (live)" : ""}: how every goal moved the playoff race${lead}.`
      : `${g.away} at ${g.home}: what this game means for the playoff race.`,
    link: async () => `${window.location.origin}/game/${g.id}`,
    image: () => fetchCard(`/api/og/game/${g.id}.png`),
    // A new goal or a new state makes a new card.
    key: `game:${g.id}:${g.away_score}-${g.home_score}:${g.state}`,
    fileName: `puckquake-game-${g.id}.png`,
    linkHint: "Opens this game",
    imageHint: "A 1200 by 630 card of this game",
  };
}

/** One goal's ripple. Bars share one scale across the game (`max`), so a
 * goal that barely moved anyone does not draw as long as the game's biggest. */
function Ripple({ t, max }: { t: Tremor; max: number }) {
  const moved = t.deltas.filter((d) => Math.abs(d.d_playoffs) >= 0.0005);
  // The team that scored leads, then the biggest movers; the goal's own page
  // has the rest.
  const scorers = moved.filter((d) => d.team === t.team);
  const shown = [...scorers, ...moved.filter((d) => d.team !== t.team)].slice(0, 4);
  return (
    <div className="grid gap-x-10 gap-y-2 py-4 md:grid-cols-2">
      <div className="flex items-start gap-3">
        <Link
          to={`/tremor/${t.id}`}
          aria-label={`Magnitude ${magnitude(t.magnitude)}, open this goal`}
          className="display w-12 shrink-0 text-right text-[32px] font-extrabold leading-none hover:underline"
        >
          {magnitude(t.magnitude)}
        </Link>
        <TeamLogo team={t.team} size={32} />
        <div className="text-[14px]">
          {t.scorer ? (
            <Link
              to={`/player/${t.scorer.id}?season=${t.season}`}
              className="font-semibold underline-offset-4 hover:underline"
            >
              {t.scorer.name}
            </Link>
          ) : (
            <span className="font-semibold">Goal</span>
          )}{" "}
          <span className="text-ink-soft tabular-nums">{clock(t.t_period_s)}</span>
          <div className="text-[13px] tabular-nums">
            {t.overturned
              ? "Overturned, no goal"
              : `${t.away} ${t.score_after.away}, ${t.home} ${t.score_after.home}`}
          </div>
          {!t.shootout && (
            <div className="text-[12px] text-ink-soft">
              {t.assists.length === 0 ? (
                "Unassisted"
              ) : (
                <>
                  Assists:{" "}
                  {t.assists.map((a, i) => (
                    <span key={a.id}>
                      {i > 0 && ", "}
                      <Link
                        to={`/player/${a.id}?season=${t.season}`}
                        className="underline-offset-4 hover:underline"
                      >
                        {a.name}
                      </Link>
                    </span>
                  ))}
                </>
              )}
            </div>
          )}
        </div>
      </div>
      <div>
        <ul className="grid gap-y-0.5 text-[12px]">
          {shown.map((d) => (
            <li key={d.team} className="grid grid-cols-[2.6rem_1fr_4.2rem] items-center gap-2">
              <span className="display text-[14px] font-bold">{d.team}</span>
              <div className="relative h-2">
                <div className="absolute left-1/2 top-0 h-full w-px bg-ice-scratch" />
                <div
                  className={`absolute top-0 h-full ${d.d_playoffs > 0 ? "left-1/2 bg-blue-line" : "right-1/2 bg-goal"}`}
                  style={{ width: `${(Math.abs(d.d_playoffs) / max) * 50}%` }}
                />
              </div>
              <span className={`text-right tabular-nums ${d.d_playoffs > 0 ? "up" : "down"}`}>
                {pp(d.d_playoffs)}
              </span>
            </li>
          ))}
        </ul>
        {moved.length > shown.length && (
          <Link
            to={`/tremor/${t.id}`}
            className="mt-1 inline-flex min-h-[32px] items-center text-[12px] font-semibold text-blue-line hover:underline"
          >
            {moved.length - shown.length} more{" "}
            {moved.length - shown.length === 1 ? "team" : "teams"} moved
          </Link>
        )}
      </div>
    </div>
  );
}

const CITY: Record<string, string> = Object.fromEntries(TEAMS.map((t) => [t.abbrev, t.name]));

/** One team's half of the scoreboard, in its color. */
function Side({
  team,
  home,
  score,
  note,
}: {
  team: string;
  home: boolean;
  score: number | null;
  note?: string;
}) {
  const paint = teamPaint(TEAM_COLOR[team] ?? "#0b141b");
  return (
    <Link
      to={`/team/${team}`}
      className={`team-band relative flex min-w-0 items-center justify-between gap-2 overflow-hidden px-4 py-5 sm:py-7 ${home ? "flex-row-reverse text-right sm:pr-[max(1.5rem,calc((100vw-72rem)/2+1.5rem))] sm:pl-6" : "sm:pr-6 sm:pl-[max(1.5rem,calc((100vw-72rem)/2+1.5rem))]"}`}
      style={{ "--band": paint.background, "--band-text": paint.text } as CSSProperties}
    >
      <span
        className={`flex min-w-0 flex-col gap-2 sm:items-center sm:gap-5 ${home ? "items-end sm:flex-row-reverse" : "items-start sm:flex-row"}`}
      >
        <TeamLogo
          team={team}
          size={88}
          on={paint.onDark ? "dark" : "light"}
          className="max-sm:h-14! max-sm:w-14!"
        />
        <span className="min-w-0">
          <span className="display block text-[26px] font-bold leading-none sm:hidden">{team}</span>
          <span className="display hidden text-[26px] font-bold leading-[1.05] sm:block xl:text-[34px]">
            {CITY[team] ?? team}
          </span>
          {note && (
            <span className="mt-1 block text-[14px] text-ink-soft tabular-nums">{note}</span>
          )}
        </span>
      </span>
      {score != null && (
        <span className="display text-[60px] font-extrabold leading-none tabular-nums sm:text-[84px]">
          {score}
        </span>
      )}
    </Link>
  );
}

function LineScore({ line, away, home }: { line: Linescore; away: string; home: string }) {
  const row = (team: string, k: "away" | "home") => (
    <tr className="border-t border-ice-scratch">
      <th scope="row" className="py-1.5 pr-3 text-left">
        <span className="flex items-center gap-2 font-semibold">
          <TeamLogo team={team} size={22} />
          {team}
        </span>
      </th>
      {line.periods.map((p) => (
        <td key={p.label} className="w-10 text-ink-soft">
          {p[k]}
        </td>
      ))}
      <td className="w-10 font-semibold">{line[k]}</td>
    </tr>
  );
  return (
    <table aria-label="Goals by period" className="text-center text-[14px] tabular-nums">
      <thead className="text-[12px] text-ink-soft">
        <tr>
          <th>
            <span className="sr-only">Team</span>
          </th>
          {line.periods.map((p) => (
            <th key={p.label} className="pb-1 font-normal">
              {p.label}
            </th>
          ))}
          <th className="pb-1 font-normal">T</th>
        </tr>
      </thead>
      <tbody>
        {row(away, "away")}
        {row(home, "home")}
      </tbody>
    </table>
  );
}

const resultOf = (g: RecentGame) =>
  g.goals_for > g.goals_against ? "W" : g.ended_in === "REG" ? "L" : "OTL";

/** How each team arrives: its last five, and what happened when they met. */
function Form({ away, home }: { away: string; home: string }) {
  const a = useTeam(away);
  const h = useTeam(home);
  if (!a.data || !h.data) return null;
  const sides = [
    { team: away, games: a.data.recent.slice(0, 5) },
    { team: home, games: h.data.recent.slice(0, 5) },
  ];
  if (sides.every((s) => s.games.length === 0)) return null;
  const met = h.data.recent.filter((g) => g.opponent === away);
  return (
    <section className="pt-10" aria-labelledby="form-h">
      <h2 id="form-h" className="display text-[30px] font-bold">
        Last five games
      </h2>
      {met.length > 0 && (
        <p className="mt-1 text-[14px] text-ink-soft">
          They met on{" "}
          {met.map((g, i) => (
            <span key={g.game_id}>
              {i > 0 && ", "}
              <Link
                to={`/game/${g.game_id}`}
                className="font-semibold text-blue-line underline-offset-4 hover:underline"
              >
                {new Date(g.start_utc).toLocaleDateString(undefined, {
                  month: "short",
                  day: "numeric",
                })}
              </Link>{" "}
              ({g.goals_for > g.goals_against ? home : away} won{" "}
              {Math.max(g.goals_for, g.goals_against)}-{Math.min(g.goals_for, g.goals_against)})
            </span>
          ))}
          .
        </p>
      )}
      <div className="mt-3 grid gap-x-10 gap-y-6 md:grid-cols-2">
        {sides.map((s) => (
          <div key={s.team}>
            <h3 className="flex items-center gap-2 text-[15px] font-semibold">
              <TeamLogo team={s.team} size={26} />
              {CITY[s.team] ?? s.team}
            </h3>
            <ul className="mt-1 text-[14px]">
              {s.games.map((g) => {
                const res = resultOf(g);
                return (
                  <li key={g.game_id} className="border-t border-ice-scratch">
                    <Link
                      to={`/game/${g.game_id}`}
                      className="grid min-h-[36px] grid-cols-[2.6rem_1fr_auto] items-center gap-2 hover:bg-surface"
                    >
                      <span
                        className={`font-semibold ${res === "W" ? "text-blue-line" : res === "L" ? "text-goal" : "text-ink-soft"}`}
                      >
                        {res}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-4 text-ink-soft">{g.home ? "vs" : "at"}</span>
                        <TeamLogo team={g.opponent} size={22} />
                        {g.opponent}
                        <span className="text-ink-soft">
                          {new Date(g.start_utc).toLocaleDateString(undefined, {
                            month: "short",
                            day: "numeric",
                          })}
                        </span>
                      </span>
                      <span className="tabular-nums">
                        {g.goals_for}-{g.goals_against}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Before puck drop: what the game is worth to each team. */
function Stakes({ preview }: { preview: GamePreview }) {
  return (
    <section className="pt-10" aria-labelledby="stakes-h">
      <h2 id="stakes-h" className="display text-[30px] font-bold">
        What's at stake
      </h2>
      <p className="max-w-[60ch] text-[13px] text-ink-soft">
        Each team's playoff odds now, and how far apart they land after a win and after a loss, from
        the latest simulation of the season.
      </p>
      <ul className="mt-4 grid gap-x-10 border-t border-ice-scratch md:grid-cols-2">
        {preview.stakes.map((s) => (
          <li key={s.team} className="flex items-center gap-4 border-b border-ice-scratch py-4">
            <Link to={`/team/${s.team}`} className="flex items-center gap-2">
              <TeamLogo team={s.team} size={36} />
              <span className="display text-[30px] font-bold leading-none">{s.team}</span>
            </Link>
            <div className="ml-auto text-right">
              <div className="text-[12px] text-ink-soft">Playoff odds now</div>
              <div className="display text-[30px] font-bold leading-none tabular-nums">
                {oddsText(s.p_playoffs) || "-"}
              </div>
            </div>
            <div className="w-[9.5rem] text-right">
              <div className="text-[12px] text-ink-soft">A win over a loss</div>
              <div
                className={`display text-[30px] font-bold leading-none tabular-nums ${s.swing != null && s.swing > 0 ? "up" : ""}`}
              >
                {s.swing != null ? pp(s.swing) : "Too close to call"}
              </div>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-[13px] text-ink-soft">
        At puck drop this page follows the game: win probability, shots, and every goal's shockwave.{" "}
        <Link to="/" className="font-semibold text-blue-line hover:underline">
          Watch tonight's map
        </Link>
      </p>
    </section>
  );
}

export default function GamePage() {
  const id = useParams().id ?? "";
  const { data, isLoading, isError, error, refetch } = useGame(id);
  const league = useStateQuery();
  const [ref, width] = useWidth<HTMLDivElement>(800);
  const g = data?.game;
  useDocumentMeta(
    g ? `${g.away} at ${g.home}` : "Game",
    g
      ? g.state === "FUT" || g.state === "PRE"
        ? `${g.away} at ${g.home}: projected goals, win chances, and what the game means for the playoff race.`
        : `Win probability, shots, and every tremor from ${g.away} at ${g.home}.`
      : undefined,
  );
  if (isLoading) return <PageLoading label="Loading the game" />;
  if (isError && !isNotFound(error)) return <Unreachable onRetry={() => void refetch()} />;
  if (!data || !g)
    return (
      <PageMessage
        title="No game with that id"
        link={{ to: "/nights", label: "Browse every night" }}
      >
        It may be from a season Puckquake has not recorded.
      </PageMessage>
    );
  const wp = data.wp.map((p) => ({ t: p.t_game_s, v: p.p_home }));
  const goals = withoutRepeats(data.tremors).sort((a, b) => a.t_game_s - b.t_game_s);
  const final = g.state === "FINAL" || g.state === "OFF";
  const status = final
    ? `Final${g.last_period_type && g.last_period_type !== "REG" ? `/${g.last_period_type}` : ""}`
    : g.state === "FUT" || g.state === "PRE"
      ? localTime(g.start_utc)
      : liveClock(g);
  const preview = data.preview;
  const upcoming = g.state === "FUT" || g.state === "PRE";
  const pre = g.pregame;
  const homeWin = pre ? pre.home_reg + pre.home_ot + pre.home_so : null;
  const overtime = pre ? pre.home_ot + pre.home_so + pre.away_ot + pre.away_so : null;
  const rippleMax = Math.max(
    0.005,
    ...goals.flatMap((t) => t.deltas.map((d) => Math.abs(d.d_playoffs))),
  );
  const biggest = [...goals]
    .filter((t) => !t.overturned)
    .sort((a, b) => b.magnitude - a.magnitude)[0];
  // Before puck drop, each side's record, as every game preview gives it.
  const records: Record<string, string> = Object.fromEntries(
    (league.data?.standings ?? []).map((r) => [r.team, `${r.w}-${r.l}-${r.otl}`]),
  );
  const line = upcoming ? null : linescore(goals, g);
  const live = !upcoming && !final;
  // Goals under the period they were scored in, as a game sheet lists them.
  const byPeriod = [...new Set(goals.map((t) => t.period))].map((period) => ({
    period,
    goals: goals.filter((t) => t.period === period),
  }));
  return (
    <div className="w-full">
      <header className="border-b border-ice-scratch bg-ice-land">
        <div className="grid grid-cols-[1fr_auto_1fr] bg-surface">
          <Side
            team={g.away}
            home={false}
            score={upcoming ? null : (g.away_score ?? 0)}
            note={records[g.away]}
          />
          <p
            className={`flex w-[76px] items-center justify-center px-2 text-center text-[14px] font-semibold sm:w-[120px] sm:text-[17px] ${live ? "text-goal" : ""}`}
          >
            {status}
          </p>
          <Side
            team={g.home}
            home
            score={upcoming ? null : (g.home_score ?? 0)}
            note={records[g.home]}
          />
        </div>
        <div className="mx-auto max-w-6xl px-4 py-4 md:px-6">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[13px] text-ink-soft">
              <Link
                to={`/night/${g.night_date}`}
                className="underline underline-offset-4 hover:text-blue-line"
              >
                {new Date(g.start_utc).toLocaleDateString(undefined, {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                  year: "numeric",
                })}
              </Link>
              {g.venue ? `, ${g.venue}` : ""}
            </p>
            <ShareMenu spec={gameShare(g, biggest)} />
          </div>
          <h1 className="sr-only">
            {upcoming
              ? `${g.away} at ${g.home}, ${status}`
              : `${g.away} ${g.away_score ?? 0} at ${g.home} ${g.home_score ?? 0}, ${status}`}
          </h1>
          {upcoming && preview ? (
            <dl className="mt-3 grid grid-cols-2 divide-ice-scratch border-y border-ice-scratch sm:grid-cols-3 sm:divide-x">
              <div className="py-2 pr-3">
                <dt className="text-[12px] text-ink-soft">Projected goals</dt>
                <dd className="display text-[28px] font-bold leading-none tabular-nums">
                  {preview.exp_away_goals.toFixed(1)} <span className="text-ink-soft">to</span>{" "}
                  {preview.exp_home_goals.toFixed(1)}
                </dd>
              </div>
              {homeWin != null && (
                <div className="order-first col-span-2 py-2 pr-3 sm:order-none sm:col-span-1 sm:px-3">
                  <dt className="text-[12px] text-ink-soft">Win chance</dt>
                  <dd className="display text-[28px] font-bold leading-none tabular-nums">
                    {g.away} {pct(1 - homeWin, 0)} <span className="text-ink-soft">to</span>{" "}
                    {g.home} {pct(homeWin, 0)}
                  </dd>
                </div>
              )}
              {overtime != null && (
                <div className="py-2 sm:px-3">
                  <dt className="text-[12px] text-ink-soft">Past regulation</dt>
                  <dd className="display text-[28px] font-bold leading-none tabular-nums">
                    {pct(overtime, 0)}
                  </dd>
                </div>
              )}
            </dl>
          ) : upcoming ? (
            <p className="mt-4 text-[14px] text-ink-soft">Game projections are unavailable.</p>
          ) : (
            <dl className="mt-3 grid grid-cols-2 divide-ice-scratch border-y border-ice-scratch sm:grid-cols-3 sm:divide-x">
              <div className="py-2 pr-3 sm:first:pl-0">
                <dt className="text-[12px] text-ink-soft">Expected goals</dt>
                <dd className="display text-[28px] font-bold leading-none tabular-nums">
                  {data.xg_away.toFixed(1)} <span className="text-ink-soft">to</span>{" "}
                  {data.xg_home.toFixed(1)}
                </dd>
              </div>
              <div className="py-2 pr-3 sm:px-3">
                <dt className="text-[12px] text-ink-soft">Shots on goal</dt>
                <dd className="display text-[28px] font-bold leading-none tabular-nums">
                  {g.away_sog ?? "-"} <span className="text-ink-soft">to</span> {g.home_sog ?? "-"}
                </dd>
              </div>
              {biggest && (
                <div className="col-span-2 py-2 sm:col-span-1 sm:px-3">
                  <dt className="text-[12px] text-ink-soft">Biggest tremor</dt>
                  <dd>
                    <Link
                      to={`/tremor/${biggest.id}`}
                      className="display text-[28px] font-bold leading-none underline-offset-4 hover:underline"
                    >
                      M{magnitude(biggest.magnitude)}{" "}
                      <span className="font-[family-name:var(--font-text)] text-[15px] font-semibold tracking-normal">
                        {biggest.scorer?.name ?? biggest.team},{" "}
                        {periodLabel(biggest.period, biggest.period_type)}{" "}
                        {clock(biggest.t_period_s)}
                      </span>
                    </Link>
                  </dd>
                </div>
              )}
            </dl>
          )}
        </div>
      </header>

      <div className="mx-auto w-full max-w-6xl px-4 pb-12 md:px-6">
        <div ref={ref}>
          {upcoming && preview && <Stakes preview={preview} />}
          {upcoming && <Form away={g.away} home={g.home} />}
          {!upcoming && (
            <>
              <nav
                aria-label="Game sections"
                className="flex flex-wrap gap-x-6 border-b border-ice-scratch text-[14px] font-semibold text-blue-line"
              >
                <a href="#wp-h" className="py-3 hover:underline">
                  Win probability
                </a>
                <a href="#shots-h" className="py-3 hover:underline">
                  Shots
                </a>
                <a href="#ripples-h" className="py-3 hover:underline">
                  Scoring
                </a>
              </nav>
              <section className="pt-6" aria-labelledby="wp-h">
                <h2 id="wp-h" className="scroll-mt-24 display mb-1 text-[30px] font-bold">
                  Win probability
                </h2>
                <WinProbabilityChart samples={wp} tremors={goals} game={g} width={width} />
              </section>

              <section className="pt-10" aria-labelledby="shots-h">
                <h2 id="shots-h" className="scroll-mt-24 display mb-2 text-[30px] font-bold">
                  Shots
                </h2>
                <p className="mb-3 max-w-[56ch] text-[13px] text-ink-soft">
                  <span className="font-semibold text-ink">{g.home}</span> shoots right,{" "}
                  <span className="font-semibold text-ink-soft">{g.away}</span> shoots left
                  (lighter). Larger dots show better chances. Filled dots mark goals.
                </p>
                <Rink
                  shots={data.shots}
                  home={g.home}
                  width={width}
                  tremors={goals}
                  season={g.season}
                />
              </section>

              <section className="pt-10" aria-labelledby="ripples-h">
                <h2 id="ripples-h" className="scroll-mt-24 display text-[30px] font-bold">
                  Scoring summary
                </h2>
                {goals.length > 0 && (
                  <p className="max-w-[64ch] text-[13px] text-ink-soft">
                    The big number is the goal's magnitude: how far it moved playoff odds across the
                    league. The bars show the teams it moved most, in percentage points.
                  </p>
                )}
                {line && (
                  <div className="mt-4">
                    <LineScore line={line} away={g.away} home={g.home} />
                  </div>
                )}
                {goals.length === 0 && (
                  <p className="mt-2 text-[14px] text-ink-soft">No goals yet.</p>
                )}
                {byPeriod.map((p) => (
                  <div key={p.period} className="mt-6">
                    <h3 className="border-b border-ink pb-1 text-[15px] font-semibold">
                      {p.goals[0]!.shootout
                        ? "Shootout"
                        : p.period > 3
                          ? "Overtime"
                          : `${periodLabel(p.period)} period`}
                    </h3>
                    <div className="divide-y divide-ice-scratch">
                      {p.goals.map((t) => (
                        <Ripple key={t.id} t={t} max={rippleMax} />
                      ))}
                    </div>
                  </div>
                ))}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
