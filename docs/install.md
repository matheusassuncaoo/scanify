# Installation

[Português](install.pt-BR.md)

The Scanify server only delivers the app's files. **No document ever passes through it**, so there is no database, document backup or user account to manage.

Camera, installation and offline mode require **HTTPS**. The only exception is `localhost` on the same computer.

## Just me, on this computer

```bash
docker compose up -d
```

Open <http://localhost:8080>. For another port: `SCANIFY_PORT=9000 docker compose up -d`. The port only answers to the computer itself.

## Phones, family or team, with a domain

Point the domain at the server, open ports 80 and 443, then:

```bash
SCANIFY_DOMAIN=scanify.example.com docker compose --profile https up -d
```

Caddy obtains and renews the certificate.

## Public agencies and companies

**Internal network, own certificate.** In `deploy/Caddyfile`, replace `encode` with:

```
encode
tls /certs/scanify.crt /certs/scanify.key
```

In `compose.yaml`, add the volume `./certs:/certs:ro` to the `https` service. Devices must trust your certificate authority.

**Existing proxy.** Forward to `http://127.0.0.1:8080` and keep the response headers, especially `Content-Security-Policy`. Prefer a dedicated subdomain: browser storage is shared by every page on the same origin.

**Air-gapped network.** On a connected machine:

```bash
docker compose build
docker save scanify:local | gzip > scanify.tar.gz
sha256sum scanify.tar.gz
```

On the isolated machine, check the hash and run:

```bash
docker load < scanify.tar.gz
docker compose up -d --no-build
```

**Evaluate before adopting**

| Topic | Status |
| --- | --- |
| Data processing | Happens on the user's device. The server sees the IP address of whoever downloads the app but does not log it. Your HTTPS proxy may keep its own logs. |
| Retention | 90 days by default, set per person. There is no central policy: the organization cannot enforce a retention period or a passcode. |
| Records management | Scanify does not replace it. Export to your official system. |
| Signature | Visual only. Not an advanced or qualified electronic signature. |
| Shared computers | Use separate system or browser profiles, a passcode and 1-day retention. |
| Accessibility | Built with keyboard and screen readers in mind, without a formal WCAG assessment. |
| Compliance | No certification or independent audit. Your organization must do its own LGPD/GDPR assessment. |

## Without Docker

```bash
npm ci
npm run build
```

Serve `dist/` from any static host with HTTPS. Netlify and Cloudflare Pages apply `dist/_headers` automatically. For nginx, start from [`deploy/nginx.conf`](../deploy/nginx.conf). GitHub Pages works through the repository's **Pages** workflow but sends no custom headers; only the policy embedded in the HTML applies. All sites of one account under `user.github.io` share browser storage, so another page of that account could read Scanify data. For sensitive documents, use a dedicated domain and a passcode.

## Update

```bash
git pull
docker compose up -d --build
```

Documents stay on the devices. Open apps show an update notice. Do not change the address: browser data belongs to the old one.

## Check the installation

```bash
curl -I http://localhost:8080/
```

The response must include `Content-Security-Policy` with `connect-src 'self'`.
