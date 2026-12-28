"use client";

import type { Said } from "@/lib/i18n/message";
import { useEffect, useState, type ReactNode } from "react";
import { useI18n } from "./language";
import { IconAdmin, IconAlert, IconCheck, IconInfo, IconX } from "./icons";

/**
 * The one sign of what only the administrator sees: the shield of Administration, in violet. Beside a button it is
 * the shield alone; `tag` adds the word, for a section or a page; `corner` puts it on a round button.
 */
export function AdminMark({ tag = false, corner = false }: { tag?: boolean; corner?: boolean }) {
  const { t } = useI18n();
  const note = t("Only the administrator sees this", "Só o administrador vê isto");
  if (tag)
    return (
      <span data-admin title={note} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-admin/10 px-2 py-0.5 align-middle text-[11px] font-semibold leading-4 tracking-normal text-admin ring-1 ring-inset ring-admin/30">
        <IconAdmin size={12} />
        {t("Admin only", "Só admin")}
      </span>
    );
  return (
    <span data-admin title={note} className={`shrink-0 text-admin ${corner ? "absolute -right-0.5 -top-0.5 grid h-5 w-5 place-items-center rounded-full bg-white ring-1 ring-admin/40" : "inline-flex"}`}>
      <IconAdmin size={corner ? 13 : 14} style={corner ? { width: 13, height: 13 } : undefined} />
      <span className="sr-only">{note}</span>
    </span>
  );
}

