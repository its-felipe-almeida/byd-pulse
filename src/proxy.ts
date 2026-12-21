import { NextResponse, type NextRequest } from "next/server";
import { setting } from "@/lib/settings/store";

/**
 * Optional HTTP Basic auth. The dashboard exposes your car's location and
 * status, so set a password (Configurações or DASHBOARD_PASSWORD) whenever
 * it is reachable by anyone else.
 */
export function proxy(request: NextRequest) {
  const password = setting("DASHBOARD_PASSWORD");
  if (!password) return NextResponse.next();
  const header = request.headers.get("authorization") ?? "";
  if (header.startsWith("Basic ")) {
    const decoded = atob(header.slice(6));
    const given = decoded.slice(decoded.indexOf(":") + 1);
    if (given === password) return NextResponse.next();
  }
  return new NextResponse("Autenticação necessária", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="BYD Dashboard"' },
  });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
