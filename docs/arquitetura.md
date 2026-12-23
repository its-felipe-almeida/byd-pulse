# Arquitetura

## Visão geral

Uma única aplicação Next.js faz tudo: serve as páginas, expõe a API interna, fala com a nuvem da BYD e corre a recolha em segundo plano. Não há base de dados nem serviços auxiliares, exceto na [Vercel](#na-vercel).

```mermaid
flowchart TD
  browser["Browser"]
  proxy["proxy.ts<br/>verifica a sessão"]
  api["Rotas /api"]
  service["byd/service.ts<br/>cache e leitura completa"]
  collector["history/collector.ts<br/>recolha em segundo plano"]
  client["byd/client.ts<br/>sessão e protocolo"]
  bus["live/bus.ts<br/>eventos"]
  files[("data/")]
  byd["Nuvem da BYD"]

  browser --> proxy --> api
  api --> service
  service --> client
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

## Várias pessoas

`data/users.json` diz quem usa o painel e que e-mails o dono autorizou. Tudo o resto de cada pessoa está em `data/users/<id>/` e, em memória, em `userState(id, …)`.

- **A pessoa vem sempre do cookie.** `currentUser()` ou `vehicleParam()` devolvem-na, e cada função do servidor recebe esse `UserId` de forma explícita. Não há uma conta «atual» global de que alguma parte se possa servir por engano. O tipo `UserId` é próprio: passar um VIN no lugar dele não compila.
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

As tabelas e funções estão em [`supabase/esquema.sql`](../supabase/esquema.sql). Quem altera o formato tem de manter `scripts/nuvem.mjs` a par, porque usa o mesmo ficheiro.

## Organização do código

### Servidor

| Ficheiro | Responsabilidade |
|---|---|
| [`src/proxy.ts`](../src/proxy.ts) | Exige sessão em todas as páginas e rotas. É o equivalente ao antigo middleware do Next.js |
| [`src/instrumentation.ts`](../src/instrumentation.ts) | Prepara os dados e inicia as recolhas quando o servidor arranca |
| [`src/lib/users/registry.ts`](../src/lib/users/registry.ts) | Pessoas, autorizações, pastas e memória de cada uma |
| [`src/lib/users/upgrade.ts`](../src/lib/users/upgrade.ts) | Passa os dados da versão de um só utilizador para o dono |
| [`src/lib/auth/session.ts`](../src/lib/auth/session.ts) | Cria, verifica e termina sessões |
| [`src/lib/auth/limiter.ts`](../src/lib/auth/limiter.ts) | Limita as tentativas de login |
| [`src/lib/security/`](../src/lib/security) | `request.ts` verifica a origem e o tamanho dos pedidos, `files.ts` as permissões dos ficheiros, `secret.ts` cifra palavras-passe e sessões da BYD |
| [`scripts/secure.mjs`](../scripts/secure.mjs) | Servidor HTTPS à frente do Next.js. Vê [HTTPS](https.md) |
| [`src/lib/settings/`](../src/lib/settings) | `schema.ts` descreve as definições, `store.ts` lê e grava, `apply.ts` aplica e desfaz se a BYD recusar |
| [`src/lib/byd/client.ts`](../src/lib/byd/client.ts) | Login, sessão, pausas após falhas e endpoints da BYD |
| [`src/lib/byd/crypto.ts`](../src/lib/byd/crypto.ts), [`bangcle.ts`](../src/lib/byd/bangcle.ts) | Cifra e assinaturas do protocolo |
| [`src/lib/byd/config.ts`](../src/lib/byd/config.ts) | Regiões, dispositivo declarado e modo de demonstração |
| [`src/lib/byd/service.ts`](../src/lib/byd/service.ts) | Cliente de cada pessoa, cache, leitura completa e lista de carros |
| [`src/lib/byd/mock.ts`](../src/lib/byd/mock.ts) | Carro de demonstração |
| [`src/lib/history/collector.ts`](../src/lib/history/collector.ts) | Consultas periódicas e MQTT |
| [`src/lib/cloud/`](../src/lib/cloud) | Modo Vercel: `format.mjs` cifra, `queue.ts` anota o que é escrito, `mirror.ts` sincroniza com a Supabase, `car.ts` lê o carro por cron e por pedido, `status.ts` guarda o estado da recolha |
| [`scripts/nuvem.mjs`](../scripts/nuvem.mjs) | Envia os dados para a Supabase, confere-os e trá-los de volta |
| [`src/lib/history/store.ts`](../src/lib/history/store.ts) | Grava e lê as leituras em disco |
| [`src/lib/history/analytics.ts`](../src/lib/history/analytics.ts) | Deteta cargas e viagens e soma por dia e mês |
| [`src/lib/history/report.ts`](../src/lib/history/report.ts) | Junta tudo no relatório que a página usa |
| [`src/lib/charging/estimate.ts`](../src/lib/charging/estimate.ts) | Estima a hora dos 80% e dos 100% durante a carga |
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
| [`people-card.tsx`](../src/components/people-card.tsx) | Cartão Pessoas, em Definições |
| [`login-form.tsx`](../src/components/login-form.tsx) | Formulário de login |
| [`live.tsx`](../src/components/live.tsx) | Ligação em tempo real, painel de eventos e nomes legíveis dos campos |
| [`nav.tsx`](../src/components/nav.tsx) | Barra lateral, cabeçalho, rodapé e redirecionamento quando a sessão termina |
| [`trip-map.tsx`](../src/components/trip-map.tsx) | Mapa sem biblioteca externa |
| [`charts.tsx`](../src/components/charts.tsx) | Gráficos em SVG |
| [`raw-data.tsx`](../src/components/raw-data.tsx) | Tabela com todos os campos |
| [`scene.tsx`](../src/components/scene.tsx) | Fotografia de fundo |
| [`ui.tsx`](../src/components/ui.tsx), [`icons.tsx`](../src/components/icons.tsx) | Peças reutilizáveis e ícones |

[`src/lib/format.ts`](../src/lib/format.ts) é usado dos dois lados. Converte os valores da BYD em números, datas e textos, e concentra o significado dos códigos, por exemplo porta aberta ou trancada.

## Como circulam os dados

### Leitura completa

1. A página Agora chama `GET /api/vehicles/[vin]?refresh=1`. Ao abrir, só o faz se esse separador não tiver lido o carro nos últimos 10 minutos e se o login não estiver em pausa.
2. `getOverview` junta pedidos simultâneos ao mesmo carro num só.
3. Seis pedidos seguem em paralelo: telemetria, GPS, consumo, carregamento, manutenção e mensagens.
4. Cada um pode falhar sozinho. O erro vai no campo `errors` e o resto é mostrado.
5. A leitura é gravada no histórico, fica em cache e gera um evento `refresh`.

### Recolha em segundo plano

Começa 5 segundos depois do arranque e repete a cada `BYD_POLL_MINUTES`, ou a cada 5 minutos durante uma carga ou viagem. Pede a telemetria e o carregamento. Só pede o GPS na primeira leitura, quando o carro andou ou quando a carga começou ou acabou. Se a resposta HTTP não trouxer a posição, espera até 10 segundos pela que a BYD envia por MQTT. Depois de uma viagem garante uma posição com o carro já parado: se falhar, tenta de novo até 3 vezes, de 5 em 5 minutos (cada tentativa pode acordar o carro).

Em paralelo mantém a ligação MQTT, por onde chegam notificações da BYD.

### Tempo real

Tudo o que chega passa por `record()` em `bus.ts`, que:

1. compara com o último estado conhecido e guarda o que mudou;
2. mantém os últimos 500 eventos em memória e acrescenta ao `events.jsonl`;
3. envia o evento às páginas abertas por Server-Sent Events.

A página aplica os campos recebidos sem recarregar. Não há consultas periódicas: a página Agora lê a cópia do servidor (`peek=1`) ao abrir e só volta a perguntar ao carro com **Atualizar**; o resto chega por este canal.

## Estado em memória

Cliente BYD, cache, recolha e eventos de cada pessoa, e a chave de sessão, são guardados em `globalThis`. Assim sobrevivem ao recarregamento do código em desenvolvimento e existem uma só vez por processo. É por isso que o painel não pode correr com várias instâncias.

## Decisões a respeitar

Foram tomadas por razões concretas. Convém não as desfazer sem querer.

| Decisão | Razão |
|---|---|
| A página aberta não consulta o carro periodicamente | Cada consulta acorda o carro. Lê ao abrir, no máximo uma vez a cada 10 minutos por separador, e depois só com o botão |
| Um erro de MQTT não apaga a sessão BYD | Refazer o login a cada erro gerava vários logins por hora |
| Depois de um 1033, a recolha não faz login sozinha | Insistir em segundo plano pode prolongar o bloqueio |
| A hora de cada leitura é a do carro | A hora de receção pode ser muito posterior |
| Só entram no histórico leituras que mudam algo, ou uma por hora | Mantém o ficheiro pequeno |
| As respostas em bruto ficam em disco e fora da memória | Permitem diagnosticar viagens antigas sem pesar no servidor |
| O texto da interface é português de Portugal e os endereços são em inglês | Os endereços antigos em português são redirecionados em `next.config.ts` |
| Só entra quem o dono autoriza | Uma conta BYD válida não chega: qualquer pessoa na rede poderia ter uma |
| Um `users.json` danificado fecha o painel | Lido como vazio, deixaria o próximo a entrar ficar dono |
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
npm test         # depois do build: separação entre pessoas e passagem de dados
```

Os testes, em `tests/`, precisam de Node.js 22.18 ou mais recente e do `openssl`. Usam uma BYD a fingir e pastas temporárias: nunca contactam a BYD nem tocam em `data/`. Antes de publicar, corre os três e percorre as páginas em [modo de demonstração](configuracao.md#modo-de-demonstração), que não toca na BYD nem no carro.

O projeto usa Next.js 16, com diferenças em relação a versões anteriores. Consulta `node_modules/next/dist/docs/`, como indica o [AGENTS.md](../AGENTS.md).

### Tarefas comuns

**Nova definição:** acrescenta-a em `SETTINGS`, no `schema.ts`, e lê-a com `setting()`, `flag()` ou `numSetting()`, que recebem a pessoa. O campo aparece sozinho em Definições. Marca `restart` se a recolha tiver de reiniciar e `relogin` se mudar a conta.

**Novo campo da BYD:** procura o nome em «Todos os dados», na página Agora. Mostra-o no cartão certo em `dashboard.tsx`, dá-lhe um nome legível em `FIELDS`, no `live.tsx`, e junta-o ao `mock.ts` para aparecer na demonstração.

**Novo modelo de carro:** acrescenta a capacidade útil a `CAPACITY_BY_MODEL`, no `analytics.ts`. A primeira expressão que corresponder ganha, por isso os nomes mais específicos vêm primeiro.

### Código sem uso atual

`POST /api/vehicles/[vin]/realtime`, com a função `quickPoll`, vem do tempo em que a página consultava o carro periodicamente.
