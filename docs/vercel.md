# Publicar na Vercel

Com este guia, o BYD Pulse fica na internet, só para ti, sem o Mac ligado e sem pagar. São precisos três serviços, todos no plano grátis:

| Serviço | O que faz |
|---|---|
| **Supabase** | Guarda os dados: leituras, eventos, preços, definições e sessão da BYD |
| **Vercel** | Mostra o painel e fala com a BYD |
| **cron-job.org** | Chama o painel de 5 em 5 minutos, para ele consultar o carro quando for a altura |

As ligações entre os três estão em [Como tudo comunica](comunicacoes.md), e as tabelas em [Supabase: tabelas e dados](supabase.md).

O painel está publicado em <https://bydpulse.vercel.app> desde 23 de dezembro de 2026. Os passos 1 a 5 ficam para o caso de ser preciso repetir.

Usa as tuas contas pessoais. Conta com cerca de 30 minutos.

**Nunca envies a ninguém** a chave da Supabase, o ficheiro `.env.vercel` nem o valor do cabeçalho do cron. Quem os tiver consegue abrir os teus dados. Não os coles em conversas, nem com o Claude.

## 1. Preparar a Supabase

1. Abre o teu projeto na [Supabase](https://supabase.com/dashboard).
2. No menu da esquerda, abre **SQL Editor**.
3. No Terminal do Mac, na pasta do BYD Pulse, copia o ficheiro das tabelas:

   ```bash
   pbcopy < supabase/esquema.sql
   ```

4. Cola no SQL Editor com Cmd+V e carrega em **Run**. Se aparecer um aviso sobre operações destrutivas, confirma: o ficheiro só mexe em tabelas do painel, e podes corrê-lo mais do que uma vez.
5. Abre **Connect**, no topo, e copia o endereço do projeto. É como `https://abcdefgh.supabase.co`.
6. Abre **Settings → API Keys**. Vais precisar da **Secret key**, que começa por `sb_secret_`. Se não houver nenhuma, cria-a aí.

## 2. Enviar os dados do Mac

1. **Para o painel no Mac**, com Ctrl+C na janela onde está a correr. O painel não pode ficar a gravar enquanto os dados são enviados.
2. Na pasta do BYD Pulse, corre:

   ```bash
   npm run nuvem
   ```

3. Cola o endereço do projeto e carrega em Enter. Depois cola a chave secreta e carrega em Enter. A chave não aparece no ecrã.

O comando cifra tudo no Mac, envia, volta a ler o que ficou na Supabase e compara com os ficheiros do Mac, letra por letra. Só diz «conferido» se for igual. Mostra quantas leituras, eventos e preços seguiram.

Vai tudo o que o painel usa: leituras (de onde saem as viagens e as cargas), eventos, preços por viagem e por carga, definições, pessoas, palavra-passe da BYD e sessão da BYD. Ficam só no Mac as cópias antigas de `data/backups/` e os ficheiros da versão de um só utilizador, porque o que têm já está no histórico atual.

Os ficheiros do Mac **não são apagados**. O painel do Mac é que deixa de abrir, para não haver dois a falar com a BYD ao mesmo tempo.

## 3. Publicar na Vercel

1. Copia as variáveis no Mac:

   ```bash
   npm run nuvem -- vercel
   ```

2. Abre [vercel.com/new](https://vercel.com/new) e liga a tua conta **pessoal** do GitHub, se ainda não estiver ligada.
3. Escolhe o repositório `byd-pulse` e carrega em **Import**.
4. Abre **Environment Variables**, clica no primeiro campo do nome e carrega em Cmd+V. A Vercel separa as variáveis sozinha. Confirma que aparecem pelo menos estas cinco: `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `BYD_SECRET_KEY`, `BYD_OWNER_EMAIL` e `CRON_SECRET`.
5. Carrega em **Deploy** e espera uns minutos.
6. Carrega em **Continue to Dashboard** e copia o endereço que aparece em **Domains**, como `byd-pulse-xxxx.vercel.app`.

Se mudares o domínio depois, publica de novo (**Redeploy**). Até lá, o endereço novo responde «Endereço não permitido».

Abre esse endereço e entra com o e-mail e a palavra-passe da app BYD. A palavra-passe é comparada com a que já foi enviada, por isso entrar não faz um login novo na BYD. Confirma que o Histórico tem as tuas viagens e cargas.

## 4. Ligar o cron-job.org

1. No Mac, copia o valor do cabeçalho:

   ```bash
   npm run nuvem -- cron
   ```

2. Em [cron-job.org](https://console.cron-job.org/jobs), carrega em **Create cronjob**.
3. Em **URL**, escreve o endereço do painel seguido de `/api/cron`, como `https://byd-pulse-xxxx.vercel.app/api/cron`.
4. Em **Execution schedule**, escolhe de 5 em 5 minutos.
5. No separador **Advanced**, junta um cabeçalho (**Headers**): nome `Authorization` e, no valor, Cmd+V.
6. Carrega em **Test run**. A resposta tem de ser **200**. Depois grava.

Ser chamado de 5 em 5 minutos não acorda o carro de 5 em 5 minutos. O painel consulta-o com o intervalo que tens em Definições (30 minutos de origem) e só passa a 5 minutos durante uma carga ou viagem.

## 5. Confirmar

Passados uns 35 minutos, abre **Administração** no painel. A tua recolha tem de estar **A gravar**, com a hora da última consulta e sem erro. Se tudo estiver bem, o Mac já pode ficar desligado.

## Se a BYD recusar o login

Ler o carro a partir da Vercel funciona, confirmado a 23 de dezembro de 2026. Um **login novo** a partir da Vercel ainda não foi confirmado: o painel começou com a sessão que já estava no Mac, por isso um problema só apareceria quando ela acabasse, até 12 horas depois.

Sinal: em Administração, a tua recolha mostra **Login em pausa**, o erro **1033** ou **Recolha em pausa**.

O que fazer:

1. Não insistas. O painel faz a pausa sozinho, e cada tentativa pode piorar.
2. Espera até à hora indicada e carrega em **Atualizar** uma vez.
3. Se voltar a falhar, [volta a usar o Mac](#voltar-a-usar-o-mac). Não se perde nada.

## O que muda em relação ao Mac

- **Notificações da BYD (MQTT).** O painel liga-se só enquanto lê o carro, uns segundos, em vez de estar sempre à escuta. O que a BYD enviar entre leituras não fica registado.
- **Página aberta.** Não recebe novidades sozinha. Atualiza quando voltas ao separador ou carregas em **Atualizar**.
- **Atualizações do código.** Cada push para a `main` é publicado sozinho.

## Limites do plano grátis

Confirmados em dezembro de 2026:

- **Vercel Hobby** é só para uso pessoal. Se o repositório for privado, só publica commits feitos com a tua conta do GitHub ligada à Vercel. Se uma publicação aparecer como **Blocked**, confirma isso em [Authentication](https://vercel.com/account/settings/authentication).
- **Supabase Free** tem 500 MB. O que está ocupado aparece em [Administração](supabase.md#espaço-usado). Um projeto sem uso durante uma semana é parado, mas o cron usa-o todos os dias. Não tem cópias de segurança: vê o ponto seguinte.
- **cron-job.org** desliga a tarefa depois de mais de 25 falhas seguidas. Se a recolha parar, vê primeiro aí.

## Cópias de segurança

De vez em quando, no Mac:

```bash
npm run nuvem -- copia
```

Guarda em `data/backups/nuvem-<data>/` os dados do painel que estão na Supabase. O histórico fica legível, a palavra-passe continua cifrada.

Guarda também `~/.byd-pulse/secret.key` num sítio seguro. **Sem essa chave, ninguém consegue abrir os dados da Supabase**, nem tu.

## Voltar a usar o Mac

1. Desliga a tarefa no cron-job.org.
2. No Mac, corre `npm run nuvem -- voltar`. Traz tudo o que foi gravado entretanto e guarda uma cópia do que lá estava.
3. Arranca o painel com `npm run dev`.

Os dados continuam na Supabase. Para voltar a enviar, apaga primeiro os do painel: corre `truncate pulse_docs, pulse_lines, pulse_locks, pulse_attempts;` no SQL Editor. Isto apaga o histórico da Supabase, por isso confirma antes que o Mac o tem todo.

## Segurança

- Os dados são cifrados antes de saírem do Mac ou da Vercel. A Supabase só vê códigos, horas e tamanhos. A chave está na Vercel e no teu Mac.
- As tabelas só aceitam a chave secreta. A chave pública da Supabase não lê nem escreve nada.
- Só a conta de `BYD_OWNER_EMAIL` pode ser dona do painel. Outras contas são recusadas, a não ser que as autorizes em Administração → Pessoas.
- A página de login fica acessível a qualquer pessoa que saiba o endereço. As tentativas são limitadas. Para uma barreira extra, junta na Vercel a variável `DASHBOARD_PASSWORD` e publica de novo.
