import { toDate } from "../format.ts";
import { LOCALE, pair, type Lang, type Pair } from "./lang.ts";
import { messageOf, type Message, type Said } from "./message.ts";
import { oldText } from "./old-text.ts";

type Time = number | Date;

/** Everything whose text or format depends on the language. Pages get theirs from useI18n() (components/language.tsx). */
function create(lang: Lang) {
  const locale = LOCALE[lang];
  const nf = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const digitsOf = (n: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: n, minimumFractionDigits: n });

  function t(text: Pair): string;
  function t<T>(en: T, pt: T): T;
  function t<T>(en: T | Pair, pt?: T): T | string {
    return pt === undefined ? (en as Pair)[lang] : lang === "pt" ? pt : (en as T);
  }

  /** What the server said or a page kept, in this language. See message.ts. */
  const say = (text: Said): string => (typeof text === "string" ? oldText(lang, text) : text[lang]);

  const fmt = (value: number | null | undefined, unit = "", digits?: number): string => {
    if (value === null || value === undefined) return "—";
    return `${(digits === undefined ? nf : digitsOf(digits)).format(value)}${unit ? ` ${unit}` : ""}`;
  };

  const fmtDate = (value: unknown): string => {
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
      const [y, m, d] = value.trim().split("-").map(Number);
      return new Date(y, m - 1, d).toLocaleDateString(locale);
    }
    const d = toDate(value);
    return d ? d.toLocaleString(locale, { dateStyle: "short", timeStyle: "short" }) : "—";
  };

  const timeAgo = (value: unknown): string => {
    const d = toDate(value);
    if (!d) return "—";
    const s = Math.round((Date.now() - d.getTime()) / 1000);
    if (s < 60) return t("now", "agora");
    const ago = (n: number, unit: string) => t(`${n} ${unit} ago`, `há ${n} ${unit}`);
    if (s < 3600) return ago(Math.round(s / 60), "min");
    if (s < 86400) return ago(Math.round(s / 3600), "h");
    return ago(Math.round(s / 86400), "d");
  };

  /** A size in bytes, readable: "320 KB". */
  const bytes = (n: number): string => {
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toLocaleString(locale, { maximumFractionDigits: 0 })} KB`;
    return `${(n / 1024 / 1024).toLocaleString(locale, { maximumFractionDigits: 1 })} MB`;
  };

  const money = (v: number | null, currency: string): string => (v === null ? "—" : new Intl.NumberFormat(locale, { style: "currency", currency }).format(v));

  /** "18:32" */
  const time = (at: Time): string => new Date(at).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  /** "18:32:07" */
  const seconds = (at: Time): string => new Date(at).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const date = (at: Time, options?: Intl.DateTimeFormatOptions): string => new Date(at).toLocaleDateString(locale, options);

  return {
    lang,
    locale,
    t,
    say,
    fmt,
    fmtDate,
    timeAgo,
    bytes,
    money,
    time,
    seconds,
    date,
    /** What separates the decimals in a number typed or shown. */
    decimal: lang === "pt" ? "," : ".",
    /** BYD's codes in words; null when the code says nothing. */
    door: (v: unknown) => (v === 1 ? t("Open", "Aberta") : v === 0 ? t("Closed", "Fechada") : null),
    lock: (v: unknown) => (v === 2 ? t("Locked", "Trancada") : v === 1 ? t("Unlocked", "Destrancada") : null),
    window: (v: unknown) => (v === 2 ? t("Open", "Aberta") : v === 1 ? t("Closed", "Fechada") : null),
    seatLevel: (v: unknown) => pick(v, { 1: t("Off", "Desligado"), 2: t("Low", "Baixo"), 3: t("High", "Alto") }),
    steeringHeat: (v: unknown) => pick(v, { [-1]: t("On", "Ligado"), 2: t("On", "Ligado"), 1: t("Off", "Desligado") }),
    powerGear: (v: unknown) => pick(v, { 1: t("Off", "Desligado"), 2: t("Starting", "A ligar"), 3: t("On", "Ligado") }),
    sentry: (v: unknown) => pick(v, { 2: t("Active", "Ativo"), 4: t("Off", "Desativado") }),
  };
}

const pick = (v: unknown, labels: Record<number, string>): string | null => labels[Number(v)] ?? null;

export type I18n = ReturnType<typeof create>;

const made = new Map<Lang, I18n>();
/** Always the same object for a language, so that it can be a dependency of a memo or an effect. */
export function i18n(lang: Lang): I18n {
  let i = made.get(lang);
  if (!i) made.set(lang, (i = create(lang)));
  return i;
}

/**
 * Why a request failed, in both languages, to keep in a page's state and show with say(). The browser's own words for
 * a lost connection, a timeout or an unreadable answer are in its language, not in the page's.
 */
export function problem(err: unknown): Message {
  const e = err as Error;
  if (e?.name === "TimeoutError" || e?.name === "AbortError") return pair("The dashboard took too long to answer. Try again.", "O painel demorou demasiado a responder. Tenta de novo.");
  if (e instanceof TypeError) return pair("The dashboard couldn't be reached. Check your internet connection.", "Não foi possível chegar ao painel. Confirma a ligação à internet.");
  if (e instanceof SyntaxError) return pair("The dashboard gave an answer that can't be read. Try again.", "O painel deu uma resposta que não se consegue ler. Tenta de novo.");
  return messageOf(err);
}
