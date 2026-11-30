# Scanify

Scanner de documentos livre, com processamento local e interface pensada primeiro para celular. O repositório já contém um protótipo web funcional; os recursos avançados seguem em desenvolvimento.

## Visão

Capturar, ajustar, reconhecer texto e exportar documentos sem enviar o conteúdo a servidores do Scanify. O usuário escolhe quando salvar ou compartilhar um arquivo. O produto inicial será uma PWA mobile first feita com Vite, React e TypeScript, acessível no navegador de celular ou computador. Empacotamento nativo fica condicionado aos testes da versão web.

## Documentação

- [Especificação do produto e plano de entrega](docs/spec.md)
- [Segurança, privacidade e modelo de ameaças](docs/security.md)
- [Design system inicial](docs/design-system.md)

## Estado

**Protótipo inicial.** Já permite abrir a câmera pelo navegador ou câmera nativa do celular, escolher imagens existentes da galeria, reunir várias páginas, girar, ajustar contraste, aplicar preto e branco e baixar JPG ou PDF de imagem. O app pode ser instalado como PWA e seu código está disponível offline após o primeiro carregamento.

**Próximas etapas:** detecção de bordas, recorte/perspectiva, OCR local, PDF pesquisável e assinatura visual. Conversões editáveis de Word e slides e assinaturas eletrônicas verificáveis exigem investigação própria. O PDF atual ainda não contém camada de texto.

## Rodar localmente

Requer Node.js compatível com Vite 8 e npm.

```bash
npm install
npm run dev
```

Abra o endereço indicado pelo Vite. Em produção, a câmera ao vivo exige HTTPS; em desenvolvimento, `localhost` funciona. Para gerar o site estático:

```bash
npm run build
npm run preview
```

Os documentos importados ficam apenas na memória da aba nesta versão. Exporte o resultado antes de fechar ou recarregar a página.

## Princípios

1. Conteúdo dos documentos processado no dispositivo por padrão.
2. Nenhuma conta, upload, analytics, rastreador ou armazenamento no servidor para funções principais.
3. Persistência local opcional e explícita; exportação para arquivo como caminho confiável de backup.
4. Recursos de privacidade descritos com precisão e verificáveis no código e em testes de rede.
5. Código aberto sob licença MIT, com dependências e respectivas licenças auditáveis.
