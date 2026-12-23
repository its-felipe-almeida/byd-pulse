# Configuração

Não é obrigatório configurar nada: basta entrar em `/login`. Este documento explica o que se pode mudar.

## De onde vem cada valor

Por ordem de prioridade:

1. O que a própria pessoa guardou no painel (login e Definições), em `users/<id>/settings.json`: na pasta `data/` do computador ou na [Supabase](supabase.md).
2. As variáveis de ambiente (na Vercel, em **Settings → Environment Variables**) ou o `.env.local`, comuns a todos. Exceções: a conta BYD só serve a pessoa com esse e-mail, e a bateria e os custos só servem o dono.
3. O valor de origem.

As definições estão descritas num único sítio, [`src/lib/settings/schema.ts`](../src/lib/settings/schema.ts), usado pelo servidor e pela página. A leitura e a escrita estão em [`store.ts`](../src/lib/settings/store.ts).

Na Vercel, uma variável alterada só conta depois de publicares de novo (**Redeploy**).

No computador, para usar o `.env.local`, cria-o na pasta do projeto, só com as variáveis que quiseres mudar, uma por linha. Reinicia o servidor depois de o alterar. Exemplo:

```bash
BYD_POLL_MINUTES=60
BYD_PRICE_KWH=0.18
```

## Conta BYD

Definida na página de login.

| Variável | Origem | Descrição |
|---|---|---|
| `BYD_USERNAME` | vazio | E-mail da conta BYD |
| `BYD_PASSWORD` | vazio | Palavra-passe. Nunca é enviada para o browser |
| `BYD_PASSWORD_BASE64` | vazio | Só no `.env.local`. Alternativa em base64, com prioridade sobre `BYD_PASSWORD` do mesmo ficheiro |
| `BYD_REGION` | `br` | Servidor da BYD. O login grava `eu` |
| `BYD_COUNTRY_CODE` | `BR` | País, duas letras. O login grava `PT` |
| `BYD_LANGUAGE` | `pt` | Idioma da conta |
| `BYD_TIME_ZONE` | ver nota | Fuso horário. O login grava `Europe/Lisbon` |
| `BYD_IDENTIFIER_TYPE` | `0` | `0` para e-mail, `1` para telemóvel |

Os valores de origem ainda são os do Brasil. Se preencheres a conta só no `.env.local`, define também a região, o país e o fuso horário. Sem fuso definido, os pedidos à BYD usam `America/Sao_Paulo` e os cálculos do Histórico usam `Europe/Lisbon`.

**Palavra-passe com `$` ou `#` no `.env.local`:** o Next.js altera estes caracteres ao ler o ficheiro. Usa `BYD_PASSWORD_BASE64`, com o resultado de `echo -n 'palavra-passe' | base64`. Na página de login este problema não existe.

## Atualizações

| Variável | Origem | Descrição |
|---|---|---|
| `BYD_POLL_MINUTES` | `30` | Intervalo da consulta em segundo plano, de 0 a 1440 minutos. `0` desliga. Durante uma carga ou viagem passa a 5 minutos. Na Vercel não desce de 5, o intervalo do cron. Para quem não é dono, o mínimo é 15 |
| `BYD_CACHE_SECONDS` | `300` | Tempo durante o qual uma leitura completa pode ser reaproveitada |
| `BYD_MQTT` | `1` | Notificações da BYD (MQTT). Na Vercel, só durante cada leitura |
| `BYD_COLLECTOR` | `1` | Recolha em segundo plano. Desligada, para também o MQTT e o histórico só recebe as leituras feitas pela página Agora |

