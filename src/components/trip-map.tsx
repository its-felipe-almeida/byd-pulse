"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "./language";

type Point = { lat: number; lon: number };

const TILE = 256;
const MAX_ZOOM = 16;

/** Web Mercator: degrees to world pixels at zoom z. */
function project(p: Point, z: number) {
  const scale = TILE * 2 ** z;
  const sin = Math.sin((p.lat * Math.PI) / 180);
  return {
    x: ((p.lon + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  };
}

/**
 * A small map with no extra library: OpenStreetMap tiles plus an SVG line
 * through the trip's GPS readings, zoomed to fit them.
 */
export function TripMap({ points, height = 340, label }: { points: Point[]; height?: number; label?: string }) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const view = useMemo(() => {
    if (!width || !points.length) return null;
    const pad = 44;
    let z = MAX_ZOOM;
    for (; z > 2; z--) {
      const px = points.map((p) => project(p, z));
      const w = Math.max(...px.map((p) => p.x)) - Math.min(...px.map((p) => p.x));
      const h = Math.max(...px.map((p) => p.y)) - Math.min(...px.map((p) => p.y));
      if (w <= width - pad * 2 && h <= height - pad * 2) break;
    }
    if (points.length === 1) z = 15;
    const px = points.map((p) => project(p, z));
    const cx = (Math.max(...px.map((p) => p.x)) + Math.min(...px.map((p) => p.x))) / 2;
    const cy = (Math.max(...px.map((p) => p.y)) + Math.min(...px.map((p) => p.y))) / 2;
    const ox = cx - width / 2;
    const oy = cy - height / 2;
    const n = 2 ** z;
    const tiles: { key: string; src: string; left: number; top: number }[] = [];
    for (let tx = Math.floor(ox / TILE); tx <= Math.floor((ox + width) / TILE); tx++) {
      for (let ty = Math.floor(oy / TILE); ty <= Math.floor((oy + height) / TILE); ty++) {
        if (ty < 0 || ty >= n) continue;
        const x = ((tx % n) + n) % n;
        tiles.push({ key: `${z}/${tx}/${ty}`, src: `https://tile.openstreetmap.org/${z}/${x}/${ty}.png`, left: tx * TILE - ox, top: ty * TILE - oy });
      }
    }
    return { tiles, pts: px.map((p) => ({ x: p.x - ox, y: p.y - oy })) };
  }, [points, width, height]);

  const line = view?.pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const first = view?.pts[0];
  const last = view?.pts[view.pts.length - 1];

  return (
    <div ref={box} className="relative w-full overflow-hidden rounded-xl border border-line bg-surface-2" style={{ height }}>
      {view ? (
        <>
          <div className="map-frame absolute inset-0" aria-hidden>
            {view.tiles.map((t) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={t.key} src={t.src} alt="" width={TILE} height={TILE} draggable={false} onError={(e) => (e.currentTarget.style.visibility = "hidden")} className="absolute max-w-none select-none" style={{ left: t.left, top: t.top }} />
            ))}
          </div>
          <svg className="absolute inset-0 h-full w-full" role="img" aria-label={label ?? t("Route of the trip on the map", "Trajeto da viagem no mapa")}>
            {view.pts.length > 1 ? (
              <>
                <polyline points={line} fill="none" stroke="var(--bar)" strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" opacity={0.9} />
                <polyline points={line} fill="none" stroke="var(--accent)" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
              </>
            ) : null}
            {view.pts.slice(1, -1).map((p, i) => (
              <circle key={i} cx={p.x} cy={p.y} r={3} fill="var(--bar)" stroke="var(--accent)" strokeWidth={2} />
            ))}
            {first ? <circle cx={first.x} cy={first.y} r={8} fill="var(--status-good)" stroke="var(--bar)" strokeWidth={3} /> : null}
            {last && view.pts.length > 1 ? <circle cx={last.x} cy={last.y} r={8} fill="var(--status-critical)" stroke="var(--bar)" strokeWidth={3} /> : null}
          </svg>
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noreferrer"
            className="absolute bottom-1 right-1 rounded bg-bar/80 px-1.5 py-0.5 text-[10px] text-ink-2"
          >
            © OpenStreetMap
          </a>
        </>
      ) : null}
    </div>
  );
}
