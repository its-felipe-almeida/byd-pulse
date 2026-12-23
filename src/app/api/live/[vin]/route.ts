import type { NextRequest } from "next/server";
import { pullDocs, pullLines } from "@/lib/cloud/mirror";
import { CLOUD } from "@/lib/cloud/queue";
import { isDemoMode } from "@/lib/byd/config";
import { SESSION_COOKIE, sessionUser } from "@/lib/auth/session";
import { vehicleParam } from "@/lib/byd/service";
import { visibleEvent } from "@/lib/byd/visible";
import { eventsFile, recentEvents, subscribe } from "@/lib/live/bus";
import { startDemoEvents } from "@/lib/live/demo";
import type { LiveEvent } from "@/lib/live/types";


/**
 * Server-Sent Events stream for one car: first the recent event log, then every
 * new event (BYD push, poll, refresh) as it happens. The page merges the fields
 * it carries, so the dashboard updates without pressing "Atualizar".
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/live/[vin]">) {
  try {
    await pullDocs();
  } catch {
    return new Response(null, { status: 503 });
  }
  const car = await vehicleParam(ctx.params);
  if ("denied" in car) return car.denied;
  const { uid, vin, admin } = car;
  const backlog = () => recentEvents(uid, vin, 200).map((e) => ({ ...e, patch: undefined }));
  if (CLOUD) {
    // Events of one server do not reach a page connected to another, and an open connection uses up the free plan.
    // The page gets the log once and asks again when it is looked at (see useLive).
    await pullLines(eventsFile(uid), false);
    return new Response(`event: hello\ndata: ${JSON.stringify({ at: Date.now(), once: true, events: backlog() })}\n\n`, {
      headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  const session = request.cookies.get(SESSION_COOKIE)?.value;
  if (isDemoMode(uid)) startDemoEvents(uid, vin);
  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          cleanup();
        }
      };
      // The backlog without merge data: the page already has a full reading.
      send("hello", { at: Date.now(), events: backlog() });
      const unsubscribe = subscribe(uid, (ev: LiveEvent) => {
        if (ev.vin && ev.vin !== vin) return;
        send("live", visibleEvent(admin, ev));
      });
      const ping = setInterval(() => {
        try {
          // Signed out here or on every device: this stream ends too.
          if (sessionUser(session)?.id !== uid) {
            cleanup();
            controller.close();
            return;
          }
          controller.enqueue(enc.encode(`: ping\n\n`));
        } catch {
          cleanup();
        }
      }, 20_000);
      cleanup = () => {
        clearInterval(ping);
        unsubscribe();
      };
      request.signal.addEventListener("abort", () => {
        cleanup();
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
    cancel() {
      cleanup();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
