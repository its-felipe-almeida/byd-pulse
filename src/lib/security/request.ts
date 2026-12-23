/** Checks on incoming requests, shared by proxy.ts and the API routes. */

/** Host the browser used, port included. The HTTPS server (scripts/secure.mjs) passes it on. */
function requestHost(headers: Headers): string {
  return (headers.get("x-forwarded-host") ?? headers.get("host") ?? "").toLowerCase();
}

/** The request comes from a page of this dashboard, not from another site. */
export function sameOrigin(headers: Headers): boolean {
  const origin = headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === requestHost(headers);
  } catch {
    return false;
  }
}

/**
 * Only answer to addresses that can be this computer: an IP, localhost, a name
 * of the local network, or one listed in BYD_ALLOWED_HOSTS. Another site cannot
 * then point its own domain at this computer to reach the dashboard (DNS rebinding).
 */
export function hostAllowed(headers: Headers): boolean {
  // Vercel says which addresses are this deployment's own.
  const vercel = [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL];
  const extra = [process.env.BYD_ALLOWED_HOSTS, ...vercel].join(",").toLowerCase().split(",").map((h) => h.trim()).filter(Boolean);
  // Both are checked: x-forwarded-host is only set by a proxy, but a page could send either.
  return [headers.get("host"), headers.get("x-forwarded-host")].every((raw) => {
    if (raw === null) return true;
    let name: string;
    try {
      name = new URL(`http://${raw}`).hostname.replace(/\.$/, "");
    } catch {
      return false;
    }
    if (name.startsWith("[") || /^\d{1,3}(\.\d{1,3}){3}$/.test(name)) return true;
    if (!name.includes(".") || /\.(local|localhost|lan|home|internal|home\.arpa)$/.test(name)) return true;
    return extra.includes(name);
  });
}

/** Browsers say where a request comes from: another site (or another port here) never calls the API. */
export function crossSite(headers: Headers): boolean {
  const site = headers.get("sec-fetch-site");
  return site === "cross-site" || site === "same-site";
}

/** The JSON body as an object, or null when it is missing, invalid or larger than any real request. */
export async function readJson(req: Request, maxBytes = 16 * 1024): Promise<Record<string, unknown> | null> {
  const reader = req.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  try {
    const body: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Session cookies travel only over HTTPS when the page was opened with it. */
export function isHttps(req: Request): boolean {
  return new URL(req.url).protocol === "https:" || req.headers.get("x-forwarded-proto")?.split(",")[0].trim() === "https";
}
