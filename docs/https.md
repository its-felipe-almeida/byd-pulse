# HTTPS and phone access

Only for a dashboard running on a computer. On [Vercel](vercel.md) the connection is already HTTPS, and the phone needs no certificate.

With `npm run secure`, traffic between the phone and the dashboard is encrypted.

| Where | Address |
|---|---|
| On the computer itself | `http://localhost:3000` (doesn't leave the machine) |
| On the phone, on the same network | `https://<computer-name>.local:3443` |

The exact address appears in the Terminal at start-up. The messages there are in Portuguese if your system is, and in English otherwise. The old `http://` address on the network just redirects to the new one.

| Command | When to use it |
|---|---|
| `npm run secure` | Everyday use. Builds and starts in production mode. Run it again after changing the code |
| `npm run secure:dev` | Development. Reloads the page when a file changes |

`PORT` and `HTTPS_PORT` change the ports. Only one server can run at a time, because they share the `data/` folder.

## Set up the phone (once)

The computer creates its own certificate, and the phone has to trust it.

### iPhone

1. On the Mac, run `npm run secure`. Then open the certificate's folder with `open data/https`.
2. Send **`BYD-Pulse.crt`** to the iPhone with AirDrop. Don't send any other file from that folder.
3. On the iPhone, open **Settings**, tap **Profile Downloaded**, then **Install**.
4. Go to **Settings > General > About > Certificate Trust Settings** and turn **BYD Pulse** on.
5. In Safari, open the `https://` address shown in the Terminal and sign in.
6. If you had the dashboard on your home screen, delete that icon and add it again from the new address.

### Android

Copy `BYD-Pulse.crt` to the phone and install it in the security settings, under **Install a certificate > CA certificate**. Menu names vary by brand. If the `.local` address doesn't open, use the computer's IP address: `https://<ip>:3443`.

## How it works

[`scripts/secure.mjs`](../scripts/secure.mjs) starts Next.js on `127.0.0.1` only and takes connections from the network over HTTPS (TLS 1.2 or later). [`scripts/certs.mjs`](../scripts/certs.mjs) creates the certificates, with no outside programs.

| File in `data/https/` | Contents |
|---|---|
| `BYD-Pulse.crt` | The certificate the phone installs. Valid for 10 years |
| `ca.key` | The signing key. **Never share it** |
| `server.crt`, `server.key` | This computer's certificate. It renews itself, also when the IP address changes |

The installed certificate only works for `.local` names, `localhost` and private network addresses. It can't be used to impersonate other sites.

Deleting `data/https/` makes everything be created again, and you have to repeat the installation on the phone. To stop trusting it, delete the profile in **Settings > General > VPN & Device Management**.
