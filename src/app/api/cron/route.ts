import { after, connection } from "next/server";
import { sameSecret } from "@/lib/auth/session";
import { runDue } from "@/lib/cloud/car";
import { CLOUD } from "@/lib/cloud/queue";
import { pair } from "@/lib/i18n/lang";

// The reading goes on after the answer: cron-job.org waits 30 s at most, and a sleeping car can take longer.
export const maxDuration = 300;

/** Called by the cron job every 5 minutes with "Authorization: Bearer <CRON_SECRET>". Reads the car when it is time. */
export async function GET(req: Request) {
  await connection(); // never answered from the build
  const secret = process.env.CRON_SECRET?.trim();
  if (!CLOUD || !secret) return Response.json({ error: pair("Not found", "Não encontrado") }, { status: 404 });
  if (!sameSecret(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) return Response.json({ error: pair("Wrong secret", "Segredo errado") }, { status: 401 });
  after(() => runDue().catch((err: Error) => console.error("[byd-pulse] cron:", err.message)));
  return Response.json({ ok: true });
}
