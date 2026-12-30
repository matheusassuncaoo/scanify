import { scanInto } from '../pages.ts'
import { createDoc, getDoc } from '../storage/library.ts'
import { openPdf, renderPage } from './reader.ts'
import { t } from '../i18n/index.ts'

/** Guarda um PDF na biblioteca, com cada página como imagem. */
export async function importPdf(file: File, title: string, onStep: (at: number, total: number) => void) {
  const pdf = await openPdf(await file.arrayBuffer())
  const doc = createDoc(title.slice(0, 80))
  try {
    for (let i = 0; i < pdf.numPages; i++) {
      onStep(i + 1, pdf.numPages)
      const canvas = await renderPage(pdf, i, 2600)
      await scanInto(doc, canvas, { quad: null, filter: 'original' })
      canvas.width = 0
    }
  } finally { await pdf.loadingTask.destroy() }
  if (!getDoc(doc.id)) throw new Error(t('Este PDF não tem páginas.'))
  return doc.id
}
