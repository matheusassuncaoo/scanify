import { isConvex, orderQuad, quadArea } from './geometry.ts'
import type { Point, Quad, Raster } from './types.ts'

/*
 * Detecção de documento própria, sem bibliotecas externas:
 * gradiente -> transformada de Hough orientada -> combinação de retas em
 * quadriláteros -> pontuação por contorno realmente observado e área.
 * Feita para imagens reduzidas (lado maior por volta de 320 px).
 */

export const DETECT_SIDE = 320

type Line = { cos: number; sin: number; rho: number; angle: number }

const ANGLES = 180
const COS = Float32Array.from({ length: ANGLES }, (_, i) => Math.cos((i * Math.PI) / ANGLES))
const SIN = Float32Array.from({ length: ANGLES }, (_, i) => Math.sin((i * Math.PI) / ANGLES))

function boxBlur(src: Float32Array, w: number, h: number): Float32Array {
  const tmp = new Float32Array(src.length)
  const out = new Float32Array(src.length)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      tmp[i] = (src[x ? i - 1 : i] + src[i] + src[x < w - 1 ? i + 1 : i]) / 3
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      out[i] = (tmp[y ? i - w : i] + tmp[i] + tmp[y < h - 1 ? i + w : i]) / 3
    }
  }
  return out
}

/** Dilatação quadrada de raio r feita com r passadas de 3 pixels por eixo. */
function dilate(src: Float32Array, w: number, r: number): Float32Array {
  let from = src, to: Float32Array = new Float32Array(src.length)
  for (const stride of [1, w]) {
    for (let pass = 0; pass < r; pass++) {
      for (let i = 0; i < from.length; i++) {
        const x = i % w
        const before = stride === 1 ? x > 0 : i >= w
        const after = stride === 1 ? x < w - 1 : i < from.length - w
        let v = from[i]
        if (before && from[i - stride] > v) v = from[i - stride]
        if (after && from[i + stride] > v) v = from[i + stride]
        to[i] = v
      }
      const spare = from === src ? new Float32Array(src.length) : from
      from = to
      to = spare
    }
  }
  return from
}

const negate = (values: Float32Array) => { for (let i = 0; i < values.length; i++) values[i] = -values[i]; return values }

function luma({ data, width: w, height: h }: Raster) {
  const gray = new Float32Array(w * h)
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    const r = data[p], g = data[p + 1], b = data[p + 2]
    // O canal mínimo separa papel branco de mesas claras porém coloridas.
    gray[i] = 0.5 * (0.299 * r + 0.587 * g + 0.114 * b) + 0.5 * Math.min(r, g, b)
  }
  return gray
}

function gradients(raster: Raster) {
  const { width: w, height: h } = raster
  let gray: Float32Array = boxBlur(luma(raster), w, h)
  // Fechamento morfológico: apaga as linhas de texto e deixa o contorno da folha.
  gray = negate(dilate(negate(dilate(gray, w, 4)), w, 4))
  gray = boxBlur(gray, w, h)
  const gx = new Float32Array(w * h), gy = new Float32Array(w * h), mag = new Float32Array(w * h)
  const hist = new Uint32Array(1024)
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      const tl = gray[i - w - 1], t = gray[i - w], tr = gray[i - w + 1]
      const l = gray[i - 1], r = gray[i + 1]
      const bl = gray[i + w - 1], b = gray[i + w], br = gray[i + w + 1]
      gx[i] = tr + 2 * r + br - tl - 2 * l - bl
      gy[i] = bl + 2 * b + br - tl - 2 * t - tr
      mag[i] = Math.sqrt(gx[i] * gx[i] + gy[i] * gy[i])
      hist[Math.min(1023, mag[i] | 0)]++
    }
  }
  let seen = 0, level = 1023
  const target = w * h * 0.12
  while (level > 0 && (seen += hist[level]) < target) level--
  return { gx, gy, mag, threshold: Math.min(60, Math.max(14, level)) }
}

