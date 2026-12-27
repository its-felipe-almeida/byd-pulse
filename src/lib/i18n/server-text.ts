import { SETTINGS } from "../settings/schema.ts";
import { pair, type Lang, type Pair } from "./lang.ts";

/**
 * What the server writes (errors, events) is always in Portuguese, because part of it is stored: the events and the
 * last error of each person, also from before there were two languages. It is translated only here, when it is shown,
 * so nothing stored ever changes. A new text on the server needs its line in this list (tests/i18n.test.mjs checks).
 *
 * {name} stands for a part that changes; what is found there is translated too, when it is in the list.
 * {name,} is a list of them, separated by commas.
 */
const TEXTS: Pair[] = [
  // Session, login and access
  pair("Your session has ended. Sign in again.", "Sessão terminada. Entra de novo."),
  pair("Request refused", "Pedido recusado"),
  pair("Address not allowed", "Endereço não permitido"),
  pair("Authentication required", "Autenticação necessária"),
  pair("Registration is closed: all {max} places are taken. If you already have an account, check the e-mail.", "O registo está fechado: os {max} lugares estão ocupados. Se já tens conta, confirma o e-mail."),
  pair("The dashboard's owner has to be the first to sign in.", "O dono do painel tem de ser o primeiro a entrar."),
  pair("There are too many registrations right now. Try again in an hour.", "Há demasiados registos neste momento. Tenta de novo daqui a uma hora."),
  pair("This BYD account has no car linked to it.", "Esta conta BYD não tem nenhum carro associado."),
  pair("The dashboard is busy. Try again in a minute.", "O painel está ocupado. Tenta de novo daqui a um minuto."),
  pair("Too many attempts. Wait a few minutes and try again.", "Demasiadas tentativas. Espera alguns minutos e tenta de novo."),
  pair("Fill in the e-mail and the password.", "Preenche o e-mail e a palavra-passe."),
  pair("Invalid data.", "Dados inválidos."),
  pair("The country code has two letters, for example PT.", "O código do país tem duas letras, por exemplo PT."),
  pair("Invalid language, for example pt.", "Idioma inválido, por exemplo pt."),
  pair("Unknown time zone: {zone}", "Fuso horário desconhecido: {zone}"),
  pair("BYD refused too many attempts. Wait an hour, so that BYD doesn't block the account.", "Demasiadas tentativas recusadas pela BYD. Para a BYD não bloquear a conta, espera uma hora."),
  pair("The dashboard is reading the car right now. Try again in a minute.", "O painel está a ler o carro neste momento. Tenta de novo daqui a um minuto."),
  pair("the dashboard is reading the car right now. Try again in a minute", "o painel está a ler o carro neste momento. Tenta de novo daqui a um minuto"),
  pair("The dashboard is already reading the car. Try again in a minute", "O painel já está a ler o carro. Tenta de novo daqui a um minuto"),
  pair("BYD didn't accept this login: {error}", "A BYD não aceitou este login: {error}"),
  pair("BYD refused the login: {error}", "A BYD recusou o login: {error}"),
  pair("Access for this e-mail has changed meanwhile. Try again.", "O acesso deste e-mail mudou entretanto. Tenta de novo."),

  // Pages that could not get an answer
  pair("Error {status}", "Erro {status}"),
  pair("The dashboard couldn't be reached. Check your internet connection.", "Não foi possível chegar ao painel. Confirma a ligação à internet."),
  pair("The dashboard took too long to answer. Try again.", "O painel demorou demasiado a responder. Tenta de novo."),
  pair("The dashboard gave an answer that can't be read. Try again.", "O painel deu uma resposta que não se consegue ler. Tenta de novo."),
  pair("The car didn't answer in time.", "O carro não respondeu a tempo."),

  // People
  pair("Only the dashboard's administrator can open this page.", "Só o administrador do painel tem acesso a esta página."),
  pair("Only the dashboard's administrator has access to this.", "Só o administrador do painel tem acesso a isto."),
  pair("Person not found.", "Pessoa não encontrada."),
  pair("The dashboard is run by the account set in BYD_OWNER_EMAIL. Change it there.", "Quem administra o painel é a conta definida em BYD_OWNER_EMAIL. Muda-a lá."),
  pair("The dashboard's owner can't be removed.", "O dono do painel não pode ser removido."),
  pair("Invalid user", "Utilizador inválido"),
  pair("This user no longer exists", "Este utilizador já não existe"),

  pair("BYD unavailable", "BYD indisponível"),

  // Requests
  pair("Unknown action", "Ação desconhecida"),
  pair("Invalid request", "Pedido inválido"),
  pair("Invalid interval", "Intervalo inválido"),
  pair("Not found", "Não encontrado"),
  pair("Wrong secret", "Segredo errado"),
  pair("Couldn't save", "Não foi possível guardar"),
  pair("Too many saved prices", "Demasiados preços guardados"),
  pair("Invalid price: use a value between 0 and {max}, for example 0.15", "Preço inválido: usa um valor entre 0 e {max}, por exemplo 0,15"),

  // Settings
  pair("Unknown setting", "Definição desconhecida"),
  pair('"{setting}" can only be changed on the login page', '"{setting}" só se muda na página de login'),
  pair('Invalid value in "{setting}"', 'Valor inválido em "{setting}"'),
  pair('Invalid value in "{setting}".', 'Valor inválido em "{setting}".'),
  pair('Invalid option in "{setting}"', 'Opção inválida em "{setting}"'),
  pair('"{setting}" is too long', '"{setting}" é demasiado longo'),
  pair('"{setting}" must be a number', '"{setting}" tem de ser um número'),
  pair('"{setting}" must be between {min} and {max}', '"{setting}" tem de estar entre {min} e {max}'),
  pair('"{setting}" must be 0 or at least {min} minutes', '"{setting}" tem de ser 0 ou pelo menos {min} minutos'),
  pair("{error}. Nothing was changed.", "{error}. Nada foi alterado."),
  pair("Settings changed: {names,}", "Definições alteradas: {names,}"),
  pair("Travel Mode on", "Modo Viagem ligado"),
  pair("Travel Mode off", "Modo Viagem desligado"),
  pair("password", "palavra-passe"),
  pair("Settings applied: no automatic readings (Travel Mode)", "Definições aplicadas: sem leituras automáticas (Modo Viagem)"),
  pair("Settings applied: background recording restarted", "Definições aplicadas: recolha em segundo plano reiniciada"),
  pair("Cache cleared: the next reading asks the car", "Cache limpa: a próxima leitura pergunta ao carro"),
  pair("Travel Mode is on, so the dashboard doesn't read the car by itself. Press Refresh to read it now.", "O Modo Viagem está ligado, por isso o painel não lê o carro sozinho. Carrega em Atualizar para o ler agora."),

  // Readings of the car and events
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

  // BYD's cloud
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
  pair("No BYD session right now: the list of cars comes from the saved copy.", "Sem sessão na BYD neste momento: a lista de carros vem da cópia guardada."),
  pair("Vehicle not found in this account", "Veículo não encontrado nesta conta"),
  pair("Vehicle {vin} not found in this account", "Veículo {vin} não encontrado nesta conta"),
  pair("Set the BYD account's e-mail and password in Settings", "Define o e-mail e a palavra-passe da conta BYD em Configurações"),
  pair("Unknown BYD region: {region}", "Região BYD desconhecida: {region}"),
  pair("BYD_BASE_URL must start with https://", "BYD_BASE_URL tem de começar por https://"),

  // The same errors for people who don't run the dashboard (byd/plain-error.ts)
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

  // Firebase
  pair("Google couldn't answer right now ({status}). Try later.", "A Google não conseguiu responder agora ({status}). Tenta mais tarde."),
  pair("Google doesn't recognise the key. Check NEXT_PUBLIC_FIREBASE_API_KEY.", "A Google não reconhece a chave. Confirma NEXT_PUBLIC_FIREBASE_API_KEY."),
  pair("The key is limited to other addresses. Add this dashboard's to the key's restrictions, in Google Cloud.", "A chave está limitada a outros endereços. Junta o deste painel às restrições da chave, na Google Cloud."),
  pair("The key can't use the Firebase Management API. Add it to the key's restrictions, in Google Cloud.", "A chave não pode usar a Firebase Management API. Junta-a às restrições da chave, na Google Cloud."),
  pair("The Firebase Management API is off in this project. Turn it on in Google Cloud.", "A Firebase Management API está desligada neste projeto. Liga-a na Google Cloud."),
  pair("Google can't find this app. Check NEXT_PUBLIC_FIREBASE_APP_ID.", "A Google não encontra esta app. Confirma NEXT_PUBLIC_FIREBASE_APP_ID."),
  pair("Google refused the configuration ({code}). Check the four variables.", "A Google recusou a configuração ({code}). Confirma as quatro variáveis."),
  pair("Google's answer isn't about this app. Check NEXT_PUBLIC_FIREBASE_APP_ID.", "A resposta da Google não é desta app. Confirma NEXT_PUBLIC_FIREBASE_APP_ID."),
  pair("This app belongs to another project. Check NEXT_PUBLIC_FIREBASE_PROJECT_ID.", "Esta app é de outro projeto. Confirma NEXT_PUBLIC_FIREBASE_PROJECT_ID."),
  pair("Google Analytics isn't linked to this app. Link it in Firebase, under Project settings → Integrations.", "O Google Analytics não está ligado a esta app. Liga-o no Firebase, em Definições do projeto → Integrações."),
  pair("The measurementId isn't this app's. Check NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID.", "O measurementId não é o desta app. Confirma NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID."),
  pair("{names} is missing. Analytics stays off until all four are set and you publish again.", "Falta {names}. O Analytics está desligado até as quatro estarem definidas e publicares de novo."),
  pair("{names} are missing. Analytics stays off until all four are set and you publish again.", "Faltam {names}. O Analytics está desligado até as quatro estarem definidas e publicares de novo."),
  pair("The dashboard couldn't reach Google. Try again.", "O painel não conseguiu chegar à Google. Tenta de novo."),

  // The dashboard's own data
  pair("The dashboard's data couldn't be reached: {error}", "Não foi possível chegar aos dados do painel: {error}"),
  pair("Supabase answered {status}: {detail}", "Supabase respondeu {status}: {detail}"),
  pair("BYD_SECRET_KEY isn't the key that encrypted the data stored in Supabase", "A chave BYD_SECRET_KEY não é a que cifrou os dados guardados na Supabase"),
  pair("BYD_SECRET_KEY must have 64 hexadecimal digits", "BYD_SECRET_KEY tem de ter 64 dígitos hexadecimais"),
  pair("Environment variables missing on Vercel: {names}. After adding them, publish again (Redeploy).", "Faltam variáveis de ambiente na Vercel: {names}. Depois de as juntares, publica de novo (Redeploy)."),
  pair("The key in {file} is damaged", "A chave em {file} está danificada"),
  pair("data/session.key is damaged", "data/session.key está danificado"),
  pair("data/users.json is damaged", "data/users.json está danificado"),
  pair("The dashboard was updated. Stop the server (Ctrl+C) and start it again to finish.", "O painel foi atualizado. Para o servidor (Ctrl+C) e volta a arrancá-lo para concluir."),
  pair(
    "This dashboard's data moved to the cloud, and that is where it runs. Two dashboards talking to BYD would end each other's session. To use this computer again, see docs/vercel.md.",
    "Os dados deste painel passaram para a nuvem, e é lá que ele está a funcionar. Dois painéis a falar com a BYD terminavam a sessão um do outro. Para voltar a usar este computador, vê docs/vercel.md.",
  ),
  pair("The data couldn't be prepared: {error}. Nothing was deleted.", "Não foi possível preparar os dados: {error}. Nada foi apagado."),
  pair("The backup of data/{file} doesn't match the original (is the old dashboard still running?)", "A cópia de segurança de data/{file} não ficou igual ao original (o painel antigo ainda está a correr?)"),
  pair("The file data/users.json is missing, but there is people's data in data/users. Restore it from a backup", "Falta o ficheiro data/users.json, mas há dados de pessoas em data/users. Repõe-no a partir de uma cópia de segurança"),
  pair("Another process of the dashboard is preparing the data", "Outro processo do painel está a preparar os dados"),
  pair("The previous version saved data meanwhile. Restart the dashboard to add it, and try again.", "A versão anterior gravou dados entretanto. Reinicia o painel para os juntar e tenta de novo."),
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

/** A text from the server in the language of the page. One that is not in the list stays as it came: BYD's own words, names. */
export function serverText(lang: Lang, text: string): string {
  if (lang === "pt") return text;
  const exact = EXACT.get(text);
  if (exact !== undefined) return exact;
  for (const { find, holes, en } of PATTERNS) {
    const m = find.exec(text);
    if (!m) continue;
    const part = new Map(holes.map((h, i) => [h.name, h.list ? m[i + 1].split(", ").map((x) => serverText(lang, x)).join(", ") : serverText(lang, m[i + 1])]));
    return en.replace(HOLE, (_, name: string) => part.get(name) ?? "");
  }
  return text;
}
