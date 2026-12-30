import type { PDFDocument, PDFPage } from '@cantoo/pdf-lib'
import type { Signature } from '../storage/library.ts'
import { t } from '../i18n/index.ts'

/** Edição que copia as páginas originais: texto, vetores e imagens não são recomprimidos. */
export type Source = { data: ArrayBuffer; password?: string }
export type PageRef = { source: number; index: number; turn: number; signature?: Signature }
export type EditOptions = { title: string; watermark?: string; password?: string }

/** Ponto visto na tela (0–1, y para baixo) convertido para o espaço da página, considerando a rotação. */
export function toUser(x: number, y: number, rotation: number, box: { x: number; y: number; width: number; height: number }) {
  const turn = ((rotation % 360) + 360) % 360
  const [u, v] = turn === 90 ? [y, x] : turn === 180 ? [1 - x, y] : turn === 270 ? [1 - y, 1 - x] : [x, 1 - y]
  return { x: box.x + u * box.width, y: box.y + v * box.height }
}

export async function composePdf(sources: Source[], pages: PageRef[], options: EditOptions): Promise<Blob> {
  const lib = await import('@cantoo/pdf-lib')
  const out = await lib.PDFDocument.create()
  out.setTitle(options.title)
  out.setProducer('Scanify')
  out.setCreator('Scanify')
  const opened = new Map<number, PDFDocument>()
  const added: PDFPage[] = []
  for (const ref of pages) {
    let source = opened.get(ref.source)
    if (!source) {
      const { data, password } = sources[ref.source]
      try {
        source = await lib.PDFDocument.load(data.slice(0), { password, updateMetadata: false })
      } catch { throw new Error(t('Este PDF usa um recurso que não consigo editar. Tente PDF para JPG.')) }
      opened.set(ref.source, source)
    }
    const [page] = await out.copyPages(source, [ref.index])
    out.addPage(page)
    page.setRotation(lib.degrees((page.getRotation().angle + ref.turn) % 360))
    added.push(page)
  }

  const font = options.watermark ? await out.embedFont(lib.StandardFonts.HelveticaBold) : null
  for (const [i, page] of added.entries()) {
    const box = page.getCropBox()
    const angle = page.getRotation().angle
    const sideways = Math.abs(angle % 180) === 90
    const width = sideways ? box.height : box.width, height = sideways ? box.width : box.height

    if (font && options.watermark) {
      const charset = new Set(font.getCharacterSet())
      const text = [...options.watermark].filter((c) => charset.has(c.codePointAt(0)!)).join('')
      const diagonal = Math.hypot(width, height)
      const size = Math.min(diagonal * 0.09, (diagonal * 0.68) / font.widthOfTextAtSize(text, 1))
      const length = font.widthOfTextAtSize(text, size)
      const dx = width / diagonal, dy = -height / diagonal
      // Centro da página, recuado meio texto e deslocado para centralizar a altura.
      const start = toUser(0.5 - (dx * length) / 2 / width - (dy * size * 0.35) / width, 0.5 - (dy * length) / 2 / height + (dx * size * 0.35) / height, angle, box)
      page.drawText(text, { x: start.x, y: start.y, size, font, rotate: lib.degrees((Math.atan2(-dy, dx) * 180) / Math.PI + angle), color: lib.rgb(0.4, 0.45, 0.5), opacity: 0.28 })
    }

    const signature = pages[i].signature
    if (signature) {
      const [r, g, b] = [1, 3, 5].map((k) => parseInt(signature.ink.slice(k, k + 2), 16) / 255)
      const ops = [lib.pushGraphicsState(), lib.setStrokingRgbColor(r, g, b), lib.setLineWidth(signature.width * Math.max(width, height)), lib.setLineCap(lib.LineCapStyle.Round), lib.setLineJoin(lib.LineJoinStyle.Round)]
      for (const stroke of signature.strokes) {
        stroke.forEach(([x, y], n) => { const p = toUser(x, y, angle, box); ops.push(n ? lib.lineTo(p.x, p.y) : lib.moveTo(p.x, p.y)) })
        if (stroke.length === 1) { const p = toUser(stroke[0][0], stroke[0][1], angle, box); ops.push(lib.lineTo(p.x + 0.1, p.y)) }
        ops.push(lib.stroke())
      }
      page.pushOperators(...ops, lib.popGraphicsState())
    }
  }
  if (options.password) out.encrypt({ userPassword: options.password, ownerPassword: options.password })
  return new Blob([new Uint8Array(await out.save())], { type: 'application/pdf' })
}
