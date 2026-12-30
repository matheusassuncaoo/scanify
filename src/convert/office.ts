import type { Block, Image, Paper, Run, Slide } from './typeset.ts'
import { openZip, type Archive } from './unzip.ts'
import { t } from '../i18n/index.ts'

/** Leitura de DOCX, XLSX e PPTX. Só dados são extraídos: macros e conteúdo externo são ignorados. */
const EMU = 12700
const parse = (xml: string) => new DOMParser().parseFromString(xml, 'application/xml')
const kids = (node: Element | null | undefined, name?: string) => Array.from(node?.children ?? []).filter((c) => !name || c.localName === name)
const kid = (node: Element | null | undefined, ...path: string[]) => path.reduce<Element | undefined>((at, name) => kids(at, name)[0], node ?? undefined)
const deep = (node: Element | Document | null | undefined, name: string) => Array.from(node?.getElementsByTagNameNS('*', name) ?? [])
/** Atributo pelo nome local, qualquer que seja o prefixo. */
const attr = (node: Element | null | undefined, name: string) => Array.from(node?.attributes ?? []).find((a) => a.localName === name)?.value
const number = (value: string | undefined, fallback = 0) => { const n = Number(value); return value !== undefined && Number.isFinite(n) ? n : fallback }

function resolve(from: string, target: string) {
  if (target.startsWith('/')) return target.slice(1)
  const parts = from.split('/').slice(0, -1)
  for (const part of target.split('/')) { if (part === '..') parts.pop(); else if (part !== '.') parts.push(part) }
  return parts.join('/')
}

async function relations(zip: Archive, part: string) {
  const slash = part.lastIndexOf('/')
  const xml = await zip.text(`${part.slice(0, slash)}/_rels/${part.slice(slash + 1)}.rels`)
  const map = new Map<string, { type: string; target: string }>()
  if (xml) for (const rel of deep(parse(xml), 'Relationship')) {
    if (attr(rel, 'TargetMode') === 'External') continue
    map.set(attr(rel, 'Id') ?? '', { type: (attr(rel, 'Type') ?? '').split('/').pop()!, target: resolve(part, attr(rel, 'Target') ?? '') })
  }
  return map
}

/** PNG e JPG seguem como estão; outros formatos que o navegador abre viram PNG. */
async function loadImage(zip: Archive, name: string | undefined, width: number, height: number): Promise<Image | undefined> {
  const data = name ? await zip.bytes(name) : null
  if (!data) return undefined
  if ((data[0] === 0x89 && data[1] === 0x50) || (data[0] === 0xff && data[1] === 0xd8)) return { data, width, height }
  try {
    const bitmap = await createImageBitmap(new Blob([data]))
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
    const png = await new Promise<Blob | null>((done) => canvas.toBlob(done))
    return png ? { data: new Uint8Array(await png.arrayBuffer()), width, height } : undefined
  } catch { return undefined }
}

/* ---------- Word ---------- */

type Look = Omit<Run, 'text'> & { align?: string; before?: number; after?: number; indent?: number }

