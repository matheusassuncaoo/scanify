import assert from 'node:assert/strict'
import { test } from 'node:test'
import { detectDocument, refineQuad } from '../src/core/detect.ts'
import { applyFilter } from '../src/core/filters.ts'
import { maxCornerShift, orderQuad, rotate, trueRatio, warp } from '../src/core/geometry.ts'
import type { Point, Quad, Raster } from '../src/core/types.ts'

type Color = [number, number, number]

function insideQuad(q: Quad, x: number, y: number) {
  return q.every((a, i) => {
    const b = q[(i + 1) % 4]
    return (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) >= 0
  })
}

/** Foto sintética: folha com linhas de texto sobre uma mesa, sombra e ruído. */
function photo(quad: Quad, paper: Color, table: Color, w = 240, h = 320): Raster {
  const data = new Uint8ClampedArray(w * h * 4)
  let seed = 7
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 12
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const nx = x / (w - 1), ny = y / (h - 1)
    const inside = insideQuad(quad, nx, ny)
    const ink = inside && y % 12 < 3 && nx > quad[0].x + 0.12 && nx < quad[1].x - 0.15
    const shade = 1 - 0.35 * nx
    const n = noise()
    for (let k = 0; k < 3; k++) data[(y * w + x) * 4 + k] = (ink ? 40 : (inside ? paper : table)[k]) * shade + n
    data[(y * w + x) * 4 + 3] = 255
  }
  return { data, width: w, height: h }
}

const skewed: Quad = [{ x: 0.2, y: 0.15 }, { x: 0.82, y: 0.11 }, { x: 0.9, y: 0.85 }, { x: 0.12, y: 0.9 }]

for (const [name, paper, table] of [
  ['mesa escura', [240, 240, 238], [70, 55, 45]],
  ['mesa de madeira clara', [235, 235, 232], [205, 175, 130]],
  ['papel escuro em fundo claro', [90, 90, 95], [225, 225, 225]],
] as [string, Color, Color][]) {
  test(`detecta folha em perspectiva: ${name}`, () => {
    const found = detectDocument(photo(skewed, paper, table))
    assert.ok(found, 'nenhum documento encontrado')
    assert.ok(maxCornerShift(found, skewed) < 0.025, `desvio de ${maxCornerShift(found, skewed)}`)
  })
}

test('não inventa documento em superfície lisa', () => {
  const nowhere: Quad = [{ x: 2, y: 2 }, { x: 3, y: 2 }, { x: 3, y: 3 }, { x: 2, y: 3 }]
  assert.equal(detectDocument(photo(nowhere, [0, 0, 0], [180, 170, 160])), null)
})

test('ordena cantos a partir do superior esquerdo', () => {
  const shuffled: Point[] = [skewed[2], skewed[0], skewed[3], skewed[1]]
  assert.deepEqual(orderQuad(shuffled), skewed)
})

test('correção de perspectiva preenche a página só com papel', () => {
  const page = warp(photo(skewed, [240, 240, 238], [70, 55, 45]), skewed, 400)
  for (const [x, y] of [[4, 4], [page.width - 5, 4], [page.width - 5, page.height - 5], [4, page.height - 5]]) {
    assert.ok(page.data[(y * page.width + x) * 4] > 130, `canto ${x},${y} mostra a mesa`)
  }
})

test('quatro giros de 90° restauram a imagem', () => {
  const src = photo(skewed, [240, 240, 238], [70, 55, 45], 31, 47)
  let out = src
  for (let i = 0; i < 4; i++) out = rotate(out, 90)
  assert.deepEqual(out.data, src.data)
  assert.equal(rotate(src, 90).width, 47)
})

test('filtros clareiam a sombra e preservam a tinta', () => {
  const page = warp(photo(skewed, [240, 240, 238], [70, 55, 45]), skewed, 400)
  for (const filter of ['lighten', 'magic', 'gray', 'bw'] as const) {
    const { data } = applyFilter(page, filter)
    let white = 0, dark = 0
    for (let i = 0; i < data.length; i += 4) { if (data[i] > 225) white++; else if (data[i] < 110) dark++ }
    const total = data.length / 4
    assert.ok(white / total > 0.55, `${filter}: papel branco em ${white / total}`)
    assert.ok(dark / total > 0.05, `${filter}: tinta em ${dark / total}`)
  }
})

test('ajuste fino corrige estimativa desviada', () => {
  const big = photo(skewed, [240, 240, 238], [205, 175, 130], 900, 1200)
  const rough = skewed.map((p, i) => ({ x: p.x + (i % 2 ? 0.006 : -0.005), y: p.y + (i < 2 ? 0.006 : -0.005) })) as Quad
  const fine = refineQuad(big, rough)
  assert.ok(maxCornerShift(fine, skewed) < 0.0035, `desvio de ${maxCornerShift(fine, skewed)}`)
})

test('recupera a proporção de uma A4 fotografada inclinada', () => {
  // Câmera de verdade: folha 210×297 girada no espaço, projetada com foco conhecido.
  for (const [pitch, yaw] of [[0.5, 0.15], [0.35, -0.3], [0.4, 0], [0, 0]]) {
    const project = (x: number, y: number): Point => {
      const y1 = y * Math.cos(pitch), z1 = y * Math.sin(pitch)
      const x2 = x * Math.cos(yaw) + z1 * Math.sin(yaw), z2 = -x * Math.sin(yaw) + z1 * Math.cos(yaw)
      return { x: 900 + (2000 * x2) / (520 + z2), y: 1200 + (2000 * y1) / (520 + z2) }
    }
    const quad = [project(-105, -148.5), project(105, -148.5), project(105, 148.5), project(-105, 148.5)]
    assert.ok(Math.abs(trueRatio(quad, 1800, 2400) - 210 / 297) < 0.03, `inclinação ${pitch}/${yaw}: ${trueRatio(quad, 1800, 2400)}`)
  }
})
