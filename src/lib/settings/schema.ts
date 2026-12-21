/** Settings that the "Configurações" page can change. Shared by server and browser. */

export type SettingKind = "text" | "secret" | "number" | "select" | "toggle";

export interface SettingDef {
  key: string;
  label: string;
  help?: string;
  kind: SettingKind;
  section: "account" | "updates" | "battery" | "security";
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
    key: "BYD_IDENTIFIER_TYPE", section: "account", kind: "select", label: "Tipo de login", fallback: "0", relogin: true, restart: true,
    options: [{ value: "0", label: "E-mail" }, { value: "1", label: "Telemóvel" }],
  },

  // Atualizações
  {
    key: "UI_AUTO_CHECK_SECONDS", section: "updates", kind: "select", label: "Verificar o carro com a página aberta",
    help: "Só enquanto a página está aberta e visível. Cada verificação acorda o módulo do carro.", fallback: "60",
    options: [{ value: "30", label: "A cada 30 s" }, { value: "60", label: "A cada 1 min" }, { value: "120", label: "A cada 2 min" }, { value: "300", label: "A cada 5 min" }, { value: "0", label: "Desligado" }],
  },
  { key: "BYD_POLL_MINUTES", section: "updates", kind: "number", label: "Consulta em segundo plano", help: "Com a página fechada. Passa a 5 min durante uma carga ou viagem. 0 desliga.", fallback: "30", min: 0, max: 1440, step: 1, unit: "min", restart: true },
  { key: "BYD_CACHE_SECONDS", section: "updates", kind: "number", label: "Reaproveitar a última leitura completa durante", help: "Abrir a página dentro deste tempo não volta a perguntar ao carro.", fallback: "300", min: 0, max: 86400, step: 10, unit: "s" },
  { key: "BYD_MQTT", section: "updates", kind: "toggle", label: "Notificações em tempo real da BYD (MQTT)", fallback: "1", restart: true },
  { key: "BYD_COLLECTOR", section: "updates", kind: "toggle", label: "Gravar histórico em segundo plano", help: "Desligado, o Histórico deixa de receber novas cargas e viagens.", fallback: "1", restart: true },

  // Bateria e custos
  { key: "BYD_BATTERY_KWH", section: "battery", kind: "number", label: "Capacidade útil da bateria", help: "Em branco, é estimada pelo modelo do carro.", fallback: "", min: 0, max: 250, step: 0.1, unit: "kWh", placeholder: "Automático" },
  { key: "BYD_PRICE_KWH", section: "battery", kind: "number", label: "Preço da eletricidade", help: "Para calcular o custo das cargas e viagens.", fallback: "", min: 0, max: 10, step: 0.001, unit: "/kWh", placeholder: "0,18" },
  {
    key: "BYD_CURRENCY", section: "battery", kind: "select", label: "Moeda", fallback: "EUR",
    options: [{ value: "EUR", label: "Euro (€)" }, { value: "BRL", label: "Real (R$)" }, { value: "USD", label: "Dólar (US$)" }, { value: "GBP", label: "Libra (£)" }],
  },

  // Segurança
  { key: "DASHBOARD_PASSWORD", section: "security", kind: "secret", label: "Palavra-passe do painel", help: "Pedida pelo browser para abrir o painel. Recomendado se o painel for acessível fora deste computador. Deixa em branco para manter a atual.", fallback: "" },
  { key: "BYD_DEMO", section: "security", kind: "toggle", label: "Modo de demonstração", help: "Mostra dados fictícios em vez do teu carro.", fallback: "0", relogin: true, restart: true },
];

export const SECTIONS: { id: SettingDef["section"]; title: string; description: string }[] = [
  { id: "account", title: "Conta BYD", description: "A conta usada para falar com o teu carro." },
  { id: "updates", title: "Atualizações e cache", description: "Com que frequência o painel pergunta ao carro. Menos perguntas poupam a bateria de 12 V." },
  { id: "battery", title: "Bateria e custos", description: "Usados no Histórico para calcular energia e custos." },
  { id: "security", title: "Segurança e modo", description: "Proteção do painel e dados de demonstração." },
];

export type SettingSource = "page" | "env" | "default";

/** What the server sends to the browser. Secrets never carry their value. */
export interface SettingView {
  key: string;
  value: string;
  source: SettingSource;
  /** For secrets: whether one is set. */
  isSet?: boolean;
}
