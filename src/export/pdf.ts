import type { Word } from '../storage/library.ts'
import { t } from '../i18n/index.ts'

export type PdfPage = { jpeg: ArrayBuffer; words?: Word[] }

const A4 = [595.28, 841.89] as const

/** PDF A4 com a imagem e, quando houver OCR, uma camada de texto invisível e pesquisável. */
export async function buildPdf(title: string, pages: PdfPage[]): Promise<Blob> {
  const { PDFDocument, StandardFonts, TextRenderingMode, beginText, endText, popGraphicsState, pushGraphicsState, setFontAndSize, setCharacterSqueeze, setTextMatrix, setTextRenderingMode, showText } = await import('@cantoo/pdf-lib')
  const pdf = await PDFDocument.create()
  pdf.setTitle(title)
  pdf.setProducer('Scanify')
  pdf.setCreator('Scanify')
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const charset = new Set(font.getCharacterSet())

  for (const { jpeg, words } of pages) {
    const image = await pdf.embedJpg(jpeg)
    const landscape = image.width > image.height
    const width = landscape ? A4[1] : A4[0], height = landscape ? A4[0] : A4[1]
    const fit = Math.min(width / image.width, height / image.height)
    // Folhas com proporção de A4 ocupam a página toda; as demais ganham margem.
    const covers = Math.abs((image.width / image.height) / (width / height) - 1) < 0.03
    const w = covers ? width : image.width * fit * 0.94, h = covers ? height : image.height * fit * 0.94
    const x = (width - w) / 2, y = (height - h) / 2
    const page = pdf.addPage([width, height])
    page.drawImage(image, { x, y, width: w, height: h })
    if (!words?.length) continue
    const fontKey = page.node.newFontDictionary(t('Texto'), font.ref)
    page.pushOperators(pushGraphicsState(), beginText(), setTextRenderingMode(TextRenderingMode.Invisible))
    for (const word of words) {
      const text = [...word.text].filter((c) => charset.has(c.codePointAt(0)!)).join('')
      const size = word.h * h
      if (!text || size < 1) continue
      const natural = font.widthOfTextAtSize(text, size)
      page.pushOperators(
        setFontAndSize(fontKey, size),
        setCharacterSqueeze(((word.w * w) / natural) * 100),
        setTextMatrix(1, 0, 0, 1, x + word.x * w, y + h - (word.y + word.h * 0.85) * h),
        showText(font.encodeText(`${text} `)),
      )
    }
    page.pushOperators(endText(), popGraphicsState())
  }
  return new Blob([new Uint8Array(await pdf.save())], { type: 'application/pdf' })
}
