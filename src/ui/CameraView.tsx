import { useEffect, useRef, useState } from 'react'
import { Images, X, Zap, ZapOff } from 'lucide-react'
import { detectIn, toCanvas, toRaster } from '../core/engine.ts'
import { maxCornerShift, quadArea } from '../core/geometry.ts'
import type { Quad } from '../core/types.ts'
import { composeId, scanInto, scanMode, type ScanMode } from '../pages.ts'
import { createDoc, getDoc, useLibrary } from '../storage/library.ts'
import { defaultTitle, IMAGE_TYPES, importAll } from './importing.ts'
import { messageOf, notify, Spinner, Thumb } from './kit.tsx'
import { back, replace } from './nav.ts'
import { t } from '../i18n/index.ts'

type Mode = ScanMode
const MODES: { value: Mode; label: string; hint: string }[] = [
  { value: 'document', label: t('Documento'), hint: t('Aponte para uma folha') },
  { value: 'id', label: t('Identidade'), hint: '' },
  { value: 'book', label: t('Livro'), hint: t('Enquadre as duas páginas abertas') },
  { value: 'test', label: t('Prova'), hint: t('Apaga caneta colorida e deixa o impresso') },
  { value: 'board', label: t('Quadro'), hint: t('Enquadre o quadro branco') },
  { value: 'slide', label: t('Slide'), hint: t('Aponte para a projeção ou tela') },
]
type Size = { width: number; height: number }
const ID_RATIO = 85.6 / 53.98
const pause = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms))
const points = (quad: Quad, size: Size) => quad.map((p) => `${p.x * size.width},${p.y * size.height}`).join(' ')

