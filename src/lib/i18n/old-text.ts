import { SETTINGS } from "../settings/schema.ts";
import { pair, type Lang, type Pair } from "./lang.ts";

/**
 * Only for data stored before 28 December 2026: events and last errors were kept as Portuguese text, and are
 * recognised here by their words. Nothing new goes in this file: the server now stores both languages (message.ts).
 * It can be deleted when nobody has events from before that date.
 *
 * {name} stands for a part that changes; what is found there is translated too, when it is in the list.
 * {name,} is a list of them, separated by commas.
 */
const TEXTS: Pair[] = [
  pair("This BYD account has no car linked to it.", "Esta conta BYD não tem nenhum carro associado."),
  pair("This user no longer exists", "Este utilizador já não existe"),
  pair("Settings changed: {names,}", "Definições alteradas: {names,}"),
  pair("Travel Mode on", "Modo Viagem ligado"),
  pair("Travel Mode off", "Modo Viagem desligado"),
  pair("password", "palavra-passe"),
  pair("Settings applied: no automatic readings (Travel Mode)", "Definições aplicadas: sem leituras automáticas (Modo Viagem)"),
  pair("Settings applied: background recording restarted", "Definições aplicadas: recolha em segundo plano reiniciada"),
  pair("Cache cleared: the next reading asks the car", "Cache limpa: a próxima leitura pergunta ao carro"),
  pair("New reading saved to the history", "Nova leitura gravada no histórico"),
  pair("Full reading of the car", "Leitura completa do carro"),
  pair("Full reading of the car (with failures: {parts})", "Leitura completa do carro (com falhas: {parts})"),
  pair("Automatic check (page open)", "Consulta automática (página aberta)"),
  pair("The automatic check failed: {error}", "Falha na consulta automática: {error}"),
  pair("Checking the car failed: {error}", "Falha na consulta ao carro: {error}"),
  pair("Recording paused: BYD refused the last login. Open the dashboard or press Refresh to try again.", "Recolha em pausa: a BYD recusou o último login. Abre o painel ou carrega em Atualizar para tentar de novo."),
  pair("Connected to BYD's real-time notifications (MQTT)", "Ligado às notificações em tempo real da BYD (MQTT)"),
  pair("Encrypted message that couldn't be read (from another session of the account, or an old key)", "Mensagem cifrada que não foi possível ler (de outra sessão da conta ou chave antiga)"),
  pair("Notice without a VIN", "Aviso sem VIN"),
  pair("MQTT: {error}", "MQTT: {error}"),
  pair("no answer from the server", "sem resposta do servidor"),
  pair("the connection was closed", "a ligação foi fechada"),
  pair("The scheduler isn't calling the dashboard. Check the job on cron-job.org.", "O agendador não está a chamar o painel. Confirma a tarefa no cron-job.org."),
  pair("{error} (the dashboard only tries to sign in again at {time}, so that BYD doesn't block it)", "{error} (o painel só volta a tentar o login às {time}, para não ser bloqueado pela BYD)"),
  pair("{error} (BYD's server couldn't be reached)", "{error} (não foi possível falar com o servidor da BYD)"),
  pair("{error} | BYD refused the e-mail or the password. Check them on the login page.", "{error} | A BYD recusou o e-mail ou a palavra-passe. Confirma-os na página de login."),
  pair("{error} | BYD is limiting this account's logins. Wait a few minutes.", "{error} | A BYD está a limitar os logins desta conta. Espera alguns minutos."),
  pair("{error} (Not supported for this vehicle)", "{error} (Endpoint não suportado para este veículo)"),
  pair("{error} (The clock differs from the server's)", "{error} (Diferença de horário com o servidor)"),
  pair("{error} (BYD's server is busy, try again in a moment)", "{error} (Servidor BYD ocupado, tente de novo em instantes)"),
  pair("{error} (Vehicle out of reach: asleep or without signal)", "{error} (Veículo inacessível (dormindo ou sem sinal))"),
  pair("{error} (No GPS signal)", "{error} (Sem sinal de GPS)"),
  pair("{error} (No permission for this information)", "{error} (Sem permissão para esta informação)"),
  pair("BYD login failed: code={code} {message}", "Falha no login BYD: code={code} {message}"),
  pair("Network busy", "Rede ocupada"),
  pair("Login without a token in the answer", "Login sem token na resposta"),
  pair("HTTP {status} from {endpoint}", "HTTP {status} em {endpoint}"),
  pair("Invalid answer from {endpoint}", "Resposta inválida de {endpoint}"),
  pair("Empty answer from {endpoint}", "Resposta vazia de {endpoint}"),
  pair("BYD didn't say which MQTT server to use", "Servidor MQTT não informado pela BYD"),
  pair("Vehicle {vin} not found in this account", "Veículo {vin} não encontrado nesta conta"),
  pair("Set the BYD account's e-mail and password in Settings", "Define o e-mail e a palavra-passe da conta BYD em Configurações"),
  pair("Unknown BYD region: {region}", "Região BYD desconhecida: {region}"),
  pair("BYD_BASE_URL must start with https://", "BYD_BASE_URL tem de começar por https://"),
  pair("BYD is limiting this account's logins. The dashboard tries again at {time}.", "A BYD está a limitar os logins desta conta. O painel volta a tentar às {time}."),
  pair("BYD refused the e-mail or the password. Check them on the login page.", "A BYD recusou o e-mail ou a palavra-passe. Confirma-os na página de login."),
  pair("BYD is limiting this account's logins. Wait a few minutes.", "A BYD está a limitar os logins desta conta. Espera alguns minutos."),
  pair("The car didn't answer: it is asleep or without signal.", "O carro não respondeu: está em repouso ou sem sinal."),
  pair("The car has no GPS signal.", "O carro está sem sinal de GPS."),
  pair("This car doesn't give this information.", "Este carro não dá esta informação."),
  pair("Your BYD account doesn't have access to this information.", "A tua conta BYD não tem acesso a esta informação."),
  pair("BYD's server is busy. Try again in a moment.", "O servidor da BYD está ocupado. Tenta de novo em instantes."),
  pair("BYD's server couldn't be reached. Try again in a while.", "Não foi possível falar com o servidor da BYD. Tenta de novo daqui a pouco."),
  pair("BYD didn't answer as expected. Try again later.", "A BYD não respondeu como esperado. Tenta de novo mais tarde."),
  pair("Incomplete reading of the car", "Leitura do carro incompleta"),
  pair("The dashboard's data couldn't be reached: {error}", "Não foi possível chegar aos dados do painel: {error}"),
  pair("Supabase answered {status}: {detail}", "Supabase respondeu {status}: {detail}"),
];

