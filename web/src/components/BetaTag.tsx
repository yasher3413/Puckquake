/** A small marker for a feature that is still settling in. */
export function BetaTag({ className = "" }: { className?: string }) {
  return (
    <span
      className={`ml-1.5 inline-flex items-center rounded-[var(--radius)] border border-ice-scratch px-1.5 py-px align-middle font-[family-name:var(--font-text)] text-[11px] font-semibold leading-tight tracking-normal text-ink-soft ${className}`}
    >
      <span className="sr-only">, </span>
      Beta
    </span>
  );
}
