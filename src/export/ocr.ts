import type { Worker as OcrWorker } from 'tesseract.js'
import type { Word } from '../storage/library.ts'
import { t } from '../i18n/index.ts'

/** OCR no dispositivo. Motor e idiomas são servidos pelo próprio app (public/ocr), nunca por CDN. */
let worker: Promise<OcrWorker> | null = null
let idle = 0
let report: ((progress: number) => void) | undefined

// Módulo WASM mínimo com uma instrução SIMD: valida só onde há suporte.
const hasSimd = () => WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]))

function start(): Promise<OcrWorker> {
  worker ??= (async () => {
    const { createWorker, OEM, PSM } = await import('tesseract.js')
    const base = new URL('ocr/', document.baseURI).href
    const engine = await createWorker(['por', 'eng'], OEM.LSTM_ONLY, {
      workerPath: `${base}worker.min.js`,
      corePath: `${base}${hasSimd() ? 'tesseract-core-simd-lstm' : 'tesseract-core-lstm'}.wasm.js`,
      langPath: base.replace(/\/$/, ''),
      workerBlobURL: false,
      cacheMethod: 'none',
      logger: ({ status, progress }) => { if (status === 'recognizing text') report?.(progress) },
    })
    // O padrão da biblioteca (bloco único) pula tabelas com linhas.
    await engine.setParameters({ tessedit_pageseg_mode: PSM.AUTO })
    return engine
  })()
  worker.catch(() => { worker = null })
  return worker
}

export async function recognize(image: Blob, onProgress?: (progress: number) => void): Promise<{ text: string; words: Word[] }> {
  window.clearTimeout(idle)
  report = onProgress
  try {
    const engine = await start()
    const bitmap = await createImageBitmap(image)
    const { width, height } = bitmap
    bitmap.close()
    const { data } = await engine.recognize(image, {}, { text: true, blocks: true })
    const words: Word[] = []
    for (const block of data.blocks ?? []) for (const paragraph of block.paragraphs) for (const line of paragraph.lines) {
      // Altura da linha para todas as palavras: seleção uniforme no PDF.
      const { y0, y1 } = line.bbox
      for (const { text, bbox, confidence } of line.words) {
        if (confidence > 20 && text.trim()) words.push({ text, x: bbox.x0 / width, y: y0 / height, w: (bbox.x1 - bbox.x0) / width, h: (y1 - y0) / height })
      }
    }
    return { text: data.text.trim(), words }
  } catch {
    throw new Error(t('Não foi possível reconhecer o texto. Se for o primeiro uso, conecte-se uma vez para o app terminar de instalar.'))
  } finally {
    report = undefined
    // O motor ocupa bastante memória; libera após um minuto parado.
    idle = window.setTimeout(() => { worker?.then((w) => w.terminate()).catch(() => undefined); worker = null }, 60_000)
  }
}
