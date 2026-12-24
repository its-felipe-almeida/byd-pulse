# BYD Pulse

Painel web, em inglês e português, para acompanhar um carro BYD. Lê a mesma nuvem que a app oficial da BYD e mostra a bateria, a autonomia, o carregamento, a localização, o estado do carro e um histórico de cargas e viagens que a própria BYD não guarda.

É um projeto pessoal e não oficial, sem ligação à BYD. Pode ser usado por várias pessoas, cada uma com a sua conta BYD e a ver só o seu carro.

Está publicado em <https://bydpulse.vercel.app> e funciona sem nenhum computador ligado. O mesmo código também corre [no computador](#correr-no-computador).

## Como funciona

```mermaid
flowchart LR
  cron["cron-job.org"]
  browser["Browser"]
  vercel["BYD Pulse<br/>na Vercel"]
  supabase[("Supabase")]
  byd["Nuvem da BYD"]
  carro["Carro"]

  cron -->|"de 5 em 5 minutos"| vercel
  browser -->|"páginas, Atualizar"| vercel
  vercel <-->|"dados cifrados"| supabase
  vercel <-->|"HTTPS e MQTT"| byd
  byd <--> carro
```

- **O cron-job.org** chama o painel de 5 em 5 minutos. O painel só lê o carro quando está na altura: a cada 30 minutos, ou a cada 5 durante uma carga ou viagem.
- **A Vercel** mostra as páginas e fala com a BYD.
- **A Supabase** guarda as leituras, os eventos e as definições, tudo cifrado.

O detalhe de cada ligação está em [Como tudo comunica](docs/comunicacoes.md), e o que é gravado em [Supabase: tabelas e dados](docs/supabase.md).

## O que faz

| Página | Endereço | Para que serve |
|---|---|---|
| **Agora** | `/home` | Estado do carro neste momento: bateria, autonomia, localização, portas, pneus, climatização, alertas |
| **Histórico** | `/history` | Cargas, viagens, consumo, custos e mapa dos trajetos |
| **Eventos** | `/events` | Registo de tudo o que o servidor recebeu do carro e da BYD, com filtros |
| **Definições** | `/settings` | Conta, Modo Viagem, atualizações, bateria e custos |
| **Administração** | `/admin` | Pessoas com acesso, estado geral do painel, integrações e espaço usado na Supabase. Só para o administrador |
| **Entrar** | `/login` | Login com a conta da app BYD |

As páginas abrem em inglês. O globo no menu, ou o seletor da página de login, muda-as para português, e a escolha fica guardada no browser. Vê [Idioma](docs/utilizacao.md#idioma).

O painel só lê dados. Não tranca, não climatiza nem envia qualquer outro comando ao carro.

## Correr no computador

Serve para desenvolver, ou para usar o painel sem a Vercel. Se os teus dados já foram enviados para a Supabase, o painel do computador não abre: vê [Voltar a usar o Mac](docs/vercel.md#voltar-a-usar-o-mac).

Precisas de Node.js 20.9 ou mais recente e de uma conta na app da BYD com o carro associado.

```bash
npm install
npm run dev
```

Abre <http://localhost:3000> e entra com o e-mail e a palavra-passe da app BYD. **A primeira conta a entrar fica dona do painel**, por isso entra antes de o abrires a outras pessoas. Não é preciso criar nenhum ficheiro de configuração.

Para juntar alguém, autoriza o e-mail da conta BYD dessa pessoa em Administração → Pessoas. Vê [Várias pessoas](docs/utilizacao.md#várias-pessoas).

Para uso diário e para abrir o painel no telemóvel com a ligação cifrada:

```bash
npm run secure
```

Na primeira vez é preciso [preparar o telemóvel](docs/https.md#preparar-o-telemóvel-uma-só-vez).

No computador, o histórico só é gravado enquanto o servidor estiver a correr. Vê [Operação](docs/operacao.md) para o manter sempre ligado, ou [Publicar na Vercel](docs/vercel.md) para não precisares do computador.

A página de login está fixa para contas de Portugal (servidor da Europa, login por e-mail). Para outra região, vê [Configuração](docs/configuracao.md#usar-uma-conta-de-outro-país).

## Documentação

| Documento | Conteúdo |
|---|---|
| [Como tudo comunica](docs/comunicacoes.md) | Quem fala com quem, quando e com que autenticação: browser, Vercel, cron-job.org, Supabase e BYD |
| [Supabase: tabelas e dados](docs/supabase.md) | As tabelas, o que é gravado, o que não é e durante quanto tempo |
| [Utilização](docs/utilizacao.md) | O que cada página mostra e o que significam os valores |
| [Configuração](docs/configuracao.md) | Todas as definições e variáveis de ambiente |
| [Estatísticas de utilização](docs/analytics.md) | Firebase Analytics: como ligar, consentimento, eventos e o que nunca é enviado |
| [Operação](docs/operacao.md) | Manter o painel a funcionar, ficheiros de dados, cópias de segurança, privacidade e resolução de problemas |
| [Publicar na Vercel](docs/vercel.md) | Passo a passo para publicar, limites dos planos grátis, cópias de segurança e voltar ao Mac |
| [HTTPS e telemóvel](docs/https.md) | Ligação cifrada na rede local e certificado do telemóvel |
| [Arquitetura](docs/arquitetura.md) | Como o código está organizado e como os dados circulam |
| [Histórico](docs/historico.md) | Como são detetadas as cargas e viagens e feitos os cálculos |
| [Nuvem da BYD](docs/nuvem-byd.md) | Protocolo, endpoints, sessão, limites de login e MQTT |
| [API interna](docs/api.md) | Rotas HTTP do painel |

## Três coisas a saber

- **Cada leitura completa acorda o carro.** Acontece ao abrir a página Agora (no máximo uma vez a cada 10 minutos por separador), ao carregar em Atualizar e na recolha em segundo plano. Leituras muito frequentes gastam bateria. O [Modo Viagem](docs/utilizacao.md#modo-viagem) desliga-as todas, exceto o botão.
- **A BYD pode recusar logins** com o erro 1033, «Rede ocupada». O painel guarda a sessão e faz pausas para não insistir. Vê [Limite de logins](docs/nuvem-byd.md#limite-de-logins-e-erro-1033).
- **Os dados são pessoais.** Na Supabase está tudo cifrado. No computador, a pasta `data/` contém as contas, as sessões e as posições GPS dos carros de todas as pessoas: as palavras-passe estão cifradas, o histórico não. Os ficheiros pessoais e o `.env.vercel` estão fora do git e assim devem ficar.

## Tecnologia

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 e MQTT. Publicado, usa Vercel, Supabase (PostgreSQL) e cron-job.org, nos planos grátis, e opcionalmente o Firebase Analytics. No computador não há base de dados: tudo fica em ficheiros na pasta `data/`.

## Créditos e licenças

- O protocolo da BYD foi documentado por [pneuma6/BYD-re](https://github.com/pneuma6/BYD-re) e [jkaberg/pyBYD](https://github.com/jkaberg/pyBYD). As tabelas da cifra e a lógica portada vêm do pyBYD, com licença MIT ([data/PYBYD_LICENSE](data/PYBYD_LICENSE)).
- As fotografias de fundo são do Unsplash. Autores em [CREDITS.md](src/assets/backgrounds/CREDITS.md).
- Os mapas são do [OpenStreetMap](https://www.openstreetmap.org/copyright).
