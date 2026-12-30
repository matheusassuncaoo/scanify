import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { ChevronLeft } from 'lucide-react'
import { readBlob, type BlobKind } from '../storage/library.ts'
import { back } from './nav.ts'
import { t } from '../i18n/index.ts'

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : t('Algo deu errado. Tente de novo.'))

/* ---------- Aviso temporário ---------- */

let toast: { id: number; text: string } | null = null
let timer = 0
const toastListeners = new Set<() => void>()
const emit = () => toastListeners.forEach((listener) => listener())

export function notify(text: string) {
  toast = { id: Date.now(), text }
  window.clearTimeout(timer)
  timer = window.setTimeout(() => { toast = null; emit() }, 4200)
  emit()
}

export function Toast() {
  const value = useSyncExternalStore((l) => { toastListeners.add(l); return () => { toastListeners.delete(l) } }, () => toast)
  return <div className="toast-area" role="status">{value && <div key={value.id} className="toast">{value.text}</div>}</div>
}

/* ---------- Estrutura ---------- */

export function NavBar({ title, trailing, backLabel = t('Voltar') }: { title: ReactNode; trailing?: ReactNode; backLabel?: string }) {
  return <header className="navbar">
    <button className="nav-back" onClick={back}><ChevronLeft size={26} strokeWidth={2.2} aria-hidden /><span>{backLabel}</span></button>
    <div className="nav-title">{title}</div>
    <div className="nav-trailing">{trailing}</div>
  </header>
}

/** Abre o <dialog> e espera a animação de saída antes de desmontar. */
function useDialog(onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    if (!dialog.open) dialog.showModal()
    return () => dialog.close()
  }, [])
  const close = (after?: () => void) => {
    const dialog = ref.current
    if (!dialog || dialog.classList.contains('closing')) return
    dialog.classList.add('closing')
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    window.setTimeout(() => { onClose(); after?.() }, still ? 0 : 210)
  }
  const props = {
    ref,
    onCancel: (event: { preventDefault: () => void }) => { event.preventDefault(); close() },
    onClick: (event: MouseEvent) => { if (event.target === ref.current) close() },
  }
  return { close, props }
}

/** Folha modal sobre <dialog>: foco preso, Esc e botão voltar tratados pelo navegador. */
export function Sheet({ title, onClose, children, action, closeLabel = t('Fechar') }: { title: string; onClose: () => void; children: ReactNode; action?: ReactNode; closeLabel?: string }) {
  const { close, props } = useDialog(onClose)
  return <dialog {...props} className="sheet" aria-label={title}>
    <div className="sheet-body">
      <div className="sheet-head"><button className="link" onClick={() => close()}>{closeLabel}</button><h2>{title}</h2><div className="sheet-action">{action}</div></div>
      {children}
    </div>
  </dialog>
}

export type Choice = { label: string; danger?: boolean; run: () => void }

export function ActionSheet({ title, choices, onClose }: { title?: string; choices: Choice[]; onClose: () => void }) {
  const { close, props } = useDialog(onClose)
  return <dialog {...props} className="action-sheet" aria-label={title ?? t('Opções')}>
    <div className="action-group">
      {title && <p>{title}</p>}
      {choices.map((choice) => <button key={choice.label} className={choice.danger ? 'danger' : ''} onClick={() => close(choice.run)}>{choice.label}</button>)}
    </div>
    <button className="action-cancel" onClick={() => close()}>{t('Cancelar')}</button>
  </dialog>
}

export function Segmented<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
  return <div className="segmented" role="radiogroup" aria-label={label} style={{ '--count': options.length, '--index': options.findIndex((o) => o.value === value) } as CSSProperties}>
    {options.map((option) => <label key={option.value} className={option.value === value ? 'on' : ''}>
      <input type="radio" name={label} checked={option.value === value} onChange={() => onChange(option.value)} />{option.label}
    </label>)}
  </div>
}

export function Toggle({ label, detail, checked, onChange, disabled }: { label: string; detail?: string; checked: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  return <label className="row"><span className="row-text">{label}{detail && <small>{detail}</small>}</span>
    <input className="switch" type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} /></label>
}

/** Item de lista que entra em sequência. A ordem é fixada na montagem: mover o item não repete a entrada. */
export function Rise({ order, children }: { order: number; children: ReactNode }) {
  const [initial] = useState(Math.min(order, 10))
  return <li style={{ '--i': initial } as CSSProperties}>{children}</li>
}

export const Spinner = ({ label }: { label: string }) => <span className="spinner" role="progressbar" aria-label={label} />

export function PromptSheet({ title, label, initial, onSave, onClose }: { title: string; label: string; initial: string; onSave: (value: string) => void; onClose: () => void }) {
  const [value, setValue] = useState(initial)
  return <Sheet title={title} onClose={onClose} closeLabel={t('Cancelar')} action={<button className="link strong" form="prompt" disabled={!value.trim()}>{t('Salvar')}</button>}>
    <form id="prompt" className="group" onSubmit={(event) => { event.preventDefault(); onSave(value.trim()); onClose() }}>
      <input className="field" aria-label={label} value={value} maxLength={80} autoFocus onFocus={(event) => event.target.select()} onChange={(event) => setValue(event.target.value)} />
    </form>
  </Sheet>
}

/* ---------- Imagens cifradas ---------- */

/** Miniaturas já decifradas, só em memória, para as telas trocarem sem piscar. */
const thumbs = new Map<string, string>()

export function forgetThumbs() {
  thumbs.forEach((url) => URL.revokeObjectURL(url))
  thumbs.clear()
}

function rememberThumb(key: string, url: string) {
  const previous = thumbs.get(key)
  if (previous) URL.revokeObjectURL(previous)
  thumbs.set(key, url)
  if (thumbs.size > 80) {
    const [oldest, old] = thumbs.entries().next().value!
    URL.revokeObjectURL(old)
    thumbs.delete(oldest)
  }
}

/** Decifra para a memória e revoga o endereço ao desmontar. */
export function useStoredImage(docId: string, pageId: string | undefined, kind: BlobKind, rev: number | undefined) {
  const cacheKey = `${pageId}/${rev}`
  const [url, setUrl] = useState<string | undefined>(() => (kind === 'thumb' ? thumbs.get(cacheKey) : undefined))
  useEffect(() => {
    if (!pageId) return
    const cached = kind === 'thumb' && thumbs.get(cacheKey)
    if (cached) { setUrl(cached); return }
    let active = true
    let created = ''
    readBlob(docId, pageId, kind).then((blob) => {
      if (!active) return
      const fresh = URL.createObjectURL(blob)
      if (kind === 'thumb') rememberThumb(cacheKey, fresh)
      else created = fresh
      setUrl(fresh)
    }).catch(() => undefined)
    return () => {
      active = false
      // Dá tempo de a próxima versão aparecer sem piscar.
      if (created) window.setTimeout(() => URL.revokeObjectURL(created), 1500)
    }
  }, [docId, pageId, kind, cacheKey])
  return url
}

/** Mesmo nome em telas diferentes: o navegador transforma uma imagem na outra. */
export const shared = (pageId: string | undefined, index = 0): CSSProperties =>
  pageId && index < 12 ? { viewTransitionName: `page-${pageId}`, viewTransitionClass: 'page' } as CSSProperties : {}

export function Thumb({ docId, pageId, rev, alt = '' }: { docId: string; pageId?: string; rev?: number; alt?: string }) {
  const url = useStoredImage(docId, pageId, 'thumb', rev)
  return url ? <img src={url} alt={alt} draggable={false} /> : <span className="thumb-empty" />
}
