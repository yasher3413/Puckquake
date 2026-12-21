import { Link, useParams } from "react-router";
import { useStateQuery, useTeam, isNotFound } from "../api/client";
import type {
  GameSummary,
  RecentGame,
  RootingLine,
  StandingsRow,
  TeamOdds,
} from "../api/types.gen";
import { Bars } from "../charts/Bars";
import { SeasonSeismogram, TeamRing, type Spike } from "../charts/TeamBoard";
import { useWidth } from "../charts/useWidth";
import { liveClock, localTime, magnitude, pct, pp } from "../lib/format";
import { oddsText, playoffFate } from "../lib/odds";
import { withoutRepeats } from "../lib/goals";
import { MODEL_CHANGES } from "../lib/modelChanges";
import { useDocumentMeta } from "../lib/meta";
import { useMyTeam } from "../lib/myTeam";
import { TremorLine } from "../panels/TremorFeed";
import { Alerts } from "../panels/Alerts";
import { Headshot } from "../components/Headshot";
import { TeamBand } from "../components/TeamBand";
import { TeamLogo } from "../components/TeamLogo";
import { seasonOf } from "../lib/season";
import { PageLoading } from "../components/PageLoading";
import { usePhoneFold } from "../components/PhoneFold";
import { PageMessage, Unreachable } from "../components/PageMessage";
import { useMedia } from "../lib/useMedia";
import { useState } from "react";

const SEED_LABELS: Record<string, string> = {
  div1: "1st in division",
  div2: "2nd",
  div3: "3rd",
  wc1: "Wild card 1",
  wc2: "Wild card 2",
  out: "Out",
};

const OUTCOME_WORDS: Record<string, string> = {
  home_reg: "in regulation",
  home_ot: "in overtime",
  home_so: "in a shootout",
  away_reg: "in regulation",
  away_ot: "in overtime",
  away_so: "in a shootout",
};

function outcomeText(line: RootingLine, key: string): string {
  const winner = key.startsWith("home") ? line.home : line.away;
  return `${winner} ${OUTCOME_WORDS[key] ?? ""}`;
}

