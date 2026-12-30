import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, FilePlus2, RotateCw, Signature as SignatureIcon, Trash2 } from 'lucide-react'
import { composePdf, type Source } from '../convert/edit.ts'
import { MAX_PDF, openPdf, PasswordNeeded, renderPage } from '../convert/reader.ts'
import { baseName, imagesToPdf } from '../convert/tools.ts'
import { toJpeg } from '../core/engine.ts'
import { toFile } from '../export/share.ts'
import { drawSignature } from '../pages.ts'
import type { Signature } from '../storage/library.ts'
import { Deliver } from './Deliver.tsx'
import { FileDrop, PasswordForm } from './FileDrop.tsx'
import { messageOf, NavBar, notify, Segmented, Sheet, Rise, Spinner, Toggle } from './kit.tsx'
import { SignatureView } from './SignatureView.tsx'
import { EDIT_TOOLS, type EditId } from './toolbox.ts'
import { t } from '../i18n/index.ts'

type Item = { key: string; source: number; index: number; turn: number; signature?: Signature; url?: string; ratio?: number }
const ACCEPT = 'application/pdf,.pdf,image/jpeg,image/png,image/webp'
const MAX_PAGES = 500

export function PdfEditor({ tool }: { tool: EditId }) {
  const { label, hint } = EDIT_TOOLS[tool]
  const [items, setItems] = useState<Item[]>([])
  const [selected, setSelected] = useState<string[]>([])
  const [loading, setLoading] = useState('')
  const [asking, setAsking] = useState<{ wrong: boolean; answer: (password: string) => void } | null>(null)
  const [exporting, setExporting] = useState(false)
  const [signing, setSigning] = useState<{ item: Item; url?: string } | null>(null)
  const [title, setTitle] = useState(t('Documento'))
  const sources = useRef<(Source & { pdf: PDFDocumentProxy })[]>([])
  const urls = useRef<string[]>([])
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    const opened = sources.current, created = urls.current
    return () => { alive.current = false; opened.forEach((s) => s.pdf.loadingTask.destroy()); created.forEach((u) => URL.revokeObjectURL(u)) }
  }, [])

  async function thumb(item: Item) {
    const canvas = await renderPage(sources.current[item.source].pdf, item.index, 420)
    const ratio = canvas.width / canvas.height
    const url = URL.createObjectURL(await toJpeg(canvas, 0.82))
    canvas.width = 0
    urls.current.push(url)
    if (alive.current) setItems((all) => all.map((i) => (i.key === item.key ? { ...i, url, ratio } : i)))
  }

  async function add(files: File[]) {
    const fresh: Item[] = []
    try {
      for (const file of files) {
        setLoading(t`Abrindo ${file.name}…`)
        if (file.size > MAX_PDF) throw new Error(t('Use arquivos de até 150 MB.'))
        const data = await (file.type.startsWith('image/') ? await imagesToPdf([file], file.name) : file).arrayBuffer()
        let password: string | undefined
        let pdf: PDFDocumentProxy | undefined
        while (!pdf) {
          try { pdf = await openPdf(data, password) } catch (error) {
            if (!(error instanceof PasswordNeeded)) throw error
            password = await new Promise<string>((answer) => setAsking({ wrong: error.wrong, answer }))
            setAsking(null)
          }
        }
        if (items.length + fresh.length + pdf.numPages > MAX_PAGES) { await pdf.loadingTask.destroy(); throw new Error(t`O limite é de ${MAX_PAGES} páginas por vez.`) }
        const source = sources.current.push({ data, password, pdf }) - 1
        if (source === 0) setTitle(baseName(file))
        for (let index = 0; index < pdf.numPages; index++) fresh.push({ key: `${source}-${index}`, source, index, turn: 0 })
      }
    } catch (error) { notify(messageOf(error)) }
    if (!alive.current) return
    setLoading('')
    setItems((all) => [...all, ...fresh])
    if (tool === 'sign' && fresh.length === 1) setSelected([fresh[0].key])
    if (!items.length && fresh.length && (tool === 'watermark' || tool === 'protect')) setExporting(true)
    for (const item of fresh) { if (!alive.current) return; await thumb(item).catch(() => undefined) }
  }

  const isOn = (item: Item) => selected.includes(item.key)
  const toggle = (item: Item) => setSelected(tool === 'sign' ? [item.key] : isOn(item) ? selected.filter((k) => k !== item.key) : [...selected, item.key])
  const rotateAll = () => setItems(items.map((item) => {
    if (selected.length && !isOn(item)) return item
    const signature = item.signature && { ...item.signature, strokes: item.signature.strokes.map((s) => s.map(([x, y]): [number, number] => [1 - y, x])) }
    return { ...item, turn: item.turn + 90, signature }
  }))
  const move = (by: 1 | -1) => {
    const next = [...items]
    const order = next.map((_, i) => i)
    if (by > 0) order.reverse()
    for (const i of order) {
      const to = i + by
      if (isOn(next[i]) && next[to] && !isOn(next[to])) [next[i], next[to]] = [next[to], next[i]]
    }
    setItems(next)
  }
  const remove = () => {
    if (selected.length === items.length) { notify(t('O PDF precisa de pelo menos uma página.')); return }
    setItems(items.filter((i) => !isOn(i)))
    setSelected([])
  }
  async function sign() {
    const item = items.find(isOn)
    if (!item) { notify(t('Toque primeiro na página que vai assinar.')); return }
    setLoading(t('Abrindo página…'))
    try {
      const flat = await renderPage(sources.current[item.source].pdf, item.index, 1400)
      const turns = (item.turn / 90) % 4
      const canvas = document.createElement('canvas')
      canvas.width = turns % 2 ? flat.height : flat.width
      canvas.height = turns % 2 ? flat.width : flat.height
      const context = canvas.getContext('2d')!
      context.translate(canvas.width / 2, canvas.height / 2)
      context.rotate((turns * Math.PI) / 2)
      context.drawImage(flat, -flat.width / 2, -flat.height / 2)
      const url = URL.createObjectURL(await toJpeg(canvas, 0.9))
      urls.current.push(url)
      setSigning({ item, url })
    } catch (error) { notify(messageOf(error)) } finally { setLoading('') }
  }

  if (signing) return <SignatureView url={signing.url} onCancel={() => setSigning(null)} onDone={(signature) => { setItems(items.map((i) => (i.key === signing.item.key ? { ...i, signature } : i))); setSigning(null); notify(t('Assinatura colocada. Toque em Exportar.')) }} />

  return <div className="screen tool">
    <NavBar title={items.length ? label : ''} trailing={items.length > 0 && <button className="link strong" disabled={!!loading} onClick={() => setExporting(true)}>{t('Exportar')}</button>} />
    {!items.length && <h1 className="large-title">{label}</h1>}
    <p className="tool-about">{hint}</p>
    {asking ? <PasswordForm wrong={asking.wrong} onSubmit={asking.answer} /> : !items.length && !loading && <FileDrop label={tool === 'merge' ? t('Escolher PDFs') : t('Escolher PDF')} accept={ACCEPT} multiple onFiles={add} />}
    {items.length > 0 && !asking && <>
      <ol className="pages">{items.map((item, i) => <Rise key={item.key} order={i}>
        <button className={`page-card pick ${isOn(item) ? 'on' : ''}`} aria-pressed={isOn(item)} aria-label={t`Página ${i + 1}`} onClick={() => toggle(item)}>
          <span className="turning" style={{ rotate: `${item.turn}deg`, scale: (item.turn / 90) % 2 ? '.74' : '1' }}>{item.url ? <img src={item.url} alt="" draggable={false} /> : <Spinner label={t('Carregando página')} />}{item.signature && <SignedMark signature={item.signature} turns={(item.turn / 90) % 4} ratio={item.ratio ?? 1} />}</span>
          <span className="tick"><Check size={15} strokeWidth={3} aria-hidden /></span>
        </button>
        <div className="page-foot"><span>{i + 1}</span></div>
      </Rise>)}</ol>
      <div className="toolbar">
        <Adder onFiles={add} />
        <button onClick={rotateAll}><RotateCw size={23} aria-hidden /><span>{t('Girar')}</span></button>
        <button onClick={() => move(-1)} disabled={!selected.length}><ArrowLeft size={23} aria-hidden /><span>{t('Antes')}</span></button>
        <button onClick={() => move(1)} disabled={!selected.length}><ArrowRight size={23} aria-hidden /><span>{t('Depois')}</span></button>
        <button onClick={sign}><SignatureIcon size={23} aria-hidden /><span>{t('Assinar')}</span></button>
        <button onClick={remove} disabled={!selected.length}><Trash2 size={23} aria-hidden /><span>{t('Apagar')}</span></button>
      </div>
    </>}
    {loading && !asking && <div className="working"><Spinner label={loading} />{loading}</div>}
    {exporting && <Exporter tool={tool} title={title} items={items} selected={selected} sources={sources.current} onClose={() => setExporting(false)} />}
  </div>
}

