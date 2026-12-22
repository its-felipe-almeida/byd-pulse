"use client";

import { useEffect, useMemo, useRef, useState } from "react";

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

function MapPin({ x, y, color }: { x: number; y: number; color: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M0 0C-4-7-14-12-14-22a14 14 0 0 1 28 0C14-12 4-7 0 0z" fill={color} stroke="white" strokeWidth={1.5} />
      <circle cy={-22} r={5} fill="white" />
    </g>
  );
}

/**
 * A small map with no extra library: OpenStreetMap tiles plus an SVG line
 * through the trip's GPS readings, zoomed to fit them. With `fill` it takes its
 * parent's size and marks start and end with pins, leaving room for overlays.
 */
export function TripMap({ points, height: fixed = 340, fill = false }: { points: Point[]; height?: number; fill?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [{ width, height }, setSize] = useState({ width: 0, height: fixed });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ width: Math.round(e.contentRect.width), height: fill ? Math.round(e.contentRect.height) : fixed }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [fill, fixed]);

  const view = useMemo(() => {
    if (!width || !height || !points.length) return null;
    const pad = fill ? 52 : 44;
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
  }, [points, width, height, fill]);

  const line = view?.pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const first = view?.pts[0];
  const last = view?.pts[view.pts.length - 1];

  return (
    <div ref={box} className={fill ? "absolute inset-0 overflow-hidden bg-surface-2" : "relative w-full overflow-hidden rounded-xl border border-line bg-surface-2"} style={fill ? undefined : { height: fixed }}>
      {view ? (
        <>
          <div className="map-frame absolute inset-0" aria-hidden>
            {view.tiles.map((t) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={t.key} src={t.src} alt="" width={TILE} height={TILE} draggable={false} onError={(e) => (e.currentTarget.style.visibility = "hidden")} className="absolute max-w-none select-none" style={{ left: t.left, top: t.top }} />
            ))}
          </div>
          <svg className="absolute inset-0 h-full w-full" role="img" aria-label="Trajeto da viagem no mapa">
            {view.pts.length > 1 ? (
              <>
                <polyline points={line} fill="none" stroke="white" strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" opacity={0.9} />
                <polyline points={line} fill="none" stroke={fill ? "#2e2d2a" : "var(--accent)"} strokeWidth={fill ? 3 : 4} strokeLinecap="round" strokeLinejoin="round" />
              </>
            ) : null}
            {(fill ? [] : view.pts.slice(1, -1)).map((p, i) => (
              <circle key={i} cx={p.x} cy={p.y} r={3} fill="white" stroke="var(--accent)" strokeWidth={2} />
            ))}
            {fill && first && view.pts.length > 1 ? <MapPin x={first.x} y={first.y} color="#7c6cf2" /> : null}
            {fill && last ? <MapPin x={last.x} y={last.y} color="#f59e0b" /> : null}
            {!fill && first ? <circle cx={first.x} cy={first.y} r={8} fill="var(--status-good)" stroke="white" strokeWidth={3} /> : null}
            {!fill && last && view.pts.length > 1 ? <circle cx={last.x} cy={last.y} r={8} fill="var(--status-critical)" stroke="white" strokeWidth={3} /> : null}
          </svg>
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noreferrer"
            className="absolute bottom-1 right-1 rounded bg-white/80 px-1.5 py-0.5 text-[10px] text-neutral-700"
          >
            © OpenStreetMap
          </a>
        </>
      ) : null}
    </div>
  );
}
