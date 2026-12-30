# Segurança e privacidade: proposta inicial

Status: atualizado para a versão 0.2. Data: 2026-12-27. Não houve auditoria externa.

## Como está implementado

| Controle | Implementação |
| --- | --- |
| Sem saída de dados | CSP com `connect-src 'self'`, no HTML e em `_headers`. O service worker também recusa pedidos a outras origens. OCR, fontes e motores são servidos pelo próprio app. |
| Dados em repouso | AES-256-GCM (Web Crypto) com IV único por registro, no IndexedDB. Datas ficam em claro para permitir a limpeza; título, texto e imagens, não. |
| Sem código de acesso | A chave fica no mesmo navegador. Protege pouco contra quem tem o aparelho desbloqueado. |
| Com código de acesso | A chave é guardada apenas cifrada por outra, derivada do código com PBKDF2 (600 mil iterações). Sem o código não há recuperação. |
| Retenção | 90 dias contados da digitalização; abrir ou editar não renova. A limpeza roda ao abrir, antes de listar documentos, e em segundo plano onde há Periodic Background Sync. |
| Envio protegido | Formato `.scanify`: chave híbrida X25519 + ML-KEM-768 (construção X-Wing), HKDF-SHA-256 e AES-256-GCM. A chave secreta fica cifrada no aparelho. O formato **não prova quem enviou** e não oferece sigilo futuro: se a chave secreta vazar, arquivos antigos enviados para ela podem ser abertos. |
| Arquivos importados | Limites de tamanho no leitor de ZIP e de PDF. Nenhum conteúdo importado é inserido como HTML. |

**Verificado em 2026-12-27** no Chromium: envio a outro site bloqueado, uso com o servidor desligado, remoção de documento vencido com suas imagens, recusa de código errado e abertura do PDF protegido só com a senha certa.

### Pós-quântico: o que muda e o que não muda

- **Documentos guardados** usam AES-256, considerado resistente a ataques quânticos conhecidos. Um algoritmo de chave pública não acrescentaria nada ali. O ponto fraco realista é um código de acesso curto.
- **Envio entre pessoas** depende de chave pública, que um computador quântico futuro poderia quebrar em arquivos coletados hoje. Por isso ele é híbrido.
- **PDF com senha** usa AES-256 do próprio formato PDF. A força depende da senha.
- **HTTPS** é negociado entre navegador e servidor, fora do controle do app, e só transporta o código do Scanify.
- A implementação de ML-KEM é a `@noble/post-quantum`, sem auditoria independente até esta data. JavaScript também não garante execução em tempo constante.

O texto abaixo é o modelo de ameaças original.

## Garantia pretendida e limites

O Scanify não terá servidor para receber ou armazenar documentos. Código e modelos podem precisar ser obtidos pela rede na instalação; após instalados, o processamento de conteúdo deve ocorrer no dispositivo. O app não pode impedir que o próprio usuário compartilhe um arquivo, nem controlar backup do sistema, malware no aparelho, extensões do navegador, captura de tela ou aplicações que abram o documento exportado.

Na web, **mesma origem não significa somente o dono do aparelho**: qualquer pessoa com acesso ao perfil desbloqueado do navegador poderá abrir dados persistidos. Um site comprometido ou script malicioso na origem também pode ler dados acessíveis ao app, inclusive após desbloqueio. Armazenamento local e criptografia reduzem riscos específicos, não prometem isolamento absoluto.

## Fluxo de dados

| Dados | Entrada | Processamento | Saída/retenção |
| --- | --- | --- | --- |
| Imagens/documentos | Câmera ou seletor de arquivos | Memória local, transformação e OCR | Exportação escolhida; cifrada no aparelho por até 90 dias |
| Texto OCR | Gerado no dispositivo | Revisão e camada de texto | No PDF/texto exportado; cifrado junto com o documento |
| Chaves/senha | Criadas ou informadas no dispositivo | Criptografia/descriptografia local | Nunca enviadas; não registrar em logs |
| Código/modelos OCR | Build publicado pelo projeto | Cache de recursos do app | Sem embutir documentos no cache de recursos |

## Controles obrigatórios

