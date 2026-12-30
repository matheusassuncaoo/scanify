# Design system inicial: Scanify

Status: aplicado na versão 0.2. Data: 2026-12-27. Os valores em uso estão no início de `src/styles.css`, que prevalece sobre a tabela abaixo.

Mudanças em relação à proposta: fonte do sistema da Apple com Inter local nos demais aparelhos; vidro fosco também em cartões e listas, sobre fundo controlado; transições entre telas com View Transitions; ações principais numa barra flutuante ao alcance do polegar. `prefers-reduced-motion` desliga deslocamentos no app e na apresentação.

## Princípios

Interface mobile first, calma e direta, com sensação de fluidez inspirada em interfaces Apple. O visual deve ser próprio do Scanify, sem copiar componentes, ícones ou identidade da Apple. Conteúdo do documento tem prioridade sobre ornamentos. Cada ação importante deve ser legível e acessível mesmo sem transparência ou animação.

## Fundação visual

| Token | Proposta inicial | Uso |
| --- | --- | --- |
| Fonte UI | `system-ui, sans-serif` no protótipo | Evita requisições a servidores de fontes; avaliar fonte local futuramente |
| Corpo | 16 px, line-height 1,5 | Texto principal em mobile |
| Títulos | Escala 20/28/36 px; peso 600–700 | Hierarquia curta e clara |
| Espaçamento | Base de 4 px; passos 8/12/16/24/32 | Ritmo consistente |
| Raio | 12 px em controles, 20 px em painéis, 28 px em superfícies grandes | Formas suaves |
| Área de toque | Mínimo 44 × 44 px | Controles móveis |
| Fundo claro | `#F6F8FB` | Tela principal |
| Texto claro | `#17212B` | Texto sobre superfícies claras |
| Fundo escuro | `#0D131A` | Tema escuro |
| Texto escuro | `#F4F7FA` | Texto sobre superfícies escuras |
| Acento | `#176B80` | Ação primária, foco e estados; validar contraste |

Paleta e contraste são hipóteses. Validar contraste WCAG AA em cada combinação real antes de implementar. Preferir tema automático com opção clara/escura. Estados de erro e sucesso não dependem apenas de cor.

## Glassmorphism

Usar vidro fosco apenas em barras e painéis sobre fundos controlados, com `backdrop-filter` moderado, borda sutil e superfície opaca de fallback. Não aplicar transparência atrás de texto de documento, OCR, formulários, avisos de segurança ou controles críticos. Testar legibilidade em imagens claras e escuras.

## Movimento

Transições de navegação e painéis: cerca de 180–280 ms, com easing suave. Feedback de toque: 100–160 ms. Não animar conteúdo durante captura ou OCR de forma que atrapalhe leitura. Honrar `prefers-reduced-motion` removendo deslocamentos e efeitos contínuos. Mostrar progresso real quando o processamento demorar; evitar animação que sugira conclusão prematura.

## Componentes e telas iniciais

- **Início:** ações Escanear/Importar, explicação curta de processamento local e projetos somente se ativados.
- **Câmera:** moldura e orientação leves, captura grande ao alcance do polegar, opção de captura manual, acesso a páginas capturadas.
- **Editor:** prévia dominante, recorte com alças acessíveis, ajustes reversíveis e histórico de desfazer.
- **OCR:** texto selecionável com indicação de que pode conter erros; comparação simples com a página original.
- **Exportação:** formato, qualidade/tamanho estimado e destino. Descrição explícita de assinatura visual.
- **Privacidade:** status de persistência, apagar projetos e explicação de backup local.

## Critérios de revisão

Testar a 320 px de largura, zoom de 200%, orientação retrato/paisagem, leitor de tela, teclado, alto contraste e movimento reduzido. Medir se o fluxo captura → PDF é concluído sem tutorial. Validar cor, sombra e transparência em aparelhos reais antes de fechar os tokens.
