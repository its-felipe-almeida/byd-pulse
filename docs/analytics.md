# Estatísticas de utilização (Firebase Analytics)

O painel pode contar que páginas e botões são usados, com o Firebase Analytics, que é o Google Analytics 4. Só funciona se for configurado, e só conta em cada browser depois de a pessoa aceitar.

## Ligar

1. Na [consola do Firebase](https://console.firebase.google.com), abre **Definições do projeto → Geral → As tuas apps**. Se ainda não houver uma app Web (`</>`), cria-a, com o Google Analytics ligado.
2. Copia de `firebaseConfig` estes quatro valores para a Vercel, em **Settings → Environment Variables**:

   | Variável | Campo em `firebaseConfig` |
   |---|---|
   | `NEXT_PUBLIC_FIREBASE_API_KEY` | `apiKey` |
   | `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | `projectId` |
   | `NEXT_PUBLIC_FIREBASE_APP_ID` | `appId` |
   | `NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID` | `measurementId` (começa por `G-`) |

3. Publica de novo (**Redeploy**). Os valores ficam fixos no momento da compilação.
4. No [Google Analytics](https://analytics.google.com), abre **Administração → Fluxos de dados**, escolhe o fluxo Web e **desliga a Medição otimizada**. O painel já conta as páginas. Ligada, a Google conta-as uma segunda vez e regista sozinha cliques em ligações e formulários.

Estes valores são públicos: vão para o browser de quem abre o painel. **Uma chave de conta de serviço** (o ficheiro JSON com `private_key`) é outra coisa. Não é precisa aqui e nunca deve ir para o repositório nem para estas variáveis.

Sem os quatro valores, o painel não pergunta nada, não carrega nada da Google e a CSP não abre os endereços dela. Para testar no computador, põe-os também no `.env.local`. Com `npm run dev`, os eventos aparecem logo em **DebugView**, no Google Analytics.

## Estado em Administração

O cartão **Integrações** diz se está tudo a funcionar. Junta duas verificações: o servidor pergunta à Google se aceita a chave e a app, e a página vê se o Analytics corre no browser do administrador.

| Estado | O que quer dizer |
|---|---|
| Não configurado | Nenhuma das quatro variáveis está definida |
| Com erro | Falta uma variável ou a Google recusou a configuração. O cartão diz qual corrigir |
| Por confirmar | A Google não respondeu |
| Configurado, por testar | A configuração foi aceite, mas este browser não aceitou as estatísticas |
| Não arrancou neste browser | A configuração foi aceite, mas o Analytics não correu em 10 segundos. Pode ser um bloqueador, a rede ou um erro do painel |
| Eventos bloqueados neste browser | O Analytics arrancou, mas o browser não deixa chegar à Google. É o que fazem os Shields do Brave |
| A funcionar | As duas verificações passaram e o browser consegue chegar ao endereço que recebe os eventos |

**A funcionar** não prova que os eventos chegaram: a Google não o diz ao painel. Isso confirma-se em **Tempo real**, no Google Analytics.

## Consentimento

O Google Analytics guarda cookies que não são necessários ao painel, por isso a lei (artigo 5.º da Lei n.º 41/2004) pede consentimento antes.

- A pergunta aparece depois do login, com **Recusar** e **Aceitar** iguais, e diz que as visitas ficam ligadas a um código da conta. Enquanto não houver resposta, nada é carregado nem enviado.
- A resposta fica em cada browser (`byd-analytics`, no `localStorage`). Muda-se em **Definições → Privacidade**.
- Quem tinha aceitado antes de existir o código da conta volta a ver a pergunta uma vez. Até responder, nada é enviado.
- Ao desligar, o envio para logo, e os cookies `_ga` e o identificador do Firebase são apagados desse browser. O que já foi enviado fica no Google Analytics.
- Os sinais da Google e a personalização de anúncios estão desligados no código.

## Quem é quem

Depois do login e do consentimento, os eventos levam um código da conta, como `user_id`. É o mesmo em todos os browsers da pessoa. O código de cada um está em **Administração → Pessoas**, ao lado do e-mail.

- **A Google [proíbe](https://support.google.com/analytics/answer/6366371) enviar o e-mail**, também neste campo. Por isso, a ligação entre o código e o e-mail fica só no painel.
- O código sai do identificador aleatório que a conta recebe quando é criada ([`person.ts`](../src/lib/analytics/person.ts)). Não se chega a ele a partir do e-mail nem do carro. Quem for removido e voltar a ser autorizado recebe outro.
- Na página de login e depois de **Sair**, os eventos não levam código. O código não fica guardado no browser.
- Se o painel não responder com o código em 5 segundos, os eventos dessa abertura vão sem ele.

No Google Analytics, procura o código em **Explorar → Explorador de utilizadores**. As sessões não usam o código: a Google dá a cada browser um número aleatório (cookie `_ga`) e outro a cada sessão.

## O que é enviado

Cada evento leva também a página, com um título e um endereço fixos, sem parâmetros. A lista está em [`events.ts`](../src/lib/analytics/events.ts).

| Evento | Quando | Parâmetros |
|---|---|---|
| `page_view` | Abrir uma página | |
| `login` | Entrar, se este browser já tinha aceitado | `method` |
| `login_failed` | Login recusado ou sem resposta, idem | `reason` |
| `logout` | Sair | |
| `car_refresh` | Fim de uma leitura do carro pedida pela página | `trigger` (botão ou ao abrir), `result` |
| `vehicle_switch` | Mudar de carro | |
| `privacy_toggle` | Botão do olho | `state` |
| `live_events_open`, `live_events_filter` | Painel de eventos ao vivo | `filter` |
| `raw_data_open` | Abrir «Todos os dados» | `from` |
| `maps_open` | Abrir o Google Maps | `from` (localização, carga ou viagem) |
| `history_period` | Tudo, mês ou semana | `period` |
| `chart_metric` | km ou kWh no gráfico diário | `metric` |
| `list_more` | Ver mais viagens ou cargas | `list` |
| `trip_map_open`, `trip_data_open`, `trip_json_open`, `trip_json_copy` | Detalhes de uma viagem | |
| `price_save` | Dar um preço a uma viagem ou carga | `item`, `action`, `result` |
| `events_filter`, `events_export` | Página Eventos | `filter` (qual, nunca o texto) |
| `settings_save` | Guardar uma definição | `setting` (qual, nunca o valor), `action`, `result` |
| `admin_action` | Ação em Administração | `action`, `result` |
| `load_error` | Uma página não conseguiu os dados | `page` |

A Google junta por si eventos como `session_start`, `first_visit` e `user_engagement`, o tipo de dispositivo e de browser, e uma zona aproximada (cidade) tirada do endereço IP.

Para ver os parâmetros nos relatórios, cria-os como dimensões personalizadas em **Administração → Definições personalizadas**.

## O que nunca é enviado

Matrícula, VIN, posição do carro, e-mail, identificadores da conta BYD, preços, leituras do carro, texto escrito em pesquisas e mensagens de erro.

- `clean()` só deixa passar os parâmetros **e os valores** da lista. Um valor que não esteja lá é retirado, mesmo que o código o envie por engano. Os testes em `tests/analytics.test.mjs` confirmam-no para todos os eventos.
- As ligações para o Google Maps são botões ([`maps-button.tsx`](../src/components/maps-button.tsx)) e não ligações normais. A Medição otimizada regista o endereço das ligações que saem do site, e esse endereço tem as coordenadas.

## Juntar um evento

Acrescenta-o a `EVENTS`, em `events.ts`, com todos os valores possíveis de cada parâmetro, chama `track("nome", { … })` onde a ação acontece e junta-o à tabela acima. Não uses valores livres.
