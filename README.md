# Meu BYD — painel do carro (Next.js + TypeScript)

Painel web que se conecta à mesma nuvem usada pelo app **BYD** (antigo *BYD Auto Link*, versão internacional) e mostra as informações do seu carro:

- **Bateria e autonomia**: % de carga, autonomia elétrica (e de combustível nos híbridos), odômetro, velocidade, estado ligado/desligado
- **Carregamento**: carregando / conectado / agendado, potência, tempo para carga completa, agendamento
- **Consumo**: média geral, últimos 50 km, gráfico dos últimos 7 dias comparado com a média do modelo
- **Para onde foi a energia** nos últimos 50 km (tração, ar-condicionado, eletrônicos, outros)
- **Localização** no mapa (OpenStreetMap) com link para o Google Maps
- **Portas, travas, janelas, porta-malas, capô e modo sentinela**
- **Pressão dos pneus** e alertas do TPMS
- **Clima**: temperatura interna e ajustada, A/C, aquecimento/ventilação dos bancos e volante
- **Sistemas e alertas**: ABS, ESP, EPS, airbags, sistema de potência, revisão, freio de estacionamento
- **Histórico de manutenção** e **dados do veículo**
- **Todos os dados**: tabela pesquisável com todos os campos brutos que a nuvem retornou

## Histórico de cargas e viagens (página "Histórico")

A nuvem da BYD **não guarda** histórico de cargas nem de viagens. Ela só informa o estado atual do carro. Por isso o próprio painel monta o histórico:

- Enquanto o servidor roda, um coletor em segundo plano (`src/lib/history/collector.ts`) recebe os avisos automáticos da BYD (MQTT, não acorda o carro) e consulta o carro a cada `BYD_POLL_MINUTES` (padrão 30 min; 5 min durante carga ou viagem).
- Cada leitura (bateria, odômetro, carregando, local) é gravada em `data/history/<VIN>.jsonl`.
- A partir dessas leituras ele detecta **cargas** (início/fim, % e kWh, potência, AC/DC, custo, local) e **viagens** (distância, kWh gastos, kWh/100km, velocidade média, custo, origem/destino), e soma por dia e por mês.

Para ter um histórico completo, deixe o painel rodando sempre (um PC ligado, Raspberry Pi, servidor caseiro ou VPS com disco persistente). Hospedagens "serverless" como a Vercel não servem para o coletor. Cargas e viagens anteriores à primeira execução não podem ser recuperadas.

A energia é estimada pela variação da % da bateria × capacidade (`BYD_BATTERY_KWH`, ou estimada pelo modelo). Como a bateria é medida em passos de 1 %, viagens curtas têm consumo aproximado (marcado com ≈).

## Como rodar

Requer Node.js 20.9 ou mais novo.

```bash
npm install
cp .env.example .env.local   # preencha BYD_USERNAME e BYD_PASSWORD
npm run dev                  # http://localhost:3000
```

Sem `BYD_USERNAME`/`BYD_PASSWORD` o app abre em **modo demonstração**, com dados fictícios.

Use o mesmo e-mail e senha do app BYD do celular. Para contas brasileiras a região padrão (`BYD_REGION=br`) já aponta para `dilinkappoversea-br.byd.auto`; outras regiões estão em `src/lib/byd/config.ts`.

Para produção: `npm run build && npm start`.

### Erro "code=3008 E-mail ou palavra-passe incorreta"

A BYD decifrou a requisição e recusou as credenciais. Causas comuns:

- Senha com `$` ou `#`: o Next.js expande `$...` como variável (mesmo entre aspas) e corta no `#`. Use `BYD_PASSWORD_BASE64` (gerado com `echo -n 'sua-senha' | base64`).
- Região errada: a conta só existe no servidor da região onde foi criada (`BYD_REGION`).
- Conta criada com telefone: tente `BYD_IDENTIFIER_TYPE=1`.

### Cuidados

- **Cada "Atualizar" acorda o carro** para buscar a telemetria. Os dados ficam em cache por `BYD_CACHE_SECONDS` (padrão 300 s). Atualizar com muita frequência gasta bateria de 12 V/tração.
- O painel mostra a localização do carro. Se ele ficar acessível para outras pessoas, defina `DASHBOARD_PASSWORD` (proteção HTTP Basic, em `src/proxy.ts`).
- As credenciais ficam só no servidor (`.env.local`, que não vai para o git). O navegador nunca vê usuário, senha ou tokens.
- Ao fazer login aqui, a BYD pode encerrar a sessão do app no celular (o mesmo acontece com outras integrações não oficiais).
- É uma API não oficial e não documentada: a BYD pode mudá-la a qualquer momento.

## Como funciona

A BYD não publica essa API. O repositório [pneuma6/BYD-re](https://github.com/pneuma6/BYD-re) documenta os endpoints e mostra que o corpo das requisições é cifrado com um AES-128 "white-box" (proteção Bangcle) antes do Base64. O projeto [pyBYD](https://github.com/jkaberg/pyBYD) (MIT) extraiu as tabelas dessa cifra; este app porta essa implementação para TypeScript.

Cada requisição tem três camadas:

1. **JSON interno** (VIN, timestamp, nonce…) cifrado com AES-128-CBC, chave `MD5(encryToken)` → `encryData`
2. **JSON externo** com dados do "dispositivo", assinatura SHA1 e `checkcode` MD5
3. **Envelope Bangcle**: AES white-box + Base64 → `{"request": "F…"}`

| Arquivo | O que faz |
|---|---|
| `src/lib/byd/bangcle.ts` | Cifra white-box (tabelas em `data/bangcle_tables.bin`) |
| `src/lib/byd/crypto.ts` | AES interno, MD5/SHA1, assinatura e checkcode |
| `src/lib/byd/client.ts` | Login, sessão, cookies e endpoints (veículos, tempo real, GPS, consumo, carga, manutenção) |
| `src/lib/byd/service.ts` | Cliente único por processo, cache e chamadas em paralelo |
| `src/app/api/vehicles/…` | Rotas `GET /api/vehicles` e `GET /api/vehicles/[vin]?refresh=1` |
| `src/components/…` | Painel (client components) |

Endpoints usados:

- `/app/account/login`
- `/app/account/getAllListByUserId`
- `/vehicleInfo/vehicle/vehicleRealTimeRequest` → `vehicleRealTimeResult` (aciona o carro e consulta o resultado)
- `/control/getGpsInfo` → `getGpsInfoResult`
- `/vehicleInfo/vehicle/getEnergyConsumption`
- `/control/smartCharge/homePage`
- `/maintenance?s=App.AppMaintenance.getInfoFromOthers`

A criptografia foi conferida byte a byte com o pyBYD (envelopes, AES, assinatura e checkcode idênticos).

## Licenças

As tabelas da cifra e a lógica portada vêm do pyBYD, licença MIT (`data/PYBYD_LICENSE`). Projeto não oficial, sem relação com a BYD.
