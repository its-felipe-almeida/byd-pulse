import { pair, type Pair } from "../i18n/lang.ts";


/** Settings that the "Settings" page can change. Shared by server and browser. */

export type SettingKind = "text" | "secret" | "number" | "select" | "toggle";

export interface SettingDef {
  key: string;
  label: Pair;
  help?: Pair;
  /** Toggles: what the current state does, shown instead of help. */
  helpOn?: Pair;
  helpOff?: Pair;
  kind: SettingKind;
  /** "account" settings are set on the login page, not on Settings. */
  section: "account" | "travel" | "updates" | "battery";
  /** Value used when neither the page nor .env.local sets one. */
  fallback: string;
  options?: { value: string; label: Pair }[];
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  placeholder?: Pair;
  /** Technical: only the administrator sees and changes it. */
  admin?: boolean;
  /** Changing it signs in to BYD again. */
  relogin?: boolean;
  /** Changing it restarts the background collector. */
  restart?: boolean;
}

export const REGION_OPTIONS = [
  { value: "eu", label: pair("Europe", "Europa") },
  { value: "br", label: pair("Brazil", "Brasil") },
  { value: "mx", label: pair("Mexico / Latin America", "México / América Latina") },
  { value: "sg", label: pair("Singapore / APAC", "Singapura / APAC") },
  { value: "au", label: pair("Australia", "Austrália") },
  { value: "jp", label: pair("Japan", "Japão") },
  { value: "uz", label: pair("Uzbekistan", "Uzbequistão") },
  { value: "no", label: pair("Middle East / Africa", "Médio Oriente / África") },
  { value: "id", label: pair("Indonesia", "Indonésia") },
  { value: "tr", label: pair("Turkey", "Turquia") },
  { value: "kr", label: pair("Korea", "Coreia") },
  { value: "in", label: pair("India", "Índia") },
  { value: "vn", label: pair("Vietnam", "Vietname") },
  { value: "sa", label: pair("Saudi Arabia", "Arábia Saudita") },
  { value: "om", label: pair("Oman", "Omã") },
  { value: "kz", label: pair("Kazakhstan", "Cazaquistão") },
];

