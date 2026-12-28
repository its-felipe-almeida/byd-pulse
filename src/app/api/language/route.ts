import { cookies } from "next/headers";
import { LANG_COOKIE, LANG_SECONDS, isLang } from "@/lib/i18n/lang";
import { isHttps, readJson } from "@/lib/security/request";
import { pair } from "@/lib/i18n/lang";

/** Keeps this browser's language: { lang: "en" | "pt" }. Open to anyone, because the login page has the choice too. */
export async function POST(req: Request) {
  const lang = (await readJson(req, 256))?.lang;
  if (!isLang(lang)) return Response.json({ error: pair("Invalid request", "Pedido inválido") }, { status: 400 });
  // Readable by the page: another open tab follows the change.
  (await cookies()).set(LANG_COOKIE, lang, { sameSite: "lax", secure: isHttps(req), path: "/", maxAge: LANG_SECONDS });
  return Response.json({ ok: true });
}
