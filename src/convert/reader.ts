import type { PDFDocumentProxy } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { toJpeg } from '../core/engine.ts'
import { recognize } from '../export/ocr.ts'
import type { Word } from '../storage/library.ts'
import { t } from '../i18n/index.ts'

/** Leitura de PDF com pdf.js servido pela própria origem. */
export class PasswordNeeded extends Error {
  readonly wrong: boolean
  constructor(wrong: boolean) {
    super(wrong ? t('Senha incorreta.') : t('Este PDF tem senha.'))
    this.wrong = wrong
  }
}

export const MAX_PDF = 150 * 1024 * 1024

export async function openPdf(data: ArrayBuffer, password?: string): Promise<PDFDocumentProxy> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  const base = new URL('pdf/', document.baseURI).href
  try {
    return await pdfjs.getDocument({
      data: new Uint8Array(data.slice(0)), password,
      cMapUrl: `${base}cmaps/`, cMapPacked: true, standardFontDataUrl: `${base}fonts/`, wasmUrl: `${base}wasm/`,
      enableXfa: false,
    }).promise as unknown as PDFDocumentProxy
  } catch (error) {
    const { name, code } = error as { name?: string; code?: number }
    if (name === 'PasswordException') throw new PasswordNeeded(code === 2)
    throw new Error(t('Não consegui abrir este PDF. Ele pode estar danificado.'))
  }
}

export async function renderPage(pdf: PDFDocumentProxy, index: number, maxSide: number): Promise<HTMLCanvasElement> {
  const page = await pdf.getPage(index + 1)
  const natural = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: maxSide / Math.max(natural.width, natural.height) })
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(viewport.width))
  canvas.height = Math.max(1, Math.round(viewport.height))
  // 'print' não depende de quadros de animação: segue mesmo com a aba em segundo plano.
  await page.render({ canvas, viewport, background: '#fff', intent: 'print' }).promise
  page.cleanup()
  return canvas
}

export type PageText = { words: Word[]; width: number; height: number; scanned: boolean }

/** Texto embutido; se a página for só imagem, recorre ao OCR local. */
export async function readPage(pdf: PDFDocumentProxy, index: number, onProgress?: (p: number) => void): Promise<PageText> {
  const page = await pdf.getPage(index + 1)
  const { width, height, transform: v } = page.getViewport({ scale: 1 })
  const content = await page.getTextContent()
  const words: Word[] = []
  for (const item of content.items) {
    if (!('str' in item) || !item.str.trim()) continue
    const [a, b, , , e, f] = item.transform as number[]
    const size = item.height || Math.hypot(a, b)
    // Base da linha do texto no sistema da tela (y para baixo).
    const x = v[0] * e + v[2] * f + v[4], y = v[1] * e + v[3] * f + v[5]
    words.push({ text: item.str, x: x / width, y: (y - size * 0.82) / height, w: item.width / width, h: size / height })
  }
  if (words.reduce((n, w) => n + w.text.trim().length, 0) >= 8) return { words, width, height, scanned: false }
  const canvas = await renderPage(pdf, index, 2400)
  const result = await recognize(await toJpeg(canvas, 0.92), onProgress)
  canvas.width = 0
  return { words: result.words, width, height, scanned: true }
}
