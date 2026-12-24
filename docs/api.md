# API interna

Rotas usadas pelas páginas do painel e pelo cron-job.org. Não são uma API pública estável. Para a visão geral, vê [Como tudo comunica](comunicacoes.md).

## Regras comuns

- Todas exigem o cookie `byd_session`, exceto `POST /api/auth/login`, `POST /api/language` e `GET /api/cron`. A pessoa é sempre a do cookie: nenhum parâmetro permite indicar outra. Sem sessão respondem `401` com `{"error": "…", "login": true}`.
- Os erros têm a forma `{"error": "mensagem"}`, sempre em português. São as páginas que os [traduzem](arquitetura.md#línguas). Falhas ao falar com a BYD usam `502`.
- Todos os pedidos que não sejam `GET` exigem que o cabeçalho `Origin` seja o do próprio painel. Pedidos feitos por outros sites, incluindo `GET`, respondem `403`.
- `[vin]` é o número do veículo, tal como vem em `/api/vehicles`. Um carro que não é da conta de quem pede responde `404`.
- Enquanto os dados não estiverem prontos (depois de uma atualização, ou com `data/users.json` danificado), tudo responde `503` com o motivo. Na Vercel, também quando a Supabase falha ou faltam variáveis.
- Um endereço que não seja o do painel responde `421`.
- As respostas levam `Cache-Control: no-store` e os corpos aceites têm no máximo 16 KB.

| Rota | Função | Contacta a BYD |
|---|---|---|
| `POST /api/auth/login` | Entrar | Se os dados da conta mudaram |
| `POST /api/auth/logout` | Sair | Não |
| `POST /api/language` | Guardar a língua deste browser | Não |
| `GET /api/vehicles` | Lista de carros | Se a cópia em memória tiver mais de uma hora. Na Vercel usa a cópia guardada |
| `GET /api/vehicles/[vin]` | Leitura completa | Sim, salvo cache |
| `POST /api/vehicles/[vin]/realtime` | Leitura leve, sem uso atual | Sim. Na Vercel, não |
| `GET /api/live/[vin]` | Eventos em tempo real | Não |
| `GET /api/events/[vin]` | Eventos guardados | Não |
| `GET /api/history/[vin]` | Relatório do histórico | Só para a lista de carros |
| `GET /api/history/[vin]/readings` | Leituras de um intervalo | Não |
| `PUT /api/history/[vin]/trip-price` | Preço do kWh de uma viagem | Não |
| `PUT /api/history/[vin]/charge-price` | Preço do kWh de uma carga | Não |
| `GET /api/integrations` | Estado do Firebase, só para o administrador. Pergunta à Google | Não |
| `GET`, `POST /api/people` | Pessoas com acesso e estado do painel, só para o administrador | Não |
| `GET`, `PUT`, `POST /api/settings` | Definições e ações | Depende |
| `GET /api/cron` | Consulta dos carros, só na Vercel. Pede `Authorization: Bearer <CRON_SECRET>` em vez de sessão | Só se for a altura |

## Sessão

### `POST /api/auth/login`

```json
{
  "username": "nome@exemplo.com",
  "password": "…",
  "region": "eu",
  "country": "PT",
  "language": "pt",
  "timeZone": "Europe/Lisbon",
  "identifierType": "0"
}
```

Só `username` e `password` são obrigatórios. A primeira conta fica dona. Depois só entram as pessoas que já usam o painel e os e-mails autorizados. Se algum dado da conta mudar, é confirmado com a BYD antes de ficar guardado. Se a confirmação falhar, nada muda.

Responde `{"ok": true}` e define o cookie, `400` se for recusado ou `429` com tentativas a mais.

### `POST /api/auth/logout`

Termina a sessão no servidor, não só no browser. Corpo opcional: `{"everywhere": true}` termina todas as sessões dessa pessoa. `{"forget": true}` faz o mesmo e apaga as credenciais guardadas. A página só usa a primeira forma, sem corpo.

### `POST /api/language`

`{"lang": "en"}` ou `{"lang": "pt"}`. Define o cookie `byd_lang`, por 400 dias, e responde `{"ok": true}`. Outra língua responde `400`. Não exige sessão, porque a página de login também tem a escolha.

## Carros

### `GET /api/vehicles`

Devolve `{"vehicles": […]}`. Com `?refresh=1` ignora a cópia em memória.

`loginPausedUntil` indica até quando os logins estão em pausa, em milissegundos, ou `null`. `travelMode` diz se o Modo Viagem está ligado.

Sem sessão na BYD não faz login: usa a última lista guardada. Se a BYD não responder, usa a última lista conhecida e acrescenta `"offline": true` e `"warning"` com o motivo.

### `GET /api/vehicles/[vin]`

| Parâmetro | Efeito |
|---|---|
| nenhum | Usa a cache se tiver menos de `BYD_CACHE_SECONDS` |
| `refresh=1` | Pede sempre dados novos e acorda o carro |
| `refresh=1&manual=1` | O mesmo, pedido pelo botão **Atualizar**. É o único que lê o carro com o Modo Viagem ligado |
| `peek=1` | Devolve só o que o servidor já tem. `204` se não houver nada |

Com o Modo Viagem ligado, qualquer pedido sem `manual=1` devolve o que o servidor já tem, sem contactar o carro, ou `409` se não houver nada.

A resposta segue o tipo `VehicleOverview`, em [`types.ts`](../src/lib/byd/types.ts). As secções `realtime`, `gps`, `energy`, `charging`, `maintenance` e `notifications` trazem os campos originais da BYD, ou `null` se falharem. O motivo de cada falha está em `errors`.

Só o administrador recebe todos os campos, com `"allData": true`. As outras pessoas recebem apenas os que os cartões de Agora mostram, escolhidos em [`visible.ts`](../src/lib/byd/visible.ts). O mesmo vale para a lista de carros e para o `patch` dos eventos em direto.

Na Vercel só há uma leitura de cada vez por pessoa. Se outra estiver em curso, espera até 45 segundos e, se já trouxer dados novos, usa-os. Se a vez não chegar, responde `502` a pedir para tentar daqui a um minuto.

### `POST /api/vehicles/[vin]/realtime`

Telemetria e carregamento, sem GPS, no máximo uma vez a cada 25 segundos por carro, e nunca com o Modo Viagem ligado. O resultado chega pelo canal em tempo real. Na Vercel responde `{"skipped": true}`.

## Tempo real e eventos

### `GET /api/live/[vin]`

Server-Sent Events. Envia um `hello` com até 200 eventos recentes e depois um `live` por cada evento novo. A cada 20 segundos segue um comentário para manter a ligação. Na Vercel envia só o `hello`, com `once: true`, e fecha.

Um proxy à frente do painel não pode acumular esta resposta. O cabeçalho `X-Accel-Buffering: no` já trata disso no nginx.

### `GET /api/events/[vin]?since=<ms>`

Devolve `{"total", "truncated", "events"}`, do mais antigo para o mais recente, com o máximo de 5000. Na Vercel pode devolver menos, para a resposta caber no limite de 4,5 MB. O formato está em `LiveEvent`, em [`live/types.ts`](../src/lib/live/types.ts).

## Histórico

### `GET /api/history/[vin]`

Relatório de um período: totais, cargas, viagens, dias, resumo, série da bateria e estado da recolha. Em `collector.next` vem a próxima leitura automática: `state` (`on`, `off`, `travel`, `paused` ou `stopped`) e `at`, a hora em milissegundos, só com `on`.

| Parâmetro | Efeito |
|---|---|
| `period=all` (padrão) | Todo o histórico; gráfico diário dos últimos 30 dias e bateria dos últimos 14 |
| `period=m:YYYY-MM` | Um mês do calendário |
| `period=w:YYYY-MM-DD` | A semana (segunda a domingo) que contém esse dia |

As viagens e cargas são detetadas em todas as leituras guardadas e depois filtradas pelo dia de início, no fuso `BYD_TIME_ZONE`. A resposta inclui `period`, `periods` (meses e semanas com dados, do mais recente para o mais antigo), `chartDays` e `breakdown` (por mês, semana ou dia). O formato está em `HistoryReport`, em [`history/types.ts`](../src/lib/history/types.ts), e os cálculos em [Histórico](historico.md).

### `GET /api/history/[vin]/readings?from=<ms>&to=<ms>`

Leituras do intervalo com a resposta original da BYD, mais a última antes da partida. O intervalo não pode passar de 7 dias.

Leituras antigas, gravadas sem a resposta, vão buscá-la ao registo de eventos quando há um com menos de dois minutos de diferença. `fromLog` indica quantas.

### `PUT /api/history/[vin]/trip-price`

```json
{ "key": "odo:1014", "price": "0,15" }
```

Guarda o preço por kWh de uma viagem. `key` é o `key` da viagem no relatório: o conta-quilómetros onde ela acabou, que não muda quando as horas da viagem são recalculadas. `price` aceita número ou texto com vírgula ou ponto, de 0 a 100. `0` é um preço (carregamento grátis); `null` ou `""` apaga-o e a viagem volta ao preço de Definições. Fica em `data/users/<id>/history/<VIN>.trip-prices.json`.

### `PUT /api/history/[vin]/charge-price`

```json
{ "key": "at:1766500000000", "price": "0,15" }
```

Guarda o preço por kWh de uma carga, com as mesmas regras de `price`. `key` é o `key` da carga no relatório: a hora de início, em milissegundos. Fica em `data/users/<id>/history/<VIN>.charge-prices.json` e não altera viagens nem totais.

No relatório, cada carga traz `priceKwh` (o preço usado), `ownPrice` (se é próprio dessa carga), `cost`, `kmAdded` (quilómetros de autonomia que a carga juntou, ou `null`) e `kmEstimated` (se `kmAdded` foi estimado pela percentagem).

## Cron

### `GET /api/cron`

Só na Vercel. O cron-job.org chama-a de 5 em 5 minutos com `Authorization: Bearer <CRON_SECRET>`.

| Resposta | Significado |
|---|---|
| `200` `{"ok": true}` | Chamada aceite. A leitura do carro, se estiver na altura, é feita a seguir |
| `401` | Segredo errado ou em falta |
| `404` | O painel não está em modo Vercel |
| `503` | Faltam variáveis de ambiente |

O `200` não diz se o carro foi lido. O resultado está em Administração e nos Eventos. O que acontece a cada chamada está em [Como tudo comunica](comunicacoes.md#cron-joborg-e-vercel).

## Pessoas

Só para o administrador: a conta de `BYD_OWNER_EMAIL` ou, num computador sem essa variável, o dono. As outras pessoas recebem `403`.

### `GET /api/people`

| Campo | Conteúdo |
|---|---|
| `people` | Uma entrada por pessoa, descrita abaixo |
| `allowed` | E-mails autorizados que ainda não entraram |
| `max` | Número máximo de pessoas |
| `legacy` | Se ainda há ficheiros da versão de um só utilizador |
| `cloud` | Se corre na Vercel |
| `scheduler` | Na Vercel, `calling` (se o cron chamou nos últimos 16 minutos) e `lastCall`. No computador é `null` |
| `supabaseBytes` | Na Vercel, o tamanho de toda a base de dados, em bytes, ou `null` se não foi possível medi-lo. No computador o campo não vem na resposta |
| `canTransfer` | Se é possível passar o painel a outra pessoa. É `false` quando `BYD_OWNER_EMAIL` existe |

Cada pessoa traz `id`, `email`, `role`, `me`, `createdAt`, `status` (`recording`, `travel`, `paused`, `stopped` ou `forgotten`), `failing` (se a última consulta falhou), `lastPoll`, `pollMinutes`, `cars` (quantos carros tem) e `bytes` (tamanho do histórico, ou `null` se não foi possível medi-lo). A entrada do próprio administrador traz também `lastError`, o texto do último erro. A resposta não inclui nomes, VIN, posições nem leituras dos carros, nem o texto dos erros das outras pessoas.

### `POST /api/people`

| Corpo | Efeito |
|---|---|
| `{"action": "allow", "email": "…"}` | Autoriza um e-mail |
| `{"action": "disallow", "email": "…"}` | Cancela uma autorização ainda não usada |
| `{"action": "remove", "id": "…"}` | Tira a pessoa e **apaga os dados dela** |
| `{"action": "transfer", "id": "…"}` | Passa o painel para outra pessoa. Responde `400` quando `BYD_OWNER_EMAIL` existe |
| `{"action": "remove-legacy"}` | Apaga os ficheiros da versão anterior |

## Definições

### `GET /api/settings`

Devolve `cloud`, `role`, `settings` e `collector`. A palavra-passe nunca é devolvida, só `isSet`.

### `PUT /api/settings`

```json
{ "changes": { "BYD_PRICE_KWH": "0.18", "BYD_BATTERY_KWH": null } }
```

Os valores são texto e `null` repõe o padrão. Tudo é validado antes de gravar. A conta não se muda aqui, só no login.

### `POST /api/settings`

| `action` | Efeito |
|---|---|
| `clear-cache` | Esquece as leituras e a lista de carros em memória |
| `test-login` | Pede a lista de carros à BYD para confirmar o acesso |
| `restart-collector` | Reinicia a recolha e o MQTT. Na Vercel, marca a leitura para a próxima chamada do cron |
