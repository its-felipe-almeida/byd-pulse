# Operação

## Na Vercel

É o modo em uso. Não há nenhum servidor para manter ligado: o cron-job.org chama o painel e os dados ficam na Supabase. A publicação está em [Publicar na Vercel](vercel.md).

| Onde ver | O quê |
|---|---|
| Administração → **Espaço usado na Supabase** | Quanto falta para os 500 MB do plano grátis. Só para a conta de `BYD_OWNER_EMAIL` |
| [Administração](utilizacao.md#administração-admin) | Se o cron está a chamar, quem usa o painel, a hora da última leitura de cada pessoa, que recolhas têm problemas e o último erro da tua. Só para o administrador |
| Página Eventos | Cada leitura, alteração e falha |
| [cron-job.org](https://console.cron-job.org/jobs) | Se as chamadas estão a ser feitas e o que responderam |
| Vercel → projeto → **Logs** | Erros do servidor, com o prefixo `[byd-pulse]` |
| Supabase → **Table Editor** | Tamanhos e horas. O conteúdo está cifrado |

De vez em quando, faz uma [cópia de segurança](vercel.md#cópias-de-segurança): o plano grátis da Supabase não as faz.

## Manter o servidor ligado no computador

A recolha corre dentro do processo do Next.js. Se o servidor parar, não há histórico desse período e não é possível recuperá-lo.

Serve um computador sempre ligado, um Raspberry Pi, um servidor caseiro ou um VPS com disco persistente. Usa apenas **uma** instância, porque o estado está em memória e em ficheiros locais.

Para não teres um computador ligado, usa a Vercel com a Supabase e um cron externo. É outro modo de funcionamento, explicado em [Publicar na Vercel](vercel.md).

```bash
npm ci
npm run secure               # compila e arranca; telemóvel por HTTPS
```

Vê [HTTPS e acesso pelo telemóvel](https.md). Para usar só neste computador, `npm run build` e `npm start -- -H 127.0.0.1` chegam.

Arranca sempre a partir da raiz do projeto, porque a pasta `data/` é procurada no diretório atual. A compilação precisa de internet para obter os tipos de letra do Google Fonts, que depois são servidos pelo próprio painel.

### Atualizar para uma versão nova

```bash
git pull
npm ci
```

Depois para o processo e corre de novo `npm run secure`. A sessão BYD fica em disco e é reutilizada, por isso reiniciar não obriga a um login novo enquanto ela for válida.

## Ficheiros de dados

Esta tabela é a do computador. Na Vercel, os mesmos ficheiros de cada pessoa ficam na Supabase: vê [Supabase: tabelas e dados](supabase.md).

| Ficheiro | Conteúdo | Se for apagado |
|---|---|---|
| `data/users.json` | Quem usa o painel e quem está autorizado | O painel recusa-se a abrir, para ninguém entrar como dono. Repõe-no de uma cópia |
| `data/users/<id>/settings.json` | Definições e credenciais da BYD de uma pessoa, com a palavra-passe cifrada | Essa pessoa tem de entrar de novo e refazer as definições |
| `~/.byd-pulse/secret.key` | Chave que abre as palavras-passe. **Fora da pasta do projeto** | Todos têm de escrever a palavra-passe de novo. O histórico mantém-se |
| `data/session.key` | Chave que assina as sessões do painel | Todas as sessões terminam depois de reiniciar |
| `data/revoked-sessions.json` | Sessões terminadas com **Sair**, para uma cópia do cookie não voltar a servir | Essas sessões voltam a ser válidas até à data de validade |
| `data/https/` | Certificado e chaves do HTTPS | São criados de novo e o telemóvel tem de instalar o certificado outra vez |
| `data/users/<id>/byd-session` | Sessão BYD, cifrada, válida até 12 horas | O próximo acesso faz um login novo |
| `data/users/<id>/byd-login-block.json` | Pausa ativa depois de um login recusado | Perde-se a pausa: risco de agravar o erro 1033 |
| `data/users/<id>/vehicles.json` | Última lista de carros | É criado de novo |
| `data/users/<id>/travel.json` | Quando o Modo Viagem esteve ligado | O Histórico pode mostrar viagens ou cargas erradas, que juntam tudo o que aconteceu nesses dias |
| `data/users/<id>/history/<VIN>.jsonl` | Leituras do carro, com posições GPS | **Perde-se o histórico** |
| `data/users/<id>/history/<VIN>.trip-prices.json` | Preços do kWh escolhidos viagem a viagem | As viagens voltam ao preço de Definições |
| `data/users/<id>/history/<VIN>.charge-prices.json` | Preços do kWh escolhidos carga a carga | As cargas voltam ao preço de Definições |
| `data/users/<id>/history/events.jsonl` | Registo de eventos | Perde-se o registo |
| `data/moved-to-cloud.json` | Marca de que os dados foram enviados para a Supabase. O painel deste computador não abre enquanto existir | Dois painéis podem falar com a BYD ao mesmo tempo. Usa antes `npm run nuvem -- voltar` |
| `.env.vercel` | Variáveis e chaves para a Vercel. **Segredo** | É criado de novo por `npm run nuvem`, mas com outro segredo do cron |
| `data/backups/` | Cópia feita ao passar para várias pessoas | Perde-se a cópia |
| `data/bangcle_tables.bin` | Tabelas da cifra. **Faz parte do código** | O painel deixa de falar com a BYD |

Todos são ignorados pelo git, exceto `bangcle_tables.bin` e `PYBYD_LICENSE`. Ao arrancar, o servidor garante que a pasta `data/` e o `.env.local` só podem ser lidos pelo utilizador que o corre.

O registo de eventos é cortado quando passa de 20 MB, ficando os 20 000 mais recentes. O ficheiro de leituras não tem limite e cresce com o uso, porque guarda também a resposta completa da BYD.

### Passar da versão de um só utilizador

Acontece sozinho no primeiro arranque desta versão:

1. Os ficheiros antigos são copiados para `data/backups/before-multi-user-<data>/` e a cópia é verificada.
2. O histórico, as definições e a sessão BYD passam para a conta que estava guardada, que fica dona do painel. Não há login novo na BYD, mas tens de entrar uma vez no painel.
3. Os ficheiros antigos ficam onde estavam, por isso a versão anterior continua a funcionar. Se a usares, as leituras que ela gravar são juntas no arranque seguinte desta versão. O que esta versão gravar não passa para a antiga.

Se for interrompido, recomeça ou termina no arranque seguinte. Se trocares o código com `npm run dev` a correr, o painel pede para reiniciares o servidor antes de mexer nos dados.

Quando já não precisares de voltar atrás, usa **Apagar ficheiros antigos** em Administração → Pessoas. Apaga-os e retira a palavra-passe em texto simples também da cópia de segurança. O histórico fica nos dois sítios.

### Cópia de segurança

Para os dados da Vercel, usa `npm run nuvem -- copia`. Para os do computador, copia a pasta `data/` inteira. Guarda a cópia num sítio protegido: contém os trajetos de todas as pessoas. As palavras-passe vão cifradas e não se abrem sem `~/.byd-pulse/secret.key`. Guarda a chave noutro sítio, ou não a guardes: sem ela, cada pessoa só tem de escrever a palavra-passe de novo.

Para mudar de máquina: desliga o servidor antigo, copia a pasta `data/` (e a chave, para ninguém ter de entrar de novo na BYD) e só depois arranca o novo. Não deixes os dois a correr com a mesma conta.

## Segurança e privacidade

- Todas as páginas e rotas exigem sessão, verificada em [`src/proxy.ts`](../src/proxy.ts). Só ficam públicos o login, o manifesto e os ícones.
- O cookie contém uma data de validade e uma assinatura. Não contém credenciais. **Sair** invalida-o no servidor e, no computador, fecha as ligações em tempo real em menos de 20 segundos.
- A primeira conta a entrar fica dona. Depois só entram as pessoas que o administrador autorizou, cada uma com a sua conta BYD. Um desconhecido com uma conta BYD válida é recusado sem a BYD ser consultada.
- Cada pessoa só chega ao seu carro, histórico, eventos e definições. O administrador vê os e-mails, a data de entrada, o estado e a hora da última consulta, quantos carros cada pessoa tem e o espaço que o histórico ocupa. Não vê nomes, posições nem leituras dos carros dos outros.
- **Quem administra o computador consegue abrir os ficheiros de todos**, incluindo os trajetos, e o servidor consegue decifrar as palavras-passe. Na Vercel acontece o mesmo com quem tiver a `BYD_SECRET_KEY`. Quem entra tem de confiar em quem gere o painel.
- Mudar a palavra-passe termina todas as sessões abertas dessa pessoa, e só dela.
- A palavra-passe guardada é comparada pelo próprio painel. A BYD só é consultada para uma conta nova ou uma palavra-passe diferente, no máximo 5 vezes falhadas por hora e por e-mail, e 12 no total, para ninguém provocar um bloqueio da conta.
- O login aceita no máximo 8 tentativas falhadas por endereço, e 40 no total, em cada 10 minutos.
- Pedidos feitos por outros sites são recusados em todas as rotas, e o painel só responde a endereços locais ou ao endereço da Vercel. Para usar outro domínio, define `BYD_ALLOWED_HOSTS`.
- Os cabeçalhos de segurança (CSP e outros) estão em [`next.config.ts`](../next.config.ts). Limitam de onde a página carrega conteúdo e para onde pode enviar dados.
- As ligações à BYD usam sempre HTTPS e MQTT sobre TLS, com verificação do certificado.
- `npm run secure` cifra a ligação na rede local. `npm run dev` e `npm start`, sozinhos, usam HTTP simples: junta `-- -H 127.0.0.1` para os limitar a este computador.
- Não exponhas o painel do computador diretamente à internet. Para acesso de fora, usa uma VPN ou a versão da [Vercel](vercel.md#segurança).
- As palavras-passe e as sessões da BYD são guardadas cifradas (AES-256-GCM), com a chave fora da pasta do projeto. Isto protege uma cópia da pasta: um zip, uma cópia de segurança, uma sincronização na nuvem. **Não protege** de quem já entrou neste utilizador do computador, porque o servidor precisa de as abrir sozinho. No computador, o histórico não é cifrado; na Supabase é. Mantém o disco cifrado (FileVault, no Mac).

**Dados enviados a terceiros pelo browser:** os mapas pedem imagens ao OpenStreetMap, o que revela a zona aproximada mostrada. Quem aceitar as [estatísticas de utilização](analytics.md) envia à Google as páginas e os botões que usa, com um código da conta, nunca o e-mail nem os dados do carro. As ligações para o Google Maps enviam as coordenadas apenas quando clicas. A fotografia do carro pode vir de um servidor indicado pela BYD.

Antes de publicar capturas de ecrã, registos ou exportações, retira o VIN, a matrícula, o e-mail e as coordenadas.

## Resolução de problemas

### Erro 1033, «Rede ocupada»

A BYD recusou o login. Não insistas: espera até à hora indicada na mensagem. Depois abre a página Agora uma vez e carrega em **Atualizar**.

Se continuar a acontecer com pausas longas pelo meio, a BYD pode ter mudado o que espera no login. Vê se há novidades no [pyBYD](https://github.com/jkaberg/pyBYD).

A app oficial pode continuar a funcionar durante este período, porque reutiliza a sessão que já tem. As causas estão em [Limite de logins](nuvem-byd.md#limite-de-logins-e-erro-1033).

### Erro 3008, credenciais recusadas

- Confirma o e-mail e a palavra-passe na app oficial.
- Se usas o `.env.local` e a palavra-passe tem `$` ou `#`, usa `BYD_PASSWORD_BASE64`.
- Confirma a região: a conta só existe no servidor onde foi criada.

### «Recolha em pausa»

A BYD recusou o último login e não há sessão guardada. A recolha espera para não piorar a situação. Com várias pessoas, um 1033 de uma segura também os logins em segundo plano das outras até ao fim da pausa. Depois da pausa, abre o painel ou carrega em **Atualizar**.

### O carro não responde

| Código | Significado |
|---|---|
| 6002 | Carro inacessível, a dormir ou sem rede |
| 6051 | Sem sinal de GPS |
| 1008 | Servidor da BYD ocupado |
| 1001 | Função não suportada por este carro |
| 8002 | A conta não tem permissão para esta informação |

Tenta mais tarde ou acorda o carro com a app oficial.

### Faltam viagens ou cargas

- Confirma em Administração que a recolha está **A gravar** e vê o último erro. Quem não é administrador vê as falhas na página Eventos.
- Confirma que o [Modo Viagem](utilizacao.md#modo-viagem) não está, nem esteve, ligado nessa altura.
- Na Vercel, confirma que a tarefa do cron-job.org está ativa.
- No computador, o servidor pode ter estado parado, ou o computador suspenso.
- Viagens com menos de 0,5 km e cargas com menos de 1 % são ignoradas.
- Com o carro parado, a consulta é a cada 30 minutos. Uma viagem curta entre duas consultas é detetada pelo conta-quilómetros, mas com horas aproximadas e poucos pontos GPS.

### Notificações MQTT com erro

No computador, o painel volta a tentar sozinho, com esperas de 5, 15, 30 e 60 minutos. Na Vercel, tenta de novo na leitura seguinte. As consultas periódicas continuam a funcionar sem MQTT.

### «O agendador não está a chamar o painel»

Só na Vercel. Passaram mais de 16 minutos sem uma chamada do cron-job.org. Abre a tarefa no cron-job.org e vê a última resposta:

| Resposta | O que fazer |
|---|---|
| Tarefa desligada | Volta a ligá-la. O cron-job.org desliga-a depois de muitas falhas seguidas |
| `401` | O segredo não é o da Vercel. Copia-o de novo com `npm run nuvem -- cron` |
| `404` | O endereço está errado ou falta `/api/cron` |
| `421` | O endereço não é o do painel publicado. Vê o ponto seguinte |
| `503` | Falta uma variável na Vercel. A resposta diz qual |

### «Endereço não permitido» (421)

Aparece depois de mudar o domínio na Vercel. Publica de novo (**Redeploy**) para o painel conhecer o endereço novo, e atualiza-o no cron-job.org.

### «Não foi possível chegar aos dados do painel» (503)

A Supabase não respondeu ou recusou a chave. Confirma no site da Supabase que o projeto não está parado. Se a mensagem disser que a `BYD_SECRET_KEY` não é a que cifrou os dados, repõe na Vercel a de `~/.byd-pulse/secret.key`.

### Espaço usado na Supabase: «Indisponível»

Falta uma função na base de dados. Vê [Espaço usado](supabase.md#espaço-usado).

### «O painel já está a ler o carro»

Outra leitura está em curso, do cron ou de outro separador. Tenta de novo daqui a um minuto.

### Registos do servidor

No computador, as mensagens da recolha aparecem na consola com o prefixo `[byd-collector]`. O detalhe está na página Eventos, com o filtro **Só erros e alertas**.
