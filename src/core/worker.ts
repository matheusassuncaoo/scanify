import { detectDocument, refineQuad } from './detect.ts'
import { applyFilter, render } from './filters.ts'
import { rotate, warp } from './geometry.ts'
import type { FilterName, Quad, Raster, RenderOptions } from './types.ts'

export type Job =
  | { op: 'detect'; raster: Raster }
  | { op: 'refine'; raster: Raster; quad: Quad }
  | { op: 'render'; raster: Raster; options: RenderOptions }
  | { op: 'swatches'; raster: Raster; quad: Quad; rotation: number; filters: FilterName[]; side: number }

const scope = self as unknown as {
  onmessage: (event: MessageEvent<{ id: number; job: Job }>) => void
  postMessage: (message: unknown, transfer?: Transferable[]) => void
}

function run(job: Job): Quad | null | Raster | Raster[] {
  if (job.op === 'detect') return detectDocument(job.raster)
  if (job.op === 'refine') return refineQuad(job.raster, job.quad)
  if (job.op === 'render') return render(job.raster, job.options)
  const small = rotate(warp(job.raster, job.quad, job.side), job.rotation)
  return job.filters.map((filter) => applyFilter(small, filter))
}

scope.onmessage = ({ data: { id, job } }) => {
  try {
    const result = run(job)
    const rasters = Array.isArray(result) ? result.filter((r): r is Raster => 'data' in r) : result && 'data' in result ? [result] : []
    scope.postMessage({ id, result }, rasters.map((r) => r.data.buffer))
  } catch (error) {
    scope.postMessage({ id, error: error instanceof Error ? error.message : 'Falha ao processar a imagem.' })
  }
}
