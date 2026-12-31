import { NextResponse, type NextRequest } from "next/server";
import { pullDocs, unreachable } from "@/lib/cloud/mirror";
import { CLOUD, cloudProblem } from "@/lib/cloud/queue";
import { SESSION_COOKIE, asSeen, sameSecret, sessionCookie, sessionUser } from "@/lib/auth/session";
import { LANG_COOKIE, PAGE_LANG, PAGE_SIGNED_IN, PUBLIC_PAGE, isLang, pair, pickLang, type Lang, type Pair } from "@/lib/i18n/lang";
import { ADMIN_HINT, VIEW } from "@/lib/auth/admin-hint";
import { demoAnswer } from "@/lib/demo-api";
import { DEMO_COOKIE, DEMO_PAGE, demoStart } from "@/lib/demo-mode";
import { PAGE_PHOTO } from "@/components/scene-photo";
import { isAdmin, server } from "@/lib/users/registry";
import { crossSite, hostAllowed, sameOrigin } from "@/lib/security/request";

/** Pages and files anyone may open: the public page, the login page and what it needs, how to install the app. /api/cron asks for its own secret. */
const PUBLIC = [/^\/(pt)?$/, /^\/(login|install)\/?$/, /^\/api\/auth\/login$/, /^\/api\/language$/, /^\/api\/cron$/, /^\/manifest\.webmanifest$/, /^\/(icon|apple-icon)[^/]*$/, /^\/icon-\d+\.png$/, /^\/share-(en|pt)\.jpg$/, /^\/(robots\.txt|sitemap\.xml)$/];

function basicPassword(header: string): string | null {
  if (!header.startsWith("Basic ")) return null;
  return Buffer.from(header.slice(6), "base64").toString("utf8").split(":").slice(1).join(":");
}

/**
 * The public page, at the address of the visitor's language: the one saved in this browser or, without a choice,
 * the browser's own. /pt is always Portuguese for whoever has not chosen, because the link that led there was in
 * Portuguese. Search engines send neither, so they get both addresses as they are.
 */
function publicPage(request: NextRequest, signedIn: boolean): NextResponse {
  const { pathname, search } = request.nextUrl;
  const here: Lang = pathname === PUBLIC_PAGE.pt ? "pt" : "en";
  const saved = request.cookies.get(LANG_COOKIE)?.value;
  const lang = here === "pt" && !isLang(saved) ? "pt" : pickLang(saved, request.headers.get("accept-language"));
  if (lang !== here) return NextResponse.redirect(new URL(PUBLIC_PAGE[lang] + search, request.url), { headers: { "Cache-Control": "no-store" } });
  const headers = new Headers(request.headers);
  headers.set(PAGE_LANG, here);
  headers.set(PAGE_SIGNED_IN, signedIn ? "1" : "0");
  return NextResponse.next({ request: { headers } });
}

/** The photo is asked for with Home only when the browser opens Home itself. Moving between pages inside the app, it is already chosen, and the one in the cookie is the next. */
function pageHeaders(request: NextRequest): Headers {
  const headers = new Headers(request.headers);
  headers.delete(PAGE_PHOTO);
  if (request.nextUrl.pathname === "/home" && request.headers.get("sec-fetch-dest") === "document") headers.set(PAGE_PHOTO, "1");
  return headers;
}

/** Only the administrator opens these pages. */
const adminPage = (pathname: string) => /^\/(admin|events)(\/|$)/.test(pathname);
const toHome = (request: NextRequest) => NextResponse.redirect(new URL("/home", request.url), { headers: { "Cache-Control": "no-store" } });

/** Tells the menu what to draw (admin-hint.ts). Nothing else reads it. */
function setHint(request: NextRequest, res: NextResponse, hint: string): void {
  if (request.cookies.get(ADMIN_HINT)?.value !== hint) res.cookies.set(ADMIN_HINT, hint, { ...sessionCookie(request.nextUrl.protocol === "https:"), httpOnly: false });
}

/** The demonstration starts now. It ends with the browser, or when the page removes the cookie. */
function startDemo(request: NextRequest, res: NextResponse): NextResponse {
  res.cookies.set(DEMO_COOKIE, String(Date.now()), { sameSite: "lax", secure: request.nextUrl.protocol === "https:", path: "/" });
  return res;
}

/** A page or an API request of the demonstration (demo-mode.ts), answered without looking at anybody's session or data. */
function demo(request: NextRequest): Response {
  const { pathname } = request.nextUrl;
  if (pathname.startsWith("/api/")) return demoAnswer(request);
  const res = adminPage(pathname) ? toHome(request) : NextResponse.next({ request: { headers: pageHeaders(request) } });
  setHint(request, res, "demo");
  return demoStart(request.cookies.get(DEMO_COOKIE)?.value, Date.now()) === null ? startDemo(request, res) : res;
}

