import { useRef, useId, useState, type ReactNode } from "react";
import { StandingsPanel } from "./StandingsPanel";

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
  const tabs = [label, "Standings"];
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
          <div className="divide-y divide-ice-scratch">{children}</div>
        ) : (
          <StandingsPanel />
        )}
      </div>
    </div>
  );
}
