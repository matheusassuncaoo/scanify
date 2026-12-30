import type { Point, Quad, Raster } from './types.ts'

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

export function quadArea(q: readonly Point[]) {
  let sum = 0
  for (let i = 0; i < q.length; i++) {
    const a = q[i], b = q[(i + 1) % q.length]
    sum += a.x * b.y - b.x * a.y
  }
  return Math.abs(sum) / 2
}

export function isConvex(q: readonly Point[]) {
  let sign = 0
  for (let i = 0; i < q.length; i++) {
    const a = q[i], b = q[(i + 1) % q.length], c = q[(i + 2) % q.length]
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)
    if (Math.abs(cross) < 1e-9) return false
    if (sign && Math.sign(cross) !== sign) return false
    sign = Math.sign(cross)
  }
  return true
}

/** Ordena quatro pontos em sentido horário, começando pelo canto superior esquerdo. */
export function orderQuad(points: readonly Point[]): Quad {
  const cx = points.reduce((s, p) => s + p.x, 0) / 4
  const cy = points.reduce((s, p) => s + p.y, 0) / 4
  const sorted = [...points].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx))
  let start = 0
  for (let i = 1; i < 4; i++) if (sorted[i].x + sorted[i].y < sorted[start].x + sorted[start].y) start = i
  return [0, 1, 2, 3].map((i) => sorted[(start + i) % 4]) as Quad
}

export const maxCornerShift = (a: Quad, b: Quad) => Math.max(...a.map((p, i) => distance(p, b[i])))

export const isFullQuad = (q: Quad) =>
  q[0].x < 0.002 && q[0].y < 0.002 && q[1].x > 0.998 && q[1].y < 0.002 &&
  q[2].x > 0.998 && q[2].y > 0.998 && q[3].x < 0.002 && q[3].y > 0.998

/** Homografia que leva o retângulo (0,0)-(w,h) ao quadrilátero dado em pixels. */
export function rectToQuad(w: number, h: number, q: readonly Point[]): number[] {
  const src = [[0, 0], [w, 0], [w, h], [0, h]]
  const m: number[][] = []
  src.forEach(([x, y], i) => {
    m.push([x, y, 1, 0, 0, 0, -x * q[i].x, -y * q[i].x, q[i].x])
    m.push([0, 0, 0, x, y, 1, -x * q[i].y, -y * q[i].y, q[i].y])
  })
  for (let col = 0; col < 8; col++) {
    let pivot = col
    for (let r = col + 1; r < 8; r++) if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r
    if (Math.abs(m[pivot][col]) < 1e-12) throw new Error('Área de recorte inválida.')
    ;[m[col], m[pivot]] = [m[pivot], m[col]]
    for (let r = 0; r < 8; r++) {
      if (r === col) continue
      const f = m[r][col] / m[col][col]
      for (let c = col; c < 9; c++) m[r][c] -= f * m[col][c]
    }
  }
  return [...m.map((row, i) => row[8] / row[i]), 1]
}

const A4 = 297 / 210

/**
 * Proporção largura/altura real da folha sob perspectiva (Zhang e He, "Whiteboard scanning"),
 * supondo o centro óptico no meio da foto. Volta à medida simples quando o resultado é implausível.
 */