const HOLE = /\{(\w+)(,?)\}/g;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const EXACT = new Map<string, string>();
const PATTERNS: { find: RegExp; holes: { name: string; list: boolean }[]; en: string }[] = [];
for (const { en, pt } of [...TEXTS, ...SETTINGS.map((s) => s.label)]) {
  const holes = [...pt.matchAll(HOLE)].map((m) => ({ name: m[1], list: m[2] === "," }));
  if (!holes.length) {
    EXACT.set(pt, en);
    continue;
  }
  const find = pt.split(HOLE).filter((_, i) => i % 3 === 0).map(escape).join("([^]*?)");
  PATTERNS.push({ find: new RegExp(`^${find}$`), holes, en });
}

/** An old text in the language of the page. One that is not in the list stays as it came: BYD's own words, names. */
export function oldText(lang: Lang, text: string): string {
  if (lang === "pt") return text;
  const exact = EXACT.get(text);
  if (exact !== undefined) return exact;
  for (const { find, holes, en } of PATTERNS) {
    const m = find.exec(text);
    if (!m) continue;
    const part = new Map(holes.map((h, i) => [h.name, h.list ? m[i + 1].split(", ").map((x) => oldText(lang, x)).join(", ") : oldText(lang, m[i + 1])]));
    return en.replace(HOLE, (_, name: string) => part.get(name) ?? "");
  }
  return text;
}

/** What an old error means in plain words. First match wins. */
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

/** An old error as a person without access to the diagnostics reads it: what happened and what to do, without codes. */
export function oldPlain(text: string): string {
  const [, prefix = "", error = text] = PREFIX.exec(text) ?? [];
  if (/^Leitura completa do carro \(com falhas/.test(error)) return "Leitura do carro incompleta";
  for (const [find, plain] of PLAIN) {
    const m = find.exec(error);
    if (m) return prefix + (typeof plain === "string" ? plain : plain(m));
  }
  return prefix + (TECHNICAL.test(error) ? "A BYD não respondeu como esperado. Tenta de novo mais tarde." : error);
}