function findLines(g: ReturnType<typeof gradients>, w: number, h: number, limit: number): Line[] {
  const { gx, gy, mag, threshold } = g
  const diag = Math.ceil(Math.hypot(w, h))
  const rhos = 2 * diag + 1
  const votes = new Float32Array(ANGLES * rhos)
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const i = y * w + x
      const m = mag[i]
      if (m < threshold) continue
      const dx = Math.abs(gx[i]) > Math.abs(gy[i]) * 0.5 ? Math.sign(gx[i]) : 0
      const dy = Math.abs(gy[i]) > Math.abs(gx[i]) * 0.5 ? Math.sign(gy[i]) : 0
      const step = dy * w + dx
      if (mag[i + step] > m || mag[i - step] >= m) continue
      const angle = Math.round((Math.atan2(gy[i], gx[i]) * ANGLES) / Math.PI)
      const weight = 0.5 + Math.min(1, m / 160)
      for (let k = -4; k <= 4; k++) {
        const a = (angle + k + 2 * ANGLES) % ANGLES
        votes[a * rhos + Math.round(x * COS[a] + y * SIN[a]) + diag] += weight
      }
    }
  }
  const minVotes = Math.min(w, h) * 0.16
  const lines: Line[] = []
  while (lines.length < limit) {
    let best = 0, at = -1
    for (let i = 0; i < votes.length; i++) if (votes[i] > best) { best = votes[i]; at = i }
    if (at < 0 || best < minVotes) break
    const angle = Math.floor(at / rhos), r = (at % rhos) - diag
    lines.push({ cos: COS[angle], sin: SIN[angle], rho: r, angle })
    for (let k = -7; k <= 7; k++) {
      const raw = angle + k
      const a = (raw + ANGLES) % ANGLES
      const center = (raw === a ? r : -r) + diag
      votes.fill(0, a * rhos + Math.max(0, center - 5), a * rhos + Math.min(rhos, center + 6))
    }
  }
  return lines
}

function intersect(a: Line, b: Line): Point | null {
  const det = a.cos * b.sin - a.sin * b.cos
  if (Math.abs(det) < 0.2) return null
  return { x: (a.rho * b.sin - b.rho * a.sin) / det, y: (b.rho * a.cos - a.rho * b.cos) / det }
}

const angleGap = (a: number, b: number) => {
  const d = Math.abs(a - b) % ANGLES
  return Math.min(d, ANGLES - d)
}

/** Localiza o documento na imagem; devolve null quando não há evidência suficiente. */
export function detectDocument(raster: Raster): Quad | null {
  const { width: w, height: h } = raster
  if (w < 40 || h < 40) return null
  const g = gradients(raster)
  const lines = findLines(g, w, h, 22)
  const center = (l: Line) => l.rho - (l.cos * w) / 2 - (l.sin * h) / 2

  const pairs: [Line, Line][] = []
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const a = lines[i], b = lines[j]
      if (angleGap(a.angle, b.angle) > 28) continue
      const flip = a.cos * b.cos + a.sin * b.sin < 0 ? -1 : 1
      if (Math.abs(center(a) - flip * center(b)) < Math.min(w, h) * 0.18) continue
      pairs.push([a, b])
    }
  }

  const SAMPLES = 28
  /** Fração do lado com borda visível, separada por polaridade (claro dentro/fora). */
  const support = (a: Point, b: Point, inside: Point) => {
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    let nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len
    if ((inside.x - a.x) * nx + (inside.y - a.y) * ny < 0) { nx = -nx; ny = -ny }
    let light = 0, dark = 0
    for (let s = 0; s < SAMPLES; s++) {
      const t = (s + 0.5) / SAMPLES
      const px = a.x + (b.x - a.x) * t, py = a.y + (b.y - a.y) * t
      let best = 0
      for (let k = -2; k <= 2; k++) {
        const x = Math.round(px + nx * k), y = Math.round(py + ny * k)
        if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) continue
        const i = y * w + x
        if (g.mag[i] < g.threshold) continue
        const dot = g.gx[i] * nx + g.gy[i] * ny
        if (Math.abs(dot) > 0.88 * g.mag[i] && Math.abs(dot) > Math.abs(best)) best = dot
      }
      if (best > 0) light++
      else if (best < 0) dark++
    }
    return [light / SAMPLES, dark / SAMPLES]
  }

  let bestScore = 0
  let bestQuad: Quad | null = null
  const margin = 0.04 * Math.max(w, h)
  for (let i = 0; i < pairs.length; i++) {
    for (let j = i + 1; j < pairs.length; j++) {
      const [a, b] = pairs[i], [c, d] = pairs[j]
      if (angleGap(a.angle, c.angle) < 50 || angleGap(b.angle, d.angle) < 50) continue
      const corners = [intersect(a, c), intersect(c, b), intersect(b, d), intersect(d, a)]
      if (corners.some((p) => !p || p.x < -margin || p.y < -margin || p.x > w + margin || p.y > h + margin)) continue
      const quad = corners as Quad
      const area = quadArea(quad) / (w * h)
      if (area < 0.08 || !isConvex(quad)) continue
      const ceiling = 0.35 + Math.sqrt(area)
      if (ceiling <= bestScore) continue
      const inside = { x: quad.reduce((s, p) => s + p.x, 0) / 4, y: quad.reduce((s, p) => s + p.y, 0) / 4 }
      let lowest = 1, total = 0, light = 0, dark = 0
      for (let k = 0; k < 4 && lowest >= 0.4; k++) {
        const [l, dk] = support(quad[k], quad[(k + 1) % 4], inside)
        lowest = Math.min(lowest, l + dk)
        total += l + dk
        light += l
        dark += dk
      }
      if (lowest < 0.4 || total / 4 < 0.6) continue
      const polarity = Math.max(light, dark) / (light + dark)
      const score = (0.5 * lowest + 0.5 * (total / 4)) * (0.4 + 0.6 * polarity) * ceiling
      if (score > bestScore) { bestScore = score; bestQuad = quad }
    }
  }
  if (!bestQuad) return null
  const clamp = (v: number) => Math.min(1, Math.max(0, v))
  return orderQuad(bestQuad.map((p) => ({ x: clamp(p.x / (w - 1)), y: clamp(p.y / (h - 1)) })))
}

