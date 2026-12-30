# Changelog / Histórico de versões

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions: [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.2.0] - 2026-12-30

### Added / Novidades

- Câmera com detecção de bordas, captura automática e modos identidade, livro, prova, quadro e slide.
- Sete filtros, recorte por quatro cantos, assinatura desenhada e texto reconhecido no aparelho.
- Conversão entre PDF, Word, Excel, PowerPoint e imagem.
- Edição de PDF: juntar, dividir, organizar, girar, apagar, marca-d'água, senha e assinatura.
- Envio protegido com criptografia híbrida pós-quântica (X25519 + ML-KEM-768).
- Documentos cifrados no aparelho, com prazo de 90 dias e código de acesso opcional.
- Interface em português e inglês, escolhida pelo idioma do aparelho e ajustável.
- Aviso único sobre o que fica guardado no aparelho. Não há cookies.
- Novo visual com vidro fosco, tema claro e escuro e animações.
- Página de apresentação, imagem de container e guias de instalação.

### Changed / Mudanças

- Os documentos passam a ficar guardados no aparelho até o prazo. Antes, sumiam ao fechar a aba.

### Fixed / Correções

- Imagens dentro do ZIP saíam com data de 01/01/1980. Agora levam a data e a hora da exportação.
- Word, Excel e PowerPoint gerados pelo app agora têm data de criação nas propriedades.
- O nome do arquivo mantém a data legível: "Documento 28-12 19h45".
- A lista de documentos mostra dia, mês, ano e hora, no formato do idioma escolhido.
- Os textos não usam mais pontinhos como separador.

## [0.1.0] - 2026-11-29

- Protótipo com câmera, galeria e exportação simples.

[Unreleased]: https://github.com/matheusassuncaoo/scanify/commits/main
