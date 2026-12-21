import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/auth/session";
import { setting } from "@/lib/settings/store";

/** Pages and files anyone may open: the login page and what it needs. */
const PUBLIC = [/^\/login\/?$/, /^\/api\/auth\/login$/, /^\/manifest\.webmanifest$/, /^\/(icon|apple-icon)[^/]*$/, /^\/icon-\d+\.png$/];


/**
 * Every page and API needs a signed-in session (see /login), because the
 * dashboard shows the car's location and can change its settings. No
 * exceptions, demo mode included. DASHBOARD_PASSWORD in .env.local still adds
 * HTTP Basic auth in front, as before.
 */
export function proxy(request: NextRequest) {
  const basic = process.env.DASHBOARD_PASSWORD;
  if (basic) {
    const header = request.headers.get("authorization") ?? "";
    const given = header.startsWith("Basic ") ? atob(header.slice(6)).split(":").slice(1).join(":") : null;
    if (given !== basic) {
      return new NextResponse("Autenticação necessária", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="BYD Pulse"' } });
    }
  }

  const { pathname, search } = request.nextUrl;
  const account = (setting("BYD_USERNAME") ?? "").trim();
  const hasAccount = account !== "" && (setting("BYD_PASSWORD") ?? "").trim() !== "";
  const signedIn = hasAccount && verifySession(request.cookies.get(SESSION_COOKIE)?.value, account);

  if (/^\/login\/?$/.test(pathname)) {
    return signedIn ? NextResponse.redirect(new URL("/home", request.url)) : NextResponse.next();
  }
  if (signedIn || PUBLIC.some((r) => r.test(pathname))) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Sessão terminada. Entra de novo.", login: true }, { status: 401 });
  }
  const to = new URL("/login", request.url);
  if (pathname !== "/" && pathname !== "/home") to.searchParams.set("next", pathname + search);
  return NextResponse.redirect(to);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
