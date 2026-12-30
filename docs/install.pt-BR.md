# Instalação

[English](install.md)

O servidor do Scanify só entrega os arquivos do app. **Nenhum documento passa por ele**, então não há banco de dados, backup de documentos nem conta de usuário para administrar.

A câmera, a instalação e o modo offline exigem **HTTPS**. A única exceção é `localhost`, no próprio computador.

## Só para mim, neste computador

```bash
docker compose up -d
```

Abra <http://localhost:8080>. Outra porta: `SCANIFY_PORT=9000 docker compose up -d`. Essa porta só responde ao próprio computador.

## Para celular, família ou equipe, com domínio

Aponte o domínio para o servidor, libere as portas 80 e 443 e rode:

```bash
SCANIFY_DOMAIN=scanify.exemplo.com docker compose --profile https up -d
```

O Caddy obtém e renova o certificado sozinho.

## Órgãos públicos e empresas

**Rede interna com certificado próprio.** Em `deploy/Caddyfile`, troque `encode` por:

```
encode
tls /certs/scanify.crt /certs/scanify.key
```

Em `compose.yaml`, no serviço `https`, adicione o volume `./certs:/certs:ro`. Os aparelhos precisam confiar na autoridade certificadora da organização.

**Proxy já existente.** Encaminhe para `http://127.0.0.1:8080` e preserve os cabeçalhos da resposta, principalmente `Content-Security-Policy`. Para isolar melhor, use um subdomínio exclusivo: dados do navegador são compartilhados por todas as páginas do mesmo domínio.

**Rede sem internet.** Numa máquina conectada:

```bash
docker compose build
docker save scanify:local | gzip > scanify.tar.gz
sha256sum scanify.tar.gz
```

Na máquina isolada, confira o hash e rode:

```bash
docker load < scanify.tar.gz
docker compose up -d --no-build
```

**O que avaliar antes de adotar**

| Tema | Situação |
| --- | --- |
| Tratamento de dados | Acontece no aparelho de quem usa. O servidor vê o endereço IP de quem baixa o app, mas não o registra. O proxy HTTPS pode ter registro próprio. |
| Retenção | 90 dias por padrão, ajustável por pessoa. Não há política central: a organização não consegue impor prazo ou código de acesso. |
| Guarda oficial | O Scanify não substitui sistema de gestão de documentos. Exporte para o sistema oficial. |
| Assinatura | Só visual. Não atende a atos que exigem assinatura avançada ou qualificada (Lei 14.063/2020). |
| Computador compartilhado | Use perfis separados no sistema ou no navegador, código de acesso e prazo de 1 dia. |
| Acessibilidade | Feito com teclado e leitor de tela em mente, mas sem avaliação formal de eMAG ou WCAG. |
| Conformidade | Sem certificação nem auditoria independente. A avaliação de LGPD e de impacto cabe ao órgão. |

## Sem Docker

```bash
npm ci
npm run build
```

Publique a pasta `dist/` em qualquer servidor estático com HTTPS. Netlify e Cloudflare Pages aplicam `dist/_headers` sozinhos. No nginx, use [`deploy/nginx.conf`](../deploy/nginx.conf) como base. O GitHub Pages funciona pelo fluxo **Pages** do repositório, mas não envia cabeçalhos: vale apenas a política embutida no HTML. Todos os sites de uma mesma conta em `usuario.github.io` dividem o armazenamento do navegador: outra página da conta poderia ler os dados do Scanify. Para documentos sensíveis, use um domínio só para ele e um código de acesso.

## Atualizar

```bash
git pull
docker compose up -d --build
```

Os documentos continuam nos aparelhos. Quem estiver com o app aberto vê o aviso **Nova versão disponível**. Não mude o endereço: os dados do navegador pertencem ao endereço antigo.

## Conferir a instalação

```bash
curl -I http://localhost:8080/
```

A resposta deve ter `Content-Security-Policy` com `connect-src 'self'`. Na página `/apresentacao.html`, o botão **Tentar vazar um dado** deve ser barrado.
