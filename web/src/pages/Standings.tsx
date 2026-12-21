import { Link, useSearchParams } from "react-router";
import { useStateQuery } from "../api/client";
import type { StandingsRow, TeamOdds } from "../api/types.gen";
import { TeamLogo } from "../components/TeamLogo";
import { PageLoading } from "../components/PageLoading";
import { Unreachable } from "../components/PageMessage";
import { oddsText, playoffFate } from "../lib/odds";
import { useDocumentMeta } from "../lib/meta";
import { useMyTeam } from "../lib/myTeam";
import { DIVISIONS, TEAMS } from "../lib/teams";

const CONFERENCES = ["Eastern", "Western"] as const;
const VIEWS = [
  { id: "division", label: "Division" },
  { id: "wildcard", label: "Wild card" },
  { id: "conference", label: "Conference" },
  { id: "league", label: "League" },
] as const;
type View = (typeof VIEWS)[number]["id"];

// On phones, stack the record below the team code to make room for odds.
const COL = "hidden w-11 py-2 font-normal";
const CELL = "hidden py-2.5 text-ink-soft";
const NAMES: Record<string, string> = Object.fromEntries(TEAMS.map((t) => [t.abbrev, t.name]));

/** In a playoff position today: top three in the division or a top-two wild card. */
const inPosition = (r: StandingsRow) =>
  r.division_rank <= 3 || (r.wildcard_rank != null && r.wildcard_rank >= 1 && r.wildcard_rank <= 2);

