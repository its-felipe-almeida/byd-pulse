# HTTPS e acesso pelo telemóvel

Só para o painel a correr no computador. Na [Vercel](vercel.md), a ligação já é HTTPS e não é preciso certificado nenhum no telemóvel.

Com `npm run secure`, o tráfego entre o telemóvel e o painel é cifrado.

| Onde | Endereço |
|---|---|
| No próprio computador | `http://localhost:3000` (não sai da máquina) |
| No telemóvel, na mesma rede | `https://<nome-do-computador>.local:3443` |

O endereço exato aparece no Terminal ao arrancar. O antigo endereço `http://` na rede só encaminha para o novo.

| Comando | Quando usar |
|---|---|
| `npm run secure` | Uso diário. Compila e arranca em modo de produção. Depois de mudar o código, volta a corrê-lo |
| `npm run secure:dev` | Desenvolvimento. Recarrega a página quando um ficheiro muda |

`PORT` e `HTTPS_PORT` mudam as portas. Só pode correr um servidor de cada vez, porque partilham a pasta `data/`.

## Preparar o telemóvel (uma só vez)

O computador cria o seu próprio certificado, e o telemóvel tem de confiar nele.

### iPhone

1. No Mac, corre `npm run secure`. Depois abre a pasta do certificado com `open data/https`.
2. Envia **`BYD-Pulse.crt`** para o iPhone por AirDrop. Não envies mais nenhum ficheiro dessa pasta.
3. No iPhone, abre **Definições**, toca em **Perfil descarregado** e em **Instalar**.
4. Vai a **Definições > Geral > Informações > Definições de confiança de certificados** e liga **BYD Pulse**.
5. Abre no Safari o endereço `https://` que apareceu no Terminal e entra.
6. Se tinhas o painel no ecrã principal, apaga esse ícone e adiciona-o de novo a partir do endereço novo.

### Android

Copia `BYD-Pulse.crt` para o telemóvel e instala-o nas definições de segurança, em **Instalar um certificado > Certificado CA**. Os nomes dos menus mudam com a marca. Se o endereço `.local` não abrir, usa o IP do computador: `https://<ip>:3443`.

## Como funciona

[`scripts/secure.mjs`](../scripts/secure.mjs) arranca o Next.js só em `127.0.0.1` e recebe as ligações da rede em HTTPS (TLS 1.2 ou superior). [`scripts/certs.mjs`](../scripts/certs.mjs) cria os certificados, sem programas externos.

| Ficheiro em `data/https/` | Conteúdo |
|---|---|
| `BYD-Pulse.crt` | Certificado que o telemóvel instala. Válido 10 anos |
| `ca.key` | Chave que assina. **Nunca a partilhes** |
| `server.crt`, `server.key` | Certificado deste computador. Renovado sozinho, também quando o IP muda |

O certificado instalado só serve para nomes `.local`, `localhost` e endereços de redes privadas. Não pode ser usado para imitar outros sites.

Apagar `data/https/` cria tudo de novo e obriga a repetir a instalação no telemóvel. Para deixar de confiar, apaga o perfil em **Definições > Geral > VPN e gestão de dispositivos**.