export async function readDocx(buffer: ArrayBuffer): Promise<{ paper: Paper; blocks: Block[] }> {
  const zip = openZip(buffer)
  const xml = await zip.text('word/document.xml')
  if (!xml) throw new Error(t('Este arquivo não é um Word .docx. Arquivos .doc antigos precisam ser salvos como .docx.'))
  const rels = await relations(zip, 'word/document.xml')
  const styleDoc = parse((await zip.text('word/styles.xml')) || '<x/>')
  const numbering = parse((await zip.text('word/numbering.xml')) || '<x/>')

  const on = (node: Element | undefined) => (node ? !['0', 'false', 'none'].includes(attr(node, 'val') ?? '1') : undefined)
  const runLook = (props: Element | undefined): Look => {
    const look: Look = {}
    const bold = on(kid(props, 'b')), italic = on(kid(props, 'i')), underline = on(kid(props, 'u'))
    if (bold !== undefined) look.bold = bold
    if (italic !== undefined) look.italic = italic
    if (underline !== undefined) look.underline = underline
    const size = attr(kid(props, 'sz'), 'val'), color = attr(kid(props, 'color'), 'val')
    if (size) look.size = number(size, 22) / 2
    if (color && color !== 'auto') look.color = color
    return look
  }
  const paraLook = (props: Element | undefined): Look => {
    const look: Look = {}
    const align = attr(kid(props, 'jc'), 'val'), spacing = kid(props, 'spacing'), indent = kid(props, 'ind')
    if (align) look.align = align
    if (attr(spacing, 'before')) look.before = number(attr(spacing, 'before')) / 20
    if (attr(spacing, 'after')) look.after = number(attr(spacing, 'after')) / 20
    const left = attr(indent, 'left') ?? attr(indent, 'start')
    if (left) look.indent = Math.min(200, Math.max(0, number(left) / 20))
    return look
  }
  const defaults = { size: 11, after: 4, ...runLook(kid(deep(styleDoc, 'rPrDefault')[0], 'rPr')), ...paraLook(kid(deep(styleDoc, 'pPrDefault')[0], 'pPr')) }
  const styles = new Map(deep(styleDoc, 'style').map((s) => [attr(s, 'styleId'), s]))
  const normal = deep(styleDoc, 'style').find((s) => attr(s, 'type') === 'paragraph' && attr(s, 'default') === '1')
  const styleLook = (id: string | undefined, depth = 0): Look => {
    const style = id ? styles.get(id) : undefined
    if (!style || depth > 8) return {}
    return { ...styleLook(attr(kid(style, 'basedOn'), 'val'), depth + 1), ...paraLook(kid(style, 'pPr')), ...runLook(kid(style, 'rPr')) }
  }

  const styleList = (id: string | undefined, depth = 0): Element | undefined => {
    const style = id && depth < 9 ? styles.get(id) : undefined
    return style && (kid(style, 'pPr', 'numPr') ?? styleList(attr(kid(style, 'basedOn'), 'val'), depth + 1))
  }

  const abstractOf = new Map(kids(numbering.documentElement, 'num').map((n) => [attr(n, 'numId'), attr(kid(n, 'abstractNumId'), 'val')]))
  const levels = new Map(kids(numbering.documentElement, 'abstractNum').map((n) => [attr(n, 'abstractNumId'), kids(n, 'lvl')]))
  const counters = new Map<string, number[]>()
  const bulletOf = (props: Element | undefined) => {
    const id = attr(kid(props, 'numId'), 'val')
    if (!id || id === '0') return undefined
    const depth = number(attr(kid(props, 'ilvl'), 'val'))
    const level = levels.get(abstractOf.get(id))?.find((l) => number(attr(l, 'ilvl')) === depth)
    const count = counters.get(id) ?? []
    count[depth] = (count[depth] ?? number(attr(kid(level, 'start'), 'val'), 1) - 1) + 1
    count.length = depth + 1
    counters.set(id, count)
    const format = attr(kid(level, 'numFmt'), 'val')
    const n = count[depth]
    const mark = format === 'bullet' || !format ? '•' : format === 'lowerLetter' ? String.fromCharCode(96 + ((n - 1) % 26) + 1) : (attr(kid(level, 'lvlText'), 'val') ?? '%1.').replace(/%(\d)/g, (_, d: string) => String(count[Number(d) - 1] ?? 1))
    return { mark: format === 'lowerLetter' ? `${mark})` : mark, indent: 18 * (depth + 1) }
  }

  const readParagraph = async (p: Element): Promise<Block[]> => {
    const props = kid(p, 'pPr')
    const look: Look = { ...defaults, ...styleLook(attr(kid(props, 'pStyle'), 'val') ?? attr(normal, 'styleId')), ...paraLook(props) }
    const list = bulletOf(kid(props, 'numPr') ?? styleList(attr(kid(props, 'pStyle'), 'val')))
    const out: Block[] = []
    let runs: Run[] = []
    const flush = (force: boolean) => {
      if (runs.length || force) out.push({ kind: 'text', runs: runs.length ? runs : [{ text: '', size: look.size }], align: look.align === 'center' ? 'center' : look.align === 'right' || look.align === 'end' ? 'right' : 'left', before: look.before, after: look.after, indent: list ? Math.max(list.indent, look.indent ?? 0) : look.indent, bullet: list && !out.some((b) => b.kind === 'text') ? list.mark : undefined })
      runs = []
    }
    for (const r of deep(p, 'r')) {
      // Alternativas de compatibilidade repetem o mesmo conteúdo.
      if (r.closest('Fallback') || !r.parentElement || deepOwner(r) !== p) continue
      const style: Look = { ...look, ...styleLook(attr(kid(r, 'rPr', 'rStyle'), 'val')), ...runLook(kid(r, 'rPr')) }
      const { bold, italic, underline, size, color } = style
      for (const c of kids(r)) {
        if (c.localName === 't') runs.push({ text: c.textContent ?? '', bold, italic, underline, size, color })
        else if (c.localName === 'tab') runs.push({ text: '\t', size })
        else if (c.localName === 'br' && attr(c, 'type') === 'page') { flush(false); out.push({ kind: 'break' }) }
        else if (c.localName === 'br' || c.localName === 'cr') runs.push({ text: '\n', size })
        else if (c.localName === 'drawing' || c.localName === 'AlternateContent') {
          const blip = deep(c, 'blip')[0], extent = deep(c, 'extent')[0]
          const image = blip && await loadImage(zip, rels.get(attr(blip, 'embed') ?? '')?.target, number(attr(extent, 'cx'), 3e6) / EMU, number(attr(extent, 'cy'), 2e6) / EMU)
          if (image) { flush(false); out.push({ kind: 'image', image }) }
        }
      }
    }
    flush(!out.length)
    return out
  }
  const deepOwner = (r: Element) => { let at = r.parentElement; while (at && at.localName !== 'p') at = at.parentElement; return at }

  const readBlocks = async (parent: Element, depth = 0): Promise<Block[]> => {
    const out: Block[] = []
    for (const node of kids(parent)) {
      if (node.localName === 'p') out.push(...await readParagraph(node))
      else if (node.localName === 'sdt') out.push(...await readBlocks(kid(node, 'sdtContent') ?? node, depth))
      else if (node.localName === 'tbl' && depth < 3) {
        const rows: Block[][][] = []
        for (const tr of kids(node, 'tr')) {
          const row: Block[][] = []
          for (const tc of kids(tr, 'tc')) {
            const cell = await readBlocks(tc, depth + 1)
            row.push(cell.filter((b) => b.kind !== 'break').map((b) => (b.kind === 'text' ? { ...b, before: 0, after: 0 } : b)))
            for (let span = number(attr(kid(tc, 'tcPr', 'gridSpan'), 'val'), 1); span > 1 && row.length < 60; span--) row.push([])
          }
          rows.push(row)
        }
        out.push({ kind: 'table', rows, widths: kids(kid(node, 'tblGrid'), 'gridCol').map((g) => number(attr(g, 'w'), 1)) })
      }
    }
    return out
  }

  const body = deep(parse(xml), 'body')[0]
  if (!body) throw new Error(t('Este Word está danificado.'))
  const section = kids(body, 'sectPr').at(-1), size = kid(section, 'pgSz')
  const paper = { width: number(attr(size, 'w'), 11906) / 20, height: number(attr(size, 'h'), 16838) / 20, margin: Math.min(90, Math.max(28, number(attr(kid(section, 'pgMar'), 'left'), 1440) / 20)) }
  return { paper, blocks: await readBlocks(body) }
}

