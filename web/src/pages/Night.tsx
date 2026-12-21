import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageMessage } from "../components/PageMessage";
import { Link, useParams } from "react-router";
import { api, useNights, useRecap, useStateQuery } from "../api/client";
import type { GameSummary, ReplayBundleOut, StateResponse } from "../api/types.gen";
import { startReplay } from "../live/bootstrap";
import { useClock } from "../live/clock";
import { useLive } from "../live/store";
import { MapView } from "../map/MapView";
import { Seismograph } from "../seismo/Seismograph";
import { TonightPanel } from "../panels/TonightPanel";
import { TremorFeed } from "../panels/TremorFeed";
import { TeamLogo } from "../components/TeamLogo";
import { SidePanels } from "../panels/SidePanels";
import { liveClock, localTime, longDate, pct } from "../lib/format";
import { useDocumentMeta } from "../lib/meta";
import { seasonOf, todayEastern } from "../lib/season";
import { PageLoading } from "../components/PageLoading";

/** A real calendar date as YYYY-MM-DD (2026-13-40 would roll into 2027). */
function realDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!));
  return d.toISOString().slice(0, 10) === s;
}

/** Previous and next nights with a replay, and the season calendar. */
function NightNav({ date }: { date: string }) {
  const season = seasonOf(date);
  const { data: nights = [] } = useNights(season);
  const dates = nights.map((n) => n.night_date).sort();
  const prev = [...dates].reverse().find((d) => d < date);
  const next = dates.find((d) => d > date);
  const link = "font-semibold text-blue-line underline-offset-4 hover:underline";
  return (
    <nav aria-label="Other nights" className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
      {prev && (
        <Link to={`/night/${prev}`} className={link}>
          Previous night
        </Link>
      )}
      <Link to={`/nights?season=${season}`} className={link}>
        All nights
      </Link>
      {next && (
        <Link to={`/night/${next}`} className={link}>
          Next night
        </Link>
      )}
    </nav>
  );
}

type Status = "loading" | "ready" | "missing";

const FINISHED = new Set(["FINAL", "OFF"]);
const UPCOMING = new Set(["FUT", "PRE", "PPD"]);

function homeWin(g: GameSummary): number | null {
  const p = g.wp ?? (UPCOMING.has(g.state) ? g.pregame : null);
  return p ? p.home_reg + p.home_ot + p.home_so : null;
}

