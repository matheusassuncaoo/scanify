# Scanify

Scanner de documentos livre, com processamento local e interface pensada primeiro para celular. Este repositório está na fase de especificação; ainda não há aplicativo funcional.

## Visão

Capturar, ajustar, reconhecer texto e exportar documentos sem enviar o conteúdo a servidores do Scanify. O usuário escolhe quando salvar ou compartilhar um arquivo. A versão web será uma PWA; Android e iOS poderão usar o mesmo núcleo de interface e processamento, com integrações nativas quando fizer sentido.

## Documentação

- [Especificação do produto e plano de entrega](docs/spec.md)
- [Segurança, privacidade e modelo de ameaças](docs/security.md)
- [Design system inicial](docs/design-system.md)

## Estado

**Viável, com escopo progressivo.** O primeiro produto deverá cobrir câmera/importação, recorte, correção de perspectiva, páginas múltiplas, OCR local, PDF pesquisável, exportação de imagem e anotação/assinatura visual. Conversões editáveis de Word e slides e assinaturas eletrônicas com identidade verificável exigem etapas posteriores e investigação própria.

## Princípios

1. Conteúdo dos documentos processado no dispositivo por padrão.
2. Nenhuma conta, upload, analytics, rastreador ou armazenamento no servidor para funções principais.
3. Persistência local opcional e explícita; exportação para arquivo como caminho confiável de backup.
4. Recursos de privacidade descritos com precisão e verificáveis no código e em testes de rede.
5. Código aberto, dependências auditáveis e licença definida antes da primeira distribuição.
