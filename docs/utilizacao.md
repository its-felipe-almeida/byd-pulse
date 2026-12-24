# Utilização

O que cada página mostra e como ler os valores. Para mudar comportamentos, vê [Configuração](configuracao.md).

## Entrar e sair

Entra em `/login` com o e-mail e a palavra-passe da app BYD. A região, o país, o idioma e o fuso horário aparecem preenchidos para Portugal e bloqueados, tal como o login por telemóvel.

Um aviso nesta página diz que o BYD Pulse ainda não está aberto a utilizadores e que só entram as contas autorizadas. É só texto: quem entra decide-se em [Várias pessoas](#várias-pessoas). Quando abrires o painel, retira-o de [`login-form.tsx`](../src/components/login-form.tsx).

A sessão no browser dura 30 dias. Todas as páginas exigem sessão iniciada.

O rodapé de todas as páginas, incluindo a de login, diz que o BYD Pulse não é uma aplicação oficial da BYD e quem o desenvolveu.

**Sair**, no menu, termina a sessão só neste browser. A recolha em segundo plano continua.

Se mudares a palavra-passe na app da BYD, sai e entra de novo com a nova. O painel confirma-a com a BYD, guarda-a para a recolha automática e termina as tuas sessões abertas com a antiga noutros browsers. As das outras pessoas continuam.

## Idioma

O painel existe em inglês e em português. Abre em inglês até escolheres outra língua, qualquer que seja a do browser. Esta documentação usa os nomes em português.

Podes mudá-la em três sítios: no topo da página de login, no globo do menu, que está em todas as páginas, e no cartão **Idioma** das Definições. A página muda logo, sem recarregar e sem contactar o carro, e as datas, os números e os preços passam para o formato da língua.

A escolha fica guardada neste browser durante 400 dias e mantém-se depois de saíres. Cada pessoa e cada aparelho tem a sua. Apagar os cookies do site volta ao inglês.

Os eventos e erros já guardados também aparecem na língua escolhida. Ficam como a BYD os envia as mensagens da app, as revisões registadas e os textos dos erros dela, que vêm no idioma da conta, e os nomes dos campos em «Todos os dados».

## Várias pessoas

A primeira conta a entrar fica **dona** do painel. Quem o administra é a conta de `BYD_OWNER_EMAIL` ou, num computador sem essa variável, o dono. Para juntar alguém, o administrador:

1. Em Administração → **Pessoas**, escreve o e-mail da conta BYD dessa pessoa e carrega em **Autorizar**.
2. Diz-lhe para entrar: a pessoa abre o endereço do painel e entra com esse e-mail e a palavra-passe dela da app BYD.

Quem não estiver na lista não entra, mesmo com uma conta BYD válida. Cada pessoa vê só o seu carro, histórico, eventos e definições.

O administrador pode ainda cancelar uma autorização ou **remover** uma pessoa (apaga o histórico, as definições e a palavra-passe dela, sem recuperação). **Tornar dono** outra pessoa só aparece sem `BYD_OWNER_EMAIL`; com ela, o administrador só muda nessa variável.

Diz a quem convidares que a palavra-passe da BYD fica guardada, cifrada, nos dados do painel, e que quem o gere consegue tecnicamente abri-los. Vê [Segurança](operacao.md#segurança-e-privacidade).

Se mudares o e-mail da tua conta BYD: autoriza o novo, entra com ele e torna-o dono. Na Vercel, em vez de o tornares dono, muda `BYD_OWNER_EMAIL` e publica de novo. É tratado como outra pessoa, por isso o histórico antigo fica na conta antiga.

## Agora (`/home`)

A página mostra logo a última leitura que o servidor tem (ou a última gravada no histórico). Só pede uma leitura completa ao carro:

- depois de cada login;
- quando abres a app num separador novo diretamente em Agora;
- quando recarregas Agora e a última verificação tem 10 minutos ou mais;
- quando carregas em **Atualizar**.

Com o [Modo Viagem](#modo-viagem) ligado, só o botão **Atualizar** lê o carro.

Passar de uma página para outra dentro da app nunca contacta o carro, por mais tempo que tenha passado. A leitura pode demorar até 30 segundos, porque o carro tem de acordar e responder. Quando a última verificação passa dos 10 minutos, o botão **Atualizar** ganha um ponto e um contorno amarelos a pedir que o carregues; o aviso desaparece depois de atualizar. A página nunca consulta o carro periodicamente.

Se a BYD tiver recusado o último login, a página não contacta o carro e o botão **Atualizar** fica desativado até ao fim da pausa. Passa o rato por cima para veres a hora.

As leituras feitas em segundo plano aparecem quando voltas ao separador. No computador, aparecem na hora, com a página aberta.

### Primeiro ecrã

- **Última leitura às HH:MM:SS** é a hora da última leitura, automática ou pedida por ti. Um carro estacionado e a dormir responde muitas vezes com o último relatório que fez; nesse caso aparece **Verificado às HH:MM:SS · dados do carro das HH:MM**: a primeira hora é quando o painel perguntou, a segunda é a dos dados que o carro enviou.
- **Modo Viagem ligado**, a amarelo: não há leituras automáticas. Carrega no aviso para abrires as Definições. Aparece no lugar da próxima leitura.
- **Próxima leitura ≈ HH:MM** é a hora aproximada da próxima leitura automática. Na Vercel, é a primeira chamada do cron em que o carro já está na altura de ser lido. No computador, é a hora do temporizador da recolha. Quando não há hora para mostrar, diz porquê:
  - **Leitura automática em curso**: o carro está a ser lido agora. Com a página à vista, ela vê sozinha se a leitura já acabou, no máximo cinco vezes e só na cópia do servidor, sem contactar o carro;
  - **Ver a leitura das HH:MM**: a hora já passou com a página aberta. Carrega para veres a leitura guardada, sem contactar o carro;
  - **Leitura automática em pausa**: a BYD recusou o último login. Carrega em **Atualizar**;
  - **Leitura automática parada**: só na Vercel, o cron-job.org não está a chamar o painel. Se fores o administrador, carrega para abrires a Administração;
  - **Leitura automática desligada**: a recolha ou a consulta periódica está desligada nas Definições.
- **Olho** (no topo): desfoca só o que identifica o carro ou a ti, para partilhar o ecrã ou tirar capturas: matrícula, VIN, data de compra, localização (mapa, coordenadas, ligação ao Google Maps) e, em "Todos os dados", nos eventos e na exportação JSON, os campos sensíveis pelo nome. Tudo o resto fica visível. A escolha fica guardada neste browser.
- **Avisos** junto à hora: carro destrancado, portas ou vidros abertos, alertas de pneus ou de sistemas.
- **Frase principal**: em viagem, a carregar (com a hora estimada de fim) ou estacionado.
- **Hora dos 80% e dos 100%** (só durante a carga): a hora estimada a que a bateria lá chega, com o dia quando já passa da meia-noite. Se o carro tiver um limite de carga abaixo de 100%, mostra a hora desse limite. Durante a carga há uma leitura a cada 5 minutos. Na Vercel, a página mostra a mais recente quando voltas ao separador. Com a última leitura a mais de 20 minutos avisa que a estimativa é antiga, e sem potência ou sem dados suficientes não mostra hora nenhuma. Em casa costuma acertar bem; em carga rápida, a hora dos 100% é a menos certa. Vê [como é calculada](historico.md#estimativa-da-carga).
- **Estimar carga** (só sem carga em curso): o botão mostra **Se carregasses agora**, e **Esconder estimativa** volta a escondê-lo. Está sempre escondido quando abres ou recarregas a página. Diz quanto tempo a bateria demoraria a chegar aos 80% e aos 100% e, por baixo, a que horas, se ligasses o carro neste momento. Serve para decidires se vale a pena carregar: não liga nem agenda nenhuma carga. Usa a potência da **última carga**. Para experimentar outra, escreve o valor em kW (com vírgula ou ponto) ou usa **−** e **+**, que passam pelas potências mais comuns (2,3, 3,7, 7,4, 11, 22, 50 kW…). O resultado passa a dizer **simulação**, e **Voltar à última carga** repõe o valor. O valor mantém-se quando escondes a estimativa, mas perde-se ao recarregar a página, e mudá-lo nunca contacta o carro. Sem uma última carga conhecida, a página pede a potência. Vê [como é calculada](historico.md#sem-carga-em-curso).
- **Curva da bateria**: últimos cinco dias, ou o que houver se for menos. O raio indica que houve carga nesse intervalo, o trajeto indica que houve viagem. Passa o rato ou o dedo pela curva para ver o dia, a hora e a percentagem de cada leitura, e a viagem ou a carga que estava a decorrer. No telemóvel os detalhes ficam abertos até tocares fora da curva.
- **Autonomia**: os quilómetros que restam, em grande no cartão principal, com a percentagem e a barra da bateria por baixo. A barra fica amarela com 20% ou menos, se o carro não estiver a carregar. Se o carro não enviar a autonomia, o cartão mostra a bateria.
- **Outros cartões**: última viagem, consumo dos últimos 50 km e quilómetros.

### Detalhes

| Cartão | Conteúdo |
|---|---|
| Localização | Última posição GPS no mapa, com ligação ao Google Maps |
| Consumo | Média geral e dos últimos 50 km, calculadas pela BYD |
| Para onde foi a energia | Tração, climatização, eletrónica e outros, nos últimos 50 km |
| Portas e fechos | Portas, fechos, porta-bagagens, capô, vidros e modo sentinela |
| Pneus | Pressão por roda e alertas |
| Climatização | Temperatura interior e definida, A/C, bancos e volante |
| Sistemas e alertas | Propulsão, ABS, ESP, direção, airbags, revisão, arrefecimento, travão de estacionamento |
| Carregamento | Cabo, tempo até à carga completa segundo a BYD e carga agendada |
| Eventos recentes | Mensagens **por ler** da app BYD. As que já abriste no telemóvel não aparecem |
| Manutenção | Revisões registadas na BYD |
| Ficha do veículo | Modelo, matrícula, VIN, data de compra |
| Todos os dados | Todos os campos em bruto devolvidos pela BYD, com pesquisa. Só para o [administrador](#administração-admin) |

Se uma parte da leitura falhar, só o cartão correspondente mostra o erro.

### Botões do topo

Pesquisar em todos os dados (só o administrador), abrir o painel de eventos ao vivo e atualizar. Com mais de um carro na conta aparece também um seletor.

O ponto no sino mostra a ligação entre a página e o servidor: verde está ligada (na Vercel, «Atualizado ao abrir»), amarelo está a ligar, vermelho está sem ligação.

## Histórico (`/history`)

A BYD não guarda cargas nem viagens. O painel constrói esse histórico a partir das leituras que faz, por isso só existe a partir da primeira leitura.

- **Faixa de estado**: se a recolha está a gravar, o estado das notificações da BYD e a última consulta.
- **Período** (no topo): **Tudo**, **Mês** ou **Semana** (segunda a domingo), com setas para o período anterior e o seguinte e uma lista dos períodos que têm viagens ou cargas. Aplica-se a toda a página: totais, gráficos, tabelas e mapa. Cada mudança pede ao servidor só esse período; nunca contacta a BYD.
- **Totais**: distância, energia gasta, consumo médio, energia carregada, custo das viagens e custo por 100 km.
- **Por dia** (em km ou kWh): últimos 30 dias em **Tudo**, ou todos os dias do mês ou da semana escolhidos. Ao lado, o resumo **por mês** (Tudo), **por semana** (Mês) ou **por dia** (Semana).
- **Nível da bateria**: últimos 14 dias em **Tudo**, ou o período escolhido.
- **Cargas**: horário, percentagem, energia, km adicionados, potência, AC ou DC, custo e local. Os **km adicionados** são a autonomia que o carro ganhou nessa carga; com ≈, são uma estimativa pela percentagem.
- **Mapa das viagens**: partida, pontos GPS pelo caminho e chegada da viagem escolhida. Uma partida ou chegada com ≈ veio de uma leitura vizinha com o mesmo conta-quilómetros (o carro não andou entre as duas). Entre dois pontos o traço é uma linha reta, não a estrada percorrida. Os detalhes de cada viagem mostram a Origem e o Destino.
- **Preço por viagem e por carga**: na coluna Custo, toca no valor para pôr o preço do kWh dessa viagem ou carga (aceita vírgula; 0 para carregamento grátis). Por baixo do custo vês "desta viagem", "desta carga" ou "padrão". **Usar o padrão** apaga o preço próprio e volta ao de Definições. O preço de uma carga não altera as viagens nem os totais, que somam só o custo das viagens.
- **Velocidade média**: "sem leituras em andamento" quando a viagem aconteceu toda entre duas consultas, porque a hora real de partida não é conhecida.
- **Viagens**: as do período escolhido, 25 por página. Cada linha abre as leituras dessa viagem com a resposta em bruto da BYD.

O sinal **≈** marca valores aproximados: horas estimadas porque não houve leitura no momento exato, ou consumo de viagens curtas. As regras estão em [Histórico](historico.md).

Quando a BYD não responde, a página continua a abrir com os dados guardados e avisa que está sem ligação.

## Eventos (`/events`)

Lista tudo o que o servidor recebeu ou fez, com pesquisa, período, origem, tipo e filtros de alterações e erros. **Exportar JSON** descarrega os eventos filtrados. O ficheiro pode conter o VIN e a localização: tem cuidado ao partilhá-lo.

Cada evento tem uma etiqueta de origem, que também serve de filtro:

| Etiqueta | Significado | Contacta o carro? |
|---|---|---|
| **Pedido ao carro** | O painel pediu dados à nuvem da BYD: *Consulta automática* (recolha em segundo plano) ou *Leitura pedida* (abrir Agora, login ou Atualizar). Uma resposta da cache do servidor nunca aparece aqui | Sim. Pode acordar o carro e gastar um pouco da bateria de 12 V |
| **Da BYD** | Enviado pela nuvem da BYD por MQTT, normalmente em resposta a um pedido acima | Não é um pedido novo |
| **Do painel** | Ligações, erros, definições e gravações no histórico | Não |

Uma só leitura gera vários eventos (o pedido, as respostas da BYD e a gravação no histórico); só o pedido conta como contacto com o carro.
A BYD envia algumas horas em dois campos, horas e minutos (tempo até à carga completa, início da carga agendada). Os eventos mostram-nas num só valor, por exemplo **8 h 47 min → 8 h 51 min**, mesmo quando só uma das partes mudou. Um **?** indica que a outra parte não ficou registada.


**Limitação importante:** a BYD não avisa espontaneamente quando uma porta ou um fecho muda. Uma alteração que aconteça e se desfaça entre duas leituras pode nunca aparecer.

## Definições (`/settings`)

As alterações aplicam-se logo, sem reiniciar o servidor. **Personalizado** indica um valor guardado pelo painel; **Repor padrão** volta ao valor do `.env.local` ou ao valor de origem.

### Modo Viagem

Serve para poupar a bateria de 12 V quando o carro vai ficar parado muito tempo. Com ele ligado, o painel nunca contacta o carro sozinho: nem em segundo plano, nem ao entrar, abrir ou recarregar a página Agora, nem durante uma carga ou viagem. **Só o botão Atualizar da página Agora lê o carro**, e cada toque acorda-o.

- Vale só para a pessoa que o liga e para o carro dela. As outras definições ficam como estão.
- A página Agora mostra um aviso amarelo enquanto estiver ligado, e abre com a última leitura guardada.
- **O que se perde:** as viagens e as cargas desse tempo ficam sem detalhe ou não aparecem no Histórico, e os seus quilómetros e custos não entram nos totais. Não são recuperadas depois.
- Ao desligá-lo, as leituras automáticas recomeçam sozinhas: na Vercel, na chamada seguinte do cron, dentro de 5 minutos; no computador, em poucos segundos.

As regras do Histórico para este intervalo estão em [Histórico](historico.md#modo-viagem).

### Idioma

A língua das páginas neste browser, a mesma do [globo do menu](#idioma). Não muda o idioma da conta BYD.

### Privacidade

Aparece só se o painel tiver o [Firebase Analytics](analytics.md) configurado. **Estatísticas de utilização** liga ou desliga, neste browser, a contagem das páginas e dos botões usados. É a mesma escolha que o painel pede depois do login, e aplica-se logo.

## Administração (`/admin`)

Só para o administrador, que tem um ícone próprio no menu, a seguir a Definições. As outras pessoas não veem o ícone e, se abrirem o endereço, vão para Agora.

- **Resumo**: pessoas registadas, e-mails autorizados que ainda não entraram, pessoas com a recolha a gravar e lugares livres.
- **Pessoas**: quem tem acesso, desde quando, quantos carros tem, a última consulta e o espaço que o histórico ocupa. **Modo Viagem** quer dizer que a pessoa desligou as leituras automáticas, não que haja um problema. É aqui que [autorizas ou removes alguém](#várias-pessoas) e que apagas os ficheiros da versão anterior.
- **Sistema**: onde corre o painel, recolhas com problemas e tamanho total das leituras e eventos. Na Vercel mostra também se o cron está a chamar, a hora da última chamada e o [espaço usado na Supabase](supabase.md#espaço-usado). Se a recolha do teu carro falhar, aparece aqui o último erro.
- **Integrações**: os serviços externos ligados ao painel. Por agora, só o [Firebase Analytics](analytics.md#estado-em-administração). A verificação é feita ao abrir a página e em **Verificar de novo**.

O cartão **Sistema** tem ainda duas ações, só sobre a conta do administrador:

- **Testar o meu login na BYD** confirma que a BYD responde a esta conta. Se houver uma sessão BYD válida, usa-a em vez de fazer um login novo.
- **Reiniciar a minha recolha** recomeça a recolha em segundo plano e a ligação MQTT. Na Vercel, o carro é lido na próxima chamada do cron, dentro de 5 minutos.

A página não mostra nomes, posições nem leituras dos carros dos outros.

## No telemóvel

A página adapta-se a qualquer ecrã e pode ser adicionada ao ecrã principal, onde abre como uma app. Continua a precisar de chegar ao servidor: não funciona offline.

A fotografia de fundo muda a cada abertura.
