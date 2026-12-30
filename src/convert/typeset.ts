import type { PDFDocument, PDFFont, PDFImage, PDFPage } from '@cantoo/pdf-lib'

/** Diagramador simples: blocos de texto, tabelas e imagens viram páginas de PDF. */
export type Run = { text: string; bold?: boolean; italic?: boolean; size?: number; color?: string; underline?: boolean }
export type Image = { data: Uint8Array; width: number; height: number }
export type Block =
  | { kind: 'text'; runs: Run[]; align?: 'left' | 'center' | 'right'; indent?: number; bullet?: string; before?: number; after?: number }
  | { kind: 'table'; rows: Block[][][]; widths?: number[] }
  | { kind: 'image'; image: Image }
  | { kind: 'break' }
export type Paper = { width: number; height: number; margin: number }
export type Slide = { background?: string; items: { x: number; y: number; w: number; h: number; fill?: string; anchor?: 'top' | 'middle' | 'bottom'; blocks: Block[]; image?: Image }[] }

type Piece = { text: string; font: PDFFont; size: number; color: string; underline?: boolean; width: number }
type LineOf = { pieces: Piece[]; width: number; height: number }

export class Typesetter {
  private pages: PDFPage[] = []
  private y = 0
  private missing = new Set<string>()
  private images = new Map<Uint8Array, PDFImage | null>()

  private lib: typeof import('@cantoo/pdf-lib')
  private pdf: PDFDocument
  private fonts: PDFFont[]
  private charset: Set<number>
  private paper: Paper

  private constructor(lib: typeof import('@cantoo/pdf-lib'), pdf: PDFDocument, fonts: PDFFont[], charset: Set<number>, paper: Paper) {
    this.lib = lib
    this.pdf = pdf
    this.fonts = fonts
    this.charset = charset
    this.paper = paper
  }

  static async create(title: string, paper: Paper) {
    const lib = await import('@cantoo/pdf-lib')
    const pdf = await lib.PDFDocument.create()
    pdf.setTitle(title)
    pdf.setProducer('Scanify')
    pdf.setCreator('Scanify')
    const { Helvetica, HelveticaBold, HelveticaOblique, HelveticaBoldOblique } = lib.StandardFonts
    const fonts = await Promise.all([Helvetica, HelveticaBold, HelveticaOblique, HelveticaBoldOblique].map((name) => pdf.embedFont(name)))
    return new Typesetter(lib, pdf, fonts, new Set(fonts[0].getCharacterSet()), paper)
  }

  private clean(text: string) {
    return [...text.normalize('NFC').replace(/\t/g, '    ').replace(/[\u00a0\u2007\u202f]/g, ' ').replace(/[\u200b-\u200d\ufeff\u00ad\r]/g, '').replace(/[\u2010\u2011]/g, '-').replace(/[\uf0b7\u25cf\u25aa]/g, '•')]
      .map((c) => { if (c === '\n' || this.charset.has(c.codePointAt(0)!)) return c; this.missing.add(c); return '?' }).join('')
  }