/** Contorno que persegue a detecção com suavidade, em vez de saltar a cada quadro. */
function Outline({ quad, size, className }: { quad: Quad; size: Size; className: string }) {
  const shape = useRef<SVGPolygonElement>(null)
  const target = useRef(quad)
  useEffect(() => { target.current = quad }, [quad])
  useEffect(() => {
    let frame = 0
    let at = target.current.map((p) => ({ ...p })) as Quad
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const draw = () => {
      const pull = still ? 1 : 0.24
      at = at.map((p, i) => ({ x: p.x + (target.current[i].x - p.x) * pull, y: p.y + (target.current[i].y - p.y) * pull })) as Quad
      shape.current?.setAttribute('points', points(at, size))
      frame = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [size])
  return <svg className={className} viewBox={`0 0 ${size.width} ${size.height}`} preserveAspectRatio="xMidYMid slice" aria-hidden><polygon ref={shape} /></svg>
}

/** Moldura do cartão, centralizada na parte do vídeo que aparece na tela. */
function cardGuide(size: Size, box: Size): Quad {
  const scale = Math.max(box.width / size.width, box.height / size.height)
  const vw = box.width / scale, vh = box.height / scale
  const w = Math.min(vw * 0.86, vh * 0.55 * ID_RATIO), h = w / ID_RATIO
  const x0 = (size.width - w) / 2 / size.width, y0 = (size.height - h) / 2 / size.height
  const x1 = 1 - x0, y1 = 1 - y0
  return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]
}

export function CameraView({ docId, initialMode = 'document' }: { docId?: string; initialMode?: Mode }) {
  useLibrary()
  const [draft] = useState(() => (docId && getDoc(docId)) || createDoc(defaultTitle()))
  const [mode, setMode] = useState<Mode>(initialMode)
  const [auto, setAuto] = useState(true)
  const [error, setError] = useState('')
  const [size, setSize] = useState<Size | null>(null)
  const [box, setBox] = useState<Size>({ width: 1, height: 1 })
  const [quad, setQuad] = useState<Quad | null>(null)
  const [steady, setSteady] = useState(false)
  const [pending, setPending] = useState(0)
  const [flash, setFlash] = useState(0)
  const [torch, setTorch] = useState<boolean | null>(null)
  const [front, setFront] = useState<{ canvas: HTMLCanvasElement; quad: Quad } | null>(null)
  const [working, setWorking] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const gallery = useRef<HTMLInputElement>(null)
  const nativeCamera = useRef<HTMLInputElement>(null)
  const jobs = useRef<Promise<unknown>>(Promise.resolve())
  const lastCapture = useRef<Quad | null>(null)
  const live = useRef({ auto, mode, quad: null as Quad | null, capture: () => {} })

  const doc = getDoc(draft.id)
  const count = doc?.pages.length ?? 0
  const last = doc?.pages.at(-1)
  const guide = mode === 'id' && size ? cardGuide(size, box) : null

  useEffect(() => {
    let active = true
    const element = video.current!
    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setError(t('A câmera ao vivo precisa de uma conexão segura (HTTPS).')); return }
      try {
        const media = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } })
        if (!active) { media.getTracks().forEach((track) => track.stop()); return }
        stream.current = media
        element.srcObject = media
        const track = media.getVideoTracks()[0]
        track.onended = () => active && setError(t('A câmera foi interrompida por outro app.'))
        if ((track.getCapabilities?.() as { torch?: boolean } | undefined)?.torch) setTorch(false)
        setError('')
      } catch (reason) {
        if (!active) return
        const name = reason instanceof DOMException ? reason.name : ''
        setError(name === 'NotAllowedError' ? t('O acesso à câmera está bloqueado. Libere nas permissões do site.') : name === 'NotFoundError' ? t('Este aparelho não tem câmera disponível.') : t('Não foi possível abrir a câmera. Ela pode estar em uso por outro app.'))
      }
    }
    const stop = () => { stream.current?.getTracks().forEach((track) => { track.onended = null; track.stop() }); stream.current = null }
    // Em segundo plano a câmera é desligada de verdade.
    const onVisibility = () => { if (document.hidden) { stop(); setTorch(null) } else if (!stream.current) start() }
    start()
    document.addEventListener('visibilitychange', onVisibility)
    const observer = new ResizeObserver(([entry]) => setBox({ width: entry.contentRect.width || 1, height: entry.contentRect.height || 1 }))
    observer.observe(element)
    return () => { active = false; stop(); observer.disconnect(); document.removeEventListener('visibilitychange', onVisibility) }
  }, [])

  function grab() {
    const element = video.current
    if (!element?.videoWidth || element.readyState < 2) return null
    return toCanvas(toRaster(element, 4096))
  }

  /** A foto encolhe até a pilha de páginas. */
  function fly(canvas: HTMLCanvasElement) {
    const stack = root.current?.querySelector('.done')?.getBoundingClientRect()
    if (!stack || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ghost = document.createElement('canvas')
    const w = innerWidth * 0.8, h = Math.min(innerHeight * 0.7, (w * canvas.height) / canvas.width)
    ghost.width = 320
    ghost.height = Math.round((320 * h) / w)
    ghost.getContext('2d')!.drawImage(canvas, 0, 0, ghost.width, ghost.height)
    ghost.className = 'ghost'
    ghost.style.cssText = `width:${w}px;height:${h}px;left:${(innerWidth - w) / 2}px;top:${(innerHeight - h) / 2 - 40}px`
    root.current!.append(ghost)
    const dx = stack.left + 21 - innerWidth / 2, dy = stack.top + stack.height / 2 - (innerHeight / 2 - 40)
    ghost.animate([
      { transform: 'none', opacity: 1, borderRadius: '10px' },
      { transform: 'scale(.86)', opacity: 1, borderRadius: '18px', offset: 0.3 },
      { transform: `translate(${dx}px, ${dy}px) scale(${42 / w})`, opacity: 0.6, borderRadius: '60px' },
    ], { duration: 620, easing: 'cubic-bezier(.5, 0, .1, 1)' }).finished.finally(() => ghost.remove())
  }

  function track(job: () => Promise<unknown>) {
    setPending((n) => n + 1)
    jobs.current = jobs.current.then(job).catch((reason) => notify(messageOf(reason))).finally(() => setPending((n) => n - 1))
  }

  function capture() {
    if (pending > 2 || working) return
    const canvas = grab()
    if (!canvas) return
    const seen = live.current.quad
    lastCapture.current = seen
    setFlash((n) => n + 1)
    navigator.vibrate?.(12)
    if (mode !== 'id') fly(canvas)
    if (mode === 'id') { captureCard(canvas, seen); return }
    track(async () => {
      await scanMode(draft, canvas, mode, seen)
      canvas.width = 0
    })
  }

  function captureCard(canvas: HTMLCanvasElement, seen: Quad | null) {
    let chosen = guide!
    if (seen) {
      const px = seen.map((p) => ({ x: p.x * canvas.width, y: p.y * canvas.height }))
      const w = Math.hypot(px[1].x - px[0].x, px[1].y - px[0].y), h = Math.hypot(px[3].x - px[0].x, px[3].y - px[0].y)
      const ratio = Math.max(w, h) / Math.min(w, h)
      if (Math.abs(ratio / ID_RATIO - 1) < 0.2 && quadArea(seen) > quadArea(guide!) * 0.35) chosen = seen
    }
    const side = { canvas, quad: chosen }
    if (!front) { setFront(side); return }
    finishCard([front, side])
  }

  function finishCard(sides: { canvas: HTMLCanvasElement; quad: Quad }[]) {
    setFront(null)
    setWorking(t('Montando a folha…'))
    track(async () => {
      try {
        const sheet = await composeId(sides)
        await scanInto(draft, sheet, { quad: null, filter: 'original' })
        for (const side of sides) side.canvas.width = 0
        if (getDoc(draft.id)) finish()
      } finally { setWorking('') }
    })
  }

  useEffect(() => { live.current = { ...live.current, auto, mode, capture } })

  // Procura a folha continuamente; com ela parada por um instante, captura sozinho.
  useEffect(() => {
    if (!size) return
    let active = true
    const loop = async () => {
      let reference: Quad | null = null
      let since = 0, seenAt = 0
      while (active) {
        const element = video.current
        if (element && element.readyState >= 2 && !document.hidden) {
          const found = await detectIn(element).catch(() => null)
          if (!active) return
          const now = performance.now()
          if (found) {
            seenAt = now
            if (!reference || maxCornerShift(found, reference) > 0.022) { reference = found; since = now }
            if (lastCapture.current && maxCornerShift(found, lastCapture.current) > 0.12) lastCapture.current = null
            live.current.quad = found
            setQuad(found)
          } else if (now - seenAt > 350) {
            reference = lastCapture.current = live.current.quad = null
            setQuad(null)
          }
          const holding = !!found && !lastCapture.current && live.current.auto && live.current.mode !== 'id' && quadArea(found) > 0.16
          setSteady(holding && now - since > 250)
          if (holding && now - since > 1000) { live.current.capture(); since = now }
        }
        await pause(70)
      }
    }
    loop()
    return () => { active = false }
  }, [size])

  async function toggleTorch() {
    const next = !torch
    try {
      await stream.current?.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] })
      setTorch(next)
    } catch { notify(t('A lanterna não respondeu.')) }
  }

  function finish() {
    if (docId) back()
    else replace({ name: 'doc', docId: draft.id })
  }

  async function done() {
    setWorking(t('Finalizando…'))
    await jobs.current
    setWorking('')
    if (getDoc(draft.id)) finish()
  }

  async function onFiles(list: FileList | null) {
    const files = Array.from(list ?? [])
    if (!files.length) return
    await jobs.current
    if (await importAll(draft, files, setWorking) && getDoc(draft.id)) finish()
  }

  const hint = mode === 'id' ? (front ? t('Agora o verso, dentro da moldura') : t('Frente do documento, dentro da moldura'))
    : steady ? t('Segure firme') : quad ? (auto ? t('Mantenha parado') : t('Bordas encontradas')) : MODES.find((m) => m.value === mode)!.hint
  const outline = mode === 'id' ? guide : quad

  return <div className="camera" ref={root}>
    <video ref={video} autoPlay playsInline muted aria-label={t('Imagem da câmera')} onLoadedMetadata={(e) => setSize({ width: e.currentTarget.videoWidth, height: e.currentTarget.videoHeight })} onResize={(e) => setSize({ width: e.currentTarget.videoWidth, height: e.currentTarget.videoHeight })} />
    {size && outline && !error && <Outline key={mode} quad={outline} size={size} className={`outline ${steady ? 'steady' : ''} ${mode}`} />}
    {flash > 0 && <div key={flash} className="shutter-flash" />}
    <input ref={gallery} hidden type="file" accept={IMAGE_TYPES} multiple onChange={(event) => onFiles(event.target.files)} />
    <input ref={nativeCamera} hidden type="file" accept={IMAGE_TYPES} capture="environment" onChange={(event) => onFiles(event.target.files)} />

    <div className="camera-top">
      <button className="icon" aria-label={t('Fechar câmera')} onClick={() => (count && !docId ? done() : back())}><X size={24} /></button>
      {!error && <span className="camera-hint" aria-live="polite">{hint}</span>}
      {torch === null ? <span className="icon" /> : <button className="icon" aria-label={t('Lanterna')} aria-pressed={torch} onClick={toggleTorch}>{torch ? <Zap size={22} /> : <ZapOff size={22} />}</button>}
    </div>

    {error && <div className="camera-error"><p>{error}</p><button className="button" onClick={() => nativeCamera.current?.click()}>{t('Usar a câmera do aparelho')}</button></div>}
    {working && <div className="working"><Spinner label={working} />{working}</div>}

    <div className="camera-bottom">
      <div className="camera-modes">
        {mode !== 'id' ? <button aria-pressed={auto} onClick={() => setAuto(!auto)}>{auto ? t('Automático') : t('Manual')}</button> : front && <button onClick={() => finishCard([front])}>{t('Só a frente')}</button>}
      </div>
      <div className="camera-controls">
        <button className="gallery" aria-label={t('Importar imagens')} onClick={() => gallery.current?.click()}><Images size={25} /></button>
        <button className={`shutter ${steady ? 'arming' : ''}`} aria-label={mode === 'id' ? t`Fotografar ${front ? t('verso') : t('frente')}` : t('Fotografar')} onClick={capture} disabled={!!error || !size || !!working}><svg viewBox="0 0 76 76" aria-hidden><circle cx="38" cy="38" r="36" pathLength="1" /></svg><span /></button>
        {count + pending > 0 ? <button className="done" onClick={done} aria-label={t`Concluir com ${count + pending} páginas`}>
          <span className="done-thumb"><Thumb docId={draft.id} pageId={last?.id} rev={last?.rev} /><b>{count + pending}</b></span>OK
        </button> : <span className="done" />}
      </div>
      <div className="camera-tabs" role="group" aria-label={t('Tipo de documento')}>
        {MODES.map((item) => <button key={item.value} aria-pressed={mode === item.value} onClick={(event) => { setMode(item.value); setFront(null); event.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }) }}>{item.label}</button>)}
      </div>
    </div>
  </div>
}
