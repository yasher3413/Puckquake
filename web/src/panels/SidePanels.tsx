import { useRef, useId, useState, type ReactNode } from "react";
import { TremorFeed } from "./TremorFeed";
import { useLive } from "../live/store";
import { StandingsPanel } from "./StandingsPanel";

/**
 * The night's panel beside the map: the home view gives goals a separate tab,
 * the standings on the other. Shared by Tonight and every replayed night so
 * both read the same way.
 */
export function SidePanels({
  label,
  children,
  sticky = false,
}: {
  /** Name of the games tab: "Tonight", or "Games" for a past night. */
  label: "Tonight" | "Games";
  children: ReactNode;
  /** Keep the tabs in view while the panel scrolls with the page (phones). */
  sticky?: boolean;
}) {
  const separate = label === "Tonight";
  const tabs = separate ? [label, "Standings", "Goals"] : [label, "Standings"];
  const latest = useLive((s) =>
    s.tremors.find((t) => s.games[s.tonight[0] ?? -1]?.night_date === t.night_date),
  );
  const [tab, setTab] = useState(0);
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  function selectTab(index: number) {
    setTab(index);
    const root = panel.current;
    if (
      root &&
      root.getBoundingClientRect().top < (root.firstElementChild?.getBoundingClientRect().top ?? 0)
    ) {
      const sidebar = root.closest("aside");
      if (sidebar) sidebar.scrollTop = 0;
      else root.scrollIntoView({ block: "start" });
    }
  }
  return (
    <div ref={panel}>
      <div
        role="tablist"
        aria-label="Panels"
        className={`flex gap-1 border-b border-ice-scratch bg-ice px-4 ${sticky ? "sticky top-0 z-10" : ""}`}
      >
        {tabs.map((t, i) => (
          <button
            key={t}
            type="button"
            role="tab"
            id={`${id}-tab-${i}`}
            aria-controls={`${id}-panel`}
            aria-selected={tab === i}
            tabIndex={tab === i ? 0 : -1}
            onClick={() => selectTab(i)}
            onKeyDown={(e) => {
              if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
              e.preventDefault();
              const next = (i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
              selectTab(next);
              document.getElementById(`${id}-tab-${next}`)?.focus();
            }}
            className={`min-h-[48px] flex-1 border-b-2 px-2 text-[14px] ${tab === i ? "border-goal font-semibold text-ink" : "border-transparent text-ink-soft hover:text-ink"}`}
          >
            {t}
          </button>
        ))}
      </div>
      <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${tab}`}>
        {tab === 0 ? (
          <div className="divide-y divide-ice-scratch">
            {children}
            {separate && latest && (
              <button
                type="button"
                className="w-full px-5 py-4 text-left hover:bg-surface"
                onClick={() => {
                  selectTab(2);
                  document.getElementById(id + "-tab-2")?.focus();
                }}
              >
                <span className="flex items-center justify-between text-[13px] text-ink-soft">
                  Latest goal <span className="font-semibold text-blue-line">Goal feed →</span>
                </span>
                <span className="mt-1 block text-[15px] font-semibold">
                  {latest.overturned ? "No goal · " : ""}
                  {latest.scorer?.name ?? latest.team}{" "}
                  <span className="ml-2 font-normal text-ink-soft">
                    {latest.away} {latest.score_after.away} – {latest.score_after.home}{" "}
                    {latest.home}
                  </span>
                </span>
              </button>
            )}
          </div>
        ) : tab === 2 ? (
          <TremorFeed tonightOnly limit={50} />
        ) : (
          <StandingsPanel />
        )}
      </div>
    </div>
  );
}
