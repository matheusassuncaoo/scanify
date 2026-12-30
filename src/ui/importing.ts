import { importFile } from '../pages.ts'
import type { Doc } from '../storage/library.ts'
import { notify } from './kit.tsx'
import { LOCALE, t } from '../i18n/index.ts'

export const defaultTitle = () => t`Documento ${new Intl.DateTimeFormat(LOCALE, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date()).replace(',', '')}`
export const pageCount = (n: number) => `${n} ${n === 1 ? t('página') : t('páginas')}`
export const IMAGE_TYPES = 'image/jpeg,image/png,image/webp,image/heic,image/heif'

/** Importa em sequência para não estourar a memória do celular. */
export async function importAll(doc: Doc, files: File[], onStep: (text: string) => void) {
  let failed = 0
  for (const [index, file] of files.entries()) {
    onStep(files.length > 1 ? t`Preparando ${index + 1} de ${files.length}…` : t('Preparando…'))
    try {
      if (file.size > 60 * 1024 * 1024) throw new Error('grande demais')
      await importFile(doc, file)
    } catch (error) { console.warn('Importação:', error); failed++ }
  }
  onStep('')
  if (failed) notify(failed === files.length ? t('Não consegui abrir. Use imagens JPG ou PNG de até 60 MB.') : `${failed} ${failed === 1 ? t('arquivo não pôde ser aberto') : t('arquivos não puderam ser abertos')}.`)
  return failed < files.length
}