/** One game on the scoreboard: a line per team, and where it stands. */
function ScoreCard({ g }: { g: GameSummary }) {
  const done = FINISHED.has(g.state);
  const live = !done && !UPCOMING.has(g.state);
  const p = homeWin(g);
  const scored = (live || done) && g.home_score != null && g.away_score != null;
  const status = live
    ? liveClock(g)
    : done
      ? `Final${g.last_period_type && g.last_period_type !== "REG" ? `/${g.last_period_type}` : ""}`
      : g.state === "PPD"
        ? "Postponed"
        : localTime(g.start_utc);
  const row = (team: string, score: number | null, chance: number | null, lost: boolean) => (
    <span className={`flex min-h-[44px] items-center gap-3 ${done && lost ? "text-ink-soft" : ""}`}>
      <TeamLogo team={team} size={38} />
      <span className="display text-[26px] font-bold leading-none">{team}</span>
      {!done && chance != null && (
        <span className="text-[13px] text-ink-soft tabular-nums">{pct(chance, 0)}</span>
      )}
      {scored && (
        <span className="display ml-auto text-[32px] font-extrabold leading-none tabular-nums">
          {score}
        </span>
      )}
    </span>
  );
  return (
    <Link
      to={`/game/${g.id}`}
      className="block rounded-[var(--radius)] border border-ice-scratch bg-surface px-4 py-3 hover:border-ink-soft"
    >
      <span className="flex items-center justify-between gap-3 text-[13px]">
        <span
          className={`flex items-center gap-1.5 font-semibold tabular-nums ${live ? "text-goal" : ""}`}
        >
          {live && <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-goal" />}
          {status}
        </span>
        <span className="truncate text-ink-soft">{g.venue}</span>
      </span>
      <span className="mt-1 block">
        {row(
          g.away,
          g.away_score,
          p == null ? null : 1 - p,
          (g.away_score ?? 0) < (g.home_score ?? 0),
        )}
        {row(g.home, g.home_score, p, (g.home_score ?? 0) < (g.away_score ?? 0))}
      </span>
    </Link>
  );
}

/** The night's games before its replay exists: times, odds, and scores so far. */
function NightSchedule({ date }: { date: string }) {
  const games = useQuery({
    queryKey: ["games", date],
    queryFn: () => api<GameSummary[]>(`/games?date=${date}`),
    refetchInterval: 30_000,
  });
  // The schedule carries pregame odds only; games on now take their current
  // odds, or none, from the live league state.
  const league = useStateQuery();
  const liveNow = new Map((league.data?.live_games ?? []).map((g) => [g.id, g]));
  // Games on now lead, then the ones still to come, then finals.
  const order = (g: GameSummary) => (FINISHED.has(g.state) ? 2 : UPCOMING.has(g.state) ? 1 : 0);
  const list = [...(games.data ?? [])].sort(
    (a, b) => order(a) - order(b) || Date.parse(a.start_utc) - Date.parse(b.start_utc),
  );
  const finished = list.every((g) => FINISHED.has(g.state));
  const chances = list.some((g) => !FINISHED.has(g.state) && homeWin(g) != null);
  const today = date === todayEastern();
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 md:px-6 md:py-12">
      <h1 className="display text-[38px] font-extrabold leading-none sm:text-[60px]">
        {today ? "Scores" : longDate(date)}
      </h1>
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <p className="text-[15px] text-ink-soft">
          {today ? `${longDate(date)}. ` : ""}
          {chances ? "Percentages are each team's chance to win." : ""}
        </p>
        <NightNav date={date} />
      </div>
      {games.isLoading ? (
        <p className="mt-6 text-ink-soft">Loading the schedule</p>
      ) : games.isError && !games.data ? (
        <div className="mt-6">
          <p>The schedule could not load.</p>
          <button
            type="button"
            className="min-h-11 font-semibold text-blue-line underline"
            onClick={() => void games.refetch()}
          >
            Try again
          </button>
        </div>
      ) : list.length === 0 ? (
        <p className="mt-6 text-ink-soft">No games are listed for this date.</p>
      ) : (
        <>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((g) => (
              <li key={g.id}>
                <ScoreCard g={liveNow.get(g.id) ?? g} />
              </li>
            ))}
          </ul>
          <p className="mt-6 text-[14px] text-ink-soft">
            {finished
              ? "All games are final. The replay is unavailable."
              : "The replay appears here once every game is final."}{" "}
            <Link
              to="/"
              className="font-semibold text-blue-line underline-offset-4 hover:underline"
            >
              Go to the live map
            </Link>
          </p>
        </>
      )}
    </div>
  );
}

export default function NightPage() {
  const params = useParams();
  const date = params.date === "today" || !params.date ? todayEastern() : params.date;
  if (!realDate(date))
    return (
      <PageMessage title="No such date" link={{ to: "/nights", label: "Browse every night" }}>
        Night addresses look like /night/2026-10-24.
      </PageMessage>
    );
  return <NightReplay key={date} date={date} />;
}

function ReplayActions({ bundle }: { bundle: ReplayBundleOut }) {
  const player = useClock((s) => s.player);
  const t = useClock((s) => s.replayT);
  const next = bundle.frames.find((f) => f.t > t && f.message.type === "tremor");
  // Land just before the moment and keep playing, so the goal arrives through
  // normal playback and its shockwave and magnitude show on the map (a seek
  // applies frames silently).
  const seek = (position: number) => {
    if (!player) return;
    player.seek(Math.max(0, position - 1));
    player.play();
    useClock.getState().setPlaying(true);
  };
  return (
    <div className="flex items-center justify-end border-t border-ice-scratch bg-surface px-4 py-2 md:px-6 lg:absolute lg:right-3 lg:bottom-full lg:z-10 lg:mb-3 lg:border-0 lg:bg-transparent lg:p-0">
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => seek(0)}
          className="min-h-10 rounded-[var(--radius)] border border-ice-scratch bg-surface px-4 text-[13px] font-semibold hover:bg-ice-land"
        >
          Restart
        </button>
        <button
          type="button"
          disabled={!next}
          onClick={() => next && seek(next.t)}
          className="min-h-10 rounded-[var(--radius)] bg-ink px-4 text-[13px] font-semibold text-ice hover:bg-blue-line hover:text-surface disabled:cursor-default disabled:opacity-50"
        >
          Next goal
        </button>
      </div>
    </div>
  );
}

