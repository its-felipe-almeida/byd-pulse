"use client";

import Link from "next/link";
import { Fragment, useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import photo from "@/assets/backgrounds/seal-u-country-large.webp";
import { DEMO, DEMO_PRICE } from "@/lib/demo";
import { DEMO_PAGE } from "@/lib/demo-mode";
import { PUBLIC_PAGE } from "@/lib/i18n/lang";
import { CONTACT, PUBLIC_TITLE, SOURCE_CODE } from "@/lib/site";
import { DailyChart, SocChart, type DailyMetric } from "./charts";
import { IconBattery, IconChart, IconEuro, IconGauge, IconLeaf, IconLock, IconPin, IconPlug, IconRoute, IconTire } from "./icons";
import { ClimateCard, SecurityCard, TiresCard } from "./home/state-cards";
import { InstallNotice } from "./install";
import { startMotion } from "./landing-motion";
import { LanguageSwitch, Title, useI18n } from "./language";
import { AppMark, Disclaimer } from "./nav";
import { PhoneDemo } from "./phone-demo";
import { ThemeButton, useDark } from "./theme";
import { ButtonDot, Card, Kpi, Segmented } from "./ui";
import "./landing.css";

const WIDTH = "mx-auto w-full max-w-[1440px] px-(--gut)";
const HEADING = "text-balance text-[clamp(2rem,3.15vw,3rem)] leading-[1.08] tracking-[-0.03em]";
const TEXT = "text-pretty text-base leading-relaxed text-ink-2 sm:text-lg";
const LINK = "font-medium underline underline-offset-2";

/** The totals and charts of the History page, with the made-up car. The charts are the app's own, so they answer the mouse and the finger. */
function HistoryDemo() {
  const { fmt, money, t } = useI18n();
  const [metric, setMetric] = useState<DailyMetric>("km");
  const { totals } = DEMO;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6">
        <Kpi icon={<IconRoute size={14} />} label={t("Distance", "Distância")} value={fmt(totals.km, "km", 0)} hint={t(`${totals.trips} trips`, `${totals.trips} viagens`)} />
        <Kpi icon={<IconBattery size={14} />} label={t("Energy used", "Energia gasta")} value={fmt(totals.kwhUsed, "kWh", 0)} />
        <Kpi icon={<IconLeaf size={14} />} label={t("Average consumption", "Consumo médio")} value={fmt(totals.kwhPer100)} hint="kWh/100 km" />
        <Kpi icon={<IconPlug size={14} />} label={t("Energy charged", "Energia carregada")} value={fmt(totals.kwhCharged, "kWh", 0)} hint={t(`${totals.charges} charges`, `${totals.charges} cargas`)} />
        <Kpi icon={<IconEuro size={14} />} label={t("Cost of trips", "Custo das viagens")} value={money(totals.cost, "EUR")} hint={t(`At ${money(DEMO_PRICE, "EUR")}/kWh`, `A ${money(DEMO_PRICE, "EUR")}/kWh`)} />
        <Kpi icon={<IconEuro size={14} />} label={t("Cost per 100 km", "Custo por 100 km")} value={money(totals.costPer100, "EUR")} />
      </div>
      <Card
        title={metric === "km" ? t("Kilometres per day", "Quilómetros por dia") : t("Energy used per day", "Energia gasta por dia")}
        icon={<IconChart size={16} />}
        subtitle={t("Move the mouse or your finger over the chart", "Passa o rato ou o dedo por cima do gráfico")}
        action={
          <Segmented
            label={t("Metric", "Métrica")}
            value={metric}
            onChange={setMetric}
            options={[
              { value: "km", label: "km" },
              { value: "kwhUsed", label: "kWh" },
            ]}
          />
        }
      >
        <div className="mt-6">
          <DailyChart days={DEMO.days} keys={DEMO.dayKeys} metric={metric} currency="EUR" />
        </div>
      </Card>
      <Card title={t("Battery level", "Nível da bateria")} icon={<IconBattery size={16} />} subtitle={t("Last 14 days", "Últimos 14 dias")}>
        <div className="mt-6">
          <SocChart series={DEMO.report.socSeries} />
        </div>
      </Card>
    </div>
  );
}

function Point({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-base font-semibold">{title}</dt>
      <dd className="mt-1.5 text-pretty text-[15px] leading-relaxed text-ink-2">{children}</dd>
    </div>
  );
}

