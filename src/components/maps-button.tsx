"use client";

import type { ReactNode } from "react";
import type { EventParams } from "@/lib/analytics/events";
import { track } from "@/lib/analytics/track";

/**
 * Opens Google Maps in a new tab. A button and not a link on purpose: Google Analytics can record by itself the
 * address of every link that leaves the site, and this address has the car's position.
 */
export function MapsButton({ url, from, className, children }: { url: string; from: EventParams<"maps_open">["from"]; className?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        track("maps_open", { from });
        window.open(url, "_blank", "noopener,noreferrer");
      }}
    >
      {children}
    </button>
  );
}
