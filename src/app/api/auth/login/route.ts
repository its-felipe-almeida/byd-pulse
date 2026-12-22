import { cookies } from "next/headers";
import { SETTINGS } from "@/lib/settings/schema";
import { applyLogin } from "@/lib/settings/apply";
import { flag, setting } from "@/lib/settings/store";
import { SESSION_COOKIE, createSession, rotateSessionKey, sameSecret, sessionCookie } from "@/lib/auth/session";
import { startAttempt, startBydAttempt } from "@/lib/auth/limiter";
import { isHttps, readJson } from "@/lib/security/request";

const WRONG = "E-mail ou palavra-passe incorretos.";

/**
 * Sign in. Once an account is saved, only that account gets in, so somebody
 * else's BYD login never opens this dashboard. To use another one, sign in and
 * choose "Esquecer conta neste computador" in Definições. The saved password is
 * compared here; BYD is only asked about a first account or a new password.
 */
export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const attempt = startAttempt(ip);
  if (!attempt) return Response.json({ error: "Demasiadas tentativas. Espera alguns minutos e tenta de novo." }, { status: 429 });

  const body = await readJson(req);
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

  const account = (setting("BYD_USERNAME") ?? "").trim();
  const saved = (setting("BYD_PASSWORD") ?? "").trim();
  const hasAccount = account !== "" && saved !== "";
  if (hasAccount && !sameSecret(username.toLowerCase(), account.toLowerCase())) return Response.json({ error: WRONG }, { status: 400 });
  const known = hasAccount && sameSecret(password, saved);
  if (known) changes.BYD_USERNAME = account; // same account, however it was typed

  const ask = known ? null : startBydAttempt();
  if (!known && !ask) {
    return Response.json({ error: "Demasiadas tentativas com uma palavra-passe diferente da guardada. Para a BYD não bloquear a conta, espera uma hora." }, { status: 429 });
  }
  const res = await applyLogin(changes);
  if (!res.ok) return Response.json({ error: res.error }, { status: 400 });

  attempt.succeeded();
  ask?.succeeded();
  // A new password or account ends the sessions opened with the old one.
  if (res.accountChanged) rotateSessionKey();
  const jar = await cookies();
  jar.set(SESSION_COOKIE, createSession(changes.BYD_USERNAME!), sessionCookie(isHttps(req)));
  return Response.json({ ok: true });
}