/** A text cut into letters, which landing-motion.ts shows one by one. Screen readers get it whole. */
function Letters({ text, accent }: { text: string; accent?: string }) {
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        {text.split("\n").map((line, i) => (
          <Fragment key={i}>
            {i ? <br /> : null}
            {line.split(" ").map((word, j) => {
              const from = accent ? word.indexOf(accent) : -1;
              return (
                <Fragment key={j}>
                  {i || j ? " " : null}
                  <span className="lp-word">
                    {[...word].map((c, k) => (
                      <span key={k} className="lp-char" data-accent={accent && from >= 0 && k >= from && k < from + accent.length ? "" : undefined}>
                        {c}
                      </span>
                    ))}
                  </span>
                </Fragment>
              );
            })}
          </Fragment>
        ))}
      </span>
    </>
  );
}

/** The way in: to the dashboard, or to the login page first. */
function Enter({ large, signedIn, children }: { large?: boolean; signedIn: boolean; children: string }) {
  return (
    <Link href={signedIn ? "/home" : "/login"} className={large ? "btn btn-lg" : "btn"}>
      <span>{children}</span>
      <ButtonDot />
    </Link>
  );
}

const delay = (seconds: number) => ({ "--d": `${seconds}s` }) as CSSProperties;

/**
 * The site's address: what the dashboard is, that it is free, and what to know before
 * giving it a BYD password. What it shows of the app is drawn live, with a made-up car (lib/demo.ts).
 * `anyCountry`: on a computer, whoever signs in chooses the country; the published dashboard is only for Portugal.
 */