export const SETTINGS: SettingDef[] = [
  // Conta BYD
  { key: "BYD_USERNAME", section: "account", kind: "text", label: pair("BYD account e-mail", "E-mail da conta BYD"), help: pair("The same one you use in the BYD app.", "O mesmo que usas na app da BYD."), fallback: "", placeholder: pair("name@example.com", "nome@exemplo.com"), relogin: true, restart: true },
  { key: "BYD_PASSWORD", section: "account", kind: "secret", label: pair("BYD account password", "Palavra-passe da conta BYD"), help: pair("Never shown nor sent to the browser. Leave it empty to keep the current one.", "Nunca é mostrada nem enviada para o browser. Deixa em branco para manter a atual."), fallback: "", relogin: true, restart: true },
  { key: "BYD_REGION", section: "account", kind: "select", label: pair("BYD server region", "Região do servidor BYD"), fallback: "br", options: REGION_OPTIONS, relogin: true, restart: true },
  { key: "BYD_COUNTRY_CODE", section: "account", kind: "text", label: pair("Country code", "Código do país"), help: pair("Two letters, for example PT.", "Duas letras, por exemplo PT."), fallback: "BR", placeholder: pair("PT", "PT"), relogin: true, restart: true },
  { key: "BYD_LANGUAGE", section: "account", kind: "text", label: pair("Account language", "Idioma da conta"), fallback: "pt", placeholder: pair("pt", "pt"), relogin: true, restart: true },
  { key: "BYD_TIME_ZONE", section: "account", kind: "text", label: pair("Time zone", "Fuso horário"), help: pair("Used for the days and months in History.", "Usado nos dias e meses do Histórico."), fallback: "Europe/Lisbon", placeholder: pair("Europe/Lisbon", "Europe/Lisbon") },
  {
    key: "BYD_IDENTIFIER_TYPE", section: "account", kind: "select", label: pair("Sign in with", "Entrar com"), fallback: "0", relogin: true, restart: true,
    options: [{ value: "0", label: pair("E-mail", "E-mail") }, { value: "1", label: pair("Mobile phone", "Telemóvel") }],
  },

  // Travel Mode
  { key: "BYD_TRAVEL_MODE", section: "travel", kind: "toggle", label: pair("Travel Mode", "Modo Viagem"), helpOn: pair("On: no automatic readings. The car is only contacted when you press Refresh, on the Home page.", "Ligado: nenhuma leitura automática. O carro só é contactado quando carregas em Atualizar, na página Home."), helpOff: pair("Off: the dashboard reads the car by itself, as set in Automatic readings.", "Desligado: o painel lê o carro sozinho, como está definido em Leituras automáticas."), fallback: "0", restart: true },

  // Updates
  { key: "BYD_POLL_MINUTES", section: "updates", kind: "number", label: pair("Background check", "Consulta em segundo plano"), help: pair("With the page closed. Every 5 min during a charge or trip. 0 turns it off.", "Com a página fechada. Passa a 5 min durante uma carga ou viagem. 0 desliga."), fallback: "30", min: 0, max: 1440, step: 1, unit: "min", restart: true },
  { key: "BYD_CACHE_SECONDS", section: "updates", admin: true, kind: "number", label: pair("Reuse the last full reading for", "Reaproveitar a última leitura completa durante"), help: pair("Opening the page within this time doesn't ask the car again.", "Abrir a página dentro deste tempo não volta a perguntar ao carro."), fallback: "300", min: 0, max: 86400, step: 10, unit: "s" },
  { key: "BYD_MQTT", section: "updates", admin: true, kind: "toggle", label: pair("BYD real-time notifications (MQTT)", "Notificações em tempo real da BYD (MQTT)"), helpOn: pair("On: the dashboard gets BYD's notices as soon as they arrive (doors, locks, charging).", "Ligado: o painel recebe os avisos da BYD logo que chegam (portas, fecho, carga)."), helpOff: pair("Off: the page only shows what comes from the readings of the car.", "Desligado: a página só mostra o que vem das leituras do carro."), fallback: "1", restart: true },
  { key: "BYD_COLLECTOR", section: "updates", kind: "toggle", label: pair("Record history in the background", "Gravar histórico em segundo plano"), helpOn: pair("On: the dashboard reads the car by itself and records trips and charges, even with the page closed.", "Ligado: o painel lê o carro sozinho e grava viagens e cargas, mesmo com a página fechada."), helpOff: pair("Off: History gets no new trips or charges.", "Desligado: o Histórico não recebe novas viagens nem cargas."), fallback: "1", restart: true },

  // Bateria e custos
  { key: "BYD_BATTERY_KWH", section: "battery", kind: "number", label: pair("Usable battery capacity", "Capacidade útil da bateria"), help: pair("If empty, it is estimated from the car's model.", "Em branco, é estimada pelo modelo do carro."), fallback: "", min: 0, max: 250, step: 0.1, unit: "kWh", placeholder: pair("Automatic", "Automático") },
  { key: "BYD_PRICE_KWH", section: "battery", kind: "number", label: pair("Electricity price", "Preço da eletricidade"), help: pair("Used to work out the cost of charges and trips.", "Para calcular o custo das cargas e viagens."), fallback: "", min: 0, max: 10, step: 0.0001, unit: "/kWh", placeholder: pair("0.18", "0,18") },
  {
    key: "BYD_CURRENCY", section: "battery", kind: "select", label: pair("Currency", "Moeda"), fallback: "EUR",
    options: [{ value: "EUR", label: pair("Euro (€)", "Euro (€)") }, { value: "BRL", label: pair("Real (R$)", "Real (R$)") }, { value: "USD", label: pair("Dollar (US$)", "Dólar (US$)") }, { value: "GBP", label: pair("Pound (£)", "Libra (£)") }],
  },
];

export const SECTIONS: { id: SettingDef["section"]; title: Pair; description: Pair }[] = [
  { id: "travel", title: pair("Travel Mode", "Modo Viagem"), description: pair("Saves the 12 V battery when the car will be parked for a long time. While it is on, trips and charges have no detail or don't appear in History, and can't be recovered later. When you turn it off, automatic readings start again by themselves.", "Para poupar a bateria de 12 V quando o carro vai ficar parado muito tempo. Enquanto está ligado, as viagens e as cargas ficam sem detalhe ou não aparecem no Histórico, e não são recuperadas depois. Ao desligar, as leituras automáticas recomeçam sozinhas.") },
  { id: "updates", title: pair("Automatic readings", "Leituras automáticas"), description: pair("With the page open, the dashboard reads the car when it opens and when you press Refresh. Here you set what runs in the background.", "Com a página aberta, o painel lê o carro ao abrir e quando carregas em Atualizar. Aqui defines o que corre em segundo plano.") },
  { id: "battery", title: pair("Battery and costs", "Bateria e custos"), description: pair("Used in History to work out energy and costs.", "Usados no Histórico para calcular energia e custos.") },
];

/** Said instead of a reading when Travel Mode is on and there is nothing saved to show. */
/** As the server sends it; pages translate it like any other text of the server (i18n/message.ts). */
export const TRAVEL_NOTE = pair("Travel Mode is on, so the dashboard doesn't read the car by itself. Press Refresh to read it now.", "O Modo Viagem está ligado, por isso o painel não lê o carro sozinho. Carrega em Atualizar para o ler agora.");

export type SettingSource = "page" | "env" | "default";

/** What the server sends to the browser. Secrets never carry their value. */
export interface SettingView {
  key: string;
  value: string;
  source: SettingSource;
  /** For secrets: whether one is set. */
  isSet?: boolean;
}
