# Especificação inicial: Scanify

Status: versão 0.2 implementada. Data: 2026-12-27.

> **Situação da 0.2.** F01 a F05, F07 e F08 estão implementados. F06 mudou por decisão do produto: em vez de sessão efêmera, os documentos ficam cifrados no aparelho por **90 dias a partir da digitalização** e depois são apagados. F09 foi implementado com escopo limitado (veja os limites no README). F10 segue fora. A detecção de bordas usa código próprio, não OpenCV.js. **Pendente:** validação em aparelhos Android e iOS reais, Firefox e Safari. As seções abaixo são a proposta original.

## 1. Problema e objetivo

Aplicativos de digitalização frequentemente pedem confiança para lidar com documentos pessoais. O Scanify deve permitir digitalizar e trabalhar com esses documentos com fluxo simples, processamento local e decisões claras sobre persistência e compartilhamento. A ausência de servidor de documentos reduz exposição, mas não constitui, por si só, comprovação de conformidade com a LGPD.

## 2. Plataformas e abordagem

- **Web primeiro:** PWA responsiva construída com Vite, React e TypeScript, servida por HTTPS, instalável quando o navegador permitir e utilizável offline após carregar os recursos locais necessários.
- **Android e iOS:** acesso pelo navegador como alvo inicial. Empacotamento com Capacitor é possibilidade posterior, somente se testes mostrarem necessidade de recursos nativos. Validar câmera, arquivos, memória, OCR e instalação em aparelhos reais.
- **Acessibilidade:** controles por toque, teclado e leitor de tela; alternativa à captura automática; respeito a `prefers-reduced-motion`.
- **Idiomas:** interface em português do Brasil e inglês, detectada pelo idioma do aparelho e ajustável; OCR de português e inglês, com modelos distribuídos junto ao aplicativo ou baixados de fonte declarada somente mediante escolha do usuário.

### Decisão de arquitetura proposta

Aplicação web TypeScript com Vite e React, núcleo de documentos independente da UI e adaptadores separados para câmera, arquivos, OCR e persistência. Build estático, sem backend de documentos. Usar `getUserMedia` para prévia da câmera em contexto seguro, preferindo a câmera traseira quando disponível; oferecer importação de imagem como alternativa. Estudar OpenCV.js ou processamento equivalente para sugerir contorno quadrilateral e correção de perspectiva local, com ajuste manual obrigatório. Iniciar OCR local via Tesseract.js/WebAssembly, empacotando código e modelos para uso offline; medir desempenho e precisão. Se a experiência móvel ficar aquém da meta, testar integrações nativas preservando o contrato do núcleo.

## 3. Fluxo principal

1. Abrir o app e escolher **Escanear** ou **Importar**.
2. Abrir a prévia da câmera com permissão pontual, preferir lente traseira e mostrar enquadramento; capturar uma ou várias páginas, sem upload. Se a câmera não estiver disponível, importar imagens.
3. Identificar a área provável do documento na imagem e sugerir quatro cantos; permitir ajuste manual sempre. Captura automática por estabilidade só entra após teste de precisão e usabilidade.
4. Corrigir perspectiva, rotação, contraste e cor; oferecer desfazer e manter original durante a sessão.
5. Rodar OCR local sob comando do usuário; exibir texto e permitir correções.
6. Reordenar páginas, adicionar anotação ou assinatura visual, conferir resultado.
7. Gerar PDF com camada de texto, PDF somente imagem, JPG/PNG ou texto e acionar o download/compartilhamento permitido pelo navegador e sistema operacional.
8. Se o usuário ativar **Projetos neste dispositivo**, salvar localmente; oferecer exclusão e exportação de backup.

## 4. Requisitos funcionais e aceite

