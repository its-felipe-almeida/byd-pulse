# Nuvem da BYD

A BYD não publica esta API. O que se segue descreve o que o painel usa, com base em [BYD-re](https://github.com/pneuma6/BYD-re), [pyBYD](https://github.com/jkaberg/pyBYD) e no código em [`src/lib/byd`](../src/lib/byd). Pode mudar a qualquer momento.

## Protocolo

Todos os pedidos são `POST` com três camadas:

1. **JSON interno**, com os dados do pedido, cifrado com AES-128-CBC. Resulta no campo `encryData`.
2. **JSON externo**, com a identificação do dispositivo, uma assinatura SHA-1 (`sign`) e um `checkcode` MD5.
3. **Envelope Bangcle**: o JSON externo é cifrado com uma variante white-box de AES e enviado como `{"request": "F…"}`.

As respostas fazem o caminho inverso. Um `code` igual a `0` é sucesso e os dados vêm cifrados em `respondData`.

A chave do JSON interno depende da fase: no login deriva da palavra-passe, depois deriva do `encryToken` recebido. A cifra Bangcle usa as tabelas em `data/bangcle_tables.bin`.

O servidor da BYD rejeita relógios desacertados. Se a diferença passar de 30 segundos, o cliente corrige as horas dos pedidos seguintes.

## Endpoints

| Endpoint | Uso | Acorda o carro |
|---|---|---|
| `/app/account/login` | Login | Não |
| `/app/account/getAllListByUserId` | Lista de carros | Não |
| `/vehicleInfo/vehicle/vehicleRealTimeRequest` e `…Result` | Telemetria | Sim |
| `/control/getGpsInfo` e `getGpsInfoResult` | Posição | Sim |
| `/vehicleInfo/vehicle/getEnergyConsumption` | Consumo | Não |
| `/control/smartCharge/homePage` | Carregamento | Não |
| `/maintenance?s=App.AppMaintenance.getInfoFromOthers` | Revisões | Não |
| `/app/messageCenter/getUnReadMessageList` | Mensagens por ler | Não |
| `/app/emqAuth/getEmqBrokerIp` | Endereço do servidor MQTT | Não |

A coluna «Acorda o carro» segue o comportamento assumido no código, não documentação da BYD.

A telemetria e o GPS são assíncronos: o primeiro pedido desperta o carro e devolve um número de série, e o segundo é repetido até dez vezes, ao longo de cerca de 26 segundos, até haver resposta.

Nas revisões, o e-mail do proprietário e os contactos e a localização da oficina são retirados antes de saírem do servidor.

Se o carro foi partilhado contigo por outra conta, os pedidos têm de o indicar. O cliente deduz isso da lista de carros e troca uma vez se a BYD responder que está errado.

## Sessão

Um login devolve uma sessão que o painel usa durante 12 horas no máximo. É guardada, cifrada, em `data/users/<id>/byd-session`, associada à conta e à palavra-passe (uma palavra-passe errada nunca reutiliza a sessão guardada), e reutilizada quando o servidor reinicia.

Se a BYD disser que a sessão expirou (códigos 1002, 1011, 1030, 3001 ou 3003), o cliente apaga-a, faz login e repete o pedido uma vez.

Entrar no painel pode terminar a sessão da app no telemóvel, como acontece com outras integrações não oficiais.

## Limite de logins e erro 1033

A BYD responde com o código 1033, «Rede ocupada», quando recusa um **login**. Os restantes pedidos não são afetados: quem já tem sessão continua a funcionar.

São conhecidas duas causas possíveis:

- **Logins a mais em pouco tempo.** O painel evita-o guardando a sessão e fazendo pausas.
- **Formato do pedido.** Em dezembro de 2026 vários utilizadores de clientes não oficiais [começaram a receber o 1033](https://github.com/jkaberg/hass-byd-vehicle/issues/269). Seguindo uma correção do pyBYD, o painel deixou de enviar o campo `appName` no login a 22 de dezembro de 2026 (ver a nota em `login()`, no [`client.ts`](../src/lib/byd/client.ts)). `BYD_SEND_APP_NAME=1` repõe o campo.

Depois de um login falhado, o painel não volta a tentar com as mesmas credenciais durante uma pausa que cresce a cada falha seguida: 5, 15, 30 e, no máximo, 60 minutos.

- Durante a pausa, os pedidos falham logo com a mensagem original e a hora da próxima tentativa, sem contactar a BYD. Na página Agora, o botão Atualizar fica desativado.
- A pausa fica em `data/users/<id>/byd-login-block.json` e resiste a reinícios do servidor.
- Só se aplica às mesmas credenciais e ao mesmo formato de login. Corrigir a palavra-passe permite tentar de imediato. Quem alterar o pedido de login deve aumentar `LOGIN_FORMAT`, em `client.ts`, para que pausas antigas deixem de contar.
- Um login com sucesso apaga-a.
- A página de login tem ainda um limite próprio: no máximo 5 palavras-passe recusadas pela BYD por hora e por e-mail, e 12 no total. Uma tentativa falhada não altera a conta, a sessão nem a pausa já guardadas.

Depois da pausa, quem volta a tentar depende do erro:

| Erro | Recolha e MQTT | Páginas do painel |
|---|---|---|
| 1033 | Não tentam sozinhos | Só ao ler o carro (abrir a Agora ou Atualizar) |
| Outros | Sim | Só ao ler o carro (abrir a Agora ou Atualizar) |

Enquanto esperam, a recolha e o MQTT só verificam o estado local, sem pedidos à BYD. Retomam sozinhos assim que houver sessão.

Sem sessão, pedir a lista de carros (abrir qualquer página, ou o Histórico aberto a refazer o relatório a cada minuto) não faz login: usa a cópia guardada de cada pessoa (`vehicles.json`). Só ler o carro faz login.

### Com várias pessoas

Todos os pedidos saem do mesmo endereço, e não se sabe se a BYD conta os logins por conta, por endereço ou por ambos. Por isso:

- os logins passam por uma fila, um de cada vez e com 5 segundos entre eles;
- no arranque, a recolha de cada pessoa começa 20 segundos depois da anterior;
- um 1033 de qualquer pessoa suspende os logins em segundo plano de todas até ao fim dessa pausa. Quem carregar em Atualizar pode tentar na mesma;
- quem não é dono não pode pôr a consulta em segundo plano abaixo de 15 minutos;
- há no máximo 10 pessoas.

Em condições normais cada pessoa acrescenta cerca de dois logins por dia (a sessão dura 12 horas) e, com o carro parado, uma leitura a cada 30 minutos.

## Cabo de carga

O `connectState` do endpoint de carga não indica o cabo: passa a 1 logo depois de um pedido acordar o carro e volta a 0 mais tarde, com ou sem cabo (visto a 21 e 22 de dezembro de 2026). O painel só considera o cabo ligado quando a leitura em tempo real o diz (`connectState` 1) ou quando o carro está a carregar. Ver `cablePlugged()` em [`format.ts`](../src/lib/format.ts).

## Campos da carga

Vistos numa carga real a 23 de dezembro de 2026:

| Campo | Significado |
|---|---|
| `chargingState`, `chargeState` | 1 a carregar, 2 carga terminada, 9 agendada, 0 ou 15 sem carga. Na telemetria, `chargingState` vem a -1 (sem informação) e o valor certo está em `chargeState`; ver `chargeCode()` em [`format.ts`](../src/lib/format.ts) |
| `gl` | Potência na bateria, em watts. `chargePower` é o mesmo valor arredondado, em kW |
| `remainingHours`, `remainingMinutes` | Tempo até 100% na telemetria. No endpoint de carga chama-se `fullHour` e `fullMinute`. Corresponde a dividir a energia que falta pela potência, sem contar com o abrandamento final |
| `evSocLimit` | Limite de carga, em % |

## MQTT

Com a sessão ativa, o painel pede o endereço do servidor de notificações e liga-se por TLS. As mensagens vêm cifradas com a chave da sessão.

| Evento | Conteúdo |
|---|---|
| `vehicleInfo` | Telemetria |
| `vehicleStatusPush` | Estado por secções, juntas numa só |
| `smartCharge` | Carregamento |
| Outros | Registados sem interpretação |

Na prática, estas mensagens chegam sobretudo em resposta a pedidos do próprio painel. A BYD não avisa quando alguém abre uma porta ou tranca o carro.

Mensagens que não é possível decifrar pertencem a outra sessão da conta ou a uma chave antiga. São registadas como «Mensagem cifrada» e ignoradas.

Ao terceiro erro de ligação seguido, o cliente para e tenta mais tarde, com esperas de 5, 15, 30 e 60 minutos. A sessão BYD é mantida.
