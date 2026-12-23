# Utilização

O que cada página mostra e como ler os valores. Para mudar comportamentos, vê [Configuração](configuracao.md).

## Entrar e sair

Entra em `/login` com o e-mail e a palavra-passe da app BYD. A região, o país, o idioma e o fuso horário aparecem preenchidos para Portugal e bloqueados, tal como o login por telemóvel.

A sessão no browser dura 30 dias. Todas as páginas exigem sessão iniciada.

Há três formas de sair:

| Ação | Onde | Efeito |
|---|---|---|
| Sair / Terminar sessão | Barra lateral ou Definições | Termina a sessão só neste browser. A recolha em segundo plano continua |
| Terminar em todos os dispositivos | Definições | Invalida as tuas sessões em todos os browsers. As das outras pessoas continuam |
| Esquecer conta neste computador | Definições | Apaga a tua palavra-passe guardada e termina as tuas sessões. A tua recolha para até entrares de novo. O histórico fica |

## Várias pessoas

A primeira conta a entrar fica **dona** do painel. Para juntar alguém:

1. Em Definições → **Pessoas**, escreve o e-mail da conta BYD dessa pessoa e carrega em **Autorizar**.
2. A pessoa abre o endereço do painel e entra com esse e-mail e a palavra-passe dela da app BYD.

Quem não estiver na lista não entra, mesmo com uma conta BYD válida. Cada pessoa vê só o seu carro, histórico, eventos e definições.

O dono pode ainda cancelar uma autorização, **remover** uma pessoa (apaga o histórico, as definições e a palavra-passe dela, sem recuperação) ou **tornar dono** outra pessoa.

