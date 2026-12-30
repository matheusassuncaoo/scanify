import { decode, locateIn, renderRaster, toCanvas, toJpeg, toRaster } from './core/engine.ts'
import { trueRatio } from './core/geometry.ts'
import { FULL_QUAD, type FilterName, type Quad } from './core/types.ts'
import { addPage, getDoc, readBlob, updatePage, type Doc, type PageInfo, type Signature } from './storage/library.ts'

/** Casos de uso que juntam processamento e armazenamento. */
const SOURCE_SIDE = 3400 // ~290 dpi em A4
const THUMB_SIDE = 480

export function drawSignature(context: CanvasRenderingContext2D, signature: Signature, width: number, height: number) {
  context.strokeStyle = context.fillStyle = signature.ink
  context.lineWidth = signature.width * Math.max(width, height)
  context.lineCap = context.lineJoin = 'round'
  for (const stroke of signature.strokes) {
    context.beginPath()
    stroke.forEach(([x, y], i) => (i ? context.lineTo(x * width, y * height) : context.moveTo(x * width, y * height)))
    if (stroke.length === 1) context.lineTo(stroke[0][0] * width + 0.1, stroke[0][1] * height)
    context.stroke()
  }
}

async function build(source: HTMLCanvasElement | ImageBitmap, page: PageInfo) {
  const { quad, filter, brightness, contrast, rotation, aspect } = page
  const canvas = toCanvas(await renderRaster(toRaster(source, SOURCE_SIDE), { quad, filter, brightness, contrast, rotation, aspect, maxSide: SOURCE_SIDE }))
  if (page.signature) drawSignature(canvas.getContext('2d')!, page.signature, canvas.width, canvas.height)
  const scale = Math.min(1, THUMB_SIDE / Math.max(canvas.width, canvas.height))
  const small = document.createElement('canvas')
  small.width = Math.max(1, Math.round(canvas.width * scale))
  small.height = Math.max(1, Math.round(canvas.height * scale))
  const context = small.getContext('2d')!
  context.imageSmoothingQuality = 'high'
  context.drawImage(canvas, 0, 0, small.width, small.height)
  const [final, thumb] = await Promise.all([toJpeg(canvas, 0.9), toJpeg(small, 0.8)])
  canvas.width = small.width = 0
  return { final, thumb }
}

export type NewPage = { quad?: Quad | null; filter?: FilterName; aspect?: number }

export async function scanInto(doc: Doc, source: HTMLCanvasElement, options: NewPage = {}) {
  const quad = options.quad === undefined ? await locateIn(source) : options.quad
  const page: PageInfo = {
    id: crypto.randomUUID(), quad: quad ?? FULL_QUAD, aspect: options.aspect, rotation: 0,
    filter: options.filter ?? 'magic', brightness: 0, contrast: 0, rev: 1,
  }
  const [original, images] = await Promise.all([toJpeg(source, 0.92), build(source, page)])
  await addPage(doc, page, { source: original, ...images })
  return page
}

export async function importFile(doc: Doc, file: File) {
  const bitmap = await decode(file)
  try {
    const canvas = toCanvas(toRaster(bitmap, SOURCE_SIDE))
    const page = await scanInto(doc, canvas)
    canvas.width = 0
    return page
  } finally { bitmap.close() }
}

/** Reprocessa a partir da foto original, que nunca é alterada. */
let edits: Promise<unknown> = Promise.resolve()
export function editPage(docId: string, pageId: string, change: Partial<PageInfo>): Promise<void> {
  // Em fila, para cada edição partir do resultado da anterior.
  const run = edits.then(() => applyEdit(docId, pageId, change))
  edits = run.catch(() => undefined)
  return run
}

async function applyEdit(docId: string, pageId: string, change: Partial<PageInfo>) {
  const page = getDoc(docId)?.pages.find((item) => item.id === pageId)
  if (!page) return
  const next = { ...page, ...change, rev: page.rev + 1 }
  // Posição do texto e da assinatura depende do enquadramento.
  if (change.quad || change.rotation !== undefined || 'signature' in change) next.ocr = undefined
  if (change.quad) { next.signature = undefined; next.aspect = undefined }
  if (change.rotation !== undefined && page.signature && !change.quad) {
    const turns = ((change.rotation - page.rotation) / 90 + 4) % 4
    let { strokes } = page.signature
    for (let i = 0; i < turns; i++) strokes = strokes.map((s) => s.map(([x, y]): [number, number] => [1 - y, x]))
    next.signature = { ...page.signature, strokes }
  }
  const bitmap = await decode(await readBlob(docId, page.id, 'source'))
  try {
    await updatePage(docId, page.id, next, await build(bitmap, next))
  } finally { bitmap.close() }
}

