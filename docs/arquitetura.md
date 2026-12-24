# Arquitetura

## Visão geral

Uma única aplicação Next.js faz tudo: serve as páginas, expõe a API interna, fala com a nuvem da BYD e lê o carro em segundo plano. O mesmo código corre de duas formas:

| | Na Vercel (em uso) | No computador |
|---|---|---|
| Dados | Supabase | Ficheiros em `data/` |
| Leituras automáticas | cron-job.org chama `/api/cron` | Temporizador no processo |
| MQTT | Só durante uma leitura | Sempre ligado |
| Servidores | Vários ao mesmo tempo | Um só |

A escolha depende só de `SUPABASE_URL` estar definida (`CLOUD`, em [`queue.ts`](../src/lib/cloud/queue.ts)). As ligações entre serviços estão em [Como tudo comunica](comunicacoes.md). Este documento trata do interior do código.

```mermaid
flowchart TD
  browser["Browser"]
  proxy["proxy.ts<br/>verifica a sessão"]
  api["Rotas /api"]
  service["byd/service.ts<br/>cache e leitura completa"]
  collector["history/collector.ts<br/>recolha em segundo plano"]
  cron["cloud/car.ts<br/>chamado pelo cron, só na Vercel"]
  client["byd/client.ts<br/>sessão e protocolo"]
  bus["live/bus.ts<br/>eventos"]
  files[("data/<br/>na Vercel, cópia da Supabase")]
  byd["Nuvem da BYD"]

  browser --> proxy --> api
  api --> service
  service --> client
  api -->|/api/cron| cron --> collector
  collector --> client
  client -->|HTTPS cifrado| byd
  byd -->|MQTT| collector
  service --> bus
  collector --> bus
  service --> files
  collector --> files
  bus --> files
  bus -->|SSE| browser
```

Na Vercel, a rota de leitura (**Atualizar**) também passa por `cloud/car.ts`, que reserva a vez e abre o MQTT antes de chamar `service.ts`.

## Várias pessoas

`data/users.json` diz quem usa o painel e que e-mails o dono autorizou. Tudo o resto de cada pessoa está em `data/users/<id>/` e, em memória, em `userState(id, …)`.

- **A pessoa vem sempre do cookie.** `currentUser()` ou `vehicleParam()` devolvem-na, e cada função do servidor recebe esse `UserId` de forma explícita. Não há uma conta «atual» global de que alguma parte se possa servir por engano. O tipo `UserId` é próprio: passar um VIN no lugar dele não compila.
- **Quem administra é decidido por `isAdmin()`**, em `registry.ts`: a conta de `BYD_OWNER_EMAIL` ou, sem essa variável, o dono. É verificado em `proxy.ts`, em [`src/app/admin/page.tsx`](../src/app/admin/page.tsx) e em `/api/people`. O cookie `byd_admin` não dá acesso a nada.
- **O carro tem de ser da conta de quem pede.** Duas pessoas com o mesmo carro partilhado na BYD têm leituras, histórico e eventos separados.
- **Cada pessoa tem o seu cliente BYD, a sua recolha e a sua ligação MQTT.** Os logins passam por uma fila comum, porque a BYD os vê a todos vir do mesmo endereço.
- **Quem é removido não volta a ter pasta.** `prepareUserDir` recusa escrever para quem já não está na lista.

## Na Vercel

Com `SUPABASE_URL` definida, o mesmo código corre sem disco e sem processo permanente. `data/` passa a ser uma cópia temporária do que está na Supabase:

- **Antes de cada pedido**, `pullDocs()` traz o que mudou. As leituras e os eventos só vêm quando a rota precisa deles (`pullLines()`).
- **Antes de responder**, `flush()` grava o que foi escrito. Se a Supabase falhar, a resposta é `503` e nunca um sucesso falso.
- **A recolha** é uma chamada a `/api/cron` de 5 em 5 minutos. Responde logo e lê os carros a seguir, só os que já estão na altura.
- **Um servidor de cada vez fala com a BYD** por cada pessoa (`alone()`), e o MQTT só fica ligado durante a leitura.
- **Cada linha e ficheiro é cifrado** antes de sair (`format.mjs`), com nomes ilegíveis.
- **Nada fica à espera em memória.** A última leitura, os últimos valores conhecidos e a hora da próxima leitura são gravados, porque o pedido seguinte pode cair noutro servidor.

