# Contributing / Como contribuir

English or Portuguese, both are fine. / Inglês ou português, como preferir.

## Rules that do not bend / Regras que não mudam

1. Document content never leaves the device. No analytics, remote fonts, CDNs or third-party calls. / O conteúdo dos documentos nunca sai do aparelho.
2. Never attach real documents to issues, tests or pull requests. / Nunca anexe documentos reais.
3. The interface and docs only promise what the code does. / A interface e a documentação só prometem o que o código faz.

## Setup

```bash
npm install
npm run dev
```

Before opening a pull request / Antes de abrir um pull request:

```bash
npm run lint
npm test
npm run build
```

- Keep changes small and explain why. For something large, open an issue first.
- Add a test when you fix a bug or change crypto, storage, conversion or detection.
- New runtime dependencies need a reason, a license compatible with MIT and a bundle size note.
- Test screens at 320 px, with the keyboard, in light and dark themes and with reduced motion.
- Add a line to `CHANGELOG.md` under **Unreleased**.

## Translations

Interface texts live in the code in Portuguese, wrapped in `t('...')`. English is in `src/i18n/en.ts` and, for the showcase page, `src/apresentacao/en.ts`. Use the Portuguese sentence as the key and keep `{0}` placeholders. A test fails when a text has no English version.

To add a language, copy the dictionary, extend `Lang` and `detect` in `src/i18n/index.ts` and add the option in Settings. Please open an issue first.

## License

By contributing you agree that your work is published under the [MIT license](LICENSE).