export const REFINE_SIDE = 1400

/**
 * Ajuste fino numa imagem maior: em cada lado procura a borda mais forte perto da
 * estimativa e refaz a reta por mínimos quadrados, descartando pontos discrepantes.
 */
export function refineQuad(raster: Raster, quad: Quad): Quad {
  const { width: w, height: h } = raster
  const gray = boxBlur(luma(raster), w, h)
  const q = quad.map((p) => ({ x: p.x * (w - 1), y: p.y * (h - 1) }))
  const reach = Math.round(Math.max(w, h) * 0.014)
  const sample = (x: number, y: number) => gray[Math.min(h - 1, Math.max(0, Math.round(y))) * w + Math.min(w - 1, Math.max(0, Math.round(x)))]

  const lines = q.map((a, side): Line | null => {
    const b = q[(side + 1) % 4]
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    if (len < 40) return null
    const tx = (b.x - a.x) / len, ty = (b.y - a.y) / len
    const nx = -ty, ny = tx // para dentro: cantos em sentido horário
    const profile = (t: number) => {
      const px = a.x + tx * len * t, py = a.y + ty * len * t
      return Array.from({ length: 2 * reach + 1 }, (_, i) => {
        const k = i - reach
        let step = 0
        for (let d = 1; d <= 3; d++) step += sample(px + nx * (k + d), py + ny * (k + d)) - sample(px + nx * (k - d), py + ny * (k - d))
        return step / 3
      })
    }
    const profiles = Array.from({ length: 48 }, (_, i) => ({ t: 0.05 + (0.9 * i) / 47, steps: profile(0.05 + (0.9 * i) / 47) }))
    const balance = profiles.reduce((sum, p) => sum + p.steps.reduce((m, v) => (Math.abs(v) > Math.abs(m) ? v : m), 0), 0)
    const sign = balance < 0 ? -1 : 1
    let points: { t: number; k: number }[] = []
    for (const { t, steps } of profiles) {
      // Vale o primeiro pico relevante de fora para dentro: texto e tabelas ficam mais para dentro.
      const floor = Math.max(8, 0.35 * Math.max(...steps.map((v) => v * sign)))
      const at = steps.findIndex((v, i) => v * sign >= floor && v * sign >= (steps[i + 1] ?? 0) * sign)
      if (at >= 0) points.push({ t, k: at - reach })
    }
    // k = m·t + c, reajustado sem os pontos distantes.
    let m = 0, c = 0
    for (let round = 0; round < 4; round++) {
      if (points.length < 14) return null
      if (round === 0) {
        c = points.map((p) => p.k).sort((x, y) => x - y)[points.length >> 1]
      } else {
        const mt = points.reduce((s, p) => s + p.t, 0) / points.length, mk = points.reduce((s, p) => s + p.k, 0) / points.length
        const variance = points.reduce((s, p) => s + (p.t - mt) ** 2, 0)
        m = variance > 0 ? points.reduce((s, p) => s + (p.t - mt) * (p.k - mk), 0) / variance : 0
        c = mk - m * mt
      }
      const limit = [reach * 0.7, 4, 2.5, 2.5][round]
      points = points.filter((p) => Math.abs(m * p.t + c - p.k) <= limit)
    }
    // Um pixel para dentro, para não sobrar fio da mesa.
    const p0 = { x: a.x + nx * (c + 1), y: a.y + ny * (c + 1) }
    const p1 = { x: b.x + nx * (m + c + 1), y: b.y + ny * (m + c + 1) }
    const angle = Math.atan2(p1.x - p0.x, -(p1.y - p0.y))
    return { cos: Math.cos(angle), sin: Math.sin(angle), rho: p0.x * Math.cos(angle) + p0.y * Math.sin(angle), angle: 0 }
  })

  const clamp = (v: number) => Math.min(1, Math.max(0, v))
  return q.map((corner, i) => {
    const before = lines[(i + 3) % 4], after = lines[i]
    const point = before && after ? intersect(before, after) : null
    if (!point || Math.hypot(point.x - corner.x, point.y - corner.y) > reach * 2.5) return quad[i]
    return { x: clamp(point.x / (w - 1)), y: clamp(point.y / (h - 1)) }
  }) as Quad
}
