import { recognize } from '../export/ocr.ts'
import { getDoc, readBlob, updatePage } from '../storage/library.ts'

/** Reconhece as páginas que ainda não têm texto. `cancelled` é consultado entre páginas. */
export async function recognizeDoc(docId: string, onProgress: (fraction: number) => void, cancelled: () => boolean) {
  const missing = getDoc(docId)?.pages.filter((page) => !page.ocr) ?? []
  for (const [index, page] of missing.entries()) {
    if (cancelled()) return
    const ocr = await recognize(await readBlob(docId, page.id, 'final'), (p) => onProgress((index + p) / missing.length))
    // Se a página foi editada durante a leitura, o resultado já não vale.
    if (getDoc(docId)?.pages.find((p) => p.id === page.id)?.rev === page.rev) await updatePage(docId, page.id, { ocr })
  }
}