function Table({
  title,
  rows,
  odds,
  all,
  rank,
  cutAfter,
  markPosition = false,
  heading: Heading = "h3",
}: {
  title: string;
  rows: StandingsRow[];
  odds: Record<string, TeamOdds>;
  /** The whole league, to tell a settled race from a near-certain one. */
  all: StandingsRow[];
  rank: (r: StandingsRow) => number | string;
  /** Draw the playoff line under this many rows. */
  cutAfter?: number;
  /** Where the line cannot be drawn (conference, league), mark each team in a spot. */
  markPosition?: boolean;
  heading?: "h2" | "h3";
}) {
  const myTeam = useMyTeam((s) => s.team);
  const form = all.some((r) => r.streak);
  const id = `t-${title.replace(/\W+/g, "-")}`;
  return (
    <section aria-labelledby={id}>
      <Heading
        id={id}
        className={
          Heading === "h2"
            ? "display border-b border-ink pb-2 text-[30px] font-bold"
            : "display text-[24px] font-bold"
        }
      >
        {title}
      </Heading>
      <table aria-labelledby={id} className="mt-2 w-full text-[14px]">
        <thead>
          <tr className="border-b border-ice-scratch text-right text-[12px] text-ink-soft">
            <th className="w-10 py-2 text-left font-normal">
              <span className="sr-only">Rank</span>
            </th>
            <th className="py-2 text-left font-normal">Team</th>
            <th className="w-8 py-2 font-normal sm:w-11">GP</th>
            <th className={`${COL} sm:table-cell`}>W</th>
            <th className={`${COL} sm:table-cell`}>L</th>
            <th className={`${COL} sm:table-cell`}>OTL</th>
            <th className="w-8 py-2 font-normal sm:w-12">Pts</th>
            <th className="hidden w-14 py-2 font-normal lg:table-cell">
              <abbr title="Points percentage" className="no-underline">
                P%
              </abbr>
            </th>
            <th className={`${COL} lg:table-cell`}>
              <abbr title="Regulation wins, the first tiebreaker" className="no-underline">
                RW
              </abbr>
            </th>
            <th className={`${COL} lg:table-cell`}>
              <abbr title="Goal differential" className="no-underline">
                Diff
              </abbr>
            </th>
            {form && (
              <>
                <th className={`${COL} w-16 lg:table-cell`}>
                  <abbr title="Record in the last ten games" className="no-underline">
                    L10
                  </abbr>
                </th>
                <th className={`${COL} lg:table-cell`}>
                  <abbr title="Current streak" className="no-underline">
                    Strk
                  </abbr>
                </th>
              </>
            )}
            <th className="w-20 py-2 font-normal md:w-40">Playoffs</th>
            <th className={`${COL} w-16 md:table-cell`}>Division</th>
            <th className={`${COL} w-16 min-[360px]:table-cell`}>Cup</th>
          </tr>
        </thead>
        <tbody className="text-right tabular-nums">
          {rows.map((r, i) => {
            const o = odds[r.team];
            const fate = playoffFate(r, all);
            const diff = r.gf - r.ga;
            const line = cutAfter != null && i === cutAfter - 1;
            return (
              <tr
                key={r.team}
                className={`border-b hover:bg-surface ${line ? "border-ink/60" : "border-ice-scratch"} ${r.team === myTeam ? "bg-surface font-semibold" : ""}`}
              >
                <td className="py-2.5 text-left text-ink-soft">
                  {rank(r)}
                  {markPosition && inPosition(r) && (
                    <span className="sr-only">, in a playoff spot</span>
                  )}
                </td>
                <td className="py-1 text-left">
                  <Link
                    to={`/team/${r.team}`}
                    className="flex min-h-[40px] items-center gap-2 hover:underline"
                  >
                    {markPosition && (
                      <span
                        aria-hidden
                        className={`h-5 w-1 shrink-0 rounded-full ${inPosition(r) ? "bg-ink" : "bg-transparent"}`}
                      />
                    )}
                    <TeamLogo team={r.team} size={30} />
                    <span className="flex flex-col leading-tight sm:hidden">
                      <span className="display text-[17px] font-bold">{r.team}</span>
                      <span className="text-[12px] text-ink-soft tabular-nums">
                        {r.w}-{r.l}-{r.otl}
                      </span>
                    </span>
                    <span className="hidden whitespace-nowrap sm:inline">
                      {NAMES[r.team] ?? r.team}
                    </span>
                  </Link>
                </td>
                <td className="py-2.5 text-ink-soft">{r.gp}</td>
                <td className={`${CELL} sm:table-cell`}>{r.w}</td>
                <td className={`${CELL} sm:table-cell`}>{r.l}</td>
                <td className={`${CELL} sm:table-cell`}>{r.otl}</td>
                <td className="py-2.5 font-semibold">{r.points}</td>
                <td className={`${CELL} lg:table-cell`}>
                  {r.gp > 0 ? r.points_pct.toFixed(3).replace(/^0/, "") : "-"}
                </td>
                <td className={`${CELL} lg:table-cell`}>{r.rw}</td>
                <td className={`${CELL} lg:table-cell`}>
                  {diff > 0 ? `+${diff}` : diff < 0 ? `−${-diff}` : "0"}
                </td>
                {form && (
                  <>
                    <td className={`${CELL} lg:table-cell`}>
                      {r.l10_w != null ? `${r.l10_w}-${r.l10_l}-${r.l10_otl}` : "-"}
                    </td>
                    <td className={`${CELL} lg:table-cell`}>{r.streak ?? "-"}</td>
                  </>
                )}
                <td className="py-2.5">
                  <div className="flex items-center justify-end gap-3">
                    <div
                      className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-ice-scratch md:block"
                      aria-hidden
                    >
                      <div
                        className="h-full bg-ink"
                        style={{ width: `${(o?.p_playoffs ?? 0) * 100}%` }}
                      />
                    </div>
                    <span className="w-14">
                      {oddsText(o?.p_playoffs, { settled: fate != null }) || "-"}
                    </span>
                  </div>
                </td>
                <td className={`${CELL} md:table-cell`}>
                  {oddsText(o?.p_division, { settled: fate === "out" }) || "-"}
                </td>
                <td className={`${CELL} min-[360px]:table-cell`}>
                  {oddsText(o?.p_cup, { settled: fate === "out" }) || "-"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

/** First-round series as the standings stand: the division winner with
 * the better conference rank meets the second wild card, the other meets
 * the first, and second plays third in each division. */
function FirstRound({ conf, rows }: { conf: string; rows: StandingsRow[] }) {
  const divs = DIVISIONS.filter((d) => d.conference === conf).map((d) => d.name);
  const at = (division: string, rank: number) =>
    rows.find((r) => r.division === division && r.division_rank === rank);
  const wildCard = (n: number) =>
    rows.find((r) => r.conference === conf && r.division_rank > 3 && r.wildcard_rank === n);
  const winners = divs
    .map((d) => at(d, 1))
    .filter((r): r is StandingsRow => !!r)
    .sort((a, b) => a.conference_rank - b.conference_rank);
  if (winners.length < 2 || winners.some((w) => w.gp === 0)) return null;
  // Seeds the way the league writes them: M1, A2, WC1.
  const [d0, d1] = [winners[0]!.division, winners[1]!.division];
  const series: [StandingsRow | undefined, StandingsRow | undefined, string, string][] = [
    [winners[0], wildCard(2), `${d0[0]}1`, "WC2"],
    [at(d0, 2), at(d0, 3), `${d0[0]}2`, `${d0[0]}3`],
    [winners[1], wildCard(1), `${d1[0]}1`, "WC1"],
    [at(d1, 2), at(d1, 3), `${d1[0]}2`, `${d1[0]}3`],
  ];
  const side = (r: StandingsRow | undefined, seed: string) =>
    r ? (
      <Link to={`/team/${r.team}`} className="flex min-h-[36px] items-center gap-2 hover:underline">
        <TeamLogo team={r.team} size={28} />
        <span className="display text-[19px] font-bold">{r.team}</span>
        <span className="text-[12px] text-ink-soft tabular-nums">
          {seed}, {r.points} pts
        </span>
      </Link>
    ) : (
      <span className="text-ink-soft">To be decided</span>
    );
  return (
    <section aria-label={`${conf} first round if the playoffs started today`}>
      <h3 className="display text-[24px] font-bold">If the playoffs started today</h3>
      <ul className="mt-2 grid gap-x-8 sm:grid-cols-2">
        {series.map(([a, b, sa, sb], i) => (
          <li
            key={i}
            className="flex flex-wrap items-center gap-x-3 border-t border-ice-scratch py-1.5"
          >
            {side(a, sa)}
            <span className="text-[13px] text-ink-soft">vs</span>
            {side(b, sb)}
          </li>
        ))}
      </ul>
    </section>
  );
}

const NOTES: Record<View, string> = {
  division: "The top three in each division make the playoffs. The darker line marks third place.",
  wildcard:
    "How the NHL decides the field: the top three in each division, then two wild cards per conference. The darker line marks the last wild card.",
  conference:
    "Each conference by points. A dark bar marks a team in a playoff spot today, as a division top-three team or a wild card.",
  league:
    "All 32 teams by points. A dark bar marks a team in a playoff spot today, as a division top-three team or a wild card.",
};

export default function StandingsPage() {
  const { data, isPending, isError, refetch } = useStateQuery();
  const [params, setParams] = useSearchParams();
  const view = (VIEWS.find((v) => v.id === params.get("view"))?.id ?? "division") as View;
  useDocumentMeta(
    "Standings",
    "NHL standings by division, wild card, conference, and league, with every team's playoff and Stanley Cup odds.",
  );
  if (isPending) return <PageLoading label="Loading the standings" />;
  if (isError || !data) return <Unreachable onRetry={() => void refetch()} />;
  const odds = Object.fromEntries(data.odds.map((o) => [o.team, o]));
  const st = data.standings;
  const byRank = (key: "conference_rank" | "league_rank") => (a: StandingsRow, b: StandingsRow) =>
    a[key] - b[key];
  const inDivision = (d: string) =>
    st.filter((r) => r.division === d).sort((a, b) => a.division_rank - b.division_rank);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 md:px-6 md:py-12">
      <h1 className="display text-[38px] font-extrabold leading-none sm:text-[60px]">Standings</h1>
      <p className="mt-3 max-w-[60ch] text-[15px] text-ink-soft">
        Where every team stands, and its odds of making the playoffs and winning the Cup.
      </p>
      <div
        role="tablist"
        aria-label="Standings view"
        className="mt-5 flex justify-between sm:justify-start sm:gap-1"
      >
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            role="tab"
            aria-selected={view === v.id}
            onClick={() =>
              setParams(v.id === "division" ? {} : { view: v.id }, {
                replace: true,
                preventScrollReset: true,
              })
            }
            className={`min-h-[44px] rounded-[var(--radius)] px-1.5 text-[13px] min-[375px]:px-3 min-[375px]:text-[14px] sm:px-3.5 ${view === v.id ? "bg-ink font-semibold text-ice" : "text-ink-soft hover:bg-ice-land hover:text-ink"}`}
          >
            {v.label}
          </button>
        ))}
      </div>
      <p className="mt-3 max-w-[70ch] text-[13px] text-ink-soft">{NOTES[view]}</p>

      {view === "league" ? (
        <div className="mt-8">
          <Table
            title="League"
            heading="h2"
            rows={[...st].sort(byRank("league_rank"))}
            odds={odds}
            all={st}
            rank={(r) => r.league_rank}
            markPosition
          />
        </div>
      ) : (
        CONFERENCES.map((conf) => {
          if (view === "conference")
            return (
              <div key={conf} className="mt-7">
                <Table
                  heading="h2"
                  title={`${conf} Conference`}
                  rows={st.filter((r) => r.conference === conf).sort(byRank("conference_rank"))}
                  odds={odds}
                  all={st}
                  rank={(r) => r.conference_rank}
                  markPosition
                />
              </div>
            );
          const divisions = DIVISIONS.filter((d) => d.conference === conf);
          return (
            <section key={conf} aria-labelledby={`conf-${conf}`} className="mt-7">
              <h2
                id={`conf-${conf}`}
                className="display border-b border-ink pb-2 text-[30px] font-bold"
              >
                {conf} Conference
              </h2>
              <div className="mt-5 space-y-8">
                {view === "division" &&
                  divisions.map((d) => (
                    <Table
                      key={d.name}
                      title={d.name}
                      rows={inDivision(d.name)}
                      odds={odds}
                      all={st}
                      rank={(r) => r.division_rank}
                      cutAfter={3}
                    />
                  ))}
                {view === "wildcard" && (
                  <>
                    <FirstRound conf={conf} rows={st} />
                    {divisions.map((d) => (
                      <Table
                        key={d.name}
                        title={d.name}
                        rows={inDivision(d.name).slice(0, 3)}
                        odds={odds}
                        all={st}
                        rank={(r) => r.division_rank}
                      />
                    ))}
                    <Table
                      title={`${conf} wild card`}
                      rows={st
                        .filter((r) => r.conference === conf && r.division_rank > 3)
                        .sort((a, b) => (a.wildcard_rank ?? 99) - (b.wildcard_rank ?? 99))}
                      odds={odds}
                      all={st}
                      rank={(r) =>
                        r.wildcard_rank && r.wildcard_rank <= 2
                          ? `WC${r.wildcard_rank}`
                          : (r.wildcard_rank ?? "")
                      }
                      cutAfter={2}
                    />
                  </>
                )}
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}