**Modo Viagem** (`BYD_TRAVEL_MODE`): desliga todas as leituras que não venham do botão **Atualizar**. Só se muda em Definições, por cada pessoa: no ambiente ou no `.env.local` é ignorado, porque o Histórico precisa de saber quando foi ligado. Vê [Modo Viagem](utilizacao.md#modo-viagem).

**Sobre `BYD_CACHE_SECONDS`:** quando a página Agora lê o carro ao abrir, pede sempre uma leitura nova, por isso ignora esta cache. O que evita leituras repetidas são as [regras da página](utilizacao.md#agora-home) e o limite fixo de 10 minutos ao recarregar (`RELOAD_READ_MS`, em `dashboard.tsx`). O valor só conta para pedidos sem `refresh=1`, como o botão **Tentar de novo** depois de um erro. O texto de ajuda na página Definições ainda diz que abrir a página usa a cache, o que já não corresponde ao código.

## Bateria e custos

| Variável | Origem | Descrição |
|---|---|---|
| `BYD_BATTERY_KWH` | vazio | Capacidade útil, até 250 kWh. Vazio, é estimada pelo modelo |
| `BYD_PRICE_KWH` | vazio | Preço por kWh por omissão. Cada viagem e cada carga pode ter o seu no Histórico; este só se usa nas que não têm preço próprio |
| `BYD_CURRENCY` | `EUR` | `EUR`, `BRL`, `USD` ou `GBP` |

O preço de Definições aplica-se a todo o histórico, incluindo cargas antigas, exceto às viagens e cargas a que deste um preço próprio no Histórico.

## Outras variáveis

Só no ambiente ou no `.env.local`, sem campo na página.

| Variável | Descrição |
|---|---|
| `DASHBOARD_PASSWORD` | Pede uma palavra-passe extra (HTTP Basic, qualquer utilizador) antes do login |
| `BYD_ALLOWED_HOSTS` | Domínios próprios por onde o painel pode ser aberto, separados por vírgulas. IPs, `localhost`, nomes locais (`.local`, `.lan`, `.home`) e o endereço da Vercel não precisam |
| `BYD_KEY_FILE` | Só no computador. Onde fica a chave que cifra as palavras-passe. Origem: `~/.byd-pulse/secret.key`. Não a ponhas dentro da pasta do projeto |
| `PORT`, `HTTPS_PORT` | Portas de `npm run secure`. Só como variáveis de ambiente, não no `.env.local` |
| `BYD_BASE_URL` | Endereço do servidor BYD, em vez do da região. Tem de ser `https://` |
| `BYD_APP_VERSION`, `BYD_APP_INNER_VERSION`, `BYD_APP_NAME` | Versão e nome da app que o painel declara à BYD |
| `BYD_SEND_APP_NAME` | `1` volta a enviar o nome da app no login. Só para diagnóstico: vê [erro 1033](nuvem-byd.md#limite-de-logins-e-erro-1033) |
| `BYD_TBOX_VERSION` | Versão do módulo telemático indicada nas leituras |
| `BYD_IMEI`, `BYD_IMEI_MD5`, `BYD_MOBILE_MODEL` | Identificação do dispositivo que o painel declara à BYD. As duas primeiras só valem para o dono |

As variáveis a partir de `BYD_APP_VERSION` são para diagnóstico. Os valores de origem estão em [`config.ts`](../src/lib/byd/config.ts).

## Usar uma conta de outro país

Os campos da página de login estão fixos. Para os libertar, altera `DEFAULTS` e retira o atributo `disabled` dos campos em [`login-form.tsx`](../src/components/login-form.tsx). O servidor já aceita e valida os outros valores.

Regiões disponíveis: `eu`, `br`, `mx`, `sg`, `au`, `jp`, `uz`, `no`, `id`, `tr`, `kr`, `in`, `vn`, `sa`, `om` e `kz`. A conta só existe no servidor da região onde foi criada.

## Modo de demonstração

Mostra um carro fictício, com 30 dias de histórico simulado e um evento novo a cada 25 segundos. Nunca contacta a BYD.

**Com sessão iniciada:** liga **Modo de demonstração** em Definições. Ao desligar, o painel confirma a conta com a BYD. No `.env.local`, a variável é `BYD_DEMO` (`1` liga).

**Sem conta BYD, para desenvolver:** cria um `.env.local` com estes valores e entra em `/login` com o e-mail e a palavra-passe fictícios.

```bash
BYD_DEMO=1
BYD_USERNAME=demo@exemplo.com
BYD_PASSWORD=demo
BYD_REGION=eu
BYD_COUNTRY_CODE=PT
BYD_LANGUAGE=pt
BYD_IDENTIFIER_TYPE=0
```

São precisas todas as linhas. Se algum valor da conta for diferente do que a página de login envia, o painel tenta confirmar a conta e recusa, porque em demonstração não fala com a BYD. Faz isto numa cópia do projeto sem dados em `data/` (além das tabelas da cifra), porque esses têm prioridade.

## Variáveis da Vercel

Só para o painel [publicado na Vercel](vercel.md). `npm run nuvem` prepara-as todas no ficheiro `.env.vercel`, que é secreto e está fora do git. Sem alguma delas, o painel responde `503` e diz qual falta. Com `SUPABASE_URL` definida, o painel passa a guardar os dados na Supabase, por isso não a ponhas no `.env.local`.

| Variável | Descrição |
|---|---|
| `SUPABASE_URL` | Endereço do projeto |
| `SUPABASE_SECRET_KEY` | Chave secreta (`sb_secret_…`) |
| `BYD_SECRET_KEY` | Conteúdo de `~/.byd-pulse/secret.key`. Cifra tudo o que vai para a Supabase e assina os cookies. **Se a mudares, os dados guardados deixam de abrir** |
| `BYD_OWNER_EMAIL` | Conta BYD que fica dona de um painel vazio. É também a única que vê a página [Administração](utilizacao.md#administração-admin) e o espaço usado na Supabase. Num computador sem esta variável, a Administração é do dono, a primeira conta a entrar |
| `CRON_SECRET` | Segredo que o cron-job.org envia em `Authorization: Bearer …`. Para o trocar, muda-o na Vercel, publica de novo e muda-o no cron-job.org |
