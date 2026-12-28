import type { FIREBASE } from "../analytics/config";
import { pair, type Pair } from "../i18n/lang.ts";

/**
 * What the server could check about Firebase:
 * - "off": none of the variables is set, so Analytics is off on purpose;
 * - "error": something is wrong and has to be changed, said in `problem`;
 * - "unknown": Google did not answer, which says nothing about the configuration;
 * - "ok": Google recognises the key and the app, and the measurement ID is that app's.
 * "ok" does not say that events arrive: only Google Analytics itself shows that.
 */
export interface FirebaseCheck {
  state: "off" | "error" | "unknown" | "ok";
  problem: Pair | null;
  checkedAt: number;
}

type Config = Partial<typeof FIREBASE>;
type Verdict = Pick<FirebaseCheck, "state" | "problem">;

/** Google's error code, such as API_KEY_INVALID, when it sent one. Its message is never shown. */
function reasonOf(body: unknown): string {
  const details = (body as { error?: { details?: { reason?: unknown }[] } } | null)?.error?.details;
  const reason = Array.isArray(details) ? details.map((d) => d?.reason).find((r) => typeof r === "string") : undefined;
  return typeof reason === "string" && /^[A-Z_]{1,60}$/.test(reason) ? reason : "";
}

/** Reads Google's answer about the app. */
export function verdict(status: number, body: unknown, config: Config): Verdict {
  const error = (problem: Pair): Verdict => ({ state: "error", problem });
  if (status === 429 || status >= 500) return { state: "unknown", problem: pair(`Google couldn't answer right now (${status}). Try later.`, `A Google não conseguiu responder agora (${status}). Tenta mais tarde.`) };
  if (status !== 200) {
    const reason = reasonOf(body);
    if (reason === "API_KEY_INVALID") return error(pair("Google doesn't recognise the key. Check NEXT_PUBLIC_FIREBASE_API_KEY.", "A Google não reconhece a chave. Confirma NEXT_PUBLIC_FIREBASE_API_KEY."));
    if (reason === "API_KEY_HTTP_REFERRER_BLOCKED") return error(pair("The key is limited to other addresses. Add this dashboard's to the key's restrictions, in Google Cloud.", "A chave está limitada a outros endereços. Junta o deste painel às restrições da chave, na Google Cloud."));
    if (reason === "API_KEY_SERVICE_BLOCKED") return error(pair("The key can't use the Firebase Management API. Add it to the key's restrictions, in Google Cloud.", "A chave não pode usar a Firebase Management API. Junta-a às restrições da chave, na Google Cloud."));
    if (reason === "SERVICE_DISABLED") return error(pair("The Firebase Management API is off in this project. Turn it on in Google Cloud.", "A Firebase Management API está desligada neste projeto. Liga-a na Google Cloud."));
    if (status === 404) return error(pair("Google can't find this app. Check NEXT_PUBLIC_FIREBASE_APP_ID.", "A Google não encontra esta app. Confirma NEXT_PUBLIC_FIREBASE_APP_ID."));
    return error(pair(`Google refused the configuration (${[status, reason].filter(Boolean).join(", ")}). Check the four variables.`, `A Google recusou a configuração (${[status, reason].filter(Boolean).join(", ")}). Confirma as quatro variáveis.`));
  }
  const app = body as { appId?: unknown; projectId?: unknown; measurementId?: unknown } | null;
  if (!app || app.appId !== config.appId) return error(pair("Google's answer isn't about this app. Check NEXT_PUBLIC_FIREBASE_APP_ID.", "A resposta da Google não é desta app. Confirma NEXT_PUBLIC_FIREBASE_APP_ID."));
  if (app.projectId && app.projectId !== config.projectId) return error(pair("This app belongs to another project. Check NEXT_PUBLIC_FIREBASE_PROJECT_ID.", "Esta app é de outro projeto. Confirma NEXT_PUBLIC_FIREBASE_PROJECT_ID."));
  if (!app.measurementId) return error(pair("Google Analytics isn't linked to this app. Link it in Firebase, under Project settings → Integrations.", "O Google Analytics não está ligado a esta app. Liga-o no Firebase, em Definições do projeto → Integrações."));
  if (app.measurementId !== config.measurementId) return error(pair("The measurementId isn't this app's. Check NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID.", "O measurementId não é o desta app. Confirma NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID."));
  return { state: "ok", problem: null };
}

/** Asks Google about the app, as the browser does when Analytics starts. Sends the public configuration and this dashboard's address. */
export async function checkFirebase(origin: string, config: Config, missing: string[]): Promise<FirebaseCheck> {
  const done = (v: Verdict): FirebaseCheck => ({ ...v, checkedAt: Date.now() });
  if (missing.length === 4) return done({ state: "off", problem: null });
  if (missing.length) {
    const names = missing.join(", ");
    const problem =
      missing.length === 1
        ? pair(`${names} is missing. Analytics stays off until all four are set and you publish again.`, `Falta ${names}. O Analytics está desligado até as quatro estarem definidas e publicares de novo.`)
        : pair(`${names} are missing. Analytics stays off until all four are set and you publish again.`, `Faltam ${names}. O Analytics está desligado até as quatro estarem definidas e publicares de novo.`);
    return done({ state: "error", problem });
  }
  try {
    const res = await fetch(`https://firebase.googleapis.com/v1alpha/projects/-/apps/${encodeURIComponent(config.appId!)}/webConfig`, {
      // The address is for keys limited to this dashboard.
      headers: { Accept: "application/json", "x-goog-api-key": config.apiKey!, Referer: `${origin}/` },
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    return done(verdict(res.status, await res.json().catch(() => null), config));
  } catch {
    return done({ state: "unknown", problem: pair("The dashboard couldn't reach Google. Try again.", "O painel não conseguiu chegar à Google. Tenta de novo.") });
  }
}
