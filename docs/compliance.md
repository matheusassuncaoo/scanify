# ISO e boas práticas / ISO and good practices

Autoavaliação de 2026-12-27, versão 0.2.0. **O Scanify não tem certificação ISO.** As normas ISO/IEC 27001 e 27701 certificam a gestão de uma organização, não um programa. Esta página mostra o que o projeto já faz e o que falta. Ela foi feita com base nos temas públicos das normas, sem auditoria nem conferência cláusula a cláusula do texto pago.

*Self-assessment. **Scanify is not ISO certified.** ISO/IEC 27001 and 27701 certify how an organization is managed, not a piece of software. This page maps what the project does and what is missing. It relies on the publicly known topics of each standard, not on an audit or a clause-by-clause check.*

## Situação / Status

| Referência / Reference | O que já existe / In place | O que falta / Missing |
| --- | --- | --- |
| **ISO/IEC 29100** princípios de privacidade / privacy principles | Minimização (nada é coletado), finalidade única, prazo de retenção, exclusão pela própria pessoa, transparência / Minimization, single purpose, retention limit, self-service deletion, transparency | Revisão externa / External review |
| **ISO/IEC 29184** aviso de privacidade / online privacy notices | Aviso curto na primeira visita, detalhes em Ajustes, política completa em PT e EN / Short first-visit notice, details in Settings, full policy in PT and EN | Quem hospeda uma cópia deve pôr seus dados de contato / Whoever hosts a copy must add their own contact |
| **ISO/IEC 27701:2025** gestão de privacidade / privacy management | Registro do que é guardado em [PRIVACY](../PRIVACY.md) / Record of what is stored | Cabe à organização que adotar / Up to the adopting organization |
| **ISO/IEC 27001 e 27002** segurança / security | Criptografia, código de acesso, política de conexões, container sem privilégios, dependências vigiadas, aviso privado de falhas / Encryption, passcode, connection policy, unprivileged container, dependency monitoring, private reporting | Gestão de riscos formal, auditoria, teste de invasão / Formal risk management, audit, penetration test |
| **ISO/IEC 25010** qualidade de software / software quality | Testes automáticos, uso sem internet, instalação portátil / Automated tests, offline use, portable installation | Matriz de aparelhos reais; testes no Safari e Firefox / Real device matrix; Safari and Firefox tests |
| **ISO/IEC 40500** (WCAG) acessibilidade / accessibility | Teclado, rótulos, movimento reduzido, tema claro e escuro / Keyboard, labels, reduced motion, light and dark | Avaliação com pessoas e leitores de tela / Assessment with people and screen readers |
| **ISO/IEC 5230** (OpenChain) licenças / license compliance | Licença MIT, textos de terceiros em cada build, SBOM em SPDX a cada versão / MIT license, third-party texts in each build, SPDX SBOM per release | Programa formal e autodeclaração no OpenChain / Formal program and OpenChain self-certification |
| **ISO/IEC 18974** (OpenChain) segurança de dependências / dependency security | `npm audit` no CI, Dependabot, [SECURITY](../SECURITY.md) | Registro formal de análise de cada vulnerabilidade / Formal record of each vulnerability assessment |

## Cookies

Não há cookies nem tecnologia de rastreamento. O armazenamento local é estritamente necessário ou guarda uma escolha da pessoa, então o app **informa** em vez de pedir consentimento. Se uma cópia adicionar estatísticas ou anúncios, isso muda: será preciso pedir consentimento antes, com recusa tão fácil quanto o aceite. No Brasil, a referência é o [guia de cookies da ANPD](https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/processo-guia-orientativo-cookies-e-protecao-de-dados-pessoais.pdf).

*There are no cookies or tracking technologies. Local storage is strictly necessary or remembers a user choice, so the app **informs** instead of asking for consent. If a copy adds analytics or ads, prior consent becomes necessary, and refusing must be as easy as accepting.*

## Boas práticas open source / Open source practices

- [x] Licença, README, guia de contribuição, código de conduta e política de segurança / License, README, contributing guide, code of conduct, security policy
- [x] Histórico de versões e versionamento semântico / Changelog and semantic versioning
- [x] CI com testes, ações fixadas por hash e permissões mínimas / CI with tests, actions pinned by hash, minimal permissions
- [x] Imagem com SBOM e procedência / Image with SBOM and provenance
- [ ] No GitHub: ativar aviso privado de vulnerabilidade e proteger a branch `main` / On GitHub: enable private vulnerability reporting and protect `main`
- [ ] Segundo mantenedor / Second maintainer
