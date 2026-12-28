"use client";

import Link from "next/link";
import type { StaticImageData } from "next/image";
import { useEffect, useState, type ReactNode } from "react";
import stateEn from "@/assets/landing/state-en.webp";
import statePt from "@/assets/landing/state-pt.webp";
import statePhoneEn from "@/assets/landing/state-phone-en.webp";
import statePhonePt from "@/assets/landing/state-phone-pt.webp";
import { DEMO, DEMO_PRICE } from "@/lib/demo";
import { PUBLIC_PAGE } from "@/lib/i18n/lang";
import { PUBLIC_TITLE, SOURCE_CODE } from "@/lib/site";
import { DailyChart, SocChart, type DailyMetric } from "./charts";
import { IconBattery, IconChart, IconEuro, IconLeaf, IconPlug, IconRoute } from "./icons";
import { LanguageSwitch, Title, useI18n } from "./language";
import { AppMark, Disclaimer } from "./nav";
import { PhoneDemo } from "./phone-demo";
import { Card, Kpi, Segmented } from "./ui";

const WIDTH = "mx-auto w-full max-w-6xl px-6 sm:px-8";
const HEADING = "text-balance text-3xl font-semibold leading-[1.1] tracking-tight sm:text-4xl";
const TEXT = "text-pretty text-base leading-relaxed text-ink-2 sm:text-lg";
const LINK = "font-medium underline underline-offset-2";

/** A picture of the app: the wide one, and on phones one whose text can be read there. */
function Shot({ wide, phone, alt }: { wide: StaticImageData; phone: StaticImageData; alt: string }) {
  return (
    <picture>
      <source media="(max-width: 767px)" srcSet={phone.src} width={phone.width} height={phone.height} />
      <img src={wide.src} width={wide.width} height={wide.height} alt={alt} loading="lazy" className="mx-auto h-auto w-full max-w-md rounded-3xl md:max-w-none" />
    </picture>
  );
}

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

/**
 * The site's address, for whoever is not signed in: what the dashboard is, that it is free, and what to know before
 * giving it a BYD password. What it shows of the app, live or in a picture, is of a made-up car (lib/demo.ts).
 */