export function Card({
  title,
  subtitle,
  icon,
  error,
  children,
  className = "",
  action,
  wideAction = false,
  padded = true,
}: {
  title?: string;
  subtitle?: ReactNode;
  icon?: ReactNode;
  /** As the server sent it. */
  error?: Said;
  children: ReactNode;
  className?: string;
  action?: ReactNode;
  /** On the phone, puts a wide action (a select) on its own line below the title. */
  wideAction?: boolean;
  padded?: boolean;
}) {
  const { say } = useI18n();
  return (
    <section
      className={`glass animate-in relative flex flex-col rounded-3xl ${padded ? "p-5" : ""} ${className}`}
    >
      {title ? (
        <header
          className={`mb-4 flex justify-between gap-3 ${wideAction ? "max-sm:flex-col max-sm:items-stretch" : ""} ${subtitle ? "items-start" : "items-center"} ${padded ? "" : "px-5 pt-5"}`}
        >
          <div className={`flex min-w-0 gap-3 ${subtitle ? "items-start" : "items-center"}`}>
            {icon ? (
              <span className={`${subtitle ? "mt-0.5 " : ""}grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-surface-2 text-ink-2`}>{icon}</span>
            ) : null}
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold leading-tight tracking-[-0.01em] text-ink">{title}</h2>
              {subtitle ? <p className="mt-1 text-xs leading-snug text-ink-2">{subtitle}</p> : null}
            </div>
          </div>
          {action ? <div className={wideAction ? "sm:shrink-0" : "shrink-0"}>{action}</div> : null}
        </header>
      ) : null}
      {error ? (
        <div className={padded ? "" : "px-5"}>
          <Notice tone="serious">{say(error)}</Notice>
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** The dot of a `.btn`, which grows into an arrow. */
export function ButtonDot() {
  return (
    <span className="btn-dot" aria-hidden>
      <svg viewBox="0 0 12 12" fill="none" stroke="#0b1d3a" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4.5 2.5 8 6l-3.5 3.5" />
      </svg>
    </span>
  );
}

/** One total: its name, the number and, if useful, a line below. */
export function Kpi({ icon, label, value, hint }: { icon: ReactNode; label: string; value: string; hint?: string }) {
  return (
    <div className="glass animate-in relative rounded-2xl p-4">
      <div className="flex items-center gap-2 text-xs font-medium text-ink-2">
        <span className="grid h-6 w-6 place-items-center rounded-md bg-surface-2 text-ink-2">{icon}</span>
        {label}
      </div>
      <div className="tabular mt-3 text-2xl font-semibold tracking-tight">{value}</div>
      {hint ? <div className="mt-0.5 text-xs text-ink-2">{hint}</div> : null}
    </div>
  );
}

export function Stat({
  label,
  value,
  unit,
  hint,
  icon,
  size = "md",
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  hint?: ReactNode;
  icon?: ReactNode;
  size?: "md" | "lg";
}) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5 text-xs font-medium text-ink-2">
        {icon ? <span className="text-ink-3">{icon}</span> : null}
        {label}
      </div>
      <div className={`mt-1 flex items-baseline gap-1 font-semibold tracking-tight text-ink ${size === "lg" ? "text-3xl" : "text-xl"}`}>
        <span className="truncate">{value}</span>
        {unit ? <span className="text-sm font-medium text-ink-2">{unit}</span> : null}
      </div>
      {hint ? <div className="mt-0.5 text-xs text-ink-2">{hint}</div> : null}
    </div>
  );
}

export type Tone = "good" | "warning" | "serious" | "critical" | "neutral" | "accent";

const TONE: Record<Tone, string> = {
  good: "text-good bg-good/12 ring-good/25",
  warning: "text-warning bg-warning/12 ring-warning/30",
  serious: "text-serious bg-serious/12 ring-serious/30",
  critical: "text-critical bg-critical/12 ring-critical/30",
  neutral: "text-ink-2 bg-surface-2 ring-line",
  accent: "text-accent bg-accent/12 ring-accent/25",
};

function ToneIcon({ tone }: { tone: Tone }) {
  if (tone === "good") return <IconCheck size={12} strokeWidth={2.5} />;
  if (tone === "critical") return <IconX size={12} strokeWidth={2.5} />;
  if (tone === "warning" || tone === "serious") return <IconAlert size={12} strokeWidth={2.25} />;
  return <span className="h-1.5 w-1.5 rounded-full bg-current" />;
}

/** Status always carries an icon and a label, never colour alone. */
export function Pill({ tone, children, icon }: { tone: Tone; children: ReactNode; icon?: ReactNode }) {
  return (
    <span className={`inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-left text-xs font-medium leading-tight ring-1 ring-inset ${TONE[tone]}`}>
      <span className="shrink-0">{icon ?? <ToneIcon tone={tone} />}</span>
      <span className="min-w-0">{children}</span>
    </span>
  );
}

export function Row({ label, children, icon }: { label: ReactNode; children: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 border-b border-line py-2 last:border-b-0">
      <span className="flex items-center gap-2 text-sm text-ink-2">
        {icon ? <span className="text-ink-3">{icon}</span> : null}
        {label}
      </span>
      <span className="tabular text-right text-sm font-medium text-ink">{children}</span>
    </div>
  );
}

export function Notice({ tone, children, action }: { tone: Tone; children: ReactNode; action?: ReactNode }) {
  const icon =
    tone === "critical" ? <IconX size={16} /> : tone === "warning" || tone === "serious" ? <IconAlert size={16} /> : <IconInfo size={16} />;
  return (
    <div role={tone === "critical" ? "alert" : undefined} className={`mb-3 flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-sm ring-1 ring-inset ${TONE[tone]}`}>
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0 flex-1 text-ink">{children}</div>
      {action}
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton rounded-lg ${className}`} />;
}

export function SkeletonCard({ className = "", lines = 4 }: { className?: string; lines?: number }) {
  return (
    <div className={`glass rounded-3xl p-5 ${className}`}>
      <div className="mb-5 flex items-center gap-3">
        <Skeleton className="h-8 w-8" />
        <Skeleton className="h-4 w-32" />
      </div>
      <div className="space-y-3">
        {Array.from({ length: lines }, (_, i) => (
          <Skeleton key={i} className={`h-4 ${i % 2 ? "w-3/4" : "w-full"}`} />
        ))}
      </div>
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode; disabled?: boolean }[];
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex w-fit rounded-full bg-surface-2 p-0.5 ring-1 ring-inset ring-line">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          type="button"
          aria-checked={value === o.value}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
          className={`rounded-full px-3 py-1 text-xs font-medium transition pointer-coarse:min-h-9 pointer-coarse:px-3.5 disabled:cursor-not-allowed disabled:opacity-40 ${value === o.value ? "bg-accent text-accent-ink" : "text-ink-2 enabled:hover:text-ink"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function EmptyState({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
      <span className="mb-3 grid h-11 w-11 place-items-center rounded-full bg-surface-2 text-ink-3">{icon}</span>
      <p className="text-sm font-medium text-ink">{title}</p>
      {children ? <p className="mt-1 max-w-sm text-xs leading-relaxed text-ink-2">{children}</p> : null}
    </div>
  );
}

/** Re-render every `ms` so relative times ("3 min ago") stay current. */
/**
 * Re-render every `ms`; returns the time of the last tick, or 0 before the
 * first one. The clock is only read in effects, never during render (Next.js
 * prerendering refuses Date.now() there).
 */
export function useTick(ms = 30_000): number {
  const [now, set] = useState(0);
  useEffect(() => {
    const first = setTimeout(() => set(Date.now()), 0);
    const id = setInterval(() => set(Date.now()), ms);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [ms]);
  return now;
}