Diz a quem convidares que a palavra-passe da BYD fica guardada, cifrada, no computador do painel, e que quem o gere consegue tecnicamente abrir os ficheiros. Vê [Segurança](operacao.md#segurança-e-privacidade).

Se mudares o e-mail da tua conta BYD: autoriza o novo, entra com ele e torna-o dono. É tratado como outra pessoa, por isso o histórico antigo fica na conta antiga.

## Agora (`/home`)

A página mostra logo a última leitura que o servidor tem (ou a última gravada no histórico). Só pede uma leitura completa ao carro:

- depois de cada login;
- quando abres a app num separador novo diretamente em Agora;
- quando recarregas Agora e a última verificação tem 10 minutos ou mais;
- quando carregas em **Atualizar**.

Passar de uma página para outra dentro da app nunca contacta o carro, por mais tempo que tenha passado. A leitura pode demorar até 30 segundos, porque o carro tem de acordar e responder. Quando a última verificação passa dos 10 minutos, o botão **Atualizar** ganha um ponto e um contorno amarelos a pedir que o carregues; o aviso desaparece depois de atualizar. A página não faz consultas periódicas; as leituras da recolha em segundo plano chegam sozinhas.

Se a BYD tiver recusado o último login, a página não contacta o carro e o botão **Atualizar** fica desativado até ao fim da pausa. Passa o rato por cima para veres a hora.

Enquanto a página está aberta, também recebe o que o servidor for lendo em segundo plano.

### Primeiro ecrã

- **Leitura das HH:MM:SS** é a hora da leitura. Um carro estacionado e a dormir responde muitas vezes com o último relatório que fez; nesse caso aparece **Verificado às HH:MM:SS · dados do carro das HH:MM**: a primeira hora é quando o painel perguntou, a segunda é a dos dados que o carro enviou.
- **Olho** (no topo): desfoca só o que identifica o carro ou a ti, para partilhar o ecrã ou tirar capturas: matrícula, VIN, data de compra, localização (mapa, coordenadas, ligação ao Google Maps) e, em "Todos os dados", nos eventos e na exportação JSON, os campos sensíveis pelo nome. Tudo o resto fica visível. A escolha fica guardada neste browser.
- **Avisos** junto à hora: carro destrancado, portas ou vidros abertos, alertas de pneus ou de sistemas.
- **Frase principal**: em viagem, a carregar (com a hora estimada de fim) ou estacionado.
- **Hora dos 80% e dos 100%** (só durante a carga): a hora estimada a que a bateria lá chega, com o dia quando já passa da meia-noite. Se o carro tiver um limite de carga abaixo de 100%, mostra a hora desse limite. Atualiza-se com as leituras da recolha, a cada 5 minutos, sem pedidos novos ao carro. Com a última leitura a mais de 20 minutos avisa que a estimativa é antiga, e sem potência ou sem dados suficientes não mostra hora nenhuma. Em casa costuma acertar bem; em carga rápida, a hora dos 100% é a menos certa. Vê [como é calculada](historico.md#estimativa-da-carga).
- **Curva da bateria**: últimos cinco dias, ou o que houver se for menos. O raio indica que houve carga nesse intervalo, o trajeto indica que houve viagem.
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
| Todos os dados | Todos os campos em bruto devolvidos pela BYD, com pesquisa |

Se uma parte da leitura falhar, só o cartão correspondente mostra o erro.

### Botões do topo

Pesquisar em todos os dados, abrir o painel de eventos ao vivo e atualizar. Com mais de um carro na conta aparece também um seletor.

O ponto no sino mostra a ligação entre a página e o servidor: verde está ligada, amarelo está a ligar, vermelho está sem ligação.

## Histórico (`/history`)

A BYD não guarda cargas nem viagens. O painel constrói esse histórico a partir das leituras que faz, por isso só existe a partir do momento em que o servidor começou a correr.

- **Faixa de estado**: se a recolha está a gravar, o estado das notificações da BYD e a última consulta.
- **Período** (no topo): **Tudo**, **Mês** ou **Semana** (segunda a domingo), com setas para o período anterior e o seguinte e uma lista dos períodos que têm viagens ou cargas. Aplica-se a toda a página: totais, gráficos, tabelas e mapa. Cada mudança pede ao servidor só esse período; nunca contacta a BYD.
- **Totais**: distância, energia gasta, consumo médio, energia carregada, custo das viagens e custo por 100 km.
- **Por dia** (em km ou kWh): últimos 30 dias em **Tudo**, ou todos os dias do mês ou da semana escolhidos. Ao lado, o resumo **por mês** (Tudo), **por semana** (Mês) ou **por dia** (Semana).
- **Nível da bateria**: últimos 14 dias em **Tudo**, ou o período escolhido.
- **Cargas**: horário, percentagem, energia, potência, AC ou DC, custo e local.
- **Mapa das viagens**: partida, pontos GPS pelo caminho e chegada da viagem escolhida. Uma partida ou chegada com ≈ veio de uma leitura vizinha com o mesmo conta-quilómetros (o carro não andou entre as duas). Entre dois pontos o traço é uma linha reta, não a estrada percorrida. Os detalhes de cada viagem mostram a Origem e o Destino.
- **Preço por viagem**: na coluna Custo de cada viagem, toca no valor para pôr o preço do kWh dessa viagem (aceita vírgula; 0 para carregamento grátis). Por baixo do custo vês "desta viagem" ou "padrão". **Usar o padrão** apaga o preço próprio e volta ao de Definições.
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
| **Demo** | Evento simulado | Não |

Uma só leitura gera vários eventos (o pedido, as respostas da BYD e a gravação no histórico); só o pedido conta como contacto com o carro.

**Limitação importante:** a BYD não avisa espontaneamente quando uma porta ou um fecho muda. Uma alteração que aconteça e se desfaça entre duas leituras pode nunca aparecer.

## Definições (`/settings`)

As alterações aplicam-se logo, sem reiniciar o servidor. **Personalizado** indica um valor guardado pelo painel; **Repor padrão** volta ao valor do `.env.local` ou ao valor de origem.

O cartão **Estado do servidor** mostra o que está a correr e tem três ações:

- **Testar login na BYD** confirma que a BYD responde a esta conta. Se houver uma sessão BYD válida, usa-a em vez de fazer um login novo.
- **Limpar cache** esquece a última leitura e a lista de carros em memória.
- **Reiniciar recolha** recomeça a recolha em segundo plano e a ligação MQTT.

## No telemóvel

A página adapta-se a qualquer ecrã e pode ser adicionada ao ecrã principal, onde abre como uma app. Continua a precisar de chegar ao servidor: não funciona offline.

A fotografia de fundo muda a cada abertura.
