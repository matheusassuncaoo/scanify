import { decode, toCanvas, toJpeg, toRaster } from '../core/engine.ts'
import { buildDocx } from '../export/docx.ts'
import { buildPdf } from '../export/pdf.ts'
import { toFile } from '../export/share.ts'
import { toLines, toParagraphs, toTable } from './layout.ts'
import { readDocx, readPptx, readXlsx } from './office.ts'
import { buildPptx, buildXlsx } from './ooxml.ts'
import { MAX_PDF, openPdf, readPage, renderPage } from './reader.ts'
import { Typesetter, type Block } from './typeset.ts'
import { t } from '../i18n/index.ts'

/** Conversões de arquivo. Tudo em memória, no dispositivo. */
export type ConvertId = 'pdf-word' | 'pdf-excel' | 'pdf-ppt' | 'pdf-jpg' | 'word-pdf' | 'excel-pdf' | 'ppt-pdf' | 'jpg-pdf'
export type Outcome = { files: File[]; title: string; note?: string }
type Context = { password?: string; onProgress: (fraction: number) => void; cancelled: () => boolean }

export const baseName = (file: File) => file.name.replace(/\.[^.]+$/, '')
class Cancelled extends Error {}

async function eachPage<T>(file: File, { password, onProgress, cancelled }: Context, work: (pdf: Awaited<ReturnType<typeof openPdf>>, index: number, step: (p: number) => void) => Promise<T>) {
  const pdf = await openPdf(await file.arrayBuffer(), password)
  try {
    const out: T[] = []
    for (let i = 0; i < pdf.numPages; i++) {
      if (cancelled()) throw new Cancelled()
      out.push(await work(pdf, i, (p) => onProgress((i + p) / pdf.numPages)))
      onProgress((i + 1) / pdf.numPages)
    }
    return out
  } finally { await pdf.loadingTask.destroy() }
}

const lost = (missing: string) => (missing ? t`Alguns símbolos não existem na fonte do PDF e viraram “?”: ${missing}` : undefined)

export async function convert(id: ConvertId, files: File[], context: Context): Promise<Outcome> {
  const [file] = files
  if (files.some((f) => f.size > MAX_PDF)) throw new Error(t('Use arquivos de até 150 MB.'))
  const title = files.length > 1 ? t`${baseName(file)} e mais ${files.length - 1}` : baseName(file)
  switch (id) {
    case 'pdf-word': {
      const pages = await eachPage(file, context, (pdf, i, step) => readPage(pdf, i, step))
      return { title, files: [toFile(buildDocx(pages.map((p) => toParagraphs(toLines(p.words, p.width / p.height), p.height))), title, 'docx')], note: pages.some((p) => p.scanned) ? t('Páginas sem texto foram lidas por OCR. Confira nomes e números.') : undefined }
    }
    case 'pdf-excel': {
      const pages = await eachPage(file, context, (pdf, i, step) => readPage(pdf, i, step))
      return { title, files: [toFile(buildXlsx(pages.map((p, i) => ({ name: t`Página ${i + 1}`, rows: toTable(toLines(p.words, p.width / p.height)) }))), title, 'xlsx')], note: t('As colunas são deduzidas pelo alinhamento. Confira os valores antes de usar.') }
    }
    case 'pdf-ppt': {
      const slides = await eachPage(file, context, async (pdf, i) => {
        const canvas = await renderPage(pdf, i, 2000)
        const content = await (await pdf.getPage(i + 1)).getTextContent()
        const slide = { jpeg: new Uint8Array(await (await toJpeg(canvas, 0.88)).arrayBuffer()), width: canvas.width, height: canvas.height, text: content.items.map((item) => ('str' in item ? item.str : '')).join(' ').trim() }
        canvas.width = 0
        return slide
      })
      return { title, files: [toFile(buildPptx(slides), title, 'pptx')] }
    }
    case 'pdf-jpg': {
      const images = await eachPage(file, context, async (pdf, i) => {
        const canvas = await renderPage(pdf, i, 2600)
        const blob = await toJpeg(canvas, 0.92)
        canvas.width = 0
        return blob
      })
      return { title, files: images.map((image, i) => toFile(image, images.length > 1 ? `${title} ${i + 1}` : title, 'jpg')) }
    }
    case 'word-pdf': {
      const { paper, blocks } = await readDocx(await file.arrayBuffer())
      const setter = await Typesetter.create(title, paper)
      await setter.flow(blocks)
      const { blob, missing } = await setter.finish()
      return { title, files: [toFile(blob, title, 'pdf')], note: lost(missing) }
    }
    case 'excel-pdf': {
      const sheets = await readXlsx(await file.arrayBuffer())
      const columns = Math.max(...sheets.flatMap((s) => s.rows.map((r) => r.length)))
      const wide = columns > 6
      const setter = await Typesetter.create(title, wide ? { width: 841.89, height: 595.28, margin: 28 } : { width: 595.28, height: 841.89, margin: 36 })
      const size = columns > 14 ? 5.5 : columns > 9 ? 7 : 9
      const blocks = sheets.flatMap(({ name, rows }, index): Block[] => {
        const count = Math.max(...rows.map((r) => r.length))
        const widths = Array.from({ length: count }, (_, c) => Math.min(45, Math.max(5, ...rows.slice(0, 300).map((r) => (r[c]?.text.length ?? 0) + 2))))
        return [
          ...(index ? [{ kind: 'break' } as Block] : []),
          { kind: 'text', runs: [{ text: name, bold: true, size: 14 }], after: 8 },
          { kind: 'table', widths, rows: rows.map((r) => Array.from({ length: count }, (_, c): Block[] => (r[c]?.text ? [{ kind: 'text', align: r[c].number ? 'right' : 'left', runs: [{ text: r[c].text, bold: r[c].bold, size }] }] : []))) },
        ]
      })
      await setter.flow(blocks)
      const { blob, missing } = await setter.finish()
      return { title, files: [toFile(blob, title, 'pdf')], note: lost(missing) }
    }
    case 'ppt-pdf': {
      const { paper, slides } = await readPptx(await file.arrayBuffer())
      const setter = await Typesetter.create(title, paper)
      for (const slide of slides) await setter.slide(slide)
      const { blob, missing } = await setter.finish()
      return { title, files: [toFile(blob, title, 'pdf')], note: lost(missing) }
    }
    case 'jpg-pdf': return { title, files: [toFile(await imagesToPdf(files, title, context.onProgress), title, 'pdf')] }
  }
}

export async function imagesToPdf(files: File[], title: string, onProgress?: (p: number) => void): Promise<Blob> {
  const pages = []
  for (const [i, file] of files.entries()) {
    const bitmap = await decode(file)
    // Fundo branco: PNG transparente não pode virar preto.
    const canvas = toCanvas(toRaster(bitmap, 3400))
    bitmap.close()
    const flat = document.createElement('canvas')
    flat.width = canvas.width
    flat.height = canvas.height
    const context = flat.getContext('2d')!
    context.fillStyle = '#fff'
    context.fillRect(0, 0, flat.width, flat.height)
    context.drawImage(canvas, 0, 0)
    pages.push({ jpeg: await (await toJpeg(flat, 0.92)).arrayBuffer() })
    canvas.width = flat.width = 0
    onProgress?.((i + 1) / files.length)
  }
  return buildPdf(title, pages)
}