As tabelas, colunas e funções estão explicadas em [Supabase: tabelas e dados](supabase.md) e são criadas por [`supabase/esquema.sql`](../supabase/esquema.sql). Quem altera o formato tem de manter `scripts/nuvem.mjs` a par, porque usa o mesmo ficheiro.

## Organização do código

### Servidor

| Ficheiro | Responsabilidade |
|---|---|
| [`src/proxy.ts`](../src/proxy.ts) | Exige sessão em todas as páginas e rotas. É o equivalente ao antigo middleware do Next.js |
| [`src/instrumentation.ts`](../src/instrumentation.ts) | Prepara os dados e inicia as recolhas quando o servidor arranca. Na Vercel não faz nada |
| [`src/lib/users/registry.ts`](../src/lib/users/registry.ts) | Pessoas, autorizações, pastas e memória de cada uma |
| [`src/lib/users/upgrade.ts`](../src/lib/users/upgrade.ts) | Passa os dados da versão de um só utilizador para o dono |
| [`src/lib/auth/session.ts`](../src/lib/auth/session.ts) | Cria, verifica e termina sessões |
| [`src/lib/auth/admin-hint.ts`](../src/lib/auth/admin-hint.ts) | Nome do cookie `byd_admin`, que só mostra o ícone da Administração no menu |
| [`src/lib/i18n/server-text.ts`](../src/lib/i18n/server-text.ts) | Tradução dos textos que o servidor escreve. Vê [Línguas](#línguas) |
| [`src/lib/auth/limiter.ts`](../src/lib/auth/limiter.ts) | Limita as tentativas de login |
| [`src/lib/security/`](../src/lib/security) | `request.ts` verifica a origem e o tamanho dos pedidos, `files.ts` as permissões dos ficheiros, `secret.ts` cifra palavras-passe e sessões da BYD |
| [`scripts/secure.mjs`](../scripts/secure.mjs) | Servidor HTTPS à frente do Next.js. Vê [HTTPS](https.md) |
| [`src/lib/settings/`](../src/lib/settings) | `schema.ts` descreve as definições, `store.ts` lê e grava, `apply.ts` aplica e desfaz se a BYD recusar |
| [`src/lib/byd/client.ts`](../src/lib/byd/client.ts) | Login, sessão, pausas após falhas e endpoints da BYD |
| [`src/lib/byd/crypto.ts`](../src/lib/byd/crypto.ts), [`bangcle.ts`](../src/lib/byd/bangcle.ts) | Cifra e assinaturas do protocolo |
| [`src/lib/byd/config.ts`](../src/lib/byd/config.ts) | Regiões e dispositivo declarado |
| [`src/lib/byd/service.ts`](../src/lib/byd/service.ts) | Cliente de cada pessoa, cache, leitura completa e lista de carros |
| [`src/lib/byd/visible.ts`](../src/lib/byd/visible.ts) | Que campos da BYD recebe quem não é administrador |
| [`src/lib/history/collector.ts`](../src/lib/history/collector.ts) | Consultas periódicas e MQTT |
| [`src/lib/cloud/`](../src/lib/cloud) | Modo Vercel: `format.mjs` cifra, `queue.ts` anota o que é escrito, `mirror.ts` sincroniza com a Supabase, `car.ts` lê o carro por cron e por pedido, `status.ts` guarda o estado da recolha, `pace.ts` decide que chamada do cron lê o carro e dá a hora da próxima leitura |
| [`scripts/nuvem.mjs`](../scripts/nuvem.mjs) | Envia os dados para a Supabase, confere-os e trá-los de volta |
| [`src/lib/history/store.ts`](../src/lib/history/store.ts) | Grava e lê as leituras |
| [`src/lib/history/analytics.ts`](../src/lib/history/analytics.ts) | Deteta cargas e viagens e soma por dia e mês |
| [`src/lib/history/travel.ts`](../src/lib/history/travel.ts), [`gaps.ts`](../src/lib/history/gaps.ts) | Quando o Modo Viagem esteve ligado, e o que o histórico pode concluir desse intervalo |
| [`src/lib/history/period.ts`](../src/lib/history/period.ts) | Períodos do Histórico: tudo, mês ou semana |
| [`src/lib/history/trip-prices.ts`](../src/lib/history/trip-prices.ts) | Preço do kWh de cada viagem e de cada carga |
| [`src/lib/history/report.ts`](../src/lib/history/report.ts) | Junta tudo no relatório que a página usa |
| [`src/lib/charging/estimate.ts`](../src/lib/charging/estimate.ts) | Estima a hora dos 80% e dos 100% durante a carga |
| [`src/lib/integrations/firebase.ts`](../src/lib/integrations/firebase.ts) | Pergunta à Google se aceita a configuração do Firebase |
| [`src/lib/live/bus.ts`](../src/lib/live/bus.ts) | Regista eventos, calcula alterações e avisa as páginas abertas |

### Interface

Cada `page.tsx` em `src/app` limita-se a mostrar um componente de `src/components`.

| Ficheiro | Responsabilidade |
|---|---|
| [`dashboard.tsx`](../src/components/dashboard.tsx) | Página Agora: carrega os dados e mostra os cartões de detalhe |
| [`hero.tsx`](../src/components/hero.tsx) | Primeiro ecrã da página Agora |
| [`charge-eta.tsx`](../src/components/charge-eta.tsx) | Hora estimada da carga, no primeiro ecrã |
| [`history.tsx`](../src/components/history.tsx) | Página Histórico |
| [`events-page.tsx`](../src/components/events-page.tsx) | Página Eventos |
| [`settings-page.tsx`](../src/components/settings-page.tsx) | Página Definições, gerada a partir do `schema.ts` |
| [`admin-page.tsx`](../src/components/admin-page.tsx) | Página Administração: resumo, pessoas, sistema e integrações |
| [`people-card.tsx`](../src/components/people-card.tsx) | Cartão Pessoas, em Administração |
| [`login-form.tsx`](../src/components/login-form.tsx) | Formulário de login |
| [`live.tsx`](../src/components/live.tsx) | Ligação em tempo real, painel de eventos e nomes legíveis dos campos |
| [`nav.tsx`](../src/components/nav.tsx) | Barra lateral, cabeçalho, rodapé e redirecionamento quando a sessão termina |
| [`language.tsx`](../src/components/language.tsx) | Língua da página, seletores e título do separador |
| [`message-page.tsx`](../src/components/message-page.tsx) | Página não encontrada e erro inesperado |
| [`analytics.tsx`](../src/components/analytics.tsx) | Pergunta do consentimento e contagem das páginas |
| [`maps-button.tsx`](../src/components/maps-button.tsx) | Botão que abre o Google Maps |
| [`trip-map.tsx`](../src/components/trip-map.tsx) | Mapa sem biblioteca externa |
| [`charts.tsx`](../src/components/charts.tsx) | Gráficos em SVG |
| [`raw-data.tsx`](../src/components/raw-data.tsx) | Tabela com todos os campos, só para o administrador |
| [`scene.tsx`](../src/components/scene.tsx) | Fotografia de fundo |
| [`ui.tsx`](../src/components/ui.tsx), [`icons.tsx`](../src/components/icons.tsx) | Peças reutilizáveis e ícones |

[`src/lib/analytics/`](../src/lib/analytics) corre só no browser: `events.ts` tem a lista do que pode ser enviado ao [Firebase Analytics](analytics.md) e `track.ts` envia.

[`src/lib/format.ts`](../src/lib/format.ts) é usado dos dois lados. Converte os valores da BYD em números e datas e interpreta o estado da carga. O que depende da língua, como datas por extenso, preços e o nome de cada código (porta aberta ou trancada), está em [`src/lib/i18n/index.ts`](../src/lib/i18n/index.ts).

### Línguas

**Todo o texto que uma pessoa lê existe em inglês e em português**, escrito lado a lado:

| Onde | Como |
|---|---|
| Num componente | `const { t } = useI18n()` e depois `t("Trips", "Viagens")` |
| Numa constante fora de um componente | `pair("Trips", "Viagens")`, mostrado com `t(par)` |
| No servidor: erros e eventos | Só em português, com a tradução em `TEXTS`, no `server-text.ts`. A página mostra-o com `say(texto)` |
| Datas, números e preços | `fmt`, `fmtDate`, `money`, `time`, `date` e `decimal`, do `useI18n()`. Nunca uma língua fixa |

O servidor escreve só em português porque parte desses textos fica gravada: os eventos e o último erro de cada pessoa. São traduzidos ao mostrar, por isso nada do que está gravado muda, e os antigos também aparecem em inglês.

A língua está no cookie `byd_lang`, que o layout lê antes de desenhar a página: ela já chega na língua certa. O inglês é britânico (dia antes do mês e 24 horas). A lógica nunca compara textos mostrados: usa os códigos da BYD, não palavras como «Aberta».

`tests/i18n.test.mjs` falha se um texto estiver só numa das línguas, se as duas versões tiverem valores diferentes ou se um texto do servidor não tiver tradução.

## Como circulam os dados

### Leitura completa

1. A página Agora chama `GET /api/vehicles/[vin]?refresh=1`. Não o faz enquanto o login estiver em pausa.
2. `getOverview` junta pedidos simultâneos ao mesmo carro num só.
3. Até seis pedidos seguem em paralelo: telemetria, GPS, consumo, carregamento, manutenção e mensagens. Os dois últimos só são repetidos ao fim de 6 horas.
4. Cada um pode falhar sozinho. O erro vai no campo `errors` e o resto é mostrado.
5. A leitura é gravada no histórico, fica em cache e gera um evento `refresh`.

### Recolha em segundo plano

No computador, começa 5 segundos depois do arranque. Na Vercel, cada chamada do cron vê se já está na altura. Repete a cada `BYD_POLL_MINUTES`, ou a cada 5 minutos durante uma carga ou viagem. Pede a telemetria e o carregamento. Só pede o GPS na primeira leitura, quando o carro andou ou quando a carga começou ou acabou. Se a resposta HTTP não trouxer a posição, espera até 10 segundos pela que a BYD envia por MQTT. Depois de uma viagem garante uma posição com o carro já parado: se falhar, tenta de novo até 3 vezes, de 5 em 5 minutos (cada tentativa pode acordar o carro).

Em paralelo mantém a ligação MQTT, por onde chegam notificações da BYD. Na Vercel, `withPushes()` abre-a antes da leitura e fecha-a 3 segundos depois.

### Tempo real

Tudo o que chega passa por `record()` em `bus.ts`, que:

1. compara com o último estado conhecido e guarda o que mudou;
2. mantém os últimos 500 eventos em memória e acrescenta ao `events.jsonl`;
3. envia o evento às páginas abertas por Server-Sent Events (só no computador).

Na Vercel, a página recebe os eventos recentes uma vez e volta a pedi-los quando regressas ao separador ou depois de uma leitura.

A página aplica os campos recebidos sem recarregar. Não consulta o carro periodicamente: a página Agora mostra a cópia do servidor (`peek=1`) ao abrir e só lê o carro nos casos descritos em [Utilização](utilizacao.md#agora-home).

## Estado em memória

Cliente BYD, cache, recolha e eventos de cada pessoa, e a chave de sessão, são guardados em `globalThis`. Assim sobrevivem ao recarregamento do código em desenvolvimento e existem uma só vez por processo. É por isso que, no computador, o painel não pode correr com várias instâncias. Na Vercel pode, porque `mirror.ts` esquece o que está em memória quando outro servidor muda o ficheiro correspondente, e a chave das sessões deriva de `BYD_SECRET_KEY`.

## Decisões a respeitar

Foram tomadas por razões concretas. Convém não as desfazer sem querer.

| Decisão | Razão |
|---|---|
| A página aberta não consulta o carro periodicamente | Cada consulta acorda o carro. Lê depois do login, ao abrir a app na Agora, ao recarregá-la com dados de 10 minutos ou mais, e com o botão |
| Com o Modo Viagem ligado, é o servidor que recusa as leituras | Uma página antiga ou outro separador não o pode contornar. Só passa o pedido com `manual=1`, do botão |
| Na Vercel, só quem tem a vez fala com a BYD | A BYD aceita uma ligação MQTT por conta, e um login novo pode terminar a sessão anterior |
| O cron responde antes de ler o carro | O cron-job.org só espera 30 segundos e desliga a tarefa depois de muitas falhas |
| O que não foi gravado na Supabase nunca é dado como gravado | A resposta é `503` |
| Um erro de MQTT não apaga a sessão BYD | Refazer o login a cada erro gerava vários logins por hora |
| Depois de um 1033, a recolha não faz login sozinha | Insistir em segundo plano pode prolongar o bloqueio |
| A hora de cada leitura é a do carro | A hora de receção pode ser muito posterior |
| Só entram no histórico leituras que mudam algo, ou uma por hora | Mantém o ficheiro pequeno |
| As respostas em bruto ficam em disco e fora da memória | Permitem diagnosticar viagens antigas sem pesar no servidor |
| A interface está em inglês, por omissão, e em português de Portugal. Os endereços são em inglês | Os endereços antigos em português são redirecionados em `next.config.ts` |
| Só entra quem o dono autoriza | Uma conta BYD válida não chega: qualquer pessoa na rede poderia ter uma |
| Um `users.json` danificado fecha o painel | Lido como vazio, deixaria o próximo a entrar ficar dono |
| O Analytics só envia valores de uma lista fixa, e só depois do consentimento | O painel tem posições, matrículas e e-mails, que não podem ir para a Google |
| O símbolo da aplicação é original | O logótipo da BYD não pode ser usado |

## Aspeto visual

Há um só tema: vidro translúcido sobre uma fotografia escurecida. As cores e medidas são variáveis CSS no início de [`globals.css`](../src/app/globals.css) e ficam disponíveis como classes Tailwind, por exemplo `text-ink-2` ou `bg-surface-1`.

- `--u` é a unidade de escala. Ajusta o primeiro ecrã, a navegação e o cabeçalho ao tamanho da janela.
- `desk:` é o ponto de quebra de 1100 px. Acima há barra lateral, abaixo há uma barra inferior.
- `.glass` é para cartões sobre a fotografia. `.pop` é opaco, para o que flutua por cima de conteúdo.
- As animações respeitam `prefers-reduced-motion`.

Para acrescentar uma fotografia: escurece-a, coloca-a em `src/assets/backgrounds`, junta-a à lista em `scene.tsx` e regista o autor em `CREDITS.md`.

## Desenvolver

```bash
npm run dev      # servidor de desenvolvimento
npm run lint     # ESLint
npm run build    # compila e verifica os tipos
npm test         # depois do build: pessoas, passagem de dados, preços, estimativa da carga e línguas
```

Os testes, em `tests/`, precisam de Node.js 22.18 ou mais recente e do `openssl`. Usam uma BYD a fingir e pastas temporárias: nunca contactam a BYD nem tocam em `data/`. Os do modo Vercel (`cloud.test.mjs`) são saltados, a não ser que indiques um PostgreSQL com PostgREST: as variáveis estão no início do ficheiro. Antes de publicar, corre os três.

**Cada push para a `main` publica o painel na Vercel.** Se mudares `supabase/esquema.sql`, corre-o no SQL Editor antes do push: a Vercel não mexe na base de dados.

O projeto usa Next.js 16, com diferenças em relação a versões anteriores. Consulta `node_modules/next/dist/docs/`, como indica o [AGENTS.md](../AGENTS.md).

### Tarefas comuns

**Novo texto:** escreve-o nas duas línguas, como indica [Línguas](#línguas).

**Nova definição:** acrescenta-a em `SETTINGS`, no `schema.ts`, e lê-a com `setting()`, `flag()` ou `numSetting()`, que recebem a pessoa. O campo aparece sozinho em Definições. Marca `restart` se a recolha tiver de reiniciar e `relogin` se mudar a conta.

**Novo campo da BYD:** procura o nome em «Todos os dados», na página Agora, com a conta do administrador. Mostra-o no cartão certo em `dashboard.tsx`, junta-o a `SHOWN`, no `visible.ts`, para as outras pessoas também o receberem, e dá-lhe um nome legível em `FIELDS`, no `live.tsx`, nas duas línguas. Junta-o também ao carro fictício dos testes, em `tests/sample-car.mjs`.

**Novo ficheiro de dados:** grava-o com `writePrivate()` ou `appendPrivate()`, para também ir para a Supabase, e junta-o a `forget()`, no `mirror.ts`, se ficar em memória. Acrescenta-o à lista em [Supabase](supabase.md#pulse_docs).

**Novo modelo de carro:** acrescenta a capacidade útil a `CAPACITY_BY_MODEL`, no `analytics.ts`. A primeira expressão que corresponder ganha, por isso os nomes mais específicos vêm primeiro.

### Código sem uso atual

`POST /api/vehicles/[vin]/realtime`, com a função `quickPoll`, vem do tempo em que a página consultava o carro periodicamente. Na Vercel responde sem fazer nada.
