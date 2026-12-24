# Histórico: recolha e cálculos

A BYD só informa o estado atual do carro. O painel guarda leituras ao longo do tempo e deduz delas as cargas e as viagens. As viagens e as cargas não são gravadas: o relatório é refeito a partir das leituras a cada pedido, por isso corrigir uma regra corrige também o passado.

## De onde vêm as leituras

| Origem (`src`) | Quando |
|---|---|
| `poll` | Consulta em segundo plano: 30 minutos, ou 5 durante carga ou viagem. Nenhuma com o [Modo Viagem](#modo-viagem) ligado |
| `mqtt` | Notificação da BYD. Na Vercel, só as que chegam durante uma leitura |
| `manual` | Leitura completa, pedida pela página Agora (ao abrir, depois do login ou em Atualizar) |

## Formato

Uma linha JSON por leitura. No computador fica em `data/users/<id>/history/<VIN>.jsonl`. Na Vercel, cada linha é cifrada e guardada na tabela [`pulse_lines`](supabase.md#pulse_lines). Exemplo com valores fictícios:

```json
{"t":1767225600000,"src":"poll","soc":72,"rangeKm":298,"odoKm":18342,"speed":0,"charging":false,"chargePowerKw":null,"lat":null,"lon":null,"gpsT":null,"raw":{"realtime":{}},"insideTemp":21}
```

| Campo | Significado |
|---|---|
| `t` | Hora da leitura segundo o carro, em milissegundos |
| `soc` | Bateria, em % |
| `rangeKm`, `odoKm`, `speed` | Autonomia, conta-quilómetros e velocidade |
| `charging` | `true`, `false` ou `null` se desconhecido |
| `chargePowerKw` | Potência, só durante a carga |
| `lat`, `lon`, `gpsT` | Posição e hora do GPS, quando foi pedida |
| `insideTemp` | Temperatura interior |
| `raw` | Resposta original da BYD |

Uma leitura não é gravada se:

- não tiver bateria nem quilómetros;
- não for mais recente do que a última;
- tiver a mesma bateria, quilómetros, estado de carga e velocidade, sem GPS, e a última tiver menos de uma hora.

## Preparação

Por vezes a BYD responde com a bateria, a autonomia e o conta-quilómetros todos a 0. Essa resposta não é gravada, e as que versões anteriores gravaram ficam no ficheiro mas não entram em nenhum cálculo nem gráfico. Uma bateria realmente a 0% traz sempre o conta-quilómetros, por isso é mantida.

Antes dos cálculos, leituras com menos de 30 segundos de diferença são juntas e o conta-quilómetros é impedido de andar para trás.

## Cargas

Uma carga junta leituras seguidas em que o carro diz estar a carregar, ou em que a bateria subiu sem o carro se mexer. Tem de ganhar pelo menos 1 %.

| Valor | Cálculo |
|---|---|
| Energia | % ganha × capacidade da bateria |
| Potência | Máxima lida. Se não houver, a média: energia ÷ duração |
| Tipo | DC acima de 22 kW, AC até esse valor |
| Km adicionados | Autonomia indicada pelo carro no fim da carga menos a do início. Se faltar uma delas, ou se a diferença não for positiva, é uma estimativa marcada com ≈: % ganha × quilómetros por 1 % que o carro indicava nessa carga |
| Custo | Energia × preço da carga: o que lhe deste no Histórico ou, sem ele, o de Definições. `0` é um preço (carregamento grátis) |

A energia é a que **entrou na bateria**. O contador de casa ou do posto indica mais, porque há perdas no carregamento.

O preço de uma carga fica guardado pela hora em que ela começou. Mantém-se se o início for recalculado ou se duas cargas passarem a ser uma só.

## Estimativa da carga

Durante uma carga, a página Agora mostra a hora estimada dos 80% e dos 100%. O cálculo está em [`estimate.ts`](../src/lib/charging/estimate.ts), é feito no browser com as leituras já recebidas e não fica gravado.

1. **Velocidade pela potência**: potência que entra na bateria (`gl`, em watts, ou `chargePower`) ÷ capacidade. As perdas do carregador já estão descontadas.
2. **Velocidade medida**: quanto a percentagem subiu na última hora e meia desta carga. Conta a partir de 2% ganhos em pelo menos 10 minutos, e ignora o que está antes de uma viagem, de uma pausa, do Modo Viagem ou da última leitura que viu o carro sem carregar.
3. **Junção**: a medida pesa mais à medida que a carga avança, até 80%. Se as duas discordarem muito, usa a mais lenta e avisa que a hora pode mudar. Se só houver uma, usa essa. Sem nenhuma, usa o tempo restante da BYD.
4. **Travão**: se o ritmo calculado diferir mais de 30% do que está implícito no tempo restante da BYD, usa o da BYD.
5. **Abrandamento no fim**: a partir da velocidade atual, cada troço é limitado ao que a bateria aceita nesse nível. A curva segue a forma da [estimativa publicada para o ATTO 2 de 45,1 kWh](https://evkx.net/models/byd/atto_2/atto_2_45.12_kwh/chargingcurve/). Em casa quase não se nota; em carga rápida atrasa bastante os últimos 20%.

As horas são arredondadas a 5 minutos. Na única carga real registada até agora (23 de dezembro de 2026, 1,9 kW, dos 57% aos 61%), a estimativa para os 100% ficou a 4 minutos da previsão da BYD. A carga foi interrompida, por isso a hora final ainda não foi confirmada, e a carga rápida só foi testada com dados simulados.

### Sem carga em curso

Com o carro sem carregar, a página Agora mostra quanto tempo demoraria a chegar aos 80% e aos 100% se fosse ligado nesse momento. É só uma estimativa: não liga, não agenda e não guarda nada. É calculada no browser, com a última percentagem lida, e mudar a potência não faz nenhum pedido ao servidor nem ao carro.

- **Duração**: energia que falta ÷ potência, com o mesmo abrandamento no fim (ponto 5). Aqui a curva nunca é ultrapassada: indicar mais potência do que a bateria aceita não encurta o tempo. A duração é arredondada a 5 minutos, e a hora é a de agora mais essa duração.
- **Limite de carga**: se o carro tiver um limite abaixo de 100%, mostra esse limite em vez dos 100%.
- **Potência da última carga**: a média das potências que o carro indicou durante a carga mais recente de todo o histórico, seja qual for o período escolhido. Pode ser menor do que a da tabela de cargas, que é a máxima. Se o carro não a indicou, é a energia ÷ duração entre a primeira e a última leitura a carregar, com pelo menos 5% ganhos. Se nem isso for possível, por exemplo numa carga que nenhuma leitura viu, a página pede um valor em vez de usar uma carga mais antiga.
- **O que não conta como última carga**: uma subida até 2% que nenhuma leitura viu a carregar, e o que o [Modo Viagem](#modo-viagem) escondeu.
- **Valores aceites**: de 0,5 a 200 kW. Fora disso não há resultado.

A potência é a que **chega à bateria**. O contador de casa ou o posto indicam um pouco mais: uma tomada que gasta 2,3 kW pode dar cerca de 1,9 kW à bateria.

## Viagens

Uma viagem começa quando os quilómetros aumentam. Acaba na última leitura em que aumentaram, assim que uma leitura mostra o carro parado ou passam mais de 15 minutos sem avançar. Abaixo de 0,5 km é ignorada.

| Valor | Cálculo |
|---|---|
| Distância | Diferença do conta-quilómetros |
| Energia | Soma das descidas da bateria × capacidade. A regeneração que faz subir a % não é descontada |
| Consumo | Energia ÷ distância × 100 |
| Velocidade média | Distância ÷ duração, só com duas ou mais leituras em andamento. Sem elas a hora real de partida não é conhecida, e a tabela diz "sem leituras em andamento" em vez de inventar um valor |
| Partida | Se a leitura anterior for antiga, assume 5 minutos antes da primeira leitura em andamento (marcado com ≈; ao passar o rato vês entre que horas o carro partiu). O início dessa janela é a última consulta que viu o carro parado, mesmo que não tenha sido gravada por nada ter mudado (vem do registo de eventos) |
| Origem | Posição da primeira leitura. Se não tiver, a de uma leitura anterior com o mesmo conta-quilómetros, marcada com ≈ |
| Destino | Posição da última leitura com o carro parado. Se não tiver, a de uma leitura seguinte, ainda parado e com o mesmo conta-quilómetros, marcada com ≈ |
| Custo | Energia × preço da viagem: o que lhe deste no Histórico ou, sem ele, o de Definições. `0` é um preço (carregamento grátis) |

O preço de uma viagem fica guardado pelo conta-quilómetros onde ela acabou, por isso não se perde quando as horas da viagem são recalculadas.

As posições que a BYD envia por MQTT em resposta a um pedido de GPS (evento `remoteControl`) também contam: quando uma leitura não tem posição, usa a do registo de eventos com menos de 60 segundos de diferença. Nenhum ponto é inventado e as leituras guardadas não são alteradas.

O consumo é marcado com ≈ quando a viagem tem menos de 10 km ou gastou menos de 3 % de bateria. A BYD dá a percentagem em passos de 1 %, e num carro de 60 kWh cada passo vale 0,6 kWh.

## Modo Viagem

Com o [Modo Viagem](utilizacao.md#modo-viagem) ligado só há leituras quando carregas em **Atualizar**. Entre duas leituras muito afastadas pode ter havido várias viagens e cargas, e deduzir uma só dava horas, consumos e potências errados. Por isso, quando o modo tapa mais de 30 minutos entre duas leituras:

- nenhuma viagem nem carga passa de uma para a outra. A que estava a decorrer acaba na última leitura antes, e uma nova só conta a partir da primeira leitura depois;
- os quilómetros e a energia dessa diferença não entram em nenhum total;
- a estimativa da hora dos 80% e dos 100% ignora o que está antes.

Até 30 minutos, o intervalo habitual com o carro parado, as regras são as de sempre. Por isso, várias leituras seguidas com **Atualizar** ainda mostram uma viagem ou uma carga.

Se a primeira leitura depois de desligar o modo mostrar a mesma bateria e os mesmos quilómetros, o carro não fez nada entretanto e nada é ignorado. As horas em que o modo esteve ligado ficam em `travel.json`. O cálculo está em [`gaps.ts`](../src/lib/history/gaps.ts).

## Capacidade da bateria

Por ordem: o valor em Definições, a estimativa pelo nome do modelo e, por fim, 60 kWh. Se o consumo te parecer sistematicamente alto ou baixo, confirma este valor primeiro.

## Somas

- Os dias e meses seguem o fuso `BYD_TIME_ZONE`. Uma viagem ou carga conta no dia em que começou.
- O consumo médio só aparece a partir de 5 km no período.
- O custo diário, semanal, mensal e total é a soma do custo das **viagens** (energia gasta × preço de cada viagem), para bater certo com a tabela das viagens. O preço de uma carga só muda o custo dessa carga: não entra nestas somas nem altera as viagens.
- «Custo por 100 km» é esse custo a dividir pelos quilómetros das viagens que têm preço.
