# Como tudo comunica

Quem fala com quem no BYD Pulse, quando, por que meio e como prova quem é. Descreve o painel [publicado na Vercel](vercel.md), que é o modo em uso. As diferenças no computador estão [no fim](#no-computador).

## Diagrama

```mermaid
flowchart LR
  cron["cron-job.org"]
  browser["Browser<br/>(computador ou telemóvel)"]
  vercel["BYD Pulse<br/>na Vercel"]
  supabase[("Supabase<br/>dados cifrados")]
  byd["Nuvem da BYD"]
  carro["Carro"]

  cron -->|"de 5 em 5 minutos"| vercel
  browser -->|"abrir páginas, Atualizar"| vercel
  vercel <-->|"ler e gravar"| supabase
  vercel -->|"HTTPS: pedidos"| byd
  byd -->|"MQTT: avisos, só durante a leitura"| vercel
  byd <-->|"rede móvel"| carro
```

Tudo o que diz respeito ao carro passa pela Vercel. O browser nunca fala com a Supabase nem com a API da BYD, e o cron-job.org só dá o sinal: não recebe nenhum dado do carro.

## Resumo

| De → para | Quando | Meio | Autenticação |
|---|---|---|---|
| Browser → Vercel | Ao abrir uma página, mudar uma definição ou carregar em **Atualizar** | HTTPS | Cookie `byd_session`, criado no login |
| cron-job.org → Vercel | De 5 em 5 minutos, sempre | HTTPS, `GET /api/cron` | Cabeçalho `Authorization: Bearer <CRON_SECRET>` |
| Vercel → Supabase | Em cada pedido que precise de dados | HTTPS, API REST da Supabase | Cabeçalho `apikey` com a chave secreta |
| Vercel → BYD | Só ao ler o carro ou confirmar uma conta | HTTPS, `POST` cifrado | Sessão da BYD, obtida com a conta de cada pessoa |
| BYD → Vercel | Só durante uma leitura do carro | MQTT sobre TLS, numa ligação aberta pela Vercel | Credenciais tiradas da sessão da BYD |
| Browser → OpenStreetMap e BYD | Ao mostrar um mapa ou a fotografia do carro | HTTPS, só imagens | Nenhuma |
| Browser → Google (Firebase Analytics) | Só se estiver configurado e a pessoa tiver aceitado: ao abrir uma página ou usar um botão | HTTPS, eventos de utilização com um código da conta, sem e-mail nem dados do carro | Valores públicos da app Web do Firebase |
| Vercel → Google (Firebase) | Só com o Firebase configurado, quando o administrador abre a Administração | HTTPS, pergunta se a configuração é aceite | Chave pública da app Web |
| Computador → Supabase | Só quando corres `npm run nuvem` | HTTPS, API REST da Supabase | A mesma chave secreta |
| GitHub → Vercel | A cada push para a `main` | Integração da Vercel | Conta do GitHub ligada à Vercel |

## Browser e Vercel

As páginas pedem os dados às [rotas `/api`](api.md) do próprio painel.

1. **Login.** O browser envia o e-mail e a palavra-passe da BYD. Uma palavra-passe igual à guardada é aceite sem contactar a BYD. Uma conta nova ou uma palavra-passe diferente é confirmada com a BYD.
2. **Cookie.** O painel devolve um cookie válido 30 dias. Tem uma data, o código da pessoa e uma assinatura, nunca credenciais. O JavaScript da página não o consegue ler (`httpOnly`).
3. **Cada pedido.** [`proxy.ts`](../src/proxy.ts) verifica o endereço, a origem e o cookie antes de deixar passar. Cada rota volta a verificar a pessoa e se o carro é dela.

| Página | O que pede | Contacta o carro |
|---|---|---|
| Agora | Lista de carros, última leitura guardada, histórico e eventos recentes | Só nos casos descritos em [Utilização](utilizacao.md#agora-home) |
| Histórico | Relatório do período escolhido | Não |
| Eventos | Eventos guardados | Não |
| Definições | Definições da pessoa | Não |
| Administração | Pessoas e estado da recolha | Só em **Testar o meu login na BYD**, que fala com a BYD mas não acorda o carro |

**Eventos na página aberta.** `GET /api/live/[vin]` envia os eventos recentes uma vez e fecha. A página volta a pedi-los quando regressas ao separador e depois de uma leitura. Quando chega a hora de uma leitura automática com a página à vista, Agora vê até cinco vezes, em três minutos, se ela já acabou. Só lê a cópia guardada. Não há outros pedidos periódicos.

**Estatísticas de utilização.** Se o [Firebase Analytics](analytics.md) estiver configurado, o browser de quem aceitou envia eventos diretamente à Google, sem passar pela Vercel. Antes de a pessoa aceitar, o browser não faz nenhum pedido à Google. A Administração verifica a configuração a partir da Vercel, sem dados de ninguém.

## cron-job.org e Vercel

Na Vercel não há nenhum processo sempre ligado. É o cron-job.org que acorda o painel.

1. De 5 em 5 minutos, chama `GET /api/cron` com o segredo. Sem o segredo certo, a resposta é `401`.
2. O painel responde logo `200` e continua o trabalho a seguir, porque o cron-job.org só espera 30 segundos.
3. Passa à frente quem tem o [Modo Viagem](utilizacao.md#modo-viagem) ligado. Para cada uma das outras pessoas, vê se já está na altura de ler o carro. **Se não estiver, não contacta a BYD.**
4. Se estiver, lê o carro, grava e marca a próxima leitura: daqui a 30 minutos (o intervalo das Definições), ou 5 minutos durante uma carga ou viagem.

Por isso o cron-job.org mostra 288 chamadas por dia, mas, com o carro parado e o intervalo de origem, o carro é lido cerca de 48 vezes.

**Um `200` não quer dizer que o carro foi lido**, só que o painel recebeu a chamada. O resultado vê-se em Administração e na página Eventos. Se passarem 16 minutos sem chamadas, a Administração avisa que o agendador não o está a chamar.

Uma vez por dia, a mesma chamada apaga os eventos mais antigos, deixando os 20 000 mais recentes de cada pessoa.

## Vercel e Supabase

A Supabase (na Irlanda) guarda tudo o que tem de sobreviver entre pedidos. As funções da Vercel correm em Dublin, para ficarem perto. O painel usa a API REST (`/rest/v1`), sem ligação direta à base de dados e sem a biblioteca da Supabase.

1. **Antes de tratar um pedido**, o painel pergunta que ficheiros mudaram e traz só esses. As leituras e os eventos só vêm quando a rota precisa deles.
2. **Antes de responder**, grava o que mudou.
3. Se a Supabase falhar, a resposta é `503`. O painel nunca diz que gravou sem ter gravado.

Os dados são **cifrados na Vercel antes de saírem** e só são abertos na Vercel ou no teu computador. O conteúdo das tabelas, o que é gravado e o que não é está em [Supabase: tabelas e dados](supabase.md).

## Vercel e BYD

Uma leitura do carro junta dois canais:

| Canal | Para quê |
|---|---|
| **HTTPS** | O painel pede: telemetria, posição, carregamento, consumo, revisões e mensagens |
| **MQTT** | A BYD envia: avisos em resposta a esses pedidos. A posição GPS chega muitas vezes só por aqui |

A ordem é esta:

1. Reserva a vez na Supabase, para dois servidores não falarem com a BYD ao mesmo tempo pela mesma pessoa.
2. Reutiliza a sessão da BYD guardada. Só faz login se não houver sessão ou se tiver mais de 12 horas.
3. Pede à BYD o endereço do servidor MQTT, liga-se e subscreve o canal da conta.
4. Pede os dados por HTTPS. O carro pode demorar até 30 segundos a acordar e responder.
5. Espera mais 3 segundos por avisos atrasados e **fecha a ligação MQTT**.
6. Grava a leitura e os eventos e liberta a vez.

Se o MQTT falhar, a leitura continua só por HTTPS. O que a BYD enviar entre duas leituras não é recebido.

A leitura automática pede menos do que **Atualizar**: telemetria e carregamento, e a posição só quando o carro andou, quando a carga começou ou acabou, ou para fixar onde ficou estacionado. O protocolo está em [Nuvem da BYD](nuvem-byd.md).

## Segredos e onde estão

| Segredo | Serve para | Onde está |
|---|---|---|
| `CRON_SECRET` | O cron-job.org provar quem é | Vercel, cron-job.org e `.env.vercel` no computador |
| `SUPABASE_SECRET_KEY` | A Vercel entrar na Supabase | Vercel e `.env.vercel` |
| `BYD_SECRET_KEY` | Cifrar os dados e assinar os cookies | Vercel, `.env.vercel` e `~/.byd-pulse/secret.key` |
| Palavra-passe e sessão da BYD | Entrar na BYD | Supabase, cifradas |

Nenhum está no código nem no GitHub. Os valores nunca devem ser escritos nestes documentos.

## Se uma ligação falhar

| O que falha | O que acontece |
|---|---|
| cron-job.org | Deixa de haver leituras automáticas. As páginas e **Atualizar** continuam |
| Supabase | O painel responde `503` e não abre, porque não consegue confirmar quem és |
| BYD (HTTPS) | As páginas abrem com os dados guardados. A falha fica nos Eventos e em Administração |
| BYD (MQTT) | A leitura continua. Pode faltar a posição |
| BYD recusa o login (1033) | A recolha para e não insiste. Vê [Limite de logins](nuvem-byd.md#limite-de-logins-e-erro-1033) |
| Google (Analytics) | Nada muda no painel. Os eventos desse período perdem-se |
| Vercel | Nada funciona e não há leituras desse período. Os dados continuam na Supabase |

## No computador

Com `npm run secure` ou `npm run dev`, o painel não usa a Vercel, a Supabase nem o cron-job.org:

| | Na Vercel | No computador |
|---|---|---|
| Quem inicia as leituras | cron-job.org | Um temporizador no próprio servidor |
| Onde ficam os dados | Supabase, tudo cifrado | Pasta `data/`. Só a palavra-passe e a sessão da BYD são cifradas |
| MQTT | Aberto só durante cada leitura | Sempre aberto |
| Página aberta | Recebe os eventos uma vez | Recebe cada evento na hora (Server-Sent Events) |
| Chave dos cookies | Deriva de `BYD_SECRET_KEY` | `data/session.key` |

Não uses os dois ao mesmo tempo com a mesma conta. Depois de enviar os dados com `npm run nuvem`, o painel do computador deixa de abrir por essa razão.
