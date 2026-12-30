# Scanify

[Português](README.pt-BR.md) | **English**

[![CI](https://github.com/matheusassuncaoo/scanify/actions/workflows/ci.yml/badge.svg)](https://github.com/matheusassuncaoo/scanify/actions/workflows/ci.yml) [![MIT](https://img.shields.io/badge/license-MIT-087d78)](LICENSE)

A document scanner and PDF toolbox that runs entirely in your browser. No account, no upload, no ads, no trackers. Install it as a PWA on Android, iPhone or desktop; after the first visit it works offline.

**[Open the app](https://matheusassuncaoo.github.io/scanify/)** | **[See how it works](https://matheusassuncaoo.github.io/scanify/apresentacao.html)**

<p align="center">
  <img src="docs/img/inicio.png" width="24%" alt="Home screen with the scan button and tools" />
  <img src="docs/img/documento.png" width="24%" alt="A scanned receipt, straightened and cleaned" />
  <img src="docs/img/editor.png" width="24%" alt="Page editor with filters" />
  <img src="docs/img/exportar.png" width="24%" alt="Export options" />
</p>

> The interface follows your device language: Brazilian Portuguese or English. Text recognition covers both. [More translations are welcome](CONTRIBUTING.md#translations).

## Features

- **Scan:** live camera with edge detection and auto capture; ID cards (front and back on one A4 sheet), books, exams, whiteboards and slides.
- **Improve:** four-corner crop, rotation, seven filters, brightness, contrast, hand-drawn signature. The original photo is never changed.
- **Read:** on-device OCR, editable text, searchable PDF.
- **Convert:** Word, Excel, PowerPoint and images to PDF; PDF to Word, Excel, PowerPoint and JPG.
- **Edit PDF:** merge, split, organize, rotate, delete pages, watermark, password (AES-256), sign.
- **Send protected:** encrypt any file for one person using hybrid post-quantum cryptography (X25519 + ML-KEM-768).
- **Forget:** documents are encrypted on the device and deleted after 90 days (or 1, 7 or 30).

## Run it

**Docker**

```bash
git clone https://github.com/matheusassuncaoo/scanify.git
cd scanify
docker compose up -d
```

Open <http://localhost:8080>. To serve other devices you need HTTPS: see the [installation guide](docs/install.md), which covers personal use, organizations, public agencies and air-gapped networks.

**Node.js 22.18+**

```bash
npm install
npm run build
npm run preview
```

## Know the limits

- Office conversion keeps text, basic styles, lists, tables and images. Charts, SmartArt and complex layouts are lost.
- The signature is a drawing, not a certified digital signature.
- Browsers may evict local data early. Safari does so after 7 days without use for sites that are not installed. Export what you cannot lose.
- There has been no independent security audit. The post-quantum library has not been independently audited either; the hybrid design keeps classical X25519 protection if it fails.

## Documentation

[Installation](docs/install.md) | [Security model](docs/security.md) | [Privacy](PRIVACY.md) | [ISO and good practices](docs/compliance.md) | [Specification](docs/spec.md) | [Design system](docs/design-system.md) | [Changelog](CHANGELOG.md)

## Contributing

Read [CONTRIBUTING](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Report vulnerabilities privately, as described in [SECURITY](SECURITY.md).

## License

[MIT](LICENSE), by [Matheus Assunção da Cunha](https://github.com/matheusassuncaoo). Dependency licenses are bundled with every build in `licencas.txt`. GSAP, used only on the showcase page, has its own [no-charge license](https://gsap.com/standard-license).