export type ScanMode = 'document' | 'id' | 'book' | 'test' | 'board' | 'slide'
const MODE_FILTER: Partial<Record<ScanMode, FilterName>> = { test: 'print', board: 'board', slide: 'original' }

/** Captura conforme o modo: livro vira duas páginas, slide assume 16:9 ou 4:3. */
export async function scanMode(doc: Doc, source: HTMLCanvasElement, mode: ScanMode, hint: Quad | null) {
  const quad = await locateIn(source, hint)
  if (mode === 'book') {
    for (const half of await splitSpread(source, quad ?? FULL_QUAD)) {
      await scanInto(doc, half, { quad: null })
      half.width = 0
    }
    return
  }
  let aspect: number | undefined
  if (mode === 'slide' && quad) {
    const ratio = trueRatio(quad.map((p) => ({ x: p.x * source.width, y: p.y * source.height })), source.width, source.height)
    aspect = ratio > 1.55 ? 16 / 9 : ratio > 1.15 ? 4 / 3 : undefined
  }
  await scanInto(doc, source, { quad, aspect, filter: MODE_FILTER[mode] })
}

/** Endireita o livro aberto e corta na lombada: a coluna mais escura perto do meio. */
async function splitSpread(source: HTMLCanvasElement, quad: Quad): Promise<HTMLCanvasElement[]> {
  const open = toCanvas(await renderRaster(toRaster(source, 4096), { quad, filter: 'original', brightness: 0, contrast: 0, rotation: 0, maxSide: 4096 }))
  const { data, width, height } = toRaster(open, 400)
  let gutter = width / 2, darkest = Infinity
  for (let x = Math.round(width * 0.42); x <= width * 0.58; x++) {
    let sum = 0
    for (let dx = -2; dx <= 2; dx++) for (let y = 0; y < height; y++) sum += data[(y * width + x + dx) * 4 + 1]
    // Empate tende ao centro.
    sum *= 1 + Math.abs(x / width - 0.5) * 0.5
    if (sum < darkest) { darkest = sum; gutter = x }
  }
  const cut = Math.round((gutter / width) * open.width)
  const halves = [[0, cut], [cut, open.width - cut]].map(([x, w]) => {
    const half = document.createElement('canvas')
    half.width = w
    half.height = open.height
    half.getContext('2d')!.drawImage(open, -x, 0)
    return half
  })
  open.width = 0
  return halves
}

const ID_RATIO = 85.6 / 53.98

/** Frente e verso de um documento de identidade em tamanho real numa folha A4. */
export async function composeId(sides: { canvas: HTMLCanvasElement; quad: Quad }[]): Promise<HTMLCanvasElement> {
  const dpmm = 11 // ~280 dpi
  const sheet = document.createElement('canvas')
  sheet.width = 210 * dpmm
  sheet.height = 297 * dpmm
  const context = sheet.getContext('2d')!
  context.fillStyle = '#fff'
  context.fillRect(0, 0, sheet.width, sheet.height)
  const w = 85.6 * dpmm, h = 53.98 * dpmm
  for (const [index, side] of sides.entries()) {
    const card = toCanvas(await renderRaster(toRaster(side.canvas, SOURCE_SIDE), {
      quad: side.quad, aspect: ID_RATIO, filter: 'original', brightness: 6, contrast: 6, rotation: 0, maxSide: Math.round(w),
    }))
    const x = (sheet.width - w) / 2, y = (index ? 165 : 78) * dpmm
    context.save()
    context.beginPath()
    context.roundRect(x, y, w, h, 3.2 * dpmm)
    context.clip()
    if (card.height > card.width) {
      context.translate(x, y + h)
      context.rotate(-Math.PI / 2)
      context.drawImage(card, 0, 0, h, w)
    } else context.drawImage(card, x, y, w, h)
    context.restore()
  }
  return sheet
}