/**
 * Every page and API needs a signed-in session (see /login), because the
 * dashboard shows the car's location and can change its settings. The only
 * exceptions are in PUBLIC, and none of them shows anything about a car. Which person it is, and what they may see, is
 * decided again in each API route. DASHBOARD_PASSWORD in .env.local still adds
 * HTTP Basic auth in front, as before. Requests that another site makes
 * through the browser are refused here, for every route.
 * Visitors in the demonstration get the same pages with a made-up car, and none of the routes that read real data.
 */
export async function proxy(request: NextRequest) {
  // Answers read as they are, without a page to translate them.
  const say = (text: Pair) => text[pickLang(request.cookies.get(LANG_COOKIE)?.value, request.headers.get("accept-language"))];
  if (!hostAllowed(request.headers)) return new NextResponse(say(pair("Address not allowed", "Endereço não permitido")), { status: 421 });

  const basic = process.env.DASHBOARD_PASSWORD;
  // The cron job uses the same header for its own secret.
  if (basic && request.nextUrl.pathname !== "/api/cron") {
    const given = basicPassword(request.headers.get("authorization") ?? "");
    if (given === null || !sameSecret(given, basic)) {
      return new NextResponse(say(pair("Authentication required", "Autenticação necessária")), { status: 401, headers: { "WWW-Authenticate": 'Basic realm="BYD Pulse"' } });
    }
  }

  const { pathname, search } = request.nextUrl;
  const isApi = pathname.startsWith("/api/");
  const demoPage = pathname === DEMO_PAGE;
  const open = PUBLIC.some((r) => r.test(pathname));
  // The public page tells whoever is signed in from the rest. The login page sends them on to the dashboard.
  const landing = pathname === PUBLIC_PAGE.en || pathname === PUBLIC_PAGE.pt;
  const front = landing || /^\/login\/?$/.test(pathname);
  const visitor = !request.cookies.has(SESSION_COOKIE);
  // Visitors without a session see the public page without a question to Supabase, also when it can't be reached.
  if (landing && visitor) return publicPage(request, false);
  // Nor does the demonstration need one. A session, even an ended one, always comes before it.
  if (demoPage && visitor) return startDemo(request, toHome(request));
  if (!open && visitor && request.cookies.has(DEMO_COOKIE)) return demo(request);
  let cloudError = cloudProblem();
  // Who is signed in comes from Supabase. Public files do not need it, and API routes check again by themselves.
  if (CLOUD && !cloudError && (!open || front)) {
    await pullDocs().catch((err: Error) => {
      console.error("[byd-pulse] Supabase:", err.message);
      cloudError = unreachable(err);
    });
  }
  if (cloudError || (!CLOUD && !server.ready)) {
    if (landing) return publicPage(request, false);
    const problem = cloudError ?? server.problem ?? pair("The dashboard was updated. Stop the server (Ctrl+C) and start it again to finish.", "O painel foi atualizado. Para o servidor (Ctrl+C) e volta a arrancá-lo para concluir.");
    if (isApi) return NextResponse.json({ error: problem }, { status: 503 });
    return new NextResponse(say(problem), { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  const reads = request.method === "GET" || request.method === "HEAD";
  if ((isApi && crossSite(request.headers)) || (!reads && !sameOrigin(request.headers))) {
    return NextResponse.json({ error: pair("Request refused", "Pedido recusado") }, { status: 403 });
  }
  if (open && !front) return NextResponse.next();
  const user = sessionUser(request.cookies.get(SESSION_COOKIE)?.value);

  if (landing) return publicPage(request, !!user);
  if (front) return user ? NextResponse.redirect(new URL("/home", request.url)) : NextResponse.next();
  if (demoPage) {
    if (user) return toHome(request); // their own car
    const res = startDemo(request, toHome(request));
    res.cookies.delete(SESSION_COOKIE);
    return res;
  }
  if (user) {
    const seen = asSeen(user, request.cookies.get(VIEW)?.value);
    const admin = isAdmin(seen);
    const res = !admin && adminPage(pathname) ? toHome(request) : NextResponse.next({ request: { headers: pageHeaders(request) } });
    // Only tells the menu whether to draw the icons; /admin, /events and their data check the account themselves.
    const hint = admin ? "1" : seen.viewing ? "view" : "0";
    if (!isApi) setHint(request, res, hint);
    return res;
  }

  if (isApi) {
    return NextResponse.json({ error: pair("Your session has ended. Sign in again.", "Sessão terminada. Entra de novo."), login: true }, { status: 401 });
  }
  const to = new URL("/login", request.url);
  if (pathname !== "/home") to.searchParams.set("next", pathname + search);
  return NextResponse.redirect(to);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
