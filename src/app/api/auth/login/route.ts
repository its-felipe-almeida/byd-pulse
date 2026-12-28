import { VIEW } from "@/lib/auth/admin-hint";
import { DEMO_COOKIE } from "@/lib/demo-mode";
import { alone, stored } from "@/lib/cloud/mirror";
import { CLOUD } from "@/lib/cloud/queue";
import { cookies } from "next/headers";
import { SETTINGS } from "@/lib/settings/schema";
import { applyLogin } from "@/lib/settings/apply";
import { setting } from "@/lib/settings/store";
import { CLOSED, findUser, normalizeEmail, registrationOpen, registry, seatFor } from "@/lib/users/registry";
import { MAX_USERS } from "@/lib/users/limits";
import { SESSION_COOKIE, createSession, sameSecret, sessionCookie } from "@/lib/auth/session";
import { startAttempt, startBydAttempt, startJoinAttempt } from "@/lib/auth/limiter";
import { isHttps, readJson } from "@/lib/security/request";
import { pair } from "@/lib/i18n/lang";

export const maxDuration = 120;

/** For the login page: whether somebody new can still join, and from which countries. Says nothing about who already did. */
export const GET = stored(async () => Response.json({ open: registrationOpen(), max: MAX_USERS, anyCountry: !CLOUD }, { headers: { "Cache-Control": "no-store" } }));

/**
 * Sign in, or join: the first time somebody signs in with their BYD account
 * creates theirs here, until MAX_USERS. The first of all becomes the owner. A
 * saved password is compared here; BYD is only asked about somebody new or a
 * new password.
 */
export const POST = stored(async (req: Request) => {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const attempt = await startAttempt(ip);
  if (!attempt) return Response.json({ error: pair("Too many attempts. Wait a few minutes and try again.", "Demasiadas tentativas. Espera alguns minutos e tenta de novo.") }, { status: 429 });

  const body = await readJson(req);
  const str = (k: string) => (typeof body?.[k] === "string" ? (body[k] as string).trim() : "");
  const username = str("username");
  const password = str("password");
  if (!username || !password) return Response.json({ error: pair("Fill in the e-mail and the password.", "Preenche o e-mail e a palavra-passe.") }, { status: 400 });
  if (username.length > 200 || password.length > 200) return Response.json({ error: pair("Invalid data.", "Dados inválidos.") }, { status: 400 });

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
    if (def.options && !def.options.some((o) => o.value === v)) return Response.json({ error: pair(`Invalid value in "${def.label.en}".`, `Valor inválido em "${def.label.pt}".`) }, { status: 400 });
    if (key === "BYD_COUNTRY_CODE" && !/^[A-Z]{2}$/.test(v)) return Response.json({ error: pair("The country code has two letters, for example PT.", "O código do país tem duas letras, por exemplo PT.") }, { status: 400 });
    if (key === "BYD_LANGUAGE" && !/^[a-z]{2}(-[A-Za-z]{2})?$/.test(v)) return Response.json({ error: pair("Invalid language, for example pt.", "Idioma inválido, por exemplo pt.") }, { status: 400 });
    if (key === "BYD_TIME_ZONE") {
      try {
        new Intl.DateTimeFormat("pt-PT", { timeZone: v });
      } catch {
        return Response.json({ error: pair(`Unknown time zone: ${v}`, `Fuso horário desconhecido: ${v}`) }, { status: 400 });
      }
    }
    changes[key] = v;
  }

  const user = findUser(username) ?? null;
  // Checked before asking BYD, and again when the person is added (addUser).
  if (!user && !seatFor(username)) return Response.json({ error: registry().users.length ? CLOSED : pair("The dashboard's owner has to be the first to sign in.", "O dono do painel tem de ser o primeiro a entrar.") }, { status: 400 });
  const saved = user ? (setting(user.id, "BYD_PASSWORD") ?? "").trim() : "";
  const known = saved !== "" && sameSecret(password, saved);
  if (known) changes.BYD_USERNAME = setting(user!.id, "BYD_USERNAME") ?? username; // same account, however it was typed

  const ask = known ? null : user ? await startBydAttempt(normalizeEmail(username)) : await startJoinAttempt(ip);
  if (!user && !ask) return Response.json({ error: pair("There are too many registrations right now. Try again in an hour.", "Há demasiados registos neste momento. Tenta de novo daqui a uma hora.") }, { status: 429 });
  if (!known && !ask) {
    return Response.json({ error: pair("BYD refused too many attempts. Wait an hour, so that BYD doesn't block the account.", "Demasiadas tentativas recusadas pela BYD. Para a BYD não bloquear a conta, espera uma hora.") }, { status: 429 });
  }
  // Asking BYD takes the person's turn, so it never crosses with a reading of the car.
  const turn = known || !user ? { value: await applyLogin(user, changes) } : await alone(user.id, 45_000, () => applyLogin(user, changes));
  if (!turn) return Response.json({ error: pair("The dashboard is reading the car right now. Try again in a minute.", "O painel está a ler o carro neste momento. Tenta de novo daqui a um minuto.") }, { status: 503 });
  const res = turn.value;
  if (!res.ok) return Response.json({ error: res.error }, { status: 400 });

  await attempt.succeeded();
  await ask?.succeeded();
  const jar = await cookies();
  jar.set(SESSION_COOKIE, createSession(res.user), sessionCookie(isHttps(req)));
  jar.delete(VIEW);
  jar.delete(DEMO_COOKIE);
  return Response.json({ ok: true });
});