/* ---------- Excel ---------- */

function formatValue(raw: string, code: string) {
  const value = Number(raw)
  if (!Number.isFinite(value)) return raw
  const plain = code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')
  if (/[dy]/i.test(plain) || /h.*m/i.test(plain)) {
    const date = new Date(Math.round((value - 25569) * 86400) * 1000)
    const day = /[dy]/i.test(plain) ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' }).format(date) : ''
    const time = /h/i.test(plain) ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' }).format(date) : ''
    return [day, time].filter(Boolean).join(' ')
  }
  const decimals = plain.match(/\.(0+)/)?.[1].length
  const show = (n: number, d?: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: d ?? 0, maximumFractionDigits: d ?? 8, useGrouping: plain.includes(',') })
  if (plain.includes('%')) return `${show(value * 100, decimals ?? 0)}%`
  return (/R\$/.test(code) ? 'R$ ' : '') + (/0/.test(plain) ? show(value, decimals ?? 0) : show(value))
}

const BUILTIN: Record<number, string> = { 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 14: 'dd/mm/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm', 19: 'h:mm', 20: 'h:mm', 21: 'h:mm:ss', 22: 'dd/mm/yyyy h:mm', 37: '#,##0', 38: '#,##0', 39: '#,##0.00', 40: '#,##0.00', 44: '"R$"#,##0.00' }

