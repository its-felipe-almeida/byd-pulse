# BYD Pulse

Painel web, em português, para acompanhar um carro BYD. Lê a mesma nuvem que a app oficial da BYD e mostra a bateria, a autonomia, o carregamento, a localização, o estado do carro e um histórico de cargas e viagens que a própria BYD não guarda.

É um projeto pessoal e não oficial, sem ligação à BYD. Corre no teu computador, ou na Vercel. Pode ser usado por várias pessoas, cada uma com a sua conta BYD e a ver só o seu carro.

## O que faz

| Página | Endereço | Para que serve |
|---|---|---|
| **Agora** | `/home` | Estado do carro neste momento: bateria, autonomia, localização, portas, pneus, climatização, alertas |
| **Histórico** | `/history` | Cargas, viagens, consumo, custos e mapa dos trajetos |
| **Eventos** | `/events` | Registo de tudo o que o servidor recebeu do carro e da BYD, com filtros |
| **Definições** | `/settings` | Sessão, pessoas (só o dono), estado do servidor, atualizações, bateria e custos |
| **Entrar** | `/login` | Login com a conta da app BYD |

O painel só lê dados. Não tranca, não climatiza nem envia qualquer outro comando ao carro.

## Começar

Precisas de Node.js 20.9 ou mais recente e de uma conta na app da BYD com o carro associado.

```bash
npm install
npm run dev
```

Abre <http://localhost:3000> e entra com o e-mail e a palavra-passe da app BYD. **A primeira conta a entrar fica dona do painel**, por isso entra antes de o abrires a outras pessoas. Não é preciso criar nenhum ficheiro de configuração.

Para juntar alguém, autoriza o e-mail da conta BYD dessa pessoa em Definições → Pessoas. Vê [Várias pessoas](docs/utilizacao.md#várias-pessoas).

Para uso diário e para abrir o painel no telemóvel com a ligação cifrada:

```bash
npm run secure
```

Na primeira vez é preciso [preparar o telemóvel](docs/https.md#preparar-o-telemóvel-uma-só-vez).

O histórico só é gravado enquanto o servidor estiver a correr. Vê [Operação](docs/operacao.md) para o manter sempre ligado, ou [Publicar na Vercel](docs/vercel.md) para não precisares do computador.

A página de login está fixa para contas de Portugal (servidor da Europa, login por e-mail). Para outra região, vê [Configuração](docs/configuracao.md#usar-uma-conta-de-outro-país).

## Documentação

| Documento | Conteúdo |
|---|---|
| [Utilização](docs/utilizacao.md) | O que cada página mostra e o que significam os valores |
| [Configuração](docs/configuracao.md) | Todas as definições, variáveis de ambiente e modo de demonstração |
| [Operação](docs/operacao.md) | Produção, ficheiros de dados, cópias de segurança, privacidade e resolução de problemas |
| [Publicar na Vercel](docs/vercel.md) | Painel na internet, grátis e sem o computador ligado, com Supabase e cron-job.org |
| [HTTPS e telemóvel](docs/https.md) | Ligação cifrada na rede local e certificado do telemóvel |
| [Arquitetura](docs/arquitetura.md) | Como o código está organizado e como os dados circulam |
| [Histórico](docs/historico.md) | Como são detetadas as cargas e viagens e feitos os cálculos |
| [Nuvem da BYD](docs/nuvem-byd.md) | Protocolo, endpoints, sessão, limites de login e MQTT |
| [API interna](docs/api.md) | Rotas HTTP do painel |

## Três coisas a saber

- **Cada leitura completa acorda o carro.** Acontece ao abrir a página Agora (no máximo uma vez a cada 10 minutos por separador), ao carregar em Atualizar e na recolha em segundo plano. Leituras muito frequentes gastam bateria.
- **A BYD pode recusar logins** com o erro 1033, «Rede ocupada». O painel guarda a sessão e faz pausas para não insistir. Vê [Limite de logins](docs/nuvem-byd.md#limite-de-logins-e-erro-1033).
- **Os dados são pessoais.** A pasta `data/` contém as contas, as sessões e as posições GPS dos carros de todas as pessoas. As palavras-passe estão cifradas, o histórico não. Os ficheiros pessoais estão fora do git e assim devem ficar.

## Tecnologia

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 e MQTT. No computador não há base de dados: tudo é guardado em ficheiros na pasta `data/`. Na Vercel, esses ficheiros são guardados, cifrados, na Supabase.

## Créditos e licenças

- O protocolo da BYD foi documentado por [pneuma6/BYD-re](https://github.com/pneuma6/BYD-re) e [jkaberg/pyBYD](https://github.com/jkaberg/pyBYD). As tabelas da cifra e a lógica portada vêm do pyBYD, com licença MIT ([data/PYBYD_LICENSE](data/PYBYD_LICENSE)).
- As fotografias de fundo são do Unsplash. Autores em [CREDITS.md](src/assets/backgrounds/CREDITS.md).
- Os mapas são do [OpenStreetMap](https://www.openstreetmap.org/copyright).