export function Landing() {
  const { t, lang } = useI18n();
  const pt = lang === "pt";
  const [open, setOpen] = useState(true);

  // The same question as the login page. Without an answer nothing changes: the server refuses by itself.
  useEffect(() => {
    fetch("/api/auth/login", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { open?: boolean } | null) => setOpen(j?.open !== false))
      .catch(() => {});
  }, []);

  // Each language has its address, so changing the language changes the address too, without loading the page again.
  useEffect(() => {
    const { pathname, search, hash } = window.location;
    if (pathname !== PUBLIC_PAGE[lang]) window.history.replaceState(null, "", PUBLIC_PAGE[lang] + search + hash);
  }, [lang]);

  const enter = (className: string) => (
    <Link href="/login" className={`inline-flex min-h-12 items-center rounded-xl px-6 py-3 text-center text-base font-semibold transition hover:brightness-105 ${className}`}>
      {t("Sign in with your BYD account", "Entrar com a conta BYD")}
    </Link>
  );
  const places = open
    ? t("Free. Currently open to users in Portugal.", "Grátis. Atualmente aberto a utilizadores em Portugal.")
    : t("Registration is closed for now. If you already have an account, sign in as usual.", "O registo está fechado de momento. Se já tens conta, entra como sempre.");

  return (
    <>
      <Title>{t(PUBLIC_TITLE)}</Title>
      <div className="relative overflow-hidden bg-[linear-gradient(90deg,rgba(4,18,27,.82),rgba(4,18,27,.45)_60%,rgba(4,18,27,.3))]">
        <header className={`${WIDTH} flex items-center justify-between gap-3 pt-[calc(1.25rem+env(safe-area-inset-top))]`}>
          <span className="flex min-w-0 items-center gap-3 font-semibold">
            <AppMark className="h-10 w-10" />
            <span className="whitespace-nowrap max-[419px]:sr-only">BYD Pulse</span>
          </span>
          <div className="flex shrink-0 items-center gap-3">
            <LanguageSwitch />
            <Link href="/login" className="inline-flex h-11 items-center px-1 text-sm font-semibold hover:underline">
              {t("Sign in", "Entrar")}
            </Link>
          </div>
        </header>

        <section className={`${WIDTH} grid items-center gap-12 pb-16 pt-14 md:grid-cols-[minmax(0,1fr)_auto] md:pb-20 md:pt-16 lg:gap-20`}>
          <div className="min-w-0">
            <h1 className="text-balance text-[2.6rem] font-semibold leading-[1.04] tracking-tight sm:text-6xl">{t("Follow your BYD, trip by trip", "Acompanha o teu BYD, viagem a viagem")}</h1>
            <p className="mt-6 max-w-xl text-pretty text-lg leading-relaxed text-white/90">
              {t(
                "BYD Pulse shows how your car is doing and keeps its charges and trips, with consumption and cost. It's free and runs in the browser, on your phone or computer.",
                "O BYD Pulse mostra como está o carro e guarda as cargas e as viagens, com o consumo e o custo. É grátis e funciona no browser, no telemóvel ou no computador.",
              )}
            </p>
            <div className="mt-8">{enter("bg-accent text-accent-ink")}</div>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-white/85" aria-live="polite">
              {places}
            </p>
          </div>
          <PhoneDemo />
        </section>
      </div>

      <main className="bg-page">
        <section className={`${WIDTH} py-16 sm:py-24`}>
          <div className="max-w-2xl">
            <h2 className={HEADING}>{t("See whether everything was left closed", "Vê se ficou tudo fechado")}</h2>
            <p className={`mt-4 ${TEXT}`}>
              {t(
                "Range, battery, location, doors, windows, tyres and climate, as of the car's last reading. While it charges, you see when it should reach 80% and 100%.",
                "Autonomia, bateria, localização, portas, vidros, pneus e climatização, segundo a última leitura do carro. Enquanto carrega, vês a que horas deve chegar aos 80% e aos 100%.",
              )}
            </p>
          </div>
          <div className="mt-10">
            <Shot wide={pt ? statePt : stateEn} phone={pt ? statePhonePt : statePhoneEn} alt={t("Cards with the doors locked, the pressure of each tyre and the cabin temperature.", "Cartões com as portas trancadas, a pressão de cada pneu e a temperatura do interior.")} />
          </div>
        </section>

        <section className={`${WIDTH} pb-16 sm:pb-24`}>
          <div className="max-w-2xl">
            <h2 className={HEADING}>{t("The history BYD doesn't keep", "O histórico que a BYD não guarda")}</h2>
            <p className={`mt-4 ${TEXT}`}>
              {t(
                "BYD Pulse reads the car every 30 minutes, or every 5 during a charge or trip, and builds the history from there. You don't have to write anything down.",
                "O BYD Pulse lê o carro a cada 30 minutos, ou a cada 5 durante uma carga ou viagem, e constrói o histórico a partir daí. Não tens de apontar nada.",
              )}
            </p>
          </div>
          <div className="mt-10">
            <HistoryDemo />
          </div>
          <dl className="mt-10 grid gap-8 md:grid-cols-3">
            <Point title={t("What it costs you", "Quanto te custa")}>{t("Set your price per kWh, or a different one for a single charge or trip, and see the cost per 100 km.", "Define o teu preço por kWh, ou outro só para uma carga ou viagem, e vê o custo por 100 km.")}</Point>
            <Point title={t("Where you went", "Por onde andaste")}>{t("A map of each trip with the points recorded along the way, and the place of each charge when the car gave its position.", "Um mapa de cada viagem com os pontos gravados pelo caminho, e o local de cada carga quando o carro deu a posição.")}</Point>
            <Point title={t("By month or by week", "Por mês ou por semana")}>{t("Choose a period and the whole page follows: totals, charts, charges and trips.", "Escolhe um período e toda a página o segue: totais, gráficos, cargas e viagens.")}</Point>
          </dl>
          <p className="mt-10 text-sm text-ink-3">{t("What you see here is the app with a made-up car.", "O que vês aqui é o app com um carro inventado.")}</p>
        </section>

        <section className="bg-accent text-accent-ink">
          <div className={`${WIDTH} grid gap-10 py-16 sm:py-20 md:grid-cols-2 md:gap-16`}>
            <div>
              <h2 className="text-5xl font-semibold leading-none tracking-tight sm:text-7xl">{t("It's free", "É grátis")}</h2>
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
              <div className="mt-7">{enter("bg-accent-ink text-white")}</div>
            </div>
          </div>
        </section>

        <section className={`${WIDTH} py-16 sm:py-24`}>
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
              <a href="https://felipealmeida.xyz/#contact" target="_blank" rel="noopener" className={`-my-2 inline-block py-2 text-ink ${LINK}`}>
                {t("Contact the developer", "Contacta o programador")}
              </a>
              {t(". If you leave, your history, settings and password are deleted for good.", ". Se saíres, o teu histórico, as definições e a palavra-passe são apagados de vez.")}
            </Point>
          </dl>
        </section>

        <section className="border-t border-line">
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
      </main>

      <footer className="flex-1 border-t border-line bg-page text-xs text-ink-3">
        <div className={`${WIDTH} pb-[calc(2rem+env(safe-area-inset-bottom))] pt-6`}>
          <Disclaimer />
        </div>
      </footer>
    </>
  );
}
