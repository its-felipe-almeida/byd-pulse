"use client";



export function duration(ms: number): string {
  const m = Math.round(ms / 60_000);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
}

export const DAY = { weekday: "short", day: "2-digit", month: "short" } as const;

/** A small bar showing the battery window a charge or trip covered. */
export function SocRange({ from, to }: { from: number; to: number }) {
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  return (
    <div className="flex items-center gap-2.5">
      <div className="relative h-1.5 w-20 rounded-full bg-surface-3">
        <div className="absolute h-1.5 rounded-full" style={{ left: `${lo}%`, width: `${Math.max(2, hi - lo)}%`, background: to >= from ? "var(--series-3)" : "var(--series-1)" }} />
      </div>
      <span className="whitespace-nowrap text-xs text-ink-2">
        {from}% → {to}%
      </span>
    </div>
  );
}
