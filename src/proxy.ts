import { NextResponse, type NextRequest } from "next/server";
import { pullDocs } from "@/lib/cloud/mirror";
import { CLOUD, cloudProblem } from "@/lib/cloud/queue";
import { SESSION_COOKIE, asSeen, sameSecret, sessionCookie, sessionUser } from "@/lib/auth/session";
import { LANG_COOKIE, asLang } from "@/lib/i18n/lang";
import { serverText } from "@/lib/i18n/server-text";
import { ADMIN_HINT, VIEW } from "@/lib/auth/admin-hint";
import { isAdmin, server } from "@/lib/users/registry";
import { crossSite, hostAllowed, sameOrigin } from "@/lib/security/request";

/** Pages and files anyone may open: the public page, the login page and what it needs. /api/cron asks for its own secret. */
const PUBLIC = [/^\/$/, /^\/login\/?$/, /^\/api\/auth\/login$/, /^\/api\/language$/, /^\/api\/cron$/, /^\/manifest\.webmanifest$/, /^\/(icon|apple-icon)[^/]*$/, /^\/icon-\d+\.png$/];

function basicPassword(header: string): string | null {
  if (!header.startsWith("Basic ")) return null;
  return Buffer.from(header.slice(6), "base64").toString("utf8").split(":").slice(1).join(":");
}

/**
 * Every page and API needs a signed-in session (see /login), because the
 * dashboard shows the car's location and can change its settings. The only
 * exceptions are in PUBLIC, and none of them shows anything about a car. Which person it is, and what they may see, is
 * decided again in each API route. DASHBOARD_PASSWORD in .env.local still adds
 * HTTP Basic auth in front, as before. Requests that another site makes
 * through the browser are refused here, for every route.
 */
export async function proxy(request: NextRequest) {
  // Answers read as they are, without a page to translate them.
  const say = (text: string) => serverText(asLang(request.cookies.get(LANG_COOKIE)?.value), text);
  if (!hostAllowed(request.headers)) return new NextResponse(say("Endereço não permitido"), { status: 421 });

  const basic = process.env.DASHBOARD_PASSWORD;
  // The cron job uses the same header for its own secret.
  if (basic && request.nextUrl.pathname !== "/api/cron") {
    const given = basicPassword(request.headers.get("authorization") ?? "");
    if (given === null || !sameSecret(given, basic)) {
      return new NextResponse(say("Autenticação necessária"), { status: 401, headers: { "WWW-Authenticate": 'Basic realm="BYD Pulse"' } });
    }
  }

  const { pathname, search } = request.nextUrl;
  const isApi = pathname.startsWith("/api/");
  const open = PUBLIC.some((r) => r.test(pathname));
  // The public page and the login page: whoever is signed in goes on to the dashboard.
  const front = /^\/(login\/?)?$/.test(pathname);
  // Visitors without a session see the public page without a question to Supabase, also when it can't be reached.
  if (pathname === "/" && !request.cookies.has(SESSION_COOKIE)) return NextResponse.next();
  let cloudError = cloudProblem();
  // Who is signed in comes from Supabase. Public files do not need it, and API routes check again by themselves.
  if (CLOUD && !cloudError && (!open || front)) {
    await pullDocs().catch((err: Error) => {
      console.error("[byd-pulse] Supabase:", err.message);
      cloudError = `Não foi possível chegar aos dados do painel: ${err.message}`;
    });
  }
  if (cloudError || (!CLOUD && !server.ready)) {
    const problem = cloudError ?? server.problem ?? "O painel foi atualizado. Para o servidor (Ctrl+C) e volta a arrancá-lo para concluir.";
    if (isApi) return NextResponse.json({ error: problem }, { status: 503 });
    return new NextResponse(say(problem), { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  const reads = request.method === "GET" || request.method === "HEAD";
  if ((isApi && crossSite(request.headers)) || (!reads && !sameOrigin(request.headers))) {
    return NextResponse.json({ error: "Pedido recusado" }, { status: 403 });
  }
  if (open && !front) return NextResponse.next();
  const user = sessionUser(request.cookies.get(SESSION_COOKIE)?.value);

  if (front) {
    return user ? NextResponse.redirect(new URL("/home", request.url)) : NextResponse.next();
  }
  if (user) {
    const seen = asSeen(user, request.cookies.get(VIEW)?.value);
    const admin = isAdmin(seen);
    const res = !admin && /^\/admin(\/|$)/.test(pathname) ? NextResponse.redirect(new URL("/home", request.url)) : NextResponse.next();
    // Only tells the menu whether to draw the icon; /admin and /api/people check the account themselves.
    const hint = admin ? "1" : seen.viewing ? "view" : "0";
    if (!isApi && request.cookies.get(ADMIN_HINT)?.value !== hint) res.cookies.set(ADMIN_HINT, hint, { ...sessionCookie(request.nextUrl.protocol === "https:"), httpOnly: false });
    return res;
  }

  if (isApi) {
    return NextResponse.json({ error: "Sessão terminada. Entra de novo.", login: true }, { status: 401 });
  }
  const to = new URL("/login", request.url);
  if (pathname !== "/home") to.searchParams.set("next", pathname + search);
  return NextResponse.redirect(to);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