| ID | Prioridade | Requisito | Critério de aceite |
| --- | --- | --- | --- |
| F01 | MVP | Captura/importação de imagens | Abre câmera com permissão, tenta preferir lente traseira, captura foto e aceita imagem do dispositivo; erro e permissão negada têm saída clara. |
| F02 | MVP | Identificação e edição de páginas | Sugere contorno do documento e permite corrigir seus quatro cantos; recorta, gira, reordena e corrige perspectiva sem alterar o arquivo original até a exportação. |
| F03 | MVP | OCR local | OCR de pt-BR/en funciona offline após recursos disponíveis; texto é revisável e não há requisição contendo páginas ou texto. |
| F04 | MVP | PDF e imagem | Exporta PDF multipágina, com opção de camada de texto, e JPG/PNG por página; arquivo abre em leitores comuns. |
| F05 | MVP | Assinatura visual | Desenhar ou inserir imagem de rubrica, posicionar e exportar; interface não a apresenta como assinatura certificada ou verificação de identidade. |
| F06 | MVP | Sessão efêmera | Sem ativar persistência, fechar/limpar a sessão remove projetos da área controlada pelo app; aviso claro de perda. |
| F07 | Pós-MVP | Projetos locais | Opt-in, listagem, exclusão e backup/exportação; app informa limites e riscos do armazenamento do navegador. |
| F08 | Pós-MVP | PDF existente | Importar, visualizar, reordenar, anotar e exportar PDF com testes de arquivos grandes e protegidos. |
| F09 | Pesquisa | DOCX/PPTX | Importação ou exportação editável só após protótipo provar fidelidade, segurança e funcionamento offline. |
| F10 | Pesquisa | Assinatura criptográfica | Especificação própria para identidade, certificados, integridade, formatos e exigências jurídicas. |

## 5. Requisitos não funcionais

- **Privacidade:** zero transmissão do conteúdo do documento, OCR ou chaves para o operador do Scanify. Nenhum SDK de analytics ou anúncios. Telemetria somente se existir futura proposta separada, opt-in e sem documentos.
- **Desempenho:** medir captura, recorte e OCR em aparelhos Android intermediários e iPhone suportado. Meta inicial de interação fluida para documentos A4 de uma página; limites de tamanho e tempo serão definidos por medições, não por promessa antecipada.
- **Offline:** depois da primeira instalação e aquisição explícita de modelos, fluxo principal deve funcionar com rede bloqueada. A web precisa de HTTPS para service worker e APIs sensíveis.
- **Portabilidade:** testar Chrome/Edge, Firefox e Safari atuais; matriz exata de versões será definida ao iniciar implementação.
- **Qualidade:** testes de arquivos de referência, OCR em documentos de qualidade variada, verificação visual, acessibilidade e teste de rede para detectar vazamentos.
- **Transparência:** publicar política de privacidade, inventário de dependências/licenças, modelo de ameaças, processo de relato de vulnerabilidade e builds reproduzíveis quando viável.

## 6. Escopo por entrega

| Etapa | Resultado verificável |
| --- | --- |
| 0. Descoberta | Protótipos web de câmera, detecção de bordas, recorte, OCR offline e download de PDF testados em navegadores de Android, iOS e desktop; decisão de arquitetura baseada em medições. |
| 1. MVP | F01–F06, UI acessível, testes de rede, documentação de privacidade e licença open source. |
| 2. Trabalho local | F07–F08, criptografia opcional de projetos persistidos e backup. |
| 3. Formatos avançados | Prova de conceito DOCX/PPTX; implementar apenas formatos com fidelidade aceitável. |
| 4. Assinatura verificável | Projeto separado, com revisão jurídica e de segurança. |

## 7. Decisões pendentes

1. Licença do código: MIT, conforme `LICENSE` já existente. Licenças das dependências em `licencas.txt`; contribuição em [CONTRIBUTING](../CONTRIBUTING.md).
2. Lançamento: PWA web para Android, iOS e desktop; testar instalação e recursos em cada navegador. App nas lojas fica para decisão posterior.
3. ~~Persistência padrão~~ Decidido: guardar cifrado por 90 dias, com opções de 1, 7 e 30.
4. A assinatura do MVP será apenas visual, com nome e aviso claros.
5. Os formatos Word/slides podem entrar inicialmente como importação de imagens ou PDF; conversão editável precisa de pesquisa.

## Referências técnicas

- [Vite: projeto React + TypeScript](https://vite.dev/guide/)
- [MDN: câmera com `getUserMedia` e contexto seguro](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)
- [OpenCV.js: processamento de frames da câmera](https://docs.opencv.org/4.1.2/dd/d00/tutorial_js_video_display.html)
- [MDN: instalação de PWA](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable)
- [MDN: download de arquivos pelo navegador](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/a)
- [Tesseract.js: OCR em navegador via WebAssembly](https://github.com/naptha/tesseract.js/)
- [ML Kit: reconhecimento de texto no dispositivo](https://developers.google.com/ml-kit/vision/text-recognition/v2/android)
- [PDF.js: visualização de PDF](https://mozilla.github.io/pdf.js/getting_started/)
