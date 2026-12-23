import { alone, stored } from "@/lib/cloud/mirror";
import { cookies } from "next/headers";
import { SETTINGS } from "@/lib/settings/schema";
import { applyLogin } from "@/lib/settings/apply";
import { flag, setting } from "@/lib/settings/store";
import { findUser, normalizeEmail, seatFor } from "@/lib/users/registry";
import { SESSION_COOKIE, createSession, sameSecret, sessionCookie } from "@/lib/auth/session";
import { startAttempt, startBydAttempt } from "@/lib/auth/limiter";
import { isHttps, readJson } from "@/lib/security/request";

const REFUSED = "Este e-mail não tem acesso a este painel. Confirma o e-mail ou pede ao dono do painel para o autorizar em Definições.";

export const maxDuration = 120;

/**
 * Sign in. The first account becomes the owner. After that, only people who
 * already joined and the e-mails the owner authorised in Definições get in, so
 * somebody else's BYD login never opens this dashboard. A saved password is
 * compared here; BYD is only asked about somebody new or a new password.
 */
export const POST = stored(async (req: Request) => {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const attempt = await startAttempt(ip);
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

  const user = findUser(username) ?? null;
  if (!user && !seatFor(username)) return Response.json({ error: REFUSED }, { status: 400 });
  if (user && flag(user.id, "BYD_DEMO") && !process.env.BYD_DEMO) changes.BYD_DEMO = null;
  const saved = user ? (setting(user.id, "BYD_PASSWORD") ?? "").trim() : "";
  const known = saved !== "" && sameSecret(password, saved);
  if (known) changes.BYD_USERNAME = setting(user!.id, "BYD_USERNAME") ?? username; // same account, however it was typed

  const ask = known ? null : await startBydAttempt(normalizeEmail(username));
  if (!known && !ask) {
    return Response.json({ error: "Demasiadas tentativas recusadas pela BYD. Para a BYD não bloquear a conta, espera uma hora." }, { status: 429 });
  }
  // Asking BYD takes the person's turn, so it never crosses with a reading of the car.
  const turn = known || !user ? { value: await applyLogin(user, changes) } : await alone(user.id, 45_000, () => applyLogin(user, changes));
  if (!turn) return Response.json({ error: "O painel está a ler o carro neste momento. Tenta de novo daqui a um minuto." }, { status: 503 });
  const res = turn.value;
  if (!res.ok) return Response.json({ error: res.error }, { status: 400 });

  await attempt.succeeded();
  await ask?.succeeded();
  const jar = await cookies();
  jar.set(SESSION_COOKIE, createSession(res.user), sessionCookie(isHttps(req)));
  return Response.json({ ok: true });
});
