# Operação

## Manter o servidor ligado

A recolha corre dentro do processo do Next.js. Se o servidor parar, não há histórico desse período e não é possível recuperá-lo.

Serve um computador sempre ligado, um Raspberry Pi, um servidor caseiro ou um VPS com disco persistente. Alojamento serverless, como a Vercel, não serve: não mantém o processo a correr nem os ficheiros. Usa apenas **uma** instância, porque o estado está em memória e em ficheiros locais.

```bash
npm ci
npm run build
npm start                    # porta 3000
npm start -- -p 8080         # outra porta
npm start -- -H 127.0.0.1    # só acessível neste computador
```

Arranca sempre a partir da raiz do projeto, porque a pasta `data/` é procurada no diretório atual. A compilação precisa de internet para obter os tipos de letra do Google Fonts, que depois são servidos pelo próprio painel.

### Atualizar para uma versão nova

```bash
git pull
npm ci
npm run build
```

Depois reinicia o processo. A sessão BYD fica em disco e é reutilizada, por isso reiniciar não obriga a um login novo enquanto ela for válida.

## Ficheiros de dados

| Ficheiro | Conteúdo | Se for apagado |
|---|---|---|
| `data/settings.json` | Definições e **credenciais da BYD** | É preciso entrar de novo e refazer as definições |
| `data/session.key` | Chave que assina as sessões do painel | Todas as sessões terminam depois de reiniciar |
| `data/byd-session.json` | Sessão BYD, válida até 12 horas | O próximo acesso faz um login novo |
| `data/byd-login-block.json` | Pausa ativa depois de um login recusado | Perde-se a pausa: risco de agravar o erro 1033 |
| `data/vehicles.json` | Última lista de carros | É criado de novo |
| `data/history/<VIN>.jsonl` | Leituras do carro, com posições GPS | **Perde-se o histórico** |
| `data/history/events.jsonl` | Registo de eventos | Perde-se o registo |
| `data/bangcle_tables.bin` | Tabelas da cifra. **Faz parte do código** | O painel deixa de falar com a BYD |

Todos são ignorados pelo git, exceto `bangcle_tables.bin` e `PYBYD_LICENSE`. Os que têm credenciais, chaves ou sessões são criados com permissões `600`.

O registo de eventos é cortado quando passa de 20 MB, ficando os 20 000 mais recentes. O ficheiro de leituras não tem limite e cresce com o uso, porque guarda também a resposta completa da BYD.

### Cópia de segurança

Copia `data/history/` e, se quiseres manter as definições, `data/settings.json`. Guarda a cópia num sítio protegido: contém os teus trajetos e a palavra-passe da BYD em texto simples.

Para mudar de máquina: desliga o servidor antigo, copia a pasta `data/` e só depois arranca o novo. Não deixes os dois a correr com a mesma conta.

## Segurança e privacidade

- Todas as páginas e rotas exigem sessão, verificada em [`src/proxy.ts`](../src/proxy.ts). Só ficam públicos o login, o manifesto e os ícones.
- O cookie contém uma data de validade e uma assinatura. Não contém credenciais.
- Os pedidos que alteram definições ou a sessão só são aceites a partir do próprio painel.
- O login aceita no máximo 8 tentativas falhadas por endereço em cada 10 minutos.
- Por omissão, o servidor fica **acessível a toda a rede local**, em HTTP sem cifra. Usa `-H 127.0.0.1` se só precisares dele neste computador.
- Não o exponhas diretamente à internet. Para acesso de fora, usa uma VPN, ou um proxy com HTTPS e `DASHBOARD_PASSWORD`.

**Dados enviados a terceiros pelo browser:** os mapas pedem imagens ao OpenStreetMap, o que revela a zona aproximada mostrada. As ligações para o Google Maps enviam as coordenadas apenas quando clicas. A fotografia do carro pode vir de um servidor indicado pela BYD.

Antes de publicar capturas de ecrã, registos ou exportações, retira o VIN, a matrícula, o e-mail e as coordenadas.

## Resolução de problemas

### Erro 1033, «Rede ocupada»

A BYD recusou o login. Não insistas: espera até à hora indicada na mensagem. Depois abre a página Agora uma vez e carrega em **Atualizar**.

Se continuar a acontecer com pausas longas pelo meio, a BYD pode ter mudado o que espera no login. Vê se há novidades no [pyBYD](https://github.com/jkaberg/pyBYD).

A app oficial pode continuar a funcionar durante este período, porque reutiliza a sessão que já tem. As causas estão em [Limite de logins](nuvem-byd.md#limite-de-logins-e-erro-1033).

### Erro 3008, credenciais recusadas

- Confirma o e-mail e a palavra-passe na app oficial.
- Se usas o `.env.local` e a palavra-passe tem `$` ou `#`, usa `BYD_PASSWORD_BASE64`.
- Confirma a região: a conta só existe no servidor onde foi criada.

### «Recolha em pausa»

A BYD recusou o último login e não há sessão guardada. A recolha espera para não piorar a situação. Depois da pausa, abre o painel ou carrega em **Atualizar**.

### O carro não responde

| Código | Significado |
|---|---|
| 6002 | Carro inacessível, a dormir ou sem rede |
| 6051 | Sem sinal de GPS |
| 1008 | Servidor da BYD ocupado |
| 1001 | Função não suportada por este carro |
| 8002 | A conta não tem permissão para esta informação |

Tenta mais tarde ou acorda o carro com a app oficial.

### Faltam viagens ou cargas

- Confirma em Definições que a recolha está **A correr** e vê o último erro.
- O servidor pode ter estado parado, ou o computador suspenso.
- Viagens com menos de 0,5 km e cargas com menos de 1 % são ignoradas.
- Com o carro parado, a consulta é a cada 30 minutos. Uma viagem curta entre duas consultas é detetada pelo conta-quilómetros, mas com horas aproximadas e poucos pontos GPS.

### Notificações MQTT com erro

O painel volta a tentar sozinho, com esperas de 5, 15, 30 e 60 minutos. As consultas periódicas continuam a funcionar sem MQTT.

### Registos do servidor

As mensagens da recolha aparecem na consola com o prefixo `[byd-collector]`. O detalhe está na página Eventos, com o filtro **Só erros e alertas**.
