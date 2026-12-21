import { cookies } from "next/headers";
import { SETTINGS } from "@/lib/settings/schema";
import { applySettings } from "@/lib/settings/apply";
import { flag } from "@/lib/settings/store";
import { SESSION_COOKIE, SESSION_DAYS, createSession } from "@/lib/auth/session";

/** Slow down password guessing: at most 8 attempts per 10 minutes per address. */
const g = globalThis as unknown as { bydLoginTries?: Map<string, number[]> };
const tries = (g.bydLoginTries ??= new Map<string, number[]>());

function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === (req.headers.get("x-forwarded-host") ?? req.headers.get("host"));
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ error: "Pedido recusado" }, { status: 403 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const now = Date.now();
  const recent = (tries.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  if (recent.length >= 8) return Response.json({ error: "Demasiadas tentativas. Espera alguns minutos e tenta de novo." }, { status: 429 });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const str = (k: string) => (typeof body?.[k] === "string" ? (body[k] as string).trim() : "");
  const username = str("username");
  const password = str("password");
  if (!username || !password) return Response.json({ error: "Preenche o e-mail e a palavra-passe." }, { status: 400 });
  if (username.length > 200 || password.length > 200) return Response.json({ error: "Dados inválidos." }, { status: 400 });

  // Region, country, language, time zone and login type come from the login page too.
  const changes: Record<string, string | null> = { BYD_USERNAME: username, BYD_PASSWORD: password };
  const fields: [string, string][] = [
    ["region", "BYD_REGION"],
    ["country", "BYD_COUNTRY_CODE"],
    ["language", "BYD_LANGUAGE"],
    ["timeZone", "BYD_TIME_ZONE"],
    ["identifierType", "BYD_IDENTIFIER_TYPE"],
  ];
  for (const [field, key] of fields) {
    const v = field === "country" ? str(field).toUpperCase() : str(field);
    if (!v) continue;
    const def = SETTINGS.find((d) => d.key === key)!;
    if (def.options && !def.options.some((o) => o.value === v)) return Response.json({ error: `Valor inválido em "${def.label}".` }, { status: 400 });
    if (key === "BYD_COUNTRY_CODE" && !/^[A-Z]{2}$/.test(v)) return Response.json({ error: "O código do país tem duas letras, por exemplo PT." }, { status: 400 });
    if (key === "BYD_LANGUAGE" && !/^[a-z]{2}(-[A-Za-z]{2})?$/.test(v)) return Response.json({ error: "Idioma inválido, por exemplo pt." }, { status: 400 });
    if (key === "BYD_TIME_ZONE") {
      try {
        new Intl.DateTimeFormat("pt-PT", { timeZone: v });
      } catch {
        return Response.json({ error: `Fuso horário desconhecido: ${v}` }, { status: 400 });
      }
    }
    changes[key] = v;
  }
  if (flag("BYD_DEMO") && !process.env.BYD_DEMO) changes.BYD_DEMO = null;

  // Same e-mail and password as saved: nothing to check. Otherwise (or if the
  // region changed) BYD must accept the login before anything is saved.
  const res = await applySettings(changes, { mustLogin: true });
  if (!res.ok) {
    tries.set(ip, [...recent, now]);
    return Response.json({ error: res.error.replace("A BYD recusou o login: ", "A BYD não aceitou este login: ") }, { status: 400 });
  }

  tries.delete(ip);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, createSession(username), {
    httpOnly: true,
    sameSite: "lax",
    secure: new URL(req.url).protocol === "https:" || req.headers.get("x-forwarded-proto") === "https",
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  });
  return Response.json({ ok: true });
}