export async function readXlsx(buffer: ArrayBuffer): Promise<{ name: string; rows: { text: string; bold: boolean; number: boolean }[][] }[]> {
  const zip = openZip(buffer)
  const book = await zip.text('xl/workbook.xml')
  if (!book) throw new Error(t('Este arquivo não é um Excel .xlsx. Arquivos .xls antigos precisam ser salvos como .xlsx.'))
  const rels = await relations(zip, 'xl/workbook.xml')
  const strings = deep(parse((await zip.text('xl/sharedStrings.xml')) || '<x/>'), 'si').map((si) => deep(si, 't').filter((t) => t.parentElement?.localName !== 'rPh').map((t) => t.textContent).join(''))
  const styleDoc = parse((await zip.text('xl/styles.xml')) || '<x/>')
  const codes = new Map(deep(styleDoc, 'numFmt').map((f) => [number(attr(f, 'numFmtId')), attr(f, 'formatCode') ?? '']))
  const boldFonts = kids(deep(styleDoc, 'fonts')[0], 'font').map((f) => !!kid(f, 'b'))
  const formats = kids(deep(styleDoc, 'cellXfs')[0], 'xf').map((xf) => { const id = number(attr(xf, 'numFmtId')); return { code: codes.get(id) ?? BUILTIN[id] ?? '', bold: boldFonts[number(attr(xf, 'fontId'))] ?? false } })
  const sheets = []
  for (const sheet of deep(parse(book), 'sheet')) {
    if (attr(sheet, 'state')?.toLowerCase().includes('hidden')) continue
    const xml = await zip.text(rels.get(Array.from(sheet.attributes).find((a) => a.name !== 'id' && a.localName === 'id')?.value ?? '')?.target ?? '')
    const rows: { text: string; bold: boolean; number: boolean }[][] = []
    for (const row of deep(parse(xml || '<x/>'), 'row').slice(0, 5000)) {
      const line: { text: string; bold: boolean; number: boolean }[] = []
      for (const c of kids(row, 'c')) {
        const letters = (attr(c, 'r') ?? '').replace(/\d/g, '')
        const column = letters ? [...letters].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1 : line.length
        if (column > 60) continue
        const type = attr(c, 't'), raw = kid(c, 'v')?.textContent ?? '', format = formats[number(attr(c, 's'))]
        const text = type === 's' ? strings[number(raw)] ?? '' : type === 'inlineStr' ? deep(c, 't').map((t) => t.textContent).join('') : type === 'b' ? (raw === '1' ? 'VERDADEIRO' : 'FALSO') : type === 'str' || type === 'e' ? raw : raw && formatValue(raw, format?.code ?? '')
        while (line.length < column) line.push({ text: '', bold: false, number: false })
        line[column] = { text, bold: format?.bold ?? false, number: !type || type === 'n' }
      }
      if (line.some((cell) => cell.text)) rows.push(line)
    }
    if (rows.length) sheets.push({ name: attr(sheet, 'name') ?? t('Planilha'), rows })
  }
  if (!sheets.length) throw new Error(t('Esta planilha está vazia.'))
  return sheets
}

/* ---------- PowerPoint ---------- */

type Box = { x: number; y: number; w: number; h: number }

