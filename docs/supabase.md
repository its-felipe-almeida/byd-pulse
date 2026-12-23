# Supabase: tabelas e dados

O que o painel [publicado na Vercel](vercel.md) grava na Supabase, o que não grava e como ver o que lá está. As tabelas são criadas por [`supabase/esquema.sql`](../supabase/esquema.sql).

## As quatro tabelas

| Tabela | O que guarda | Uma linha é |
|---|---|---|
| `pulse_lines` | O histórico: leituras do carro e eventos | Uma leitura ou um evento |
| `pulse_docs` | O estado atual: contas, definições, sessões, preços, última leitura | Um ficheiro pequeno |
| `pulse_locks` | A vez de falar com a BYD | Uma leitura do carro em curso |
| `pulse_attempts` | Tentativas de login recentes | Uma tentativa |

Não há uma tabela de viagens nem de cargas. São [calculadas a partir das leituras](historico.md) sempre que abres o Histórico.

O conteúdo de `pulse_lines` e `pulse_docs` está todo na coluna `body`, **comprimido e cifrado** (AES-256-GCM). No site da Supabase só vês códigos, horas e tamanhos.

### `pulse_lines`

Só cresce: cada leitura ou evento acrescenta uma linha, e nenhuma é alterada.

| Coluna | Conteúdo |
|---|---|
| `id` | Número de ordem |
| `key` | Código do ficheiro a que a linha pertence (carro ou registo de eventos). Não revela o nome |
| `owner` | Código aleatório da pessoa. Não é o e-mail |
| `kind` | `h` para leitura do carro, `e` para evento |
| `k` | Identifica a linha dentro do ficheiro: a hora do carro, numa leitura, ou o número do evento. Impede duplicados |
| `body` | A leitura ou o evento, cifrado |

O que vai dentro de cada `body`:

