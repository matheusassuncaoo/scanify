import { t } from '../i18n/index.ts'
/** Resumo para quem usa. O histórico completo fica em CHANGELOG.md. */
export const NEWS: { version: string; items: string[] }[] = [
  { version: '0.2.0', items: [
    t('Câmera que encontra a folha e fotografa sozinha.'),
    t('Conversão entre PDF, Word, Excel, PowerPoint e imagem.'),
    t('Juntar, dividir, assinar e proteger PDF.'),
    t('Envio protegido, com criptografia pós-quântica.'),
    t('Documentos trancados no aparelho e apagados em 90 dias.'),
    t('Interface em português e inglês.'),
  ] },
]
