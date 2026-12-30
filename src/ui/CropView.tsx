import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { decode, locateIn } from '../core/engine.ts'
import { isConvex, quadArea } from '../core/geometry.ts'
import { FULL_QUAD, type Quad } from '../core/types.ts'
import { readBlob, type PageInfo } from '../storage/library.ts'
import { messageOf, notify, Spinner, useStoredImage } from './kit.tsx'
import { t } from '../i18n/index.ts'

const NAMES = [t('superior esquerdo'), t('superior direito'), t('inferior direito'), t('inferior esquerdo')]
const clamp = (v: number) => Math.min(1, Math.max(0, v))
const LOUPE = 116, ZOOM = 2.4

export function CropView({ docId, page, onCancel, onDone }: { docId: string; page: PageInfo; onCancel: () => void; onDone: (quad: Quad) => void }) {
  const url = useStoredImage(docId, page.id, 'source', 0)
  const [quad, setQuad] = useState<Quad>(page.quad)
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null)
  const [room, setRoom] = useState({ w: 0, h: 0 })
  const [active, setActive] = useState<number | null>(null)
  const stage = useRef<HTMLDivElement>(null)
  const grab = useRef({ dx: 0, dy: 0 })

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setRoom({ w: entry.contentRect.width, h: entry.contentRect.height }))
    observer.observe(stage.current!)
    return () => observer.disconnect()
  }, [])

  const scale = natural ? Math.min(room.w / natural.w, room.h / natural.h) : 0
  const width = natural ? natural.w * scale : 0, height = natural ? natural.h * scale : 0

  const place = (index: number, x: number, y: number) => {
    const next = quad.map((p, i) => (i === index ? { x: clamp(x), y: clamp(y) } : p)) as Quad
    if (isConvex(next) && quadArea(next) > 0.004) setQuad(next)
  }

  const onDown = (index: number) => (event: PointerEvent<HTMLButtonElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    // Guarda a distância até o canto: ele não pula para baixo do dedo.
    grab.current = { dx: quad[index].x * width - event.clientX, dy: quad[index].y * height - event.clientY }
    setActive(index)
  }
  const onMove = (index: number) => (event: PointerEvent) => {
    if (active === index) place(index, (event.clientX + grab.current.dx) / width, (event.clientY + grab.current.dy) / height)
  }
  const onKey = (index: number) => (event: KeyboardEvent) => {
    const step = event.shiftKey ? 0.03 : 0.004
    const by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key]
    if (!by) return
    event.preventDefault()
    place(index, quad[index].x + by[0], quad[index].y + by[1])
  }

  async function findEdges() {
    try {
      const bitmap = await decode(await readBlob(docId, page.id, 'source'))
      const found = await locateIn(bitmap)
      bitmap.close()
      if (found) setQuad(found)
      else notify(t('Não encontrei as bordas. Ajuste os cantos à mão.'))
    } catch (error) { notify(messageOf(error)) }
  }

  const path = quad.map((p) => `${p.x * width},${p.y * height}`).join(' ')
  const point = active === null ? null : quad[active]

  return <div className="crop">
    <div className="crop-top"><button className="link" onClick={onCancel}>{t('Cancelar')}</button><h1>{t('Recortar')}</h1><button className="link strong" onClick={() => onDone(quad)}>OK</button></div>
    <div className="crop-stage" ref={stage}>
      {url ? <div className="crop-area" style={{ width, height }}>
        <img src={url} alt={t('Foto original')} draggable={false} onLoad={(event) => setNatural({ w: event.currentTarget.naturalWidth, h: event.currentTarget.naturalHeight })} />
        {natural && <>
          <svg width={width} height={height} aria-hidden><path fillRule="evenodd" d={`M0 0H${width}V${height}H0Z M${path.replaceAll(' ', 'L')}Z`} /><polygon points={path} /></svg>
          {quad.map((p, index) => <button key={index} className="handle" style={{ left: p.x * width, top: p.y * height }} aria-label={t`Canto ${NAMES[index]}. Use as setas para mover.`} onPointerDown={onDown(index)} onPointerMove={onMove(index)} onPointerUp={() => setActive(null)} onPointerCancel={() => setActive(null)} onKeyDown={onKey(index)} />)}
          {point && <div className="loupe" aria-hidden style={{
            left: point.x < 0.5 ? undefined : 0, right: point.x < 0.5 ? 0 : undefined,
            width: LOUPE, height: LOUPE, backgroundImage: `url(${url})`, backgroundSize: `${width * ZOOM}px ${height * ZOOM}px`,
            backgroundPosition: `${LOUPE / 2 - point.x * width * ZOOM}px ${LOUPE / 2 - point.y * height * ZOOM}px`,
          }} />}
        </>}
      </div> : <Spinner label={t('Abrindo foto')} />}
    </div>
    <div className="crop-bottom"><button className="pill" onClick={() => setQuad(FULL_QUAD)}>{t('Foto inteira')}</button><button className="pill" onClick={findEdges} disabled={!url}>{t('Achar bordas')}</button></div>
  </div>
}
