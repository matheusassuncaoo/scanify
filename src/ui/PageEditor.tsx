import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { Blend, Crop, RotateCw, Signature as SignatureIcon, SlidersHorizontal, Trash2 } from 'lucide-react'
import { decode, renderRaster, swatches, toCanvas, toRaster } from '../core/engine.ts'
import type { FilterName, Raster } from '../core/types.ts'
import { drawSignature, editPage } from '../pages.ts'
import { deleteDocs, getDoc, readBlob, updateDoc, useLibrary, type PageInfo } from '../storage/library.ts'
import { CropView } from './CropView.tsx'
import { ActionSheet, messageOf, NavBar, notify, shared, Spinner, useStoredImage } from './kit.tsx'
import { back } from './nav.ts'
import { SignatureView } from './SignatureView.tsx'
import { t } from '../i18n/index.ts'

const FILTERS: { value: FilterName; label: string }[] = [
  { value: 'original', label: t('Original') },
  { value: 'lighten', label: t('Clarear') },
  { value: 'magic', label: t('Cor viva') },
  { value: 'gray', label: t('Cinza') },
  { value: 'bw', label: t('P&B') },
  { value: 'board', label: t('Quadro') },
  { value: 'print', label: t('Sem caneta') },
]

type Look = Pick<PageInfo, 'filter' | 'brightness' | 'contrast'>

export function PageEditor({ docId, pageId }: { docId: string; pageId: string }) {
  useLibrary()
  const doc = getDoc(docId)
  const page = doc?.pages.find((item) => item.id === pageId)
  const [tool, setTool] = useState<'filter' | 'adjust' | 'crop' | 'sign' | null>('filter')
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const thumb = useStoredImage(docId, page?.id, 'thumb', page?.rev)
  const url = useStoredImage(docId, page?.id, 'final', page?.rev) ?? thumb

  if (!doc || !page) return <div className="screen"><NavBar title={t('Página')} /><p className="no-results">{t('Esta página não está mais no aparelho.')}</p></div>

  const edit = async (change: Partial<PageInfo>) => {
    setBusy(true)
    try { await editPage(docId, pageId, change) } catch (error) { notify(messageOf(error)) } finally { setBusy(false) }
  }

  const remove = async () => {
    try {
      if (doc.pages.length === 1) await deleteDocs([docId])
      else await updateDoc(docId, ({ pages }) => ({ pages: pages.filter((p) => p.id !== pageId) }))
      back()
    } catch (error) { notify(messageOf(error)) }
  }

  if (tool === 'crop') return <CropView docId={docId} page={page} onCancel={() => setTool(null)} onDone={(quad) => { setTool(null); if (page.signature) notify(t('A assinatura foi removida. Assine de novo após o recorte.')); edit({ quad }) }} />
  if (tool === 'sign') return <SignatureView url={url} onCancel={() => setTool(null)} onDone={(signature) => { setTool(null); edit({ signature }) }} />

  return <div className="screen editor">
    <NavBar title={t`Página ${doc.pages.indexOf(page) + 1} de ${doc.pages.length}`} backLabel={t('Pronto')} trailing={busy && <Spinner label={t('Salvando')} />} />
    <LookPanel key={`${page.id}/${page.rotation}/${JSON.stringify(page.quad)}/${!!page.signature}`} docId={docId} page={page} url={url} tool={tool} onError={(e) => notify(messageOf(e))} />
    <div className="toolbar">
      <button onClick={() => setTool('crop')} disabled={busy}><Crop size={23} aria-hidden /><span>{t('Recortar')}</span></button>
      <button onClick={() => edit({ rotation: (page.rotation + 90) % 360 })} disabled={busy}><RotateCw size={23} aria-hidden /><span>{t('Girar')}</span></button>
      <button aria-pressed={tool === 'filter'} onClick={() => setTool('filter')}><Blend size={23} aria-hidden /><span>{t('Filtros')}</span></button>
      <button aria-pressed={tool === 'adjust'} onClick={() => setTool('adjust')}><SlidersHorizontal size={23} aria-hidden /><span>{t('Ajustar')}</span></button>
      <button onClick={() => (page.signature ? edit({ signature: undefined }).then(() => notify(t('Assinatura removida.'))) : setTool('sign'))} disabled={busy}><SignatureIcon size={23} aria-hidden /><span>{page.signature ? t('Tirar ass.') : t('Assinar')}</span></button>
      <button onClick={() => setConfirm(true)}><Trash2 size={23} aria-hidden /><span>{t('Apagar')}</span></button>
    </div>
    {confirm && <ActionSheet title={t('Apagar esta página?')} onClose={() => setConfirm(false)} choices={[{ label: t('Apagar página'), danger: true, run: remove }]} />}
  </div>
}

