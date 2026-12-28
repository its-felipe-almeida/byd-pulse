import { pair, type Pair } from "./lang.ts";

/**
 * What the server says: an error, or the text of an event. It always carries both languages, so a page shows it with
 * say() in the language chosen now, also when it was stored long before.
 */
export interface Message extends Pair {
  /** The same for people who don't run the dashboard, when the text has codes, addresses or names of services. */
  plain?: Pair;
}

/** Data stored before December 2026 has only the Portuguese text. See old-text.ts. */
export type Said = Message | string;

/** An error whose text is for a person to read. Anything else that is thrown is a fault, in the language it came in. */
export class Failure extends Error {
  readonly text: Message;
  constructor(text: Said) {
    super(typeof text === "string" ? text : text.en);
    this.name = "Failure";
    this.text = typeof text === "string" ? { en: text, pt: text } : text;
  }
}

/** The text of an error that has one, or null. Not instanceof: cloud/format.mjs, shared with a script, makes them too. */
export function failureText(err: unknown): Message | null {
  const text = (err as { text?: Partial<Message> } | null)?.text;
  return err instanceof Error && typeof text?.en === "string" && typeof text.pt === "string" ? (text as Message) : null;
}

/** Any error as a message, without adding anything to it. */
export function messageOf(err: unknown): Message {
  const raw = err instanceof Error ? err.message : String(err);
  return failureText(err) ?? pair(raw, raw);
}

/** Puts words around a message, in both of its versions: wrap(why, (m) => pair(`Failed: ${m.en}`, `Falhou: ${m.pt}`)). */
export function wrap(inner: Message, around: (text: Pair) => Pair): Message {
  return { ...around(inner), ...(inner.plain ? { plain: around(inner.plain) } : {}) };
}