function Adder({ onFiles }: { onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null)
  return <button onClick={() => input.current?.click()}><input ref={input} hidden type="file" accept={ACCEPT} multiple onClick={(e) => e.stopPropagation()} onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ''; if (files.length) onFiles(files) }} /><FilePlus2 size={23} aria-hidden /><span>{t('Incluir')}</span></button>
}

/** Desenhada na orientação de origem, porque a miniatura inteira é girada junto. */
function SignedMark({ signature, ratio, turns }: { signature: Signature; ratio: number; turns: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => { const c = ref.current!; c.width = ratio > 1 ? 400 : 400 * ratio; c.height = c.width / ratio; let { strokes } = signature; for (let i = 0; i < turns; i++) strokes = strokes.map((s) => s.map(([x, y]): [number, number] => [y, 1 - x])); drawSignature(c.getContext('2d')!, { ...signature, strokes }, c.width, c.height) }, [signature, ratio, turns])
  return <canvas ref={ref} className="signed" role="img" aria-label={t('Página assinada')} />
}

function Exporter({ tool, title, items, selected, sources, onClose }: { tool: EditId; title: string; items: Item[]; selected: string[]; sources: Source[]; onClose: () => void }) {
  const [scope, setScope] = useState<'all' | 'some' | 'each'>(tool === 'split' ? (selected.length ? 'some' : 'each') : 'all')
  const [marked, setMarked] = useState(tool === 'watermark')
  const [mark, setMark] = useState('CONFIDENCIAL')
  const [locked, setLocked] = useState(tool === 'protect')
  const [password, setPassword] = useState('')
  const [state, setState] = useState<{ busy?: boolean; error?: string; files?: File[] }>({})

  async function build() {
    setState({ busy: true })
    try {
      const options = { title, watermark: marked ? mark.trim() : undefined, password: locked ? password : undefined }
      const pages = scope === 'some' ? items.filter((i) => selected.includes(i.key)) : items
      const groups = scope === 'each' ? pages.map((p) => [p]) : [pages]
      const files: File[] = []
      for (const [i, group] of groups.entries()) files.push(toFile(await composePdf(sources, group, options), groups.length > 1 ? `${title} ${i + 1}` : title, 'pdf'))
      setState({ files })
    } catch (error) { setState({ error: messageOf(error) }) }
  }

  if (state.files) return <Sheet title={t('Exportar')} onClose={onClose}><Deliver files={state.files} title={title} keep={!locked} note={locked ? t('Sem a senha, este arquivo não pode ser recuperado.') : undefined} /></Sheet>
  const invalid = (marked && !mark.trim()) || (locked && password.length < 4)
  return <Sheet title={t('Exportar')} onClose={onClose} closeLabel={t('Cancelar')}>
    <Segmented label={t('Páginas')} value={scope} onChange={setScope} options={[{ value: 'all', label: t('Um PDF') }, ...(selected.length ? [{ value: 'some' as const, label: t`Só ${selected.length} ${selected.length === 1 ? t('marcada') : t('marcadas')}` }] : []), { value: 'each', label: t('Uma por arquivo') }]} />
    <div className="group export-options">
      <Toggle label={t('Marca-d’água')} checked={marked} onChange={setMarked} />
      {marked && <input className="field" aria-label={t('Texto da marca-d’água')} value={mark} maxLength={40} onChange={(e) => setMark(e.target.value)} />}
      <Toggle label={t('Proteger com senha')} detail={t('AES-256. Só abre com a senha.')} checked={locked} onChange={setLocked} />
      {locked && <input className="field" type="password" autoComplete="new-password" placeholder={t('Senha, com 4 caracteres ou mais')} aria-label={t('Senha do PDF')} value={password} onChange={(e) => setPassword(e.target.value)} />}
    </div>
    {state.error && <p className="form-error" role="alert">{state.error}</p>}
    <button className="button" disabled={state.busy || invalid} onClick={build}>{state.busy ? <Spinner label={t('Gerando')} /> : t('Gerar PDF')}</button>
  </Sheet>
}