export async function readPptx(buffer: ArrayBuffer): Promise<{ paper: Paper; slides: Slide[] }> {
  const zip = openZip(buffer)
  const xml = await zip.text('ppt/presentation.xml')
  if (!xml) throw new Error(t('Este arquivo não é um PowerPoint .pptx. Arquivos .ppt antigos precisam ser salvos como .pptx.'))
  const deck = parse(xml), rels = await relations(zip, 'ppt/presentation.xml')
  const size = deep(deck, 'sldSz')[0]
  const paper = { width: number(attr(size, 'cx'), 12192000) / EMU, height: number(attr(size, 'cy'), 6858000) / EMU, margin: 0 }

  const boxOf = (shape: Element | undefined): Box | undefined => {
    const xfrm = kid(shape, 'spPr', 'xfrm') ?? kid(shape, 'grpSpPr', 'xfrm') ?? kid(shape, 'xfrm'), off = kid(xfrm, 'off'), ext = kid(xfrm, 'ext')
    return off && ext ? { x: number(attr(off, 'x')) / EMU, y: number(attr(off, 'y')) / EMU, w: number(attr(ext, 'cx')) / EMU, h: number(attr(ext, 'cy')) / EMU } : undefined
  }
  const placeholder = (shape: Element) => deep(kid(shape, 'nvSpPr') ?? kid(shape, 'nvPicPr'), 'ph')[0]
  const slides: Slide[] = []

  for (const ref of deep(deck, 'sldId')) {
    const part = rels.get(Array.from(ref.attributes).find((a) => a.name !== 'id' && a.localName === 'id')?.value ?? '')?.target
    const slideXml = part && await zip.text(part)
    if (!slideXml) continue
    // Cadeia de herança: slide, layout, mestre e tema.
    const chain: { doc: Document; rels: Map<string, { type: string; target: string }> }[] = [{ doc: parse(slideXml), rels: await relations(zip, part) }]
    for (const type of ['slideLayout', 'slideMaster']) {
      const target = [...chain.at(-1)!.rels.values()].find((r) => r.type === type)?.target
      if (target) chain.push({ doc: parse(await zip.text(target)), rels: await relations(zip, target) })
    }
    const themeTarget = [...chain.at(-1)!.rels.values()].find((r) => r.type === 'theme')?.target
    const scheme = deep(parse((themeTarget && await zip.text(themeTarget)) || '<x/>'), 'clrScheme')[0]
    const map = deep(chain.at(-1)!.doc, 'clrMap')[0]
    const colorOf = (node: Element | undefined): string | undefined => {
      const color = kids(node)[0]
      if (!color) return undefined
      if (color.localName === 'srgbClr') return attr(color, 'val')
      if (color.localName === 'sysClr') return attr(color, 'lastClr')
      if (color.localName !== 'schemeClr') return undefined
      const name = attr(color, 'val') ?? ''
      const entry = kids(kid(scheme, attr(map, name) ?? name))[0]
      return attr(entry, 'val')?.match(/^[0-9a-f]{6}$/i)?.[0] ?? attr(entry, 'lastClr')
    }
    const slide: Slide = { items: [] }
    for (const { doc } of chain) {
      const fill = kid(deep(doc, 'bg')[0], 'bgPr', 'solidFill') ?? kid(deep(doc, 'bg')[0], 'bgRef')
      if (fill) { slide.background = colorOf(fill); break }
    }

    const master = deep(chain.at(-1)!.doc, 'txStyles')[0]
    const inherited = (shape: Element) => {
      const ph = placeholder(shape)
      if (!ph) return []
      const type = attr(ph, 'type') ?? 'body', idx = attr(ph, 'idx')
      const same = (t: string) => (t === 'ctrTitle' ? 'title' : t === 'subTitle' || t === 'obj' ? 'body' : t)
      return chain.slice(1).flatMap(({ doc }) => {
        const all = deep(doc, 'sp').filter((s) => placeholder(s))
        const match = all.find((s) => idx && attr(placeholder(s), 'idx') === idx) ?? all.find((s) => same(attr(placeholder(s), 'type') ?? 'body') === same(type))
        return match ? [match] : []
      })
    }

    const textBlocks = (body: Element | undefined, parents: Element[], title: boolean, plain: boolean): Block[] => {
      const base = plain ? undefined : kid(master, title ? 'titleStyle' : 'bodyStyle')
      return kids(body, 'p').map((p): Block => {
        const props = kid(p, 'pPr'), level = `lvl${number(attr(props, 'lvl')) + 1}pPr`
        const sources = [kid(body, 'lstStyle', level), ...parents.map((s) => kid(s, 'txBody', 'lstStyle', level)), kid(base, level)].filter((s) => !!s)
        const levelRun = sources.map((s) => kid(s, 'defRPr'))
        const pick = <T,>(first: T | undefined, read: (node: Element | undefined) => T | undefined) => first ?? levelRun.map(read).find((v) => v !== undefined)
        const runs = kids(p).filter((r) => ['r', 'br', 'fld'].includes(r.localName)).map((r): Run => {
          const look = kid(r, 'rPr')
          return {
            text: r.localName === 'br' ? '\n' : kid(r, 't')?.textContent ?? '',
            size: number(pick(attr(look, 'sz'), (n) => attr(n, 'sz')), 1800) / 100,
            bold: pick(attr(look, 'b'), (n) => attr(n, 'b')) === '1', italic: attr(look, 'i') === '1',
            color: pick(colorOf(kid(look, 'solidFill')), (n) => colorOf(kid(n, 'solidFill'))) ?? '000000',
          }
        })
        const align = attr(props, 'algn') ?? sources.map((s) => attr(s, 'algn')).find(Boolean)
        const list = [props, ...sources].find((s) => kid(s, 'buChar') || kid(s, 'buNone') || kid(s, 'buAutoNum'))
        const bullet = runs.length && list && !kid(list, 'buNone') && !title ? '•' : undefined
        return { kind: 'text', runs: runs.length ? runs : [{ text: '', size: 12 }], align: align === 'ctr' ? 'center' : align === 'r' ? 'right' : 'left', bullet, indent: bullet ? 16 * (number(attr(props, 'lvl')) + 1) : undefined, after: 3 }
      })
    }

    const walk = async (parent: Element, links: Map<string, { target: string }>, fit: (b: Box) => Box, inheritedLayer: boolean) => {
      for (const shape of kids(parent)) {
        if (inheritedLayer && placeholder(shape)) continue
        const parents = inherited(shape)
        const own = boxOf(shape) ?? parents.map(boxOf).find((b) => !!b)
        if (shape.localName === 'grpSp') {
          const xfrm = kid(shape, 'grpSpPr', 'xfrm'), o = kid(xfrm, 'chOff'), e = kid(xfrm, 'chExt')
          const inner = { x: number(attr(o, 'x')) / EMU, y: number(attr(o, 'y')) / EMU, w: number(attr(e, 'cx')) / EMU || 1, h: number(attr(e, 'cy')) / EMU || 1 }
          await walk(shape, links, own && xfrm ? (b) => fit({ x: own.x + ((b.x - inner.x) * own.w) / inner.w, y: own.y + ((b.y - inner.y) * own.h) / inner.h, w: (b.w * own.w) / inner.w, h: (b.h * own.h) / inner.h }) : fit, inheritedLayer)
          continue
        }
        if (!own) continue
        const box = fit(own)
        if (shape.localName === 'pic') {
          const image = await loadImage(zip, links.get(attr(deep(shape, 'blip')[0], 'embed') ?? '')?.target, box.w, box.h)
          if (image) slide.items.push({ ...box, blocks: [], image })
        } else if (shape.localName === 'sp') {
          const type = attr(placeholder(shape), 'type') ?? ''
          const body = kid(shape, 'txBody')
          const anchor = [shape, ...parents].map((s) => attr(kid(s, 'txBody', 'bodyPr'), 'anchor')).find(Boolean)
          const blocks = body?.textContent?.trim() ? textBlocks(body, parents, /title/i.test(type), !placeholder(shape)) : []
          const fill = colorOf(kid(shape, 'spPr', 'solidFill'))
          if (blocks.length || fill) slide.items.push({ ...box, fill, blocks, anchor: anchor === 'ctr' ? 'middle' : anchor === 'b' ? 'bottom' : 'top' })
        } else if (shape.localName === 'graphicFrame') {
          const table = deep(shape, 'tbl')[0]
          if (table) slide.items.push({ ...box, blocks: [{ kind: 'table', widths: deep(table, 'gridCol').map((g) => number(attr(g, 'w'), 1)), rows: kids(table, 'tr').map((tr) => kids(tr, 'tc').map((tc) => textBlocks(kid(tc, 'txBody'), [], false, true).map((b) => ({ ...b, after: 0 } as Block)))) }] })
        }
      }
    }
    for (const [i, { doc, rels: links }] of [...chain.entries()].reverse()) await walk(deep(doc, 'spTree')[0], links, (b) => b, i > 0)
    slides.push(slide)
  }
  if (!slides.length) throw new Error(t('Esta apresentação não tem slides.'))
  return { paper, slides }
}
