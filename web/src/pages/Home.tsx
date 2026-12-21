import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { MapView } from "../map/MapView";
import { Seismograph } from "../seismo/Seismograph";
import { TremorFeed } from "../panels/TremorFeed";
import { TonightPanel } from "../panels/TonightPanel";
import { MyTeamPicker } from "../panels/MyTeamPicker";
import { ConnectionNote } from "../panels/ConnectionNote";
import { PageLoading } from "../components/PageLoading";
import { RecapCard } from "../panels/RecapCard";
import { SidePanels } from "../panels/SidePanels";
import { ComingUpTonight } from "../panels/ComingUp";
import { useLiveBootstrap } from "../live/bootstrap";
import { Tour } from "../tour/Tour";
import { useTour } from "../tour/store";
import { useLive } from "../live/store";
import { useMedia } from "../lib/useMedia";
import { useMyTeam } from "../lib/myTeam";
import { duration, monthDay, pp } from "../lib/format";
import { oddsText } from "../lib/odds";

/** Re-renders every 30 s so a countdown stays current. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** The page's title block. Between nights it says plainly that the map is a
 * recorded night and when the next live game starts; it keeps one height
 * from first paint so nothing below it moves when the data arrives. */
function TonightContext() {
  const games = useLive((s) => s.games);
  const tonight = useLive((s) => s.tonight);
  const mode = useLive((s) => s.mode);
  const replay = useLive((s) => s.replay);
  const loaded = useLive((s) => s.loaded);
  const myTeam = useMyTeam((s) => s.team);
  const odds = useLive((s) => (myTeam ? s.odds[myTeam] : undefined));
  const initial = useLive((s) => (myTeam ? s.oddsDayStart[myTeam] : undefined));
  const now = useNow();
  const live = tonight.filter((id) => ["LIVE", "CRIT"].includes(games[id]?.state ?? "")).length;
  const replaying = mode === "demo" && replay;
  const next = replay?.next_live_utc ? Date.parse(replay.next_live_utc) - now : null;
  return (
    // The band runs edge to edge like the map, and the title lines up with
    // the logo and the map's left edge; on wide screens the controls sit over
    // the side panel, lined up with the games list below them.
    <div
      className={`border-b border-ice-scratch transition-colors ${replaying ? "bg-ice-land" : ""}`}
      data-tour="status"
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 md:px-6 lg:max-w-none lg:flex-nowrap lg:items-stretch lg:gap-0 lg:p-0">
        <div className="min-w-0 lg:flex-1 lg:py-3 lg:pr-6 lg:pl-6 flex items-center justify-between gap-3">
          <div>
            <h1 className="display flex flex-wrap items-baseline gap-x-3 text-[23px] min-[375px]:text-[28px] sm:text-[30px] font-bold">
              {replaying ? `${monthDay(replay.night_date)}, replayed` : "Tonight's playoff race"}
            </h1>
            <p className="mt-1.5 min-h-[18px] text-[13px] text-ink/80">
              {!loaded ? null : replaying ? (
                <>
                  No games live. You're watching a replay.
                  {next != null && next > 0 && (
                    <>
                      {next < 90_000
                        ? " The next live game starts any minute."
                        : ` Next live game in ${duration(next)}.`}
                    </>
                  )}{" "}
                  <Link
                    to="/night/today"
                    className="font-semibold text-blue-line underline-offset-2 hover:underline"
                  >
                    Tonight's schedule
                  </Link>
                </>
              ) : (
                `${tonight.length} ${tonight.length === 1 ? "game" : "games"} tonight${live ? `, ${live} live` : ""}`
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => useTour.getState().start()}
            className="shrink-0 min-h-[44px] text-[12px] sm:text-[13px] font-semibold text-blue-line underline-offset-4 hover:underline"
          >
            How to read this
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2 justify-between w-full lg:w-[clamp(400px,35vw,600px)] lg:shrink-0 lg:border-l lg:border-ice-scratch lg:px-5 lg:py-2">
          <MyTeamPicker />
          {myTeam && odds && (
            <Link
              to={`/team/${myTeam}`}
              className="text-[13px] font-semibold hover:underline lg:text-right"
            >
              {myTeam} {oddsText(odds.p_playoffs)} playoffs
              {initial && (
                <span
                  className={`ml-2 lg:block lg:ml-0 ${odds.p_playoffs >= initial.p_playoffs ? "up" : "down"}`}
                >
                  {pp(odds.p_playoffs - initial.p_playoffs)} {replaying ? "in replay" : "today"}
                </span>
              )}
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

export default function HomePage() {
  const failed = useLiveBootstrap();
  const loaded = useLive((s) => s.loaded);
  const wide = useMedia("(min-width: 1024px)");
  const [params, setParams] = useSearchParams();
  const asked = params.get("tour") === "1";

  // The footer can request a walkthrough without interrupting a normal visit.
  useEffect(() => {
    if (!loaded || !asked) return;
    useTour.getState().start();
    setParams((p) => (p.delete("tour"), p), { replace: true });
  }, [loaded, asked, setParams]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Tour />
      <TonightContext />
      {failed && loaded && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 border-b border-ice-scratch bg-surface px-4 py-3 text-[13px] md:px-6"
        >
          <p>The league snapshot could not refresh. You can still use the map.</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-[44px] font-semibold text-blue-line underline"
          >
            Retry refresh
          </button>
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* On wide screens the timeline sits under the map only, and the side
            panel runs the full height beside both. */}
        <div className="flex min-w-0 flex-col lg:min-h-0 lg:flex-1">
          <div className="relative h-[38vh] min-h-[260px] lg:h-auto lg:min-h-0 lg:flex-1">
            <ConnectionNote />
            {failed && !loaded ? (
              <div role="alert" className="mx-auto max-w-md p-6">
                <h2 className="display text-[30px] font-bold">The league could not load</h2>
                <p className="mt-3 text-[14px] text-ink-soft">
                  Try reconnecting to get the map and current game updates.
                </p>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="mt-4 min-h-[44px] rounded-[var(--radius)] bg-ink px-4 font-semibold text-ice"
                >
                  Retry connection
                </button>
              </div>
            ) : loaded ? (
              <MapView />
            ) : (
              <PageLoading label="Loading the league" />
            )}
          </div>
          {wide && <Seismograph />}
        </div>
        {wide ? (
          <aside
            className="w-[clamp(400px,35vw,600px)] shrink-0 overflow-y-auto border-l border-ice-scratch"
            aria-label="Tonight and standings"
          >
            {/* Until the league snapshot lands, the panels' empty states
                ("No games tonight") would be false, so they wait for it. */}
            {loaded && (
              <SidePanels label="Tonight" sticky>
                <TonightPanel />
                <TremorFeed tonightOnly limit={50} />
                <ComingUpTonight />

                <RecapCard />
              </SidePanels>
            )}
          </aside>
        ) : (
          <Seismograph />
        )}
      </div>
      {!wide && (
        <section className="border-t border-ice-scratch pb-4">
          {loaded && (
            <SidePanels label="Tonight" sticky>
              <TonightPanel />
              <TremorFeed tonightOnly limit={50} />
              <ComingUpTonight />

              <RecapCard />
            </SidePanels>
          )}
        </section>
      )}
    </div>
  );
}