function ordinal(n: number): string {
  const v = n % 100;
  const suffix = v >= 11 && v <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${suffix}`;
}

/** How far a team is from the playoff line in its conference: points ahead
 * of the first team out, or behind the second wild card, with games in hand
 * when the two have not played the same number. */
function playoffLine(row: StandingsRow, all: StandingsRow[]): string | null {
  const conf = all.filter((r) => r.conference === row.conference);
  const inSpot = row.division_rank <= 3 || (row.wildcard_rank ?? 99) <= 2;
  const other = conf.find((r) => r.wildcard_rank === (inSpot ? 3 : 2));
  if (!other || other.team === row.team) return null;
  const gap = inSpot ? row.points - other.points : other.points - row.points;
  const games = other.gp - row.gp;
  const n = Math.abs(games);
  const hand =
    games === 0
      ? ""
      : ` ${games > 0 ? row.team : other.team} has ${n} game${n === 1 ? "" : "s"} in hand.`;
  const pts = `${gap} point${gap === 1 ? "" : "s"}`;
  if (inSpot) return gap > 0 ? `${pts} clear of ${other.team}, the first team out.${hand}` : null;
  return gap > 0
    ? `${pts} behind ${other.team} for the last wild card.${hand}`
    : `Level on points with ${other.team} for the last wild card.${hand}`;
}

/** Today's game, if there is one: the first thing a fan opens this page for. */
function Today({ game, team }: { game: GameSummary; team: string }) {
  const home = game.home === team;
  const other = home ? game.away : game.home;
  const mine = home ? game.home_score : game.away_score;
  const theirs = home ? game.away_score : game.home_score;
  const live = game.state === "LIVE" || game.state === "CRIT";
  const done = game.state === "FINAL" || game.state === "OFF";
  const w = live ? game.wp : game.pregame;
  const homeWin = w ? w.home_reg + w.home_ot + w.home_so : null;
  const win = homeWin == null ? null : home ? homeWin : 1 - homeWin;
  return (
    <Link
      to={`/game/${game.id}`}
      className="flex min-h-[56px] flex-wrap items-center gap-x-4 gap-y-1 border-b border-ice-scratch py-3 hover:bg-surface"
    >
      <span
        className={`flex items-center gap-2 text-[14px] font-semibold ${live ? "text-goal" : ""}`}
      >
        {live && <span aria-hidden className="h-2 w-2 rounded-full bg-goal" />}
        {live
          ? liveClock(game)
          : done
            ? `Final${game.last_period_type && game.last_period_type !== "REG" ? `/${game.last_period_type}` : ""}`
            : `Today, ${localTime(game.start_utc)}`}
      </span>
      <span className="display flex items-center gap-2 text-[24px] font-bold leading-none">
        {live || done ? (
          <span className="tabular-nums">
            {team} {mine ?? 0}, {other} {theirs ?? 0}
          </span>
        ) : (
          <>
            {home ? "vs" : "at"} {other}
          </>
        )}
        <TeamLogo team={other} size={30} />
      </span>
      {win != null && !done && (
        <span className="text-[14px] text-ink-soft tabular-nums">
          {team} {pct(win, 0)} to win
        </span>
      )}
      <span className="ml-auto text-[13px] font-semibold text-blue-line">
        {live ? "Follow the game" : done ? "See every goal" : "Game preview"}
      </span>
    </Link>
  );
}

/** Where the team sits among its division, with the playoff line drawn. */
function DivisionTable({
  row,
  all,
  odds,
}: {
  row: StandingsRow;
  all: StandingsRow[];
  odds: TeamOdds[];
}) {
  const rows = all
    .filter((r) => r.division === row.division)
    .sort((a, b) => a.division_rank - b.division_rank);
  return (
    <Section title={row.division} id="div-h">
      <table aria-labelledby="div-h" className="w-full text-[14px]">
        <thead className="text-right text-[12px] text-ink-soft">
          <tr>
            <th className="text-left font-normal">Team</th>
            <th className="font-normal">GP</th>
            <th className="font-normal">Pts</th>
            <th className="font-normal">Playoffs</th>
          </tr>
        </thead>
        <tbody className="text-right tabular-nums">
          {rows.map((r) => {
            const o = odds.find((x) => x.team === r.team);
            return (
              <tr
                key={r.team}
                className={`border-t ${r.division_rank === 4 ? "border-ink/60" : "border-ice-scratch"} ${r.team === row.team ? "bg-surface font-semibold" : ""}`}
              >
                <td className="h-[36px] text-left">
                  <Link
                    to={`/team/${r.team}`}
                    aria-current={r.team === row.team ? "page" : undefined}
                    className="inline-flex align-middle items-center gap-2 hover:underline"
                  >
                    <span className="w-3 text-ink-soft">{r.division_rank}</span>
                    <TeamLogo team={r.team} size={22} />
                    {r.team}
                  </Link>
                </td>
                <td className="text-ink-soft">{r.gp}</td>
                <td>{r.points}</td>
                <td>{oddsText(o?.p_playoffs, { settled: playoffFate(r, all) != null })}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <Link
        to="/standings"
        className="mt-2 inline-flex min-h-[36px] items-center text-[13px] font-semibold text-blue-line hover:underline"
      >
        Full standings
      </Link>
    </Section>
  );
}

/** The last ten finals, newest first, with the record over them. */
function Recent({ games }: { games: RecentGame[] }) {
  const result = (g: RecentGame) =>
    g.goals_for > g.goals_against ? "W" : g.ended_in === "REG" ? "L" : "OTL";
  const tally = { W: 0, L: 0, OTL: 0 };
  for (const g of games) tally[result(g)] += 1;
  return (
    <Section title="Recent results" id="recent-h">
      <p className="-mt-2 mb-2 text-[13px] text-ink-soft">
        <span className="tabular-nums">
          {tally.W}-{tally.L}-{tally.OTL}
        </span>{" "}
        in the last {games.length}
      </p>
      <ul className="text-[14px]">
        {games.map((g) => {
          const r = result(g);
          return (
            <li key={g.game_id} className="border-t border-ice-scratch">
              <Link
                to={`/game/${g.game_id}`}
                className="grid min-h-[36px] grid-cols-[2.6rem_1fr_auto] items-center hover:underline"
              >
                <span
                  className={`display text-[17px] font-bold ${r === "W" ? "text-blue-line" : r === "L" ? "text-goal" : "text-ink-soft"}`}
                >
                  {r}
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
                  {g.ended_in !== "REG" && (
                    <span className="ml-1 text-[12px] text-ink-soft">{g.ended_in}</span>
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

function Section({
  title,
  children,
  id,
}: {
  title: string;
  children: React.ReactNode;
  id: string;
}) {
  return (
    <section aria-labelledby={id} className="pt-10 pb-2">
      <h2 id={id} className="display scroll-mt-4 mb-4 text-[30px] font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}

export default function TeamPage() {
  const abbrev = (useParams().abbrev ?? "").toUpperCase();
  const { data, isLoading, isError, error, refetch } = useTeam(abbrev);
  const league = useStateQuery();
  const row = league.data?.standings.find((r) => r.team === abbrev);
  const phone = useMedia("(width < 40rem)");
  const twoColumns = useMedia("(width >= 48rem)");
  const [ref, width] = useWidth<HTMLDivElement>(720);
  const { team: myTeam, setTeam } = useMyTeam();
  // On phones each list starts with its top few.
  const rootFold = usePhoneFold(4);
  const forFold = usePhoneFold(3);
  const againstFold = usePhoneFold(3);
  const schedFold = usePhoneFold(5);
  const [allPlayers, setAllPlayers] = useState(false);
  useDocumentMeta(
    data ? `${data.team.name} playoff odds` : abbrev,
    data?.odds
      ? `${data.team.name}: ${oddsText(data.odds.p_playoffs)} to make the playoffs.`
      : undefined,
    `/api/og/team/${abbrev}.png`,
  );

  if (isLoading) return <PageLoading label={`Loading ${abbrev}`} />;
  if (isError && !isNotFound(error)) return <Unreachable onRetry={() => void refetch()} />;
  if (!data) return <PageMessage title={`No team called ${abbrev}`} />;

  const t = data.team;
  const cutLine = row ? playoffLine(row, league.data?.standings ?? []) : null;
  const o = data.odds;
  const settled = data.clinch != null && data.clinch.status !== "alive";
  const today = [...(league.data?.tonight ?? []), ...(league.data?.live_games ?? [])].find(
    (g) => g.home === abbrev || g.away === abbrev,
  );
  const history = data.history;
  const toSeries = (k: string) =>
    (history[k] ?? []).map((p) => ({ t: Date.parse(p.t), v: p.value }));
  const spikes: Spike[] = [...data.tremors_for, ...data.tremors_against].flatMap((tr) => {
    const d = tr.deltas.find((x) => x.team === abbrev);
    // A goal that did not move this team's odds (under 0.05 pp) is not part
    // of its season story.
    if (!d || Math.abs(d.d_playoffs) < 0.0005) return [];
    return [
      {
        id: tr.id,
        t: Date.parse(tr.created_at),
        v: d.p_playoffs_after,
        magnitude: tr.magnitude,
        up: d.d_playoffs > 0,
        label: `Magnitude ${magnitude(tr.magnitude)}: ${tr.scorer?.name ?? "Goal"} (${tr.team}), ${pp(d.d_playoffs)} for ${abbrev}`,
      },
    ];
  });
  const hist = data.points_hist.map((b) => ({ label: String(b.x), value: b.p }));
  const seeds = Object.entries(SEED_LABELS).map(([k, label]) => ({
    label: label.replace("Wild card ", "WC").replace(" in division", "").replace("Out", "Out"),
    value: data.seed_dist[k] ?? 0,
    highlight: k === "out" ? false : undefined,
  }));
  const others = data.rooting.filter((r) => !r.involves_team);
  const own = data.rooting.filter((r) => r.involves_team);

  const status =
    data.clinch?.status === "clinched"
      ? "Clinched a playoff spot"
      : data.clinch?.status === "eliminated"
        ? "Eliminated from the playoffs"
        : data.clinch?.magic_number != null
          ? `Magic number ${data.clinch.magic_number}`
          : null;

  return (
    <div className="w-full">
      <TeamBand team={abbrev}>
        <div className="mx-auto grid max-w-6xl grid-cols-[auto_1fr] items-center gap-x-3 px-4 py-4 sm:flex sm:gap-6 sm:py-8 md:px-6">
          <TeamRing
            size={phone ? 140 : 200}
            code={abbrev}
            odds={o?.p_playoffs ?? null}
            text={oddsText(o?.p_playoffs, { settled })}
          />
          <div className="contents sm:block sm:min-w-0 sm:flex-1">
            <div>
              <h1 className="display text-[32px] sm:text-[38px] font-extrabold leading-[0.95] md:text-[60px]">
                {t.name}
              </h1>
              <p className="mt-2 text-[13px] text-ink-soft sm:text-[14px]">
                {t.division} Division, {t.conference} Conference
                <br />
                {t.arena}
              </p>
            </div>
            <div className="col-span-2">
              {(() => {
                const diff = row ? row.gf - row.ga : 0;
                const cells: [string, string, string | null][] = [
                  ...(row && row.gp > 0
                    ? ([
                        [
                          "Record",
                          `${row.w}-${row.l}-${row.otl}`,
                          `${row.points} ${row.points === 1 ? "pt" : "pts"} in ${row.gp} ${row.gp === 1 ? "game" : "games"}`,
                        ],
                        [
                          t.division,
                          ordinal(row.division_rank),
                          row.wildcard_rank != null && row.division_rank > 3
                            ? `${ordinal(row.wildcard_rank)} in the wild-card race`
                            : "in a playoff spot",
                        ],
                        [
                          "Goal differential",
                          `${diff > 0 ? "+" : diff < 0 ? "−" : ""}${Math.abs(diff)}`,
                          `${row.gf} for, ${row.ga} against`,
                        ],
                      ] as [string, string, string | null][])
                    : []),
                  ...(o
                    ? ([
                        ["Division title", oddsText(o.p_division, { settled }), null],
                        [
                          "Stanley Cup",
                          oddsText(o.p_cup, { settled: data.clinch?.status === "eliminated" }),
                          null,
                        ],
                        ["Projected points", String(Math.round(o.exp_points)), null],
                      ] as [string, string, string | null][])
                    : []),
                ];
                if (!cells.length) return null;
                return (
                  <dl className="mt-5 grid max-w-2xl grid-cols-3 border-y border-ice-scratch [&>*:nth-child(n+4)]:border-t [&>*:nth-child(n+4)]:border-ice-scratch [&>*:not(:nth-child(3n+1))]:border-l [&>*:not(:nth-child(3n+1))]:border-ice-scratch">
                    {cells.map(([k, v, sub]) => (
                      <div key={k} className="py-2 pl-3 pr-2 [&:nth-child(3n+1)]:pl-0">
                        <dt className="text-[12px] text-ink-soft">{k}</dt>
                        <dd className="display text-[30px] font-bold leading-none tabular-nums">
                          {v}
                        </dd>
                        {sub && (
                          <dd className="mt-1 text-[12px] leading-snug text-ink-soft tabular-nums">
                            {sub}
                          </dd>
                        )}
                      </div>
                    ))}
                  </dl>
                );
              })()}
              {cutLine && <p className="mt-3 max-w-2xl text-[15px] font-semibold">{cutLine}</p>}
              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px]">
                {status && <span className="font-semibold">{status}</span>}
                <button
                  type="button"
                  aria-pressed={myTeam === abbrev}
                  onClick={() => setTeam(myTeam === abbrev ? null : abbrev)}
                  className="min-h-[44px] font-semibold text-blue-line underline underline-offset-4"
                >
                  {myTeam === abbrev ? "This is my team" : "Make this my team"}
                </button>
                <Link
                  to={`/roster-lab?team=${abbrev}`}
                  className="min-h-[44px] content-center font-semibold text-blue-line underline underline-offset-4"
                >
                  Try a trade
                </Link>
                <Alerts team={abbrev} />
              </div>
            </div>
          </div>
        </div>
      </TeamBand>

      <div className="mx-auto w-full max-w-6xl px-4 pb-12 md:px-6">
        <nav
          aria-label="Team sections"
          className="flex flex-wrap gap-x-5 border-b border-ice-scratch text-[14px] font-semibold text-blue-line [&_a]:content-center [&_a]:min-h-11 [&_a:hover]:underline"
        >
          <a href="#sched-h">Schedule</a>
          <a href="#root-h">Rooting guide</a>
          <a href="#ppa-h">Players</a>
          <a href="#div-h">Standings</a>
        </nav>
        {today && <Today game={today} team={abbrev} />}
        <div ref={ref}>
          <Section title="Odds over the season" id="hist-h">
            <SeasonSeismogram
              width={width}
              points={toSeries("p_playoffs")}
              spikes={spikes}
              label={`${t.name} playoff odds over the season, with the biggest goals for and against`}
            />
            {toSeries("p_playoffs").length > 0 && (
              <p className="mt-2 max-w-[56ch] text-[13px] text-ink-soft">
                Blue spikes mark goals that helped {abbrev}. Red spikes hurt their chances. Taller
                spikes mean bigger swings across the league. Select a spike for the full breakdown.
                {toSeries("p_playoffs").some(
                  (p, i, all) =>
                    i > 0 && MODEL_CHANGES.some((c) => c.at > all[i - 1]!.t && c.at <= p.t),
                ) &&
                  " A dashed line marks a forecast model update: odds before it came from the earlier model."}
              </p>
            )}
          </Section>

          <div className="grid gap-x-10 md:grid-cols-2 lg:grid-cols-3">
            {row && row.gp > 0 && (
              <DivisionTable
                row={row}
                all={league.data?.standings ?? []}
                odds={league.data?.odds ?? []}
              />
            )}
            {(data.recent ?? []).length > 0 && <Recent games={data.recent} />}
            <Section title="Coming up" id="sched-h">
              {data.remaining.length === 0 ? (
                <p className="text-[14px] text-ink-soft">No upcoming games on the schedule.</p>
              ) : (
                <table className="w-full text-[14px]">
                  <thead className="text-left text-[12px] text-ink-soft">
                    <tr>
                      <th className="font-normal">Game</th>
                      <th className="text-right font-normal">Win</th>
                      <th className="w-20 font-normal">
                        <span className="sr-only">Difficulty</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.remaining.slice(0, 10).map((g, i) => (
                      <tr
                        key={g.game_id}
                        className={`border-t border-ice-scratch ${schedFold.item(i)}`}
                      >
                        <td className="py-1.5">
                          <Link
                            to={`/game/${g.game_id}`}
                            className="flex min-h-[24px] items-center gap-1.5 hover:underline"
                          >
                            <span className="w-4 text-ink-soft">{g.home ? "vs" : "at"}</span>
                            <TeamLogo team={g.opponent} size={22} />
                            {g.opponent}
                            <time dateTime={g.start_utc} className="text-ink-soft">
                              {new Date(g.start_utc).toLocaleDateString(undefined, {
                                month: "short",
                                day: "numeric",
                              })}
                              , {localTime(g.start_utc)}
                            </time>
                          </Link>
                        </td>
                        <td className="text-right tabular-nums">{pct(g.p_win, 0)}</td>
                        <td className="pl-3">
                          <div
                            className="h-1.5 rounded-full bg-ice-scratch"
                            role="img"
                            aria-label={`Win probability ${pct(g.p_win)}`}
                          >
                            <div
                              className="h-full rounded-full bg-ink"
                              style={{ width: `${g.p_win * 100}%` }}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {schedFold.more(Math.min(data.remaining.length, 10), "games")}
            </Section>
          </div>

          <Section title="Who to root for this week" id="root-h">
            {data.rooting.length === 0 ? (
              <p className="text-[14px] text-ink-soft">
                No game in the next seven days moves these odds by more than the simulation can
                resolve.
              </p>
            ) : (
              <div className="grid gap-x-10 md:grid-cols-2">
                <div>
                  <h3 className="mb-1 text-[13px] font-semibold text-ink-soft">
                    Around the league
                  </h3>
                  {others.length === 0 && (
                    <p className="py-2 text-[14px] text-ink-soft">
                      No other team's game moves these odds enough to measure.
                    </p>
                  )}
                  <ul className="divide-y divide-ice-scratch">
                    {others.slice(0, 10).map((r, i) => (
                      <li key={r.game_id} className={`py-2 text-[14px] ${rootFold.item(i)}`}>
                        <div className="flex items-baseline justify-between gap-2">
                          <span>
                            <span className="font-semibold">Root for {r.root_for}</span> in{" "}
                            <Link
                              to={`/game/${r.game_id}`}
                              className="text-blue-line underline underline-offset-4"
                            >
                              {r.away} at {r.home}
                            </Link>{" "}
                            <span className="text-ink-soft">
                              {localTime(r.start_utc, { weekday: "short" })}
                            </span>
                          </span>
                          <span className="whitespace-nowrap tabular-nums">
                            {pp(Math.abs(r.impact))}
                          </span>
                        </div>
                        <div className="text-[12px] text-ink-soft">
                          Best: {outcomeText(r, r.best_outcome)}. Worst:{" "}
                          {outcomeText(r, r.worst_outcome)}.
                        </div>
                      </li>
                    ))}
                  </ul>
                  {rootFold.more(Math.min(others.length, 10), "games")}
                </div>
                {own.length > 0 && (
                  <div>
                    <h3 className="mb-1 text-[13px] font-semibold text-ink-soft max-md:mt-5">
                      {abbrev} games
                    </h3>
                    <ul className="divide-y divide-ice-scratch">
                      {own.map((r) => (
                        <li key={r.game_id} className="flex justify-between py-2 text-[14px]">
                          <span>
                            <Link
                              to={`/game/${r.game_id}`}
                              className="font-semibold text-blue-line hover:underline"
                            >
                              {r.away} at {r.home}
                            </Link>{" "}
                            {localTime(r.start_utc, { weekday: "short" })}
                          </span>
                          <span className="whitespace-nowrap tabular-nums">
                            {pp(Math.abs(r.impact))} swing
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </Section>

          <div className="grid gap-x-10 md:grid-cols-2">
            <Section title="Biggest goals for" id="for-h">
              <ul className="divide-y divide-ice-scratch">
                {withoutRepeats(data.tremors_for).map((tr, i) => (
                  <li key={tr.id} className={forFold.item(i)}>
                    <TremorLine t={tr} myTeam={abbrev} focus={abbrev} />
                  </li>
                ))}
                {data.tremors_for.length === 0 && (
                  <li className="text-[14px] text-ink-soft">None yet this season.</li>
                )}
              </ul>
              {forFold.more(data.tremors_for.length, "goals")}
            </Section>
            <Section title="Biggest goals against" id="against-h">
              <ul className="divide-y divide-ice-scratch">
                {withoutRepeats(data.tremors_against).map((tr, i) => (
                  <li key={tr.id} className={againstFold.item(i)}>
                    <TremorLine t={tr} myTeam={abbrev} focus={abbrev} />
                  </li>
                ))}
                {data.tremors_against.length === 0 && (
                  <li className="text-[14px] text-ink-soft">None yet this season.</li>
                )}
              </ul>
              {againstFold.more(data.tremors_against.length, "goals")}
            </Section>
          </div>

          <div className="grid gap-x-10 md:grid-cols-2">
            <Section title="Final points, simulated" id="pts-h">
              <Bars
                data={hist}
                width={Math.min(twoColumns ? (width - 40) / 2 : width, 460)}
                ariaLabel="Distribution of final points"
                showEvery={5}
                formatValue={(v) => pct(v)}
              />
            </Section>
            <Section title="Where they finish" id="seed-h">
              <Bars
                data={seeds}
                width={Math.min(twoColumns ? (width - 40) / 2 : width, 460)}
                ariaLabel="Distribution of playoff seed"
                formatValue={(v) => pct(v, 0)}
              />
            </Section>
          </div>

          <Section title="Playoff Probability Added" id="ppa-h">
            <p className="-mt-2 mb-3 max-w-[60ch] text-[13px] text-ink-soft">
              How many percentage points each player's goals and assists have added to {abbrev}'s
              playoff odds.
            </p>
            <table className="w-full text-[14px]">
              <thead className="text-left text-[12px] text-ink-soft">
                <tr>
                  <th className="font-normal">Player</th>
                  <th className="text-right font-normal">
                    <abbr title="Goals" className="no-underline">
                      G
                    </abbr>
                  </th>
                  <th className="text-right font-normal">
                    <abbr title="Assists" className="no-underline">
                      A
                    </abbr>
                  </th>
                  <th className="text-right font-normal">PPA</th>
                  <th className="text-right font-normal">Assist PPA</th>
                </tr>
              </thead>
              <tbody>
                {(allPlayers ? data.players : data.players.slice(0, 10)).map((p) => (
                  <tr key={p.player.id} className="border-t border-ice-scratch">
                    <td className="py-1.5">
                      <Link
                        to={`/player/${p.player.id}`}
                        className="inline-flex align-middle items-center gap-2 underline-offset-4 hover:underline"
                      >
                        <Headshot
                          playerId={p.player.id}
                          name={p.player.name}
                          team={abbrev}
                          season={seasonOf(new Date().toISOString().slice(0, 10))}
                          size={34}
                        />
                        {p.player.name}
                      </Link>
                    </td>
                    <td className="text-right tabular-nums">{p.goals}</td>
                    <td className="text-right tabular-nums">{p.assists}</td>
                    <td className="text-right tabular-nums">{pp(p.ppa)}</td>
                    <td className="text-right tabular-nums text-ink-soft">{pp(p.assist_ppa)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!allPlayers && data.players.length > 10 && (
              <button
                type="button"
                onClick={() => setAllPlayers(true)}
                className="mt-3 min-h-[44px] rounded-[var(--radius)] border border-ice-scratch px-4 text-[14px] font-semibold hover:bg-ice-land"
              >
                Show all {data.players.length} players
              </button>
            )}
            {data.players.length === 0 && (
              <p className="text-[14px] text-ink-soft">No goals yet this season.</p>
            )}
          </Section>
          <details className="group pt-10">
            <summary className="display cursor-pointer text-[22px] font-bold text-ink-soft">
              Embed these odds on your site
            </summary>
            <p className="mt-3 text-[14px] text-ink-soft">
              A live gauge for your site or blog. It refreshes every minute.
            </p>
            <pre
              tabIndex={0}
              className="mt-2 overflow-x-auto rounded-[var(--radius)] bg-ice-land p-3 text-[12px]"
            >
              {`<iframe src="${typeof window !== "undefined" ? window.location.origin : ""}/embed/${abbrev}" width="320" height="130" style="border:0" title="${t.name} playoff odds"></iframe>`}
            </pre>
          </details>
        </div>
      </div>
    </div>
  );
}