function NightReplay({ date }: { date: string }) {
  const [status, setStatus] = useState<Status>("loading");
  const loaded = useLive((s) => s.loaded);
  const [bundle, setBundle] = useState<ReplayBundleOut | null>(null);
  // Ask for a replay and recap only if the night has one; tonight's games and
  // future nights would otherwise log two failed requests on every visit.
  const season = seasonOf(date);
  const nights = useNights(season);
  const known = nights.data?.some((n) => n.night_date === date);
  const recap = useRecap(date, known === true);
  useDocumentMeta(
    known === false ? `NHL scores, ${longDate(date)}` : `${longDate(date)} replay`,
    known === false
      ? `Scores, start times, and win chances for ${longDate(date)}.`
      : `Every goal of ${longDate(date)} and how far it moved the playoff race.`,
  );

  useEffect(() => {
    // Wait for the list of recorded nights; if it fails to load, try anyway.
    if (nights.isPending || known === false) return;
    let cancelled = false;
    let stop: (() => void) | null = null;
    (async () => {
      try {
        const [state, bundle] = await Promise.all([
          api<StateResponse>("/state"),
          api<ReplayBundleOut>(`/replay/${date}`),
        ]);
        if (cancelled) return;
        useLive.getState().bootstrap(state);
        const player = startReplay(state, bundle, { speed: 20, loop: false, autoplay: true });
        useLive.setState({ mode: "demo", replay: null });
        stop = () => player.pause();
        setBundle(bundle);
        setStatus("ready");
      } catch {
        if (!cancelled) setStatus("missing");
      }
    })();
    return () => {
      cancelled = true;
      stop?.();
      useClock.getState().setLive();
    };
  }, [date, nights.isPending, known]);

  if (status === "missing" || known === false) return <NightSchedule date={date} />;

  return (
    <div className="night-page flex flex-1 flex-col">
      {/* Full-width rule, contents in the header's column so the title lines
        up with the logo. The header already says this is a replay. */}
      <header className="border-b border-ice-scratch">
        <div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-x-4 gap-y-2 px-4 py-4 md:px-6 lg:max-w-none">
          <div>
            <h1 className="display text-[38px] font-bold md:text-[48px]">{longDate(date)}</h1>
            <p className="mt-2 text-[14px] text-ink-soft">
              Replay the goals and track the change in playoff odds.
            </p>
          </div>
          <NightNav date={date} />
        </div>
      </header>
      <section
        aria-label="Night replay"
        className="night-stage grid lg:grid-cols-[minmax(0,1fr)_360px]"
      >
        <div className="night-map relative min-w-0 flex-1 lg:col-start-1 lg:row-start-1">
          {loaded && status === "ready" ? <MapView /> : <PageLoading label="Loading the night" />}
        </div>
        <div className="night-transport relative order-1 min-w-0 lg:col-start-1 lg:row-start-2">
          {bundle && <ReplayActions bundle={bundle} />}
          <Seismograph />
        </div>
        <aside className="night-rail order-2 min-w-0 border-t border-ice-scratch lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:w-[360px] lg:border-t-0 lg:border-l">
          <SidePanels label="Games" sticky>
            <TonightPanel />
            <TremorFeed />
          </SidePanels>
        </aside>
      </section>
      {recap.data && (
        <article
          aria-labelledby="night-recap-h"
          className="order-2 border-t border-ice-scratch bg-surface py-8 md:py-12"
        >
          <div className="mx-auto grid max-w-6xl gap-6 px-4 md:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.65fr)] lg:gap-12">
            <div>
              <h2
                id="night-recap-h"
                className="display max-w-[24ch] text-[38px] font-bold leading-[1.08] md:text-[48px]"
              >
                {recap.data.headline}
              </h2>
            </div>
            <div className="max-w-[70ch] space-y-4 text-[15px] leading-relaxed">
              {recap.data.body.split(/\n\s*\n/).map((para, i) => (
                <p key={i}>{para}</p>
              ))}
            </div>
          </div>
        </article>
      )}
    </div>
  );
}