  private color(hex = '000000') {
    const clean = /^[0-9a-f]{6}$/i.test(hex) ? hex : '000000'
    return this.lib.rgb(...[0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16) / 255) as [number, number, number])
  }

  private wrap(runs: Run[], width: number): LineOf[] {
    const lines: LineOf[] = []
    let line: LineOf = { pieces: [], width: 0, height: 0 }
    const push = () => { lines.push(line); line = { pieces: [], width: 0, height: 0 } }
    let size = 11
    for (const run of runs) {
      size = Math.min(200, Math.max(4, run.size ?? 11))
      const font = this.fonts[(run.bold ? 1 : 0) + (run.italic ? 2 : 0)]
      const add = (text: string) => {
        const w = font.widthOfTextAtSize(text, size)
        line.pieces.push({ text, font, size, color: run.color ?? '000000', underline: run.underline, width: w })
        line.width += w
        line.height = Math.max(line.height, size * 1.22)
      }
      for (const token of this.clean(run.text).split(/(\n| +)/)) {
        if (!token) continue
        if (token === '\n') { line.height ||= size * 1.22; push(); continue }
        const w = font.widthOfTextAtSize(token, size)
        if (line.width + w <= width || token.startsWith(' ')) { if (line.width + w <= width) add(token); continue }
        if (line.width) push()
        // Palavra maior que a coluna: quebra por letra.
        let part = ''
        for (const c of token) {
          if (part && font.widthOfTextAtSize(part + c, size) > width) { add(part); push(); part = '' }
          part += c
        }
        add(part)
      }
    }
    line.height ||= size * 1.22
    lines.push(line)
    return lines
  }

  private newPage() {
    this.pages.push(this.pdf.addPage([this.paper.width, this.paper.height]))
    this.y = this.paper.height - this.paper.margin
  }

  private drawLine(line: LineOf, x: number, top: number) {
    const base = top - line.height * 0.8
    for (const p of line.pieces) {
      this.pages.at(-1)!.drawText(p.text, { x, y: base, size: p.size, font: p.font, color: this.color(p.color) })
      if (p.underline) this.pages.at(-1)!.drawLine({ start: { x, y: base - p.size * 0.12 }, end: { x: x + p.width, y: base - p.size * 0.12 }, thickness: p.size * 0.05, color: this.color(p.color) })
      x += p.width
    }
  }

  private async embed(image: Image) {
    if (!this.images.has(image.data)) {
      const [a, b] = image.data
      const embedded = a === 0x89 && b === 0x50 ? this.pdf.embedPng(image.data) : a === 0xff && b === 0xd8 ? this.pdf.embedJpg(image.data) : null
      this.images.set(image.data, embedded ? await embedded.catch(() => null) : null)
    }
    return this.images.get(image.data)!
  }

  private measure(blocks: Block[], width: number): number {
    return blocks.reduce((sum, block) => {
      if (block.kind === 'text') return sum + (block.before ?? 0) + (block.after ?? 0) + this.wrap(block.runs, width - (block.indent ?? 0)).reduce((s, l) => s + l.height, 0)
      if (block.kind === 'image') return sum + (block.image.height * Math.min(1, width / block.image.width))
      if (block.kind === 'table') return sum + block.rows.reduce((s, row) => s + this.rowHeight(row, this.columns(block, width)), 0)
      return sum
    }, 0)
  }

  private columns(block: Block & { kind: 'table' }, width: number) {
    const count = Math.max(1, ...block.rows.map((row) => row.length))
    const raw = Array.from({ length: count }, (_, i) => block.widths?.[i] || 1)
    const total = raw.reduce((a, b) => a + b, 0)
    return raw.map((w) => (w / total) * width)
  }

  private rowHeight = (row: Block[][], widths: number[]) => Math.max(14, ...row.map((cell, i) => this.measure(cell, widths[i] - 8) + 6))

  /** Desenha sem quebrar página, a partir de `top`; usado em células e caixas de slide. */
  private async place(blocks: Block[], x: number, top: number, width: number) {
    let y = top
    for (const block of blocks) {
      if (block.kind === 'text') {
        y -= block.before ?? 0
        const indent = block.indent ?? 0
        for (const [i, line] of this.wrap(block.runs, width - indent).entries()) {
          if (i === 0 && block.bullet) this.drawLine(this.wrap([{ ...block.runs[0], text: block.bullet }], 99)[0], x + Math.max(0, indent - 14), y)
          const slack = width - indent - line.width
          this.drawLine(line, x + indent + (block.align === 'center' ? slack / 2 : block.align === 'right' ? slack : 0), y)
          y -= line.height
        }
        y -= block.after ?? 0
      } else if (block.kind === 'image') {
        const scale = Math.min(1, width / block.image.width)
        const embedded = await this.embed(block.image)
        y -= block.image.height * scale
        if (embedded) this.pages.at(-1)!.drawImage(embedded, { x, y, width: block.image.width * scale, height: block.image.height * scale })
      } else if (block.kind === 'table') {
        const widths = this.columns(block, width)
        for (const row of block.rows) y -= await this.drawRow(row, widths, x, y)
      }
    }
    return top - y
  }

  private async drawRow(row: Block[][], widths: number[], x: number, top: number) {
    const height = this.rowHeight(row, widths)
    for (const [i, cell] of row.entries()) {
      this.pages.at(-1)!.drawRectangle({ x, y: top - height, width: widths[i], height, borderColor: this.lib.rgb(0.75, 0.78, 0.8), borderWidth: 0.5 })
      await this.place(cell, x + 4, top - 3, widths[i] - 8)
      x += widths[i]
    }
    return height
  }

  /** Fluxo contínuo com quebra de página (Word e Excel). */
  async flow(blocks: Block[]) {
    const { margin, width: paperWidth } = this.paper
    const width = paperWidth - margin * 2
    const room = this.paper.height - margin * 2
    this.newPage()
    const need = (height: number) => { if (this.y - Math.min(height, room) < margin - 0.5) this.newPage() }
    for (const block of blocks) {
      if (block.kind === 'break') { this.newPage(); continue }
      if (block.kind === 'text') {
        this.y -= block.before ?? 0
        const indent = block.indent ?? 0
        for (const [i, line] of this.wrap(block.runs, width - indent).entries()) {
          need(line.height)
          if (i === 0 && block.bullet) this.drawLine(this.wrap([{ ...block.runs[0], text: block.bullet }], 99)[0], margin + Math.max(0, indent - 14), this.y)
          const slack = width - indent - line.width
          this.drawLine(line, margin + indent + (block.align === 'center' ? slack / 2 : block.align === 'right' ? slack : 0), this.y)
          this.y -= line.height
        }
        this.y -= block.after ?? 0
      } else if (block.kind === 'image') {
        const scale = Math.min(1, width / block.image.width, room / block.image.height)
        const image = { ...block.image, width: block.image.width * scale, height: block.image.height * scale }
        need(image.height)
        this.y -= (await this.place([{ kind: 'image', image }], margin, this.y, width)) + 6
      } else {
        const widths = this.columns(block, width)
        for (const row of block.rows) {
          need(this.rowHeight(row, widths))
          this.y -= await this.drawRow(row, widths, margin, this.y)
        }
        this.y -= 8
      }
    }
  }

  async slide(slide: Slide) {
    this.newPage()
    const page = this.pages.at(-1)!
    const { width, height } = this.paper
    if (slide.background) page.drawRectangle({ x: 0, y: 0, width, height, color: this.color(slide.background) })
    for (const item of slide.items) {
      if (item.fill) page.drawRectangle({ x: item.x, y: height - item.y - item.h, width: item.w, height: item.h, color: this.color(item.fill) })
      if (item.image) {
        const embedded = await this.embed(item.image)
        if (embedded) page.drawImage(embedded, { x: item.x, y: height - item.y - item.h, width: item.w, height: item.h })
      }
      if (!item.blocks.length) continue
      const inner = Math.max(10, item.w - 14)
      const slack = item.h - 7 - this.measure(item.blocks, inner)
      const offset = slack > 0 ? (item.anchor === 'middle' ? slack / 2 : item.anchor === 'bottom' ? slack : 0) : 0
      await this.place(item.blocks, item.x + 7, height - item.y - 3.5 - offset, inner)
    }
  }

  async finish(): Promise<{ blob: Blob; missing: string }> {
    if (!this.pages.length) this.newPage()
    return { blob: new Blob([new Uint8Array(await this.pdf.save())], { type: 'application/pdf' }), missing: [...this.missing].slice(0, 12).join(' ') }
  }
}
