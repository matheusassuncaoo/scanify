import { rotate, warp } from './geometry.ts'
import type { FilterName, Raster, RenderOptions } from './types.ts'

/**
 * Estima a iluminação do papel numa grade grossa: percentil alto por célula,
 * expandido e suavizado. Dividir por ela remove sombras e a cor da luz.
 */
function estimateLight({ data, width, height }: Raster) {
  const cell = Math.max(8, Math.ceil(Math.max(width, height) / 40))
  const cols = Math.ceil(width / cell), rows = Math.ceil(height / cell)
  const grid = new Float32Array(cols * rows * 3)
  const stride = Math.max(1, Math.floor(cell / 14))
  const hist = new Uint32Array(256)
  const peak = [0, 0, 0]
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      for (let k = 0; k < 3; k++) {
        hist.fill(0)
        let n = 0
        for (let y = cy * cell; y < Math.min(height, (cy + 1) * cell); y += stride) {
          for (let x = cx * cell; x < Math.min(width, (cx + 1) * cell); x += stride) {
            hist[data[(y * width + x) * 4 + k]]++
            n++
          }
        }
        let level = 255
        let seen = 0
        while (level > 0 && (seen += hist[level]) < n * 0.15) level--
        grid[(cy * cols + cx) * 3 + k] = level
        peak[k] = Math.max(peak[k], level)
      }
    }
  }
  const pass = (from: Float32Array, mode: 'max' | 'mean') => {
    const to = new Float32Array(from.length)
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) for (let k = 0; k < 3; k++) {
      let value = 0, n = 0
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy
        if (xx < 0 || yy < 0 || xx >= cols || yy >= rows) continue
        const v = from[(yy * cols + xx) * 3 + k]
        value = mode === 'max' ? Math.max(value, v) : value + v
        n++
      }
      to[(y * cols + x) * 3 + k] = mode === 'max' ? value : value / n
    }
    return to
  }
  const smooth = pass(pass(pass(grid, 'max'), 'mean'), 'mean')
  // Piso: áreas escuras de verdade (fotos, tarjas) não devem virar papel branco.
  for (let i = 0; i < smooth.length; i++) smooth[i] = Math.max(smooth[i], peak[i % 3] * 0.42, 24)
  return { smooth, cols, rows, cell }
}

/** Divide cada pixel pela iluminação estimada: papel fica perto de 255. */
function flatten(src: Raster): Raster {
  const { data, width, height } = src
  const { smooth, cols, rows, cell } = estimateLight(src)
  const out = new Uint8ClampedArray(data.length)
  for (let y = 0; y < height; y++) {
    const gy = Math.min(rows - 1, Math.max(0, (y + 0.5) / cell - 0.5))
    const y0 = gy | 0, y1 = Math.min(rows - 1, y0 + 1), fy = gy - y0
    for (let x = 0; x < width; x++) {
      const gx = Math.min(cols - 1, Math.max(0, (x + 0.5) / cell - 0.5))
      const x0 = gx | 0, x1 = Math.min(cols - 1, x0 + 1), fx = gx - x0
      const a = (y0 * cols + x0) * 3, b = (y0 * cols + x1) * 3
      const c = (y1 * cols + x0) * 3, d = (y1 * cols + x1) * 3
      const o = (y * width + x) * 4
      for (let k = 0; k < 3; k++) {
        const top = smooth[a + k] + (smooth[b + k] - smooth[a + k]) * fx
        const bottom = smooth[c + k] + (smooth[d + k] - smooth[c + k]) * fx
        out[o + k] = (data[o + k] * 255) / (top + (bottom - top) * fy)
      }
      out[o + 3] = 255
    }
  }
  return { data: out, width, height }
}

function curve(raster: Raster, map: (v: number) => number) {
  const table = Uint8ClampedArray.from({ length: 256 }, (_, v) => map(v))
  const { data } = raster
  for (let i = 0; i < data.length; i += 4) {
    data[i] = table[data[i]]
    data[i + 1] = table[data[i + 1]]
    data[i + 2] = table[data[i + 2]]
  }
}

function desaturate({ data }: Raster) {
  for (let i = 0; i < data.length; i += 4) {
    data[i] = data[i + 1] = data[i + 2] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
  }
}

function saturate({ data }: Raster, amount: number) {
  for (let i = 0; i < data.length; i += 4) {
    const l = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
    for (let k = 0; k < 3; k++) data[i + k] = l + (data[i + k] - l) * amount
  }
}

/** Limiar adaptativo pela média local, com transição suave para não serrilhar. */
function threshold({ data, width, height }: Raster) {
  const sums = new Float64Array((width + 1) * (height + 1))
  for (let y = 0; y < height; y++) {
    let row = 0
    for (let x = 0; x < width; x++) {
      row += data[(y * width + x) * 4]
      sums[(y + 1) * (width + 1) + x + 1] = sums[y * (width + 1) + x + 1] + row
    }
  }
  const r = Math.max(6, Math.round(Math.max(width, height) / 50))
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(height, y + r + 1)
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(width, x + r + 1)
      const sum = sums[y1 * (width + 1) + x1] - sums[y0 * (width + 1) + x1] - sums[y1 * (width + 1) + x0] + sums[y0 * (width + 1) + x0]
      const limit = Math.max(70, (sum / ((x1 - x0) * (y1 - y0))) * 0.86)
      const i = (y * width + x) * 4
      data[i] = data[i + 1] = data[i + 2] = (data[i] - limit) * 7 + 128
    }
  }
}

/** Apaga tinta colorida (caneta azul ou vermelha) e mantém o que é preto ou cinza. */
function dropColoredInk({ data }: Raster) {
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2]
    const chroma = Math.max(r, g, b) - Math.min(r, g, b)
    const t = Math.min(1, Math.max(0, (chroma - 16) / 26))
    const gray = 0.299 * r + 0.587 * g + 0.114 * b
    data[i] = data[i + 1] = data[i + 2] = gray + (255 - gray) * t
  }
}

export function applyFilter(src: Raster, filter: FilterName): Raster {
  if (filter === 'original') return { ...src, data: new Uint8ClampedArray(src.data) }
  const out = flatten(src)
  const levels = (low: number, high: number) => curve(out, (v) => ((v - low) * 255) / (high - low))
  if (filter === 'lighten') levels(0, 246)
  if (filter === 'magic') { levels(38, 232); saturate(out, 1.3) }
  if (filter === 'gray') { desaturate(out); levels(30, 236) }
  if (filter === 'board') { levels(70, 226); saturate(out, 1.9) }
  if (filter === 'print') { dropColoredInk(out); levels(48, 208) }
  if (filter === 'bw') { desaturate(out); threshold(out) }
  return out
}

export function adjust(raster: Raster, brightness: number, contrast: number) {
  if (!brightness && !contrast) return
  const gain = contrast >= 0 ? 1 + contrast / 40 : 1 + contrast / 80
  curve(raster, (v) => (v - 128) * gain + 128 + brightness * 1.6)
}

export function render(src: Raster, options: RenderOptions): Raster {
  const flat = warp(src, options.quad, options.maxSide, options.aspect)
  const out = applyFilter(flat, options.filter)
  adjust(out, options.brightness, options.contrast)
  return rotate(out, options.rotation)
}