/** Prévia imediata em resolução de tela; a versão completa é gravada logo depois. */
function LookPanel({ docId, page, url, tool, onError }: { docId: string; page: PageInfo; url?: string; tool: string | null; onError: (error: unknown) => void }) {
  const [look, setLook] = useState<Look>({ filter: page.filter, brightness: page.brightness, contrast: page.contrast })
  const [previewing, setPreviewing] = useState(false)
  const [samples, setSamples] = useState<Raster[]>([])
  const canvas = useRef<HTMLCanvasElement>(null)
  const source = useRef<Promise<Raster> | null>(null)
  const commit = useRef<{ timer: number; run: () => void } | null>(null)
  const geometry = useRef(page)

  useEffect(() => {
    let active = true
    source.current = readBlob(docId, page.id, 'source').then(decode).then((bitmap) => {
      const raster = toRaster(bitmap, 1200)
      bitmap.close()
      return raster
    })
    source.current.then((raster) => swatches(raster, geometry.current.quad, geometry.current.rotation, FILTERS.map((f) => f.value), 150))
      .then((result) => active && setSamples(result)).catch(() => undefined)
    // Ao sair com uma mudança pendente, grava na hora.
    return () => { active = false; if (commit.current) { window.clearTimeout(commit.current.timer); commit.current.run() } }
  }, [docId, page.id])

  const latest = useRef(0)
  async function change(update: Partial<Look>) {
    const next = { ...look, ...update }
    setLook(next)
    if (commit.current) window.clearTimeout(commit.current.timer)
    const run = () => { commit.current = null; editPage(docId, page.id, next).catch(onError) }
    commit.current = { run, timer: window.setTimeout(run, 700) }
    const turn = ++latest.current
    try {
      const { quad, rotation, aspect, signature } = geometry.current
      const raster = await renderRaster(await source.current!, { ...next, quad, rotation, aspect, maxSide: 1200 })
      if (turn !== latest.current || !canvas.current) return
      const image = toCanvas(raster)
      canvas.current.width = image.width
      canvas.current.height = image.height
      const context = canvas.current.getContext('2d')!
      context.drawImage(image, 0, 0)
      if (signature) drawSignature(context, signature, image.width, image.height)
      setPreviewing(true)
    } catch (error) { onError(error) }
  }

  return <>
    <div className="stage" style={shared(page.id)}>
      <canvas ref={canvas} hidden={!previewing} role="img" aria-label={t('Prévia da página')} />
      {!previewing && (url ? <img src={url} alt={t('Página digitalizada')} draggable={false} /> : <Spinner label={t('Abrindo página')} />)}
    </div>
    <div className="panel">
      {tool === 'filter' && <div className="filters" role="radiogroup" aria-label={t('Filtro')}>{FILTERS.map((filter, index) => <label key={filter.value} className={look.filter === filter.value ? 'on' : ''}>
        <input type="radio" name="filtro" checked={look.filter === filter.value} onChange={() => change({ filter: filter.value })} />
        <Swatch raster={samples[index]} />{filter.label}
      </label>)}</div>}
      {tool === 'adjust' && <div className="sliders">
        <Slider label={t('Brilho')} value={look.brightness} onChange={(brightness) => change({ brightness })} />
        <Slider label={t('Contraste')} value={look.contrast} onChange={(contrast) => change({ contrast })} />
      </div>}
    </div>
  </>
}

function Swatch({ raster }: { raster?: Raster }) {
  const ref: RefObject<HTMLCanvasElement | null> = useRef(null)
  useEffect(() => {
    if (!raster || !ref.current) return
    ref.current.width = raster.width
    ref.current.height = raster.height
    ref.current.getContext('2d')!.drawImage(toCanvas(raster), 0, 0)
  }, [raster])
  return <canvas ref={ref} aria-hidden />
}

function Slider({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return <label className="slider"><span>{label}</span>
    <input type="range" min={-50} max={50} value={value} style={{ '--at': `${value + 50}%` } as CSSProperties} onChange={(event) => onChange(Number(event.target.value))} onDoubleClick={() => onChange(0)} />
    <output>{value > 0 ? `+${value}` : value}</output></label>
}
