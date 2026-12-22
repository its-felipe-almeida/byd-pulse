import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, sameSecret, sessionUser } from "@/lib/auth/session";
import { server } from "@/lib/users/registry";
import { crossSite, hostAllowed, sameOrigin } from "@/lib/security/request";

/** Pages and files anyone may open: the login page and what it needs. */
const PUBLIC = [/^\/login\/?$/, /^\/api\/auth\/login$/, /^\/manifest\.webmanifest$/, /^\/(icon|apple-icon)[^/]*$/, /^\/icon-\d+\.png$/];

function basicPassword(header: string): string | null {
  if (!header.startsWith("Basic ")) return null;
  return Buffer.from(header.slice(6), "base64").toString("utf8").split(":").slice(1).join(":");
}

/**
 * Every page and API needs a signed-in session (see /login), because the
 * dashboard shows the car's location and can change its settings. No
 * exceptions, demo mode included. Which person it is, and what they may see, is
 * decided again in each API route. DASHBOARD_PASSWORD in .env.local still adds
 * HTTP Basic auth in front, as before. Requests that another site makes
 * through the browser are refused here, for every route.
 */
export function proxy(request: NextRequest) {
  if (!hostAllowed(request.headers)) return new NextResponse("Endereço não permitido", { status: 421 });

  const basic = process.env.DASHBOARD_PASSWORD;
  if (basic) {
    const given = basicPassword(request.headers.get("authorization") ?? "");
    if (given === null || !sameSecret(given, basic)) {
      return new NextResponse("Autenticação necessária", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="BYD Pulse"' } });
    }
  }

  const { pathname, search } = request.nextUrl;
  const isApi = pathname.startsWith("/api/");
  if (!server.ready) {
    const problem = server.problem ?? "O painel foi atualizado. Para o servidor (Ctrl+C) e volta a arrancá-lo para concluir.";
    if (isApi) return NextResponse.json({ error: problem }, { status: 503 });
    return new NextResponse(problem, { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  const reads = request.method === "GET" || request.method === "HEAD";
  if ((isApi && crossSite(request.headers)) || (!reads && !sameOrigin(request.headers))) {
    return NextResponse.json({ error: "Pedido recusado" }, { status: 403 });
  }
  const signedIn = sessionUser(request.cookies.get(SESSION_COOKIE)?.value) !== null;

  if (/^\/login\/?$/.test(pathname)) {
    return signedIn ? NextResponse.redirect(new URL("/home", request.url)) : NextResponse.next();
  }
  if (signedIn || PUBLIC.some((r) => r.test(pathname))) return NextResponse.next();

  if (isApi) {
    return NextResponse.json({ error: "Sessão terminada. Entra de novo.", login: true }, { status: 401 });
  }
  const to = new URL("/login", request.url);
  if (pathname !== "/" && pathname !== "/home") to.searchParams.set("next", pathname + search);
  return NextResponse.redirect(to);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