export function trueRatio(q: readonly Point[], width: number, height: number): number {
  const naive = (distance(q[0], q[1]) + distance(q[3], q[2])) / (distance(q[0], q[3]) + distance(q[1], q[2]))
  type V = [number, number, number]
  const at = (p: Point): V => [p.x - width / 2, p.y - height / 2, 1]
  const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const m1 = at(q[0]), m2 = at(q[1]), m3 = at(q[3]), m4 = at(q[2])
  const k2 = dot(cross(m1, m4), m3) / dot(cross(m2, m4), m3)
  const k3 = dot(cross(m1, m4), m2) / dot(cross(m3, m4), m2)
  const n2 = m2.map((v, i) => k2 * v - m1[i]) as V, n3 = m3.map((v, i) => k3 * v - m1[i]) as V
  let ratio: number
  if (Math.abs(n2[2]) < 0.02 || Math.abs(n3[2]) < 0.02) {
    // Um par de lados quase paralelo: a distância focal é indeterminada; usa a típica de celular.
    const f2 = (0.8 * Math.max(width, height)) ** 2
    ratio = Math.sqrt(((n2[0] ** 2 + n2[1] ** 2) / f2 + n2[2] ** 2) / ((n3[0] ** 2 + n3[1] ** 2) / f2 + n3[2] ** 2))
  } else {
    const f2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2])
    const f = Math.sqrt(f2) / Math.max(width, height)
    if (!(f > 0.35 && f < 4)) return naive
    ratio = Math.sqrt(((n2[0] ** 2 + n2[1] ** 2) / f2 + n2[2] ** 2) / ((n3[0] ** 2 + n3[1] ** 2) / f2 + n3[2] ** 2))
  }
  return Number.isFinite(ratio) && ratio / naive > 0.6 && ratio / naive < 1.67 ? ratio : naive
}

/** Corrige a perspectiva do quadrilátero e devolve uma imagem retangular. */
export function warp(src: Raster, quad: Quad, maxSide: number, aspect?: number): Raster {
  const q = quad.map((p) => ({ x: p.x * (src.width - 1), y: p.y * (src.height - 1) }))
  let w = Math.max(distance(q[0], q[1]), distance(q[3], q[2])) + 1
  let h = Math.max(distance(q[0], q[3]), distance(q[1], q[2])) + 1
  if (aspect) {
    if (w >= h) h = w / aspect
    else w = h / aspect
  } else if (!isFullQuad(quad)) {
    let ratio = trueRatio(q, src.width, src.height)
    // Perto de A4, assume A4.
    if (Math.abs(ratio * A4 - 1) < 0.09) ratio = 1 / A4
    else if (Math.abs(ratio / A4 - 1) < 0.09) ratio = A4
    if (w / h > ratio) h = w / ratio
    else w = h * ratio
  }
  const scale = Math.min(1, maxSide / Math.max(w, h))
  const width = Math.max(1, Math.round(w * scale))
  const height = Math.max(1, Math.round(h * scale))
  if (isFullQuad(quad) && width === src.width && height === src.height) {
    return { data: new Uint8ClampedArray(src.data), width, height }
  }
  const [a, b, c, d, e, f, g, i] = rectToQuad(Math.max(1, width - 1), Math.max(1, height - 1), q)
  const out = new Uint8ClampedArray(width * height * 4)
  const { data, width: sw, height: sh } = src
  let o = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++, o += 4) {
      const z = g * x + i * y + 1
      const sx = Math.min(sw - 1, Math.max(0, (a * x + b * y + c) / z))
      const sy = Math.min(sh - 1, Math.max(0, (d * x + e * y + f) / z))
      const x0 = sx | 0, y0 = sy | 0
      const fx = sx - x0, fy = sy - y0
      const p00 = (y0 * sw + x0) * 4
      const p10 = x0 + 1 < sw ? p00 + 4 : p00
      const down = y0 + 1 < sh ? sw * 4 : 0
      const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy
      for (let k = 0; k < 3; k++) {
        out[o + k] = data[p00 + k] * w00 + data[p10 + k] * w10 + data[p00 + down + k] * w01 + data[p10 + down + k] * w11
      }
      out[o + 3] = 255
    }
  }
  return { data: out, width, height }
}

export function rotate(src: Raster, degrees: number): Raster {
  const turns = (((Math.round(degrees / 90) % 4) + 4) % 4)
  if (!turns) return src
  const { width: w, height: h } = src
  const from = new Uint32Array(src.data.buffer, src.data.byteOffset, w * h)
  const to = new Uint32Array(w * h)
  const width = turns % 2 ? h : w
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const nx = turns === 1 ? h - 1 - y : turns === 2 ? w - 1 - x : y
      const ny = turns === 1 ? x : turns === 2 ? h - 1 - y : w - 1 - x
      to[ny * width + nx] = from[y * w + x]
    }
  }
  return { data: new Uint8ClampedArray(to.buffer), width, height: turns % 2 ? w : h }
}
