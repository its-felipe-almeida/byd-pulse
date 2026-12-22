# Operação

## Manter o servidor ligado

A recolha corre dentro do processo do Next.js. Se o servidor parar, não há histórico desse período e não é possível recuperá-lo.

Serve um computador sempre ligado, um Raspberry Pi, um servidor caseiro ou um VPS com disco persistente. Alojamento serverless, como a Vercel, não serve: não mantém o processo a correr nem os ficheiros. Usa apenas **uma** instância, porque o estado está em memória e em ficheiros locais.

```bash
npm ci
npm run secure               # compila e arranca; telemóvel por HTTPS
```

Vê [HTTPS e acesso pelo telemóvel](https.md). Para usar só neste computador, `npm run build` e `npm start -- -H 127.0.0.1` chegam.

Arranca sempre a partir da raiz do projeto, porque a pasta `data/` é procurada no diretório atual. A compilação precisa de internet para obter os tipos de letra do Google Fonts, que depois são servidos pelo próprio painel.

### Atualizar para uma versão nova

```bash
git pull
npm ci
```

Depois para o processo e corre de novo `npm run secure`. A sessão BYD fica em disco e é reutilizada, por isso reiniciar não obriga a um login novo enquanto ela for válida.

## Ficheiros de dados

| Ficheiro | Conteúdo | Se for apagado |
|---|---|---|
| `data/settings.json` | Definições e **credenciais da BYD** | É preciso entrar de novo e refazer as definições |
| `data/session.key` | Chave que assina as sessões do painel | Todas as sessões terminam depois de reiniciar |
| `data/revoked-sessions.json` | Sessões terminadas com **Sair**, para uma cópia do cookie não voltar a servir | Essas sessões voltam a ser válidas até à data de validade |
| `data/https/` | Certificado e chaves do HTTPS | São criados de novo e o telemóvel tem de instalar o certificado outra vez |
| `data/byd-session.json` | Sessão BYD, válida até 12 horas | O próximo acesso faz um login novo |
| `data/byd-login-block.json` | Pausa ativa depois de um login recusado | Perde-se a pausa: risco de agravar o erro 1033 |
| `data/vehicles.json` | Última lista de carros | É criado de novo |
| `data/history/<VIN>.jsonl` | Leituras do carro, com posições GPS | **Perde-se o histórico** |
| `data/history/events.jsonl` | Registo de eventos | Perde-se o registo |
| `data/bangcle_tables.bin` | Tabelas da cifra. **Faz parte do código** | O painel deixa de falar com a BYD |

Todos são ignorados pelo git, exceto `bangcle_tables.bin` e `PYBYD_LICENSE`. Ao arrancar, o servidor garante que a pasta `data/` e o `.env.local` só podem ser lidos pelo utilizador que o corre.

O registo de eventos é cortado quando passa de 20 MB, ficando os 20 000 mais recentes. O ficheiro de leituras não tem limite e cresce com o uso, porque guarda também a resposta completa da BYD.

### Cópia de segurança

Copia `data/history/` e, se quiseres manter as definições, `data/settings.json`. Guarda a cópia num sítio protegido: contém os teus trajetos e a palavra-passe da BYD em texto simples.

Para mudar de máquina: desliga o servidor antigo, copia a pasta `data/` e só depois arranca o novo. Não deixes os dois a correr com a mesma conta.

## Segurança e privacidade

- Todas as páginas e rotas exigem sessão, verificada em [`src/proxy.ts`](../src/proxy.ts). Só ficam públicos o login, o manifesto e os ícones.
- O cookie contém uma data de validade e uma assinatura. Não contém credenciais. **Sair** invalida-o no servidor e fecha as ligações em tempo real em menos de 20 segundos.
- Depois de guardada uma conta, só essa entra. Para mudar, usa **Esquecer conta neste computador**, em Definições. O histórico de um carro só abre para a conta que o tem.
- Mudar a palavra-passe ou a conta termina todas as sessões abertas.
- A palavra-passe guardada é comparada neste computador. A BYD só é consultada para uma conta nova ou uma palavra-passe diferente, no máximo 5 vezes falhadas por hora, para ninguém provocar um bloqueio da conta.
- O login aceita no máximo 8 tentativas falhadas por endereço, e 40 no total, em cada 10 minutos.
- Pedidos feitos por outros sites são recusados em todas as rotas, e o painel só responde a endereços locais. Para usar um domínio próprio, define `BYD_ALLOWED_HOSTS`.
- Os cabeçalhos de segurança (CSP e outros) estão em [`next.config.ts`](../next.config.ts). Limitam de onde a página carrega conteúdo e para onde pode enviar dados.
- As ligações à BYD usam sempre HTTPS e MQTT sobre TLS, com verificação do certificado.
- `npm run secure` cifra a ligação na rede local. `npm run dev` e `npm start`, sozinhos, usam HTTP simples: junta `-- -H 127.0.0.1` para os limitar a este computador.
- Não exponhas o painel diretamente à internet. Para acesso de fora, usa uma VPN.
- A palavra-passe da BYD é guardada em texto simples em `data/settings.json`, porque o servidor precisa dela para entrar sozinho. Mantém o disco cifrado (FileVault, no Mac).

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
