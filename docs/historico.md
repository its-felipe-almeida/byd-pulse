# Histórico: recolha e cálculos

A BYD só informa o estado atual do carro. O painel guarda leituras ao longo do tempo e deduz delas as cargas e as viagens. Nada é calculado no momento da gravação: o relatório é refeito a partir das leituras a cada pedido, por isso corrigir uma regra corrige também o passado.

## De onde vêm as leituras

| Origem (`src`) | Quando |
|---|---|
| `poll` | Consulta em segundo plano: 30 minutos, ou 5 durante carga ou viagem |
| `mqtt` | Notificação da BYD |
| `manual` | Leitura completa, ao abrir a página Agora ou em Atualizar |

## Formato

Uma linha JSON por leitura, em `data/users/<id>/history/<VIN>.jsonl`. Exemplo com valores fictícios:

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

Antes dos cálculos, leituras com menos de 30 segundos de diferença são juntas e o conta-quilómetros é impedido de andar para trás.

## Cargas

Uma carga junta leituras seguidas em que o carro diz estar a carregar, ou em que a bateria subiu sem o carro se mexer. Tem de ganhar pelo menos 1 %.

| Valor | Cálculo |
|---|---|
| Energia | % ganha × capacidade da bateria |
| Potência | Máxima lida. Se não houver, a média: energia ÷ duração |
| Tipo | DC acima de 22 kW, AC até esse valor |
| Custo | Energia × preço |

A energia é a que **entrou na bateria**. O contador de casa ou do posto indica mais, porque há perdas no carregamento.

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

## Capacidade da bateria

Por ordem: o valor em Definições, a estimativa pelo nome do modelo e, por fim, 60 kWh. Se o consumo te parecer sistematicamente alto ou baixo, confirma este valor primeiro.

## Somas

- Os dias e meses seguem o fuso `BYD_TIME_ZONE`. Uma viagem ou carga conta no dia em que começou.
- O consumo médio só aparece a partir de 5 km no período.
- O custo diário, semanal, mensal e total é a soma do custo das **viagens** (energia gasta × preço de cada viagem), para bater certo com a tabela das viagens. O custo de cada carga continua a usar o preço de Definições.
- «Custo por 100 km» é esse custo a dividir pelos quilómetros das viagens que têm preço.
