# Scanify

**Português** | [English](README.md)

[![CI](https://github.com/matheusassuncaoo/scanify/actions/workflows/ci.yml/badge.svg)](https://github.com/matheusassuncaoo/scanify/actions/workflows/ci.yml) [![MIT](https://img.shields.io/badge/license-MIT-087d78)](LICENSE)

Scanner de documentos e caixa de ferramentas de PDF que funciona inteiro no navegador. Sem conta, sem upload, sem anúncio e sem rastreador. Em português e inglês, conforme o idioma do aparelho. Instala no Android, iPhone e computador e, depois da primeira visita, funciona sem internet.

**[Abrir o app](https://matheusassuncaoo.github.io/scanify/)** | **[Ver como funciona](https://matheusassuncaoo.github.io/scanify/apresentacao.html)**

<p align="center">
  <img src="docs/img/inicio.png" width="24%" alt="Tela inicial com o botão de digitalizar e as ferramentas" />
  <img src="docs/img/documento.png" width="24%" alt="Recibo digitalizado, endireitado e limpo" />
  <img src="docs/img/editor.png" width="24%" alt="Editor de página com filtros" />
  <img src="docs/img/exportar.png" width="24%" alt="Opções de exportação" />
</p>

## O que faz

- **Digitaliza:** câmera ao vivo com detecção de bordas e captura automática; identidade (frente e verso numa folha A4), livro, prova, quadro e slide.
- **Melhora:** recorte pelos quatro cantos, giro, sete filtros, brilho, contraste e assinatura desenhada. A foto original nunca é alterada.
- **Lê:** reconhecimento de texto no aparelho, em português e inglês, com PDF pesquisável.
- **Converte:** Word, Excel, PowerPoint e imagem para PDF, e PDF para Word, Excel, PowerPoint e JPG.
- **Edita PDF:** junta, divide, organiza, gira, apaga páginas, põe marca-d'água, senha (AES-256) e assinatura.
- **Envia protegido:** cifra qualquer arquivo para uma pessoa, com criptografia pós-quântica híbrida (X25519 + ML-KEM-768).
- **Esquece:** os documentos ficam cifrados no aparelho e somem em 90 dias (ou 1, 7 ou 30).

## Como rodar

**Docker**

```bash
git clone https://github.com/matheusassuncaoo/scanify.git
cd scanify
docker compose up -d
```

Abra <http://localhost:8080>. Para outros aparelhos usarem, é preciso HTTPS: veja o [guia de instalação](docs/install.pt-BR.md), com uso pessoal, empresas, órgãos públicos e redes sem internet.

**Node.js 22.18 ou mais novo**

```bash
npm install
npm run build
npm run preview
```

Para desenvolver: `npm run dev`, `npm test` e `npm run lint`.

## Limites

- A conversão de Office mantém texto, estilos básicos, listas, tabelas e imagens. Gráficos, SmartArt e layouts complexos se perdem.
- A assinatura é um desenho, não uma assinatura digital com certificado.
- O navegador pode apagar os dados antes do prazo. O Safari faz isso após 7 dias sem uso em sites não instalados. Exporte o que não pode perder.
- Não houve auditoria de segurança independente. A biblioteca pós-quântica também não tem uma; por ser híbrido, o envio mantém a proteção do X25519 se ela falhar.

## Documentação

[Instalação](docs/install.pt-BR.md) | [Segurança](docs/security.md) | [Privacidade](PRIVACY.md) | [ISO e boas práticas](docs/compliance.md) | [Especificação](docs/spec.md) | [Design system](docs/design-system.md) | [Histórico de versões](CHANGELOG.md)

## Contribuir

Leia [CONTRIBUTING](CONTRIBUTING.md) e o [Código de Conduta](CODE_OF_CONDUCT.md). Falhas de segurança devem ser avisadas em particular, como explica o [SECURITY](SECURITY.md).

## Licença

[MIT](LICENSE), de [Matheus Assunção da Cunha](https://github.com/matheusassuncaoo). As licenças das dependências acompanham cada build em `licencas.txt`. O GSAP, usado só na página de apresentação, tem [licença própria gratuita](https://gsap.com/standard-license).
