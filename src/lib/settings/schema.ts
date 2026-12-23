/** Settings that the "Configurações" page can change. Shared by server and browser. */

export type SettingKind = "text" | "secret" | "number" | "select" | "toggle";

export interface SettingDef {
  key: string;
  label: string;
  help?: string;
  /** Toggles: what the current state does, shown instead of help. */
  helpOn?: string;
  helpOff?: string;
  kind: SettingKind;
  /** "account" settings are set on the login page, not on Definições. */
  section: "account" | "travel" | "updates" | "battery" | "security";
  /** Value used when neither the page nor .env.local sets one. */
  fallback: string;
  options?: { value: string; label: string }[];
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  placeholder?: string;
  /** Changing it signs in to BYD again. */
  relogin?: boolean;
  /** Changing it restarts the background collector. */
  restart?: boolean;
}

export const REGION_OPTIONS = [
  { value: "eu", label: "Europa" },
  { value: "br", label: "Brasil" },
  { value: "mx", label: "México / América Latina" },
  { value: "sg", label: "Singapura / APAC" },
  { value: "au", label: "Austrália" },
  { value: "jp", label: "Japão" },
  { value: "uz", label: "Uzbequistão" },
  { value: "no", label: "Médio Oriente / África" },
  { value: "id", label: "Indonésia" },
  { value: "tr", label: "Turquia" },
  { value: "kr", label: "Coreia" },
  { value: "in", label: "Índia" },
  { value: "vn", label: "Vietname" },
  { value: "sa", label: "Arábia Saudita" },
  { value: "om", label: "Omã" },
  { value: "kz", label: "Cazaquistão" },
];

export const SETTINGS: SettingDef[] = [
  // Conta BYD
  { key: "BYD_USERNAME", section: "account", kind: "text", label: "E-mail da conta BYD", help: "O mesmo que usas na app da BYD.", fallback: "", placeholder: "nome@exemplo.com", relogin: true, restart: true },
  { key: "BYD_PASSWORD", section: "account", kind: "secret", label: "Palavra-passe da conta BYD", help: "Nunca é mostrada nem enviada para o browser. Deixa em branco para manter a atual.", fallback: "", relogin: true, restart: true },
  { key: "BYD_REGION", section: "account", kind: "select", label: "Região do servidor BYD", fallback: "br", options: REGION_OPTIONS, relogin: true, restart: true },
  { key: "BYD_COUNTRY_CODE", section: "account", kind: "text", label: "Código do país", help: "Duas letras, por exemplo PT.", fallback: "BR", placeholder: "PT", relogin: true, restart: true },
  { key: "BYD_LANGUAGE", section: "account", kind: "text", label: "Idioma da conta", fallback: "pt", placeholder: "pt", relogin: true, restart: true },
  { key: "BYD_TIME_ZONE", section: "account", kind: "text", label: "Fuso horário", help: "Usado nos dias e meses do Histórico.", fallback: "Europe/Lisbon", placeholder: "Europe/Lisbon" },
  {
    key: "BYD_IDENTIFIER_TYPE", section: "account", kind: "select", label: "Entrar com", fallback: "0", relogin: true, restart: true,
    options: [{ value: "0", label: "E-mail" }, { value: "1", label: "Telemóvel" }],
  },

  // Modo Viagem
  { key: "BYD_TRAVEL_MODE", section: "travel", kind: "toggle", label: "Modo Viagem", helpOn: "Ligado: nenhuma leitura automática. O carro só é contactado quando carregas em Atualizar, na página Agora.", helpOff: "Desligado: o painel lê o carro sozinho, como está definido em Atualizações e cache.", fallback: "0", restart: true },

  // Atualizações
  { key: "BYD_POLL_MINUTES", section: "updates", kind: "number", label: "Consulta em segundo plano", help: "Com a página fechada. Passa a 5 min durante uma carga ou viagem. 0 desliga.", fallback: "30", min: 0, max: 1440, step: 1, unit: "min", restart: true },
  { key: "BYD_CACHE_SECONDS", section: "updates", kind: "number", label: "Reaproveitar a última leitura completa durante", help: "Abrir a página dentro deste tempo não volta a perguntar ao carro.", fallback: "300", min: 0, max: 86400, step: 10, unit: "s" },
  { key: "BYD_MQTT", section: "updates", kind: "toggle", label: "Notificações em tempo real da BYD (MQTT)", helpOn: "Ligado: o painel recebe os avisos da BYD logo que chegam (portas, fecho, carga).", helpOff: "Desligado: a página só mostra o que vem das leituras do carro.", fallback: "1", restart: true },
  { key: "BYD_COLLECTOR", section: "updates", kind: "toggle", label: "Gravar histórico em segundo plano", helpOn: "Ligado: o painel lê o carro sozinho e grava viagens e cargas, mesmo com a página fechada.", helpOff: "Desligado: o Histórico não recebe novas viagens nem cargas.", fallback: "1", restart: true },

  // Bateria e custos
  { key: "BYD_BATTERY_KWH", section: "battery", kind: "number", label: "Capacidade útil da bateria", help: "Em branco, é estimada pelo modelo do carro.", fallback: "", min: 0, max: 250, step: 0.1, unit: "kWh", placeholder: "Automático" },
  { key: "BYD_PRICE_KWH", section: "battery", kind: "number", label: "Preço da eletricidade", help: "Para calcular o custo das cargas e viagens.", fallback: "", min: 0, max: 10, step: 0.0001, unit: "/kWh", placeholder: "0,18" },
  {
    key: "BYD_CURRENCY", section: "battery", kind: "select", label: "Moeda", fallback: "EUR",
    options: [{ value: "EUR", label: "Euro (€)" }, { value: "BRL", label: "Real (R$)" }, { value: "USD", label: "Dólar (US$)" }, { value: "GBP", label: "Libra (£)" }],
  },

  // Segurança
  { key: "BYD_DEMO", section: "security", kind: "toggle", label: "Modo de demonstração", helpOn: "Ligado: mostra dados fictícios em vez do teu carro.", helpOff: "Desligado: mostra os dados do teu carro.", fallback: "0", relogin: true, restart: true },
];

export const SECTIONS: { id: SettingDef["section"]; title: string; description: string }[] = [
  { id: "travel", title: "Modo Viagem", description: "Para poupar a bateria de 12 V quando o carro vai ficar parado muito tempo. Enquanto está ligado, as viagens e as cargas ficam sem detalhe ou não aparecem no Histórico, e não são recuperadas depois. Ao desligar, as leituras automáticas recomeçam sozinhas." },
  { id: "updates", title: "Atualizações e cache", description: "Com a página aberta, o painel lê o carro ao abrir e quando carregas em Atualizar. Aqui defines o que corre em segundo plano." },
  { id: "battery", title: "Bateria e custos", description: "Usados no Histórico para calcular energia e custos." },
  { id: "security", title: "Modo", description: "Dados de demonstração." },
];

/** Said instead of a reading when Modo Viagem is on and there is nothing saved to show. */
export const TRAVEL_NOTE = "O Modo Viagem está ligado, por isso o painel não lê o carro sozinho. Carrega em Atualizar para o ler agora.";

export type SettingSource = "page" | "env" | "default";

/** What the server sends to the browser. Secrets never carry their value. */
export interface SettingView {
  key: string;
  value: string;
  source: SettingSource;
  /** For secrets: whether one is set. */
  isSet?: boolean;
}
