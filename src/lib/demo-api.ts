import type { NextRequest } from "next/server";
import { DEMO_VIN, demoOverview, demoReport, demoSettings, demoVehicles } from "./demo-car.ts";
import { DEMO_COOKIE, demoStart } from "./demo-mode.ts";
import { LANG_COOKIE, pair, pickLang } from "./i18n/lang.ts";

/**
 * The answer to every API request of the demonstration's pages. proxy.ts gives it by itself, so the request never
 * reaches the routes that know people. This file only knows the made-up car: it must not import what reads sessions,
 * stored data or BYD (tests/demo-mode.test.mjs checks).
 */
export function demoAnswer(request: NextRequest): Response {
  if (request.method !== "GET") return Response.json({ error: pair("This is a demonstration: nothing is saved.", "Isto é uma demonstração: nada fica guardado.") }, { status: 403 });
  const path = request.nextUrl.pathname.split("/").slice(2);
  const [what, vin] = path;
  const now = Date.now();
  // Without a valid start (a page left open for a day): the same for a whole hour, so that the pages agree.
  const start = demoStart(request.cookies.get(DEMO_COOKIE)?.value, now) ?? now - (now % 3_600_000);
  const query = request.nextUrl.searchParams;
  const send = (data: unknown) => Response.json(data, { headers: { "Cache-Control": "no-store" } });

  if (what === "settings" && path.length === 1) return send(demoSettings());
  if (what === "vehicles" && path.length === 1) return send({ vehicles: demoVehicles(start, now), loginPausedUntil: null, travelMode: false });
  if (path.length === 2 && vin === DEMO_VIN) {
    if (what === "vehicles") {
      const lang = pickLang(request.cookies.get(LANG_COOKIE)?.value, request.headers.get("accept-language"));
      return send(demoOverview(start, now, lang, query.get("refresh") === "1"));
    }
    if (what === "history") return send(demoReport(start, now, query.get("period")));
    // An empty log, sent once: the page doesn't stay connected.
    if (what === "live") return new Response(`event: hello\ndata: ${JSON.stringify({ at: now, once: true, events: [] })}\n\n`, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store" } });
  }
  return Response.json({ error: pair("The demonstration doesn't have this.", "A demonstração não tem isto.") }, { status: 404 });
}
