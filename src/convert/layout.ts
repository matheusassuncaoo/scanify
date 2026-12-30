import type { Word } from '../storage/library.ts'

/** Reconstrói linhas, parágrafos e tabelas a partir de palavras posicionadas (0–1). */
export type Cell = { text: string; x0: number; x1: number }
export type Line = { y: number; h: number; cells: Cell[] }
export type Para = { text: string; size?: number; bold?: boolean }

/** `ratio` é largura/altura da página, para comparar distâncias horizontais com a altura da letra. */
export function toLines(words: Word[], ratio: number): Line[] {
  const rows: Word[][] = []
  for (const word of [...words].sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2))) {
    const mid = word.y + word.h / 2
    const row = rows.findLast((r) => { const w = r[0]; return Math.abs(w.y + w.h / 2 - mid) < Math.min(w.h, word.h) * 0.55 })
    if (row) row.push(word)
    else rows.push([word])
  }
  return rows.map((row) => {
    row.sort((a, b) => a.x - b.x)
    const heights = row.map((w) => w.h).sort((a, b) => a - b)
    const h = heights[heights.length >> 1]
    const cells: Cell[] = []
    for (const word of row) {
      const last = cells.at(-1)
      const gap = last ? ((word.x - last.x1) * ratio) / h : Infinity
      if (last && gap < 1.15) {
        last.text += (gap > 0.12 && !last.text.endsWith(' ') && !word.text.startsWith(' ') ? ' ' : '') + word.text
        last.x1 = Math.max(last.x1, word.x + word.w)
      } else cells.push({ text: word.text, x0: word.x, x1: word.x + word.w })
    }
    return { y: row.reduce((s, w) => Math.min(s, w.y), 1), h, cells }
  })
}

const lineText = (line: Line) => line.cells.map((cell) => cell.text.trim()).join('\t')

/** Junta linhas vizinhas do mesmo tamanho; `pageHeight` em pontos define o corpo da letra. */
export function toParagraphs(lines: Line[], pageHeight: number): Para[] {
  const out: (Para & { last: Line; wide: number })[] = []
  const right = Math.max(0, ...lines.map((l) => l.cells.at(-1)!.x1))
  for (const line of lines) {
    const text = lineText(line)
    if (!text.trim()) continue
    const previous = out.at(-1)
    const joins = previous && line.cells.length === 1 && previous.last.cells.length === 1
      && line.y - previous.last.y < line.h * 1.9 && Math.abs(line.h - previous.last.h) < line.h * 0.18
      && previous.wide > right - 0.14 && !/[.:;!?]$/.test(previous.text) && Math.abs(line.cells[0].x0 - previous.last.cells[0].x0) < 0.05
    if (joins) {
      previous.text = previous.text.endsWith('-') ? previous.text.slice(0, -1) + text : `${previous.text} ${text}`
      previous.last = line
      previous.wide = line.cells.at(-1)!.x1
    } else out.push({ text, size: Math.min(48, Math.max(7, Math.round(line.h * pageHeight * 0.86))), last: line, wide: line.cells.at(-1)!.x1 })
  }
  return out.map(({ text, size }) => ({ text, size }))
}

/** Colunas são faixas verticais ocupadas, separadas por espaço vazio nas linhas com várias células. */
export function toTable(lines: Line[]): string[][] {
  const spans = lines.filter((l) => l.cells.length > 1).flatMap((l) => l.cells.map((c) => [c.x0, c.x1])).sort((a, b) => a[0] - b[0])
  const columns: number[][] = []
  for (const [x0, x1] of spans) {
    const last = columns.at(-1)
    if (last && x0 < last[1] - 0.004) last[1] = Math.max(last[1], x1)
    else columns.push([x0, x1])
  }
  if (!columns.length) columns.push([0, 1])
  return lines.map((line) => {
    const row = columns.map(() => '')
    for (const cell of line.cells) {
      let best = 0, score = -Infinity
      columns.forEach(([a, b], i) => {
        const value = line.cells.length === 1 ? -Math.abs(cell.x0 - a) : Math.min(b, cell.x1) - Math.max(a, cell.x0)
        if (value > score) { score = value; best = i }
      })
      row[best] = row[best] ? `${row[best]} ${cell.text.trim()}` : cell.text.trim()
    }
    return row
  })
}
