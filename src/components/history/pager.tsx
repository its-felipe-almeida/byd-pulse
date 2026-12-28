"use client";

import { useRef, useState } from "react";
import { track } from "@/lib/analytics/track";
import { useI18n } from "../language";

export const TH = "px-3 py-2.5 font-medium first:pl-5 last:pr-5";

export const TD = "px-3 py-3 first:pl-5 last:pr-5";

/** The pages of a long list, newest first; going back to a page that no longer exists shows the last one. */
export function usePages<T>(all: T[], size = 10) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(all.length / size));
  const current = Math.min(page, pages - 1);
  return { rows: all.slice(current * size, (current + 1) * size), pager: { total: all.length, size, pages, current, onPage: setPage } };
}

const PAGE_BUTTON = "h-9 whitespace-nowrap rounded-lg px-2.5 font-medium sm:px-3 text-ink-2 ring-1 ring-inset ring-line transition hover:bg-surface-2 hover:text-ink disabled:opacity-40";

export function Pager({ list, total, size, pages, current, onPage }: { list: "charges" | "trips"; total: number; size: number; pages: number; current: number; onPage: (page: number) => void }) {
  const { fmt, t } = useI18n();
  const bar = useRef<HTMLDivElement>(null);
  if (pages <= 1) return null;
  // The buttons are below the list: start the new page at its first row when that one is off the screen.
  const go = (page: number) => {
    onPage(page);
    const card = bar.current?.closest("section");
    if (card && card.getBoundingClientRect().top < 0) card.scrollIntoView({ block: "start" });
  };
  return (
    <div ref={bar} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-line px-5 py-3 text-sm">
      <span className="tabular whitespace-nowrap text-xs text-ink-2">
        {current * size + 1}–{Math.min(total, (current + 1) * size)} {t("of", "de")} {fmt(total, "", 0)}
      </span>
      <div className="ml-auto flex items-center gap-2">
        <button onClick={() => go(current - 1)} disabled={current === 0} className={PAGE_BUTTON}>
          {t("← Previous", "← Anterior")}
        </button>
        <span className="tabular hidden text-xs text-ink-2 sm:inline">
          {t(`Page ${current + 1} of ${pages}`, `Página ${current + 1} de ${pages}`)}
        </span>
        <button
          onClick={() => {
            track("list_more", { list });
            go(current + 1);
          }}
          disabled={current >= pages - 1}
          className={PAGE_BUTTON}
        >
          {t("Next →", "Seguinte →")}
        </button>
      </div>
    </div>
  );
}
