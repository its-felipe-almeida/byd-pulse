/** Said by the server in Portuguese, like every stored text (i18n/server-text.ts translates it). First match wins. */
const PLAIN: [RegExp, string | ((m: RegExpExecArray) => string)][] = [
  [/o painel só volta a tentar o login às (\d\d?:\d\d)/, (m) => `A BYD está a limitar os logins desta conta. O painel volta a tentar às ${m[1]}.`],
  [/A BYD recusou o e-mail ou a palavra-passe/, "A BYD recusou o e-mail ou a palavra-passe. Confirma-os na página de login."],
  [/A BYD está a limitar os logins|code=1033\b/, "A BYD está a limitar os logins desta conta. Espera alguns minutos."],
  [/code=6002\b|Veículo inacessível/, "O carro não respondeu: está em repouso ou sem sinal."],
  [/code=6051\b|Sem sinal de GPS/, "O carro está sem sinal de GPS."],
  [/code=1001\b/, "Este carro não dá esta informação."],
  [/code=8002\b/, "A tua conta BYD não tem acesso a esta informação."],
  [/code=1008\b|Servidor BYD ocupado/, "O servidor da BYD está ocupado. Tenta de novo em instantes."],
  [/não foi possível falar com o servidor da BYD/, "Não foi possível falar com o servidor da BYD. Tenta de novo daqui a pouco."],
];
/** Codes, addresses and names of things only whoever runs the dashboard can do something about. */
const TECHNICAL = /code=|\bHTTP \d|\/\w+\/|MQTT|token|Supabase|Vercel|cron-job|BYD_[A-Z]|\bE[A-Z]{4,}\b|Veículo \S+ não encontrado/;
/** What comes before the error in the summary of an event. */
const PREFIX = /^(Falha na consulta(?: automática| ao carro): )([^]*)$/;

/** An error as a person without access to the diagnostics reads it: what happened and what to do, without codes. */
export function plainError(text: string): string {
  const [, prefix = "", error = text] = PREFIX.exec(text) ?? [];
  if (/^Leitura completa do carro \(com falhas/.test(error)) return "Leitura do carro incompleta";
  for (const [find, plain] of PLAIN) {
    const m = find.exec(error);
    if (m) return prefix + (typeof plain === "string" ? plain : plain(m));
  }
  return prefix + (TECHNICAL.test(error) ? "A BYD não respondeu como esperado. Tenta de novo mais tarde." : error);
}
