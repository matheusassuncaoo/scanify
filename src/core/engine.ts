import { DETECT_SIDE, REFINE_SIDE } from './detect.ts'
import type { FilterName, Quad, Raster, RenderOptions } from './types.ts'
import type { Job } from './worker.ts'
import { t } from '../i18n/index.ts'

/** Ponte com o worker de imagem. Nenhum dado sai da memória do navegador. */
type Pending = { resolve: (value: never) => void; reject: (error: Error) => void }
type Channel = { worker: Worker; pending: Map<number, Pending> }
let counter = 0
const channels: Partial<Record<'live' | 'heavy', Channel>> = {}

function channel(name: 'live' | 'heavy'): Channel {
  const existing = channels[name]
  if (existing) return existing
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  const created: Channel = { worker, pending: new Map() }
  worker.onmessage = ({ data }) => {
    const job = created.pending.get(data.id)
    created.pending.delete(data.id)
    if (data.error) job?.reject(new Error(data.error))
    else job?.resolve(data.result as never)
  }
  worker.onerror = () => {
    created.pending.forEach((job) => job.reject(new Error(t('Falha no processamento da imagem.'))))
    worker.terminate()
    delete channels[name]
  }
  channels[name] = created
  return created
}

function call<T>(job: Job, name: 'live' | 'heavy' = 'heavy'): Promise<T> {
  const { worker, pending } = channel(name)
  return new Promise<T>((resolve, reject) => {
    const id = ++counter
    pending.set(id, { resolve: resolve as Pending['resolve'], reject })
    worker.postMessage({ id, job }, job.op === 'detect' ? [job.raster.data.buffer] : [])
  })
}

/** A detecção usa um worker próprio para a câmera não esperar o processamento de páginas. */
export const detect = (raster: Raster) => call<Quad | null>({ op: 'detect', raster }, 'live')
export const renderRaster = (raster: Raster, options: RenderOptions) => call<Raster>({ op: 'render', raster, options })
export const swatches = (raster: Raster, quad: Quad, rotation: number, filters: FilterName[], side: number) =>
  call<Raster[]>({ op: 'swatches', raster, quad, rotation, filters, side })

type Drawable = HTMLCanvasElement | HTMLVideoElement | ImageBitmap

/** Redesenha a fonte num canvas com lado maior limitado e devolve os pixels. */
export function toRaster(source: Drawable, maxSide: number): Raster {
  const sw = source instanceof HTMLVideoElement ? source.videoWidth : source.width
  const sh = source instanceof HTMLVideoElement ? source.videoHeight : source.height
  const scale = Math.min(1, maxSide / Math.max(sw, sh))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(sw * scale))
  canvas.height = Math.max(1, Math.round(sh * scale))
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error(t('O navegador não liberou memória para a imagem.'))
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, canvas.width, canvas.height)
  const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height)
  canvas.width = 0
  return { data: data as Uint8ClampedArray<ArrayBuffer>, width, height }
}

/** Detecção rápida, para cada quadro da câmera. */
export const detectIn = (source: Drawable) => detect(toRaster(source, DETECT_SIDE))

/** Detecção com ajuste fino, para a foto capturada. `hint` vale quando a foto não revela as bordas. */
export async function locateIn(source: Drawable, hint: Quad | null = null): Promise<Quad | null> {
  const quad = (await detectIn(source)) ?? hint
  return quad && call<Quad>({ op: 'refine', raster: toRaster(source, REFINE_SIDE), quad })
}

export function toCanvas(raster: Raster): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = raster.width
  canvas.height = raster.height
  canvas.getContext('2d')!.putImageData(new ImageData(raster.data, raster.width, raster.height), 0, 0)
  return canvas
}

/** Recodificar pelo canvas também descarta EXIF, inclusive a localização GPS da foto. */
export function toJpeg(canvas: HTMLCanvasElement, quality = 0.9): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error(t('Não foi possível criar a imagem.')))), 'image/jpeg', quality))
}

export async function decode(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' })
  } catch {
    throw new Error(t('Não consegui abrir esta imagem. Tente um arquivo JPG ou PNG.'))
  }
}