- **Leitura (`h`)**: hora, bateria, autonomia, quilómetros, velocidade, estado e potência de carga, temperatura interior, posição GPS quando foi pedida e a resposta original da BYD. Os campos estão em [Histórico](historico.md#formato).
- **Evento (`e`)**: hora, origem, tipo, resumo, o que mudou e, quando interessa, o que a BYD enviou. Inclui falhas de leitura e alterações de definições.

### `pulse_docs`

Cada linha é substituída quando muda. **Não há versões anteriores.**

| Coluna | Conteúdo |
|---|---|
| `key` | Código do ficheiro |
| `owner` | Código da pessoa, ou `-` se for do painel inteiro |
| `version` | Número que sobe a cada gravação. Diz aos servidores o que mudou |
| `body` | Nome e conteúdo do ficheiro, cifrados. Vazio quer dizer apagado |
| `updated_at` | Hora da última gravação |

Os ficheiros guardados são estes:

| Ficheiro | Conteúdo | Muda |
|---|---|---|
| `users.json` | Pessoas, e-mails autorizados e quem é o dono | Ao juntar ou tirar alguém, ou ao terminar todas as sessões |
| `revoked-sessions.json` | Resumo (hash) das sessões terminadas com **Sair** | Ao sair |
| `cron.json` | Hora da última chamada do cron e da última limpeza | De 5 em 5 minutos |
| `users/<id>/settings.json` | Definições e conta BYD, com a palavra-passe cifrada uma segunda vez | Ao entrar com dados novos ou mudar uma definição |
| `users/<id>/byd-session` | Sessão da BYD, também cifrada duas vezes | A cada login na BYD |
| `users/<id>/byd-login-block.json` | Pausa depois de um login recusado | Quando a BYD recusa ou volta a aceitar |
| `users/<id>/vehicles.json` | Lista de carros da conta, com VIN e matrícula | Ao entrar com dados novos e quando a cópia fica antiga |
| `users/<id>/overview-<VIN>.json` | Última leitura completa: telemetria, posição, consumo, carga, revisões e mensagens | A cada leitura |
| `users/<id>/known.json` | Último valor conhecido de cada campo, para saber o que mudou | A cada leitura |
| `users/<id>/collector.json` | Próxima leitura, última leitura e último erro | A cada leitura automática |
| `users/<id>/travel.json` | Quando o Modo Viagem esteve ligado e a primeira leitura depois | Ao ligar ou desligar o Modo Viagem e na leitura seguinte |
| `users/<id>/history/<VIN>.trip-prices.json` | Preço do kWh que deste a cada viagem | Ao mudar um preço |
| `users/<id>/history/<VIN>.charge-prices.json` | Preço do kWh que deste a cada carga | Ao mudar um preço |

### `pulse_locks`

| Coluna | Conteúdo |
|---|---|
| `name` | `byd:` e o código da pessoa |
| `holder` | Código aleatório de quem está a ler |
| `until` | Até quando vale, no máximo 4 minutos |

A linha é apagada quando a leitura acaba, por isso é normal a tabela estar vazia. Se um servidor parar a meio, a vez liberta-se sozinha.

### `pulse_attempts`

| Coluna | Conteúdo |
|---|---|
| `id` | Número de ordem |
| `bucket` | `login:` ou `byd:`, seguido de `*` (total) ou de um resumo (hash) do IP ou do e-mail |
| `at` | Hora da tentativa |

Serve para travar quem tenta adivinhar palavras-passe. Um login certo limpa as tentativas desse IP ou e-mail, mas não o total. As linhas com mais de um dia são apagadas na tentativa seguinte. O resumo não mostra o IP, mas não é uma cifra: quem tivesse a tabela podia descobri-lo por tentativas.

## O que é gravado e o que não é

| Dado | Gravado? | Onde ou porquê |
|---|---|---|
| Bateria, autonomia, quilómetros, velocidade, estado da carga | Sim | `pulse_lines`, se algo mudou ou passou uma hora |
| Posição GPS | Sim, quando foi pedida | `pulse_lines`. Não é um rasto contínuo |
| Portas, vidros, pneus, climatização | Sim | Dentro da resposta original de cada leitura e nas alterações dos eventos |
| Consumo calculado pela BYD, revisões, mensagens por ler | Só o último valor | `overview-<VIN>.json`, substituído a cada leitura completa |
| Preço por viagem, preço por carga e definições | Sim | `pulse_docs` |
| Palavra-passe e sessão da BYD | Sim, cifradas | O painel precisa delas para ler o carro sozinho |
| Leitura igual à anterior | Não | Fica só o registo de que houve uma consulta. As exceções são as leituras com posição e uma por hora |
| Avisos MQTT recebidos durante uma leitura | Sim | `pulse_lines`, como eventos |
| Viagens, cargas, consumos, custos e totais | Não | Calculados a cada pedido |
| Hora estimada dos 80% e dos 100% | Não | Calculada no browser |
| O que acontece entre duas leituras | Não | Ninguém está à escuta. Uma porta que abre e fecha entre leituras não aparece |
| Avisos MQTT fora de uma leitura | Não | A ligação está fechada |
| E-mail do proprietário e contactos da oficina, nas revisões | Não | Retirados antes de gravar |
| Cookies de sessão | Não | Só o resumo dos que foram terminados |
| Imagens dos mapas e fotografia do carro | Não | O browser vai buscá-las diretamente |
| Dados do modo de demonstração | Não | São inventados na hora |
| `CRON_SECRET`, `BYD_SECRET_KEY` e chave da Supabase | Não | São variáveis da Vercel |

## O que a Supabase consegue ver

Quem entrar no projeto da Supabase **não consegue** ler nomes, e-mails, VIN, posições, bateria ou palavras-passe. Consegue ver:

- quantas pessoas, leituras e eventos existem, e o tamanho de cada um;
- a hora de cada leitura, de cada evento e de cada gravação;
- quando houve tentativas de login.

Pode também apagar tudo. A cifra protege a leitura, não a perda: faz [cópias de segurança](vercel.md#cópias-de-segurança).

O conteúdo só abre com a `BYD_SECRET_KEY`. Se a perderes no computador e na Vercel, os dados não têm recuperação.

## Quem pode entrar nas tabelas

- As quatro tabelas têm Row Level Security ligada e nenhuma regra de acesso. A chave pública não lê nem escreve nada.
- Só a chave secreta, guardada na Vercel e no teu `.env.vercel`, tem acesso.
- O browser nunca fala com a Supabase.

## Quanto tempo ficam os dados

| Dados | Duração |
|---|---|
| Leituras do carro | Para sempre |
| Eventos | Os 20 000 mais recentes de cada pessoa, com limpeza diária |
| Ficheiros de `pulse_docs` | Até serem substituídos |
| Tentativas de login | Cerca de um dia |
| Tudo de uma pessoa removida | Apagado no momento. As linhas dela em `pulse_docs` ficam sem conteúdo |

Esquecer a conta, que só se faz [pela API](api.md#post-apiauthlogout), apaga a palavra-passe, a sessão, a lista de carros e a última leitura completa, mas mantém o histórico.

## Espaço usado

O plano grátis tem 500 MB. Em **Administração → Sistema**, a linha **Espaço usado na Supabase** mostra quanto está ocupado, por exemplo «29,9 MB de 500 MB».

- Só a conta de `BYD_OWNER_EMAIL` a vê, e só no painel publicado na Vercel.
- O valor é o de toda a base de dados, incluindo o que um projeto vazio já ocupa. Por isso é maior do que a soma das leituras e dos eventos.
- Se mostrar **Indisponível**, o mais provável é faltar a função `pulse_db_size`: corre de novo o [`supabase/esquema.sql`](../supabase/esquema.sql) no SQL Editor. Não apaga dados.

## Funções da base de dados

O painel lê as tabelas diretamente e grava por estas funções, para cada gravação ser feita por inteiro ou não ser feita:

| Função | O que faz |
|---|---|
| `pulse_save` | Grava ficheiros e linhas de uma só vez. Uma linha repetida é ignorada |
| `pulse_lock`, `pulse_unlock` | Reservam e libertam a vez |
| `pulse_attempt`, `pulse_attempts_clear` | Contam e limpam tentativas de login |
| `pulse_db_size` | Tamanho de toda a base de dados, para a página Administração |
| `pulse_usage` | Espaço ocupado por uma pessoa, para a página Administração. O `npm run nuvem` também a usa, para confirmar que as tabelas existem |
| `pulse_prune` | Apaga os eventos antigos |
| `pulse_drop_owner` | Apaga os dados de uma pessoa removida |
| `pulse_count` | Conta linhas. O painel não a usa |

Há ainda a sequência `pulse_version`, de onde sai o número de `version`.

## Ver o que lá está

No **SQL Editor** da Supabase, estas consultas só leem:

```sql
-- Leituras (h) e eventos (e): quantos são e quanto ocupam
select kind, count(*), pg_size_pretty(sum(octet_length(body))) as tamanho
from pulse_lines group by kind;

-- Últimas gravações
select owner, version, updated_at, octet_length(body) as bytes
from pulse_docs order by updated_at desc limit 10;
```

Para ver o conteúdo legível, no computador: `npm run nuvem -- copia`. Fica em `data/backups/`, com o histórico e as posições em texto legível, por isso protege essa pasta.

Não alteres linhas à mão. Uma linha mudada ou trocada deixa de abrir.
