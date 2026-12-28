import { pair, type Pair } from "../i18n/lang.ts";
import type { Said } from "../i18n/message.ts";
import { oldPlain } from "../i18n/old-text.ts";

/** What BYD's codes mean for somebody who only wants to see their car: what happened and what to do. */
const BY_CODE: Record<string, Pair> = {
  "1001": pair("This car doesn't give this information.", "Este carro não dá esta informação."),
  "1008": pair("BYD's server is busy. Try again in a moment.", "O servidor da BYD está ocupado. Tenta de novo em instantes."),
  "1033": pair("BYD is limiting this account's logins. Wait a few minutes.", "A BYD está a limitar os logins desta conta. Espera alguns minutos."),
  "3008": pair("BYD refused the e-mail or the password. Check them on the login page.", "A BYD recusou o e-mail ou a palavra-passe. Confirma-os na página de login."),
  "6002": pair("The car didn't answer: it is asleep or without signal.", "O carro não respondeu: está em repouso ou sem sinal."),
  "6051": pair("The car has no GPS signal.", "O carro está sem sinal de GPS."),
  "8002": pair("Your BYD account doesn't have access to this information.", "A tua conta BYD não tem acesso a esta informação."),
};

export const UNEXPECTED = pair("BYD didn't answer as expected. Try again later.", "A BYD não respondeu como esperado. Tenta de novo mais tarde.");
export const UNREACHABLE = pair("BYD's server couldn't be reached. Try again in a while.", "Não foi possível falar com o servidor da BYD. Tenta de novo daqui a pouco.");

export const plainByCode = (code: string): Pair => BY_CODE[code] ?? UNEXPECTED;

/** A message as a person without access to the diagnostics reads it, without the technical version. */
export function plainError(said: Said): Said {
  if (typeof said === "string") return oldPlain(said);
  const { en, pt } = said.plain ?? said;
  return { en, pt };
}