export function Landing({ signedIn, anyCountry }: { signedIn: boolean; anyCountry: boolean }) {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState(true);

  // The same question as the login page. Without an answer nothing changes: the server refuses by itself.
  useEffect(() => {
    if (signedIn) return;
    fetch("/api/auth/login", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { open?: boolean } | null) => setOpen(j?.open !== false))
      .catch(() => {});
  }, [signedIn]);

  const root = useRef<HTMLDivElement>(null);
  const opened = useRef(false);
  /** The button in the bar, once the one on the first screen is gone. */
  const [button, setButton] = useState(false);
  const dark = useDark();
  // Another language brings other letters and another theme other colours, so the movement starts again with them, without the opening.
  useEffect(() => {
    if (!root.current) return;
    return startMotion(root.current, { dark, intro: !opened.current, onButton: setButton, onOpened: () => (opened.current = true) });
  }, [lang, dark]);

  // Each language has its address, so changing the language changes the address too, without loading the page again.
  useEffect(() => {
    const { pathname, search, hash } = window.location;
    if (pathname !== PUBLIC_PAGE[lang]) window.history.replaceState(null, "", PUBLIC_PAGE[lang] + search + hash);
  }, [lang]);

  // Without a new entry in the browser's history: Next doesn't know those that a plain link adds, and going back would stop working.
  const goTo = (e: MouseEvent, id: string) => {
    e.preventDefault();
    root.current?.querySelector(`#${id}`)?.scrollIntoView();
  };
  const sections = [
    ["car", t("Your car", "O carro")],
    ["history", t("History", "Histórico")],
    ["free", t("Price", "Preço")],
    ["before", t("Questions", "Perguntas")],
    ["code", t("Open code", "Código aberto")],
  ];

  const enter = (
    <div className="flex flex-wrap items-center gap-3">
      <Enter large signedIn={signedIn}>
        {signedIn ? t("Open the dashboard", "Abrir o painel") : t("Sign in with your BYD account", "Entrar com a conta BYD")}
      </Enter>
      {/* Not a Link: it would be loaded in advance, and loading it starts the demonstration. */}
      {signedIn ? null : (
        <a href={DEMO_PAGE} rel="nofollow" className="btn btn-lg btn-quiet">
          {t("See a demonstration", "Ver uma demonstração")}
        </a>
      )}
    </div>
  );
  const places = signedIn
    ? t("You are signed in.", "Tens a sessão iniciada.")
    : open && anyCountry
    ? t("Free. You choose the country of your BYD account when you sign in.", "Grátis. Escolhes o país da tua conta BYD ao entrar.")
    : open
    ? t("Free. Currently open to users in Portugal.", "Grátis. Atualmente aberto a utilizadores em Portugal.")
    : t("Registration is closed for now. If you already have an account, sign in as usual.", "O registo está fechado de momento. Se já tens conta, entra como sempre.");

  const features = [
    [IconBattery, t("Battery", "Bateria")],
    [IconGauge, t("Range", "Autonomia")],
    [IconPin, t("Location", "Localização")],
    [IconRoute, t("Trips", "Viagens")],
    [IconPlug, t("Charges", "Cargas")],
    [IconEuro, t("Costs", "Custos")],
    [IconLock, t("Doors", "Portas")],
    [IconTire, t("Tyres", "Pneus")],
  ] as const;

  return (
    <>
      <Title>{t(PUBLIC_TITLE)}</Title>
      <div ref={root} className="lp">
        <div className="lp-glow" aria-hidden>
          <canvas data-lp="glow" width={96} height={60} />
        </div>

        <header className={button ? "lp-nav on" : "lp-nav"} style={signedIn ? ({ "--cta": "138px" } as CSSProperties) : undefined}>
          <span className="lp-brand">
            <AppMark />
            <span className="max-[439px]:sr-only">BYD Pulse</span>
          </span>
          <nav className="lp-links" aria-label={t("On this page", "Nesta página")}>
            {sections.map(([id, name]) => (
              <a key={id} href={`#${id}`} onClick={(e) => goTo(e, id)}>
                {name}
              </a>
            ))}
          </nav>
          <ThemeButton />
          <LanguageSwitch short />
          <div className="lp-navcta" inert={!button}>
            <Enter signedIn={signedIn}>{signedIn ? t("Dashboard", "Painel") : t("Sign in", "Entrar")}</Enter>
          </div>
        </header>

        <main>
          <section className={signedIn ? "lp-hero" : "lp-hero lp-two"}>
            <h1 data-lp="headline">
              <Letters text={t("Follow your BYD,\ntrip by trip", "Acompanha o teu BYD,\nviagem a viagem")} accent="BYD" />
            </h1>
            <p className="lp-note lp-fade" style={delay(1.15)} aria-live="polite">
              {places}
            </p>
            <div className="lp-enter lp-fade" style={delay(1.3)}>
              {enter}
            </div>
            <ul className="lp-features" aria-label={t("What it shows", "O que mostra")}>
              {features.map(([Icon, name], i) => (
                <li key={i} className="lp-fade" style={delay(1.25 + (i % 4) * 0.07 + (i > 3 ? 0.17 : 0))}>
                  <Icon />
                  {name}
                </li>
              ))}
            </ul>
          </section>

          <section className="lp-statement">
            <div className="lp-pin">
              <p data-lp="statement">
                <Letters
                  text={t(
                    "BYD Pulse reads your car\nevery 30 minutes, keeps its trips and charges,\nand shows its range, location and costs\nwithout you writing anything down",
                    "O BYD Pulse lê o teu carro\na cada 30 minutos, guarda as viagens e as cargas,\ne mostra a autonomia, a localização e os custos\nsem teres de apontar nada",
                  )}
                />
              </p>
            </div>
          </section>

          <section className="lp-split on-dark" data-lp="panel">
            <div>
              <h2 data-lp="panel-title">
                <Letters text={t("Your car in view,\neven from afar", "O carro à vista,\nmesmo ao longe")} />
              </h2>
              <div className="lp-row" data-lp="row">
                <h3>{t("For BYD owners", "Para quem tem um BYD")}</h3>
                <p>
                  <strong>{t("Check the range. Confirm it's locked. Know what you spend.", "Vê a autonomia. Confirma que está trancado. Sabe quanto gastas.")}</strong>{" "}
                  {t(
                    "BYD Pulse brings the car, its trips, its charges and their cost together in one place, on your phone or computer.",
                    "O BYD Pulse junta o carro, as viagens, as cargas e o custo delas num só sítio, no telemóvel ou no computador.",
                  )}
                </p>
              </div>
            </div>
            <div className="lp-photo">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img data-lp="photo" src={photo.src} width={photo.width} height={photo.height} alt={t("A white BYD Seal U parked outdoors", "Um BYD Seal U branco estacionado ao ar livre")} />
            </div>
          </section>

          <div className="lp-rest on-dark">
            <section id="car" className={`${WIDTH} py-16 sm:py-24`}>
              <div className="grid items-center gap-12 md:grid-cols-[minmax(0,1fr)_auto] lg:gap-20">
                <div className="max-w-2xl">
                  <h2 className={HEADING}>{t("See whether everything was left closed", "Vê se ficou tudo fechado")}</h2>
                  <p className={`mt-4 ${TEXT}`}>
                    {t(
                      "Range, battery, location, doors, windows, tyres and climate, as of the car's last reading. While it charges, you see when it should reach 80% and 100%.",
                      "Autonomia, bateria, localização, portas, vidros, pneus e climatização, segundo a última leitura do carro. Enquanto carrega, vês a que horas deve chegar aos 80% e aos 100%.",
                    )}
                  </p>
                </div>
                <div>
                  <PhoneDemo />
                </div>
              </div>
              <div className="lp-window on-theme mt-12 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                <SecurityCard rt={DEMO.realtime} />
                <TiresCard rt={DEMO.realtime} />
                <div className="grid max-xl:col-span-full max-md:hidden">
                  <ClimateCard rt={DEMO.realtime} />
                </div>
              </div>
            </section>

            <section id="history" className={`${WIDTH} pb-16 sm:pb-24`}>
              <div className="max-w-2xl">
                <h2 className={HEADING}>{t("The history BYD doesn't keep", "O histórico que a BYD não guarda")}</h2>
                <p className={`mt-4 ${TEXT}`}>
                  {t(
                    "BYD Pulse reads the car every 30 minutes, or every 5 during a charge or trip, and builds the history from there.",
                    "O BYD Pulse lê o carro a cada 30 minutos, ou a cada 5 durante uma carga ou viagem, e constrói o histórico a partir daí.",
                  )}
                </p>
              </div>
              <div className="lp-window on-theme mt-10">
                <HistoryDemo />
              </div>
              <dl className="mt-10 grid gap-8 md:grid-cols-3">
                <Point title={t("What it costs you", "Quanto te custa")}>{t("Set your price per kWh, or a different one for a single charge or trip, and see the cost per 100 km.", "Define o teu preço por kWh, ou outro só para uma carga ou viagem, e vê o custo por 100 km.")}</Point>
                <Point title={t("Where you went", "Por onde andaste")}>{t("A map of each trip with the points recorded along the way, and the place of each charge when the car gave its position.", "Um mapa de cada viagem com os pontos gravados pelo caminho, e o local de cada carga quando o carro deu a posição.")}</Point>
                <Point title={t("By month or by week", "Por mês ou por semana")}>{t("Choose a period and the whole page follows: totals, charts, charges and trips.", "Escolhe um período e toda a página o segue: totais, gráficos, cargas e viagens.")}</Point>
              </dl>
              <p className="mt-10 text-sm text-ink-3">{t("What you see here is the app with a made-up car.", "O que vês aqui é o app com um carro inventado.")}</p>
            </section>

            <section id="free" className="lp-free bg-accent text-accent-ink">
              <div className={`${WIDTH} grid gap-10 py-16 sm:py-20 md:grid-cols-2 md:gap-16`}>
                <div>
                  <h2 className="text-5xl leading-none tracking-[-0.035em] sm:text-7xl">{t("It's free", "É grátis")}</h2>
                  <p className="mt-5 max-w-md text-pretty text-lg leading-relaxed">
                    {t("No subscription, no paid version and no card to give. It's a personal project.", "Sem mensalidade, sem versão paga e sem cartão para dar. É um projeto pessoal.")}
                  </p>
                </div>
                <div>
                  <h3 className="text-xl font-semibold">{t("To start", "Para começar")}</h3>
                  <ol className="mt-4 list-decimal space-y-3 pl-5 text-base leading-relaxed marker:font-semibold">
                    <li>{t("You need a BYD app account with your car in it.", "Precisas de uma conta da app da BYD com o teu carro.")}</li>
                    <li>{t("Sign in with that same e-mail and password. Your account is created the first time.", "Entra com esse mesmo e-mail e palavra-passe. A tua conta é criada na primeira vez.")}</li>
                    <li>{t("The history starts then. Earlier trips and charges don't appear.", "O histórico começa nessa altura. As viagens e cargas anteriores não aparecem.")}</li>
                  </ol>
                  <div className="mt-7">{enter}</div>
                </div>
              </div>
            </section>

            <section id="before" className={`${WIDTH} py-16 sm:py-24`}>
              <h2 className={HEADING}>{t("Before you sign in", "Antes de entrares")}</h2>
              <dl className="mt-10 grid gap-x-16 gap-y-9 md:grid-cols-2">
                <Point title={t("What happens to my BYD password?", "O que acontece à minha palavra-passe da BYD?")}>
                  {t(
                    "It is stored encrypted, because the dashboard needs it to read the car when you're not here. Whoever runs the dashboard could technically open it, so only sign in if you're comfortable with that.",
                    "Fica guardada cifrada, porque o painel precisa dela para ler o carro quando não estás cá. Quem gere o painel poderia, tecnicamente, abri-la, por isso entra só se estás à vontade com isso.",
                  )}
                </Point>
                <Point title={t("Who sees my car?", "Quem vê o meu carro?")}>
                  {t(
                    "Other people with an account never see your car, history or location. The administration page shows your e-mail and when the car was last read, but not where it is.",
                    "As outras pessoas com conta nunca veem o teu carro, o histórico ou a localização. A página de administração mostra o teu e-mail e quando o carro foi lido, mas não onde está.",
                  )}
                </Point>
                <Point title={t("Can it control the car?", "Consegue controlar o carro?")}>{t("No. It only reads data: it doesn't lock the car, start the climate control or send any other command.", "Não. Só lê dados: não tranca o carro, não liga a climatização nem envia qualquer outro comando.")}</Point>
                <Point title={t("Does it use the car's battery?", "Gasta bateria do carro?")}>
                  {t("A little. Each full reading wakes the car up. If it will be parked for a long time, Travel Mode turns the automatic readings off.", "Um pouco. Cada leitura completa acorda o carro. Se ele vai ficar parado muito tempo, o Modo Viagem desliga as leituras automáticas.")}
                </Point>
                <Point title={t("Is it from BYD?", "É da BYD?")}>{t("No. It's an independent project that uses the same data as the BYD app, which may arrive a few minutes late.", "Não. É um projeto independente que usa os mesmos dados da app da BYD, que podem chegar com alguns minutos de atraso.")}</Point>
                <Point title={t("I'm in another country, or I want to leave", "Estou noutro país, ou quero sair")}>
                  <a href={CONTACT.url} target="_blank" rel="noopener" className={`-my-2 inline-block py-2 text-ink ${LINK}`}>
                    {t(CONTACT.link)}
                  </a>
                  {t(". If you leave, your history, settings and password are deleted for good.", ". Se saíres, o teu histórico, as definições e a palavra-passe são apagados de vez.")}
                </Point>
              </dl>
            </section>

            <section id="code" className="border-t border-line">
              <div className={`${WIDTH} grid gap-8 py-16 sm:py-24 md:grid-cols-2 md:gap-16`}>
                <h2 className={HEADING}>{t("The code is open, so you can run it yourself", "O código é aberto, por isso também o podes executar tu")}</h2>
                <div>
                  <p className={TEXT}>
                    {t(
                      "Anyone can run BYD Pulse on their own computer. Your BYD password and the history are then kept there and not here, and the history is only recorded while it is running.",
                      "Qualquer pessoa pode executar o BYD Pulse no seu próprio computador. Assim, a palavra-passe da BYD e o histórico ficam guardados lá e não aqui, e o histórico só é gravado enquanto ele estiver a correr.",
                    )}
                  </p>
                  <a href={`${SOURCE_CODE}#run-it-on-a-computer`} target="_blank" rel="noopener" className={`mt-4 inline-block py-2 text-ink ${LINK}`}>
                    {t("See the code and how to run it, on GitHub", "Ver o código e como o executar, no GitHub (em inglês)")}
                  </a>
                </div>
              </div>
            </section>
          </div>
        </main>

        <footer className="lp-rest on-dark border-t border-line text-xs text-ink-3">
          <div className={`${WIDTH} pb-[calc(2rem+env(safe-area-inset-bottom))] pt-6`}>
            <Disclaimer />
          </div>
        </footer>
      </div>
      {/* Only after the first screen, so that it never covers the button to sign in. */}
      {button ? <InstallNotice low /> : null}
    </>
  );
}
