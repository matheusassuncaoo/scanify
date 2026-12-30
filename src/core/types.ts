/** Imagem RGBA crua. Compatível com ImageData, mas utilizável em worker e testes. */
export type Raster = { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number }
export type Point = { x: number; y: number }
/** Cantos normalizados (0–1): superior esq., superior dir., inferior dir., inferior esq. */
export type Quad = [Point, Point, Point, Point]
export type FilterName = 'original' | 'lighten' | 'magic' | 'gray' | 'bw' | 'board' | 'print'

export type RenderOptions = {
  quad: Quad
  filter: FilterName
  /** -50 a 50 */
  brightness: number
  /** -50 a 50 */
  contrast: number
  rotation: number
  maxSide: number
  /** Força a proporção largura/altura (ex.: cartão de identidade). */
  aspect?: number
}

export const FULL_QUAD: Quad = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }]