1. Servir por HTTPS; políticas CSP estritas, sem scripts de terceiros, sem `eval`, revisão de dependências e pinagem de versões. Impedir conteúdo ativo de arquivos importados e tratar nomes/metadados como não confiáveis.
2. Desabilitar logs com conteúdo, URLs contendo texto, rastreadores, SDKs de anúncios e relatórios automáticos de erro com anexos. Verificar tráfego com documentos sintéticos em CI e manualmente.
3. Pedir câmera apenas no momento de uso. Usar seletor de arquivos do sistema. Não solicitar acesso amplo à galeria ou contatos.
4. Aplicar limites de tamanho, páginas, memória e tempo a PDFs/imagens malformados; processar em worker quando possível. Exibir erro recuperável.
5. Separar cache do aplicativo (service worker) de documentos de trabalho. Não colocar conteúdo sensível em Cache API, `localStorage`, URL, histórico, analytics ou clipboard sem ação explícita.
6. Para projetos persistidos na web, avaliar IndexedDB/OPFS e criptografia antes de lançar. O navegador pode apagar dados por quota, modo privado ou ação do usuário; exportação de backup é essencial.
7. Oferecer **Apagar projetos locais** e exclusão por projeto. Documentar que apagar no app não garante eliminação de backups do sistema ou blocos físicos já gravados.
8. Publicar política de privacidade e matriz de permissões por plataforma; revisar LGPD com profissional qualificado antes da distribuição pública. Não alegar certificação ou conformidade auditada sem evidência.

## Criptografia

Para projetos locais persistidos, a proposta é criptografia autenticada **AES-256-GCM** com chave gerada no dispositivo; usar IV único por operação e formato versionado para permitir migração. Na web, Web Crypto é a base. Se a chave depender de senha, derivá-la com KDF apropriado e parâmetros medidos nos dispositivos suportados; não guardar senha ou chave em claro junto ao conteúdo. Em móvel, avaliar armazenamento de chave no Keychain/Android Keystore. A escolha concreta, recuperação, perda de senha e integração entre plataformas exigem projeto e teste antes do recurso ser prometido.

*(Decisão original, revista na 0.2 com a chegada do envio protegido.)* Criptografia **pós-quântica** não resolve o problema principal aqui. ML-KEM é mecanismo de estabelecimento de chave entre partes; o produto inicial não troca chaves com servidor. Priorizar criptografia simétrica consolidada, segurança do código, isolamento e modelo de chaves. Reavaliar padrões pós-quânticos somente se surgir sincronização ou compartilhamento criptográfico entre usuários.

## Ameaças prioritárias

| Ameaça | Mitigação proposta | Risco residual |
| --- | --- | --- |
| Upload acidental por dependência/telemetria | Sem terceiros no runtime; testes de rede; revisão de build | Código comprometido na distribuição |
| XSS/código injetado | CSP, sanitização, sem HTML de documento, dependências revisadas | Origem comprometida ou falha desconhecida |
| Acesso ao perfil/aparelho desbloqueado | Prazo de retenção e código de acesso opcional | Conteúdo aberto em memória e exportações |
| Outro site na mesma origem (ex.: outros projetos em `usuario.github.io`) | Código de acesso, que cifra a chave; domínio próprio | Sem código de acesso, uma página da mesma origem pode ler os documentos |
| Perda de dados do navegador | Backup/exportação, aviso de quota e persistência | Usuário não exporta backup |
| Arquivo malicioso ou bomba de memória | Limites, workers, parsers atualizados, corpus de testes | Vulnerabilidade em parser/codec |
| Exposição em arquivo compartilhado | Fluxo de confirmação de exportação e nome neutro | App receptor e backup fora do controle do Scanify |

## LGPD e assinatura

Processar localmente continua sendo tratamento de dados pessoais; a avaliação jurídica depende de quem opera o produto e dos fluxos reais. Publicar o código não demonstra conformidade. A função de desenhar rubrica ou inserir imagem no PDF é uma **marca visual**; não fornece identificação forte, integridade verificável ou assinatura eletrônica qualificada. Uma assinatura digital verificável requer especificação própria e não será anunciada no MVP.

## Referências

- [ANPD: guia de segurança para agentes de pequeno porte](https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/guia-orientativo-sobre-seguranca-da-informacao-para-agentes-de-tratamento-de-pequeno-porte)
- [ANPD: regulamento de agentes de pequeno porte](https://www.gov.br/anpd/pt-br/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd/resolucao-cd-anpd-no-2-de-27-de-janeiro-de-2022)
- [MDN: persistência e remoção do armazenamento web](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)
- [MDN: OPFS e limites do navegador](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system)
- [MDN: Web Crypto](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto)
- [MDN: Content Security Policy](https://developer.mozilla.org/en-US/docs/Web/Security/Practical_implementation_guides/CSP)
- [NIST: padrões de criptografia pós-quântica](https://csrc.nist.gov/news/2024/postquantum-cryptography-fips-approved)
- [Lei 14.063/2020: modalidades de assinatura eletrônica](https://www.planalto.gov.br/ccivil_03/_ato2019-2022/2020/lei/l14063.htm)
