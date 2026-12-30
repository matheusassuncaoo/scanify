import { useRef, useState, type PointerEvent } from 'react'
import type { Signature } from '../storage/library.ts'
import { Segmented, Sheet } from './kit.tsx'
import { t } from '../i18n/index.ts'

type Stroke = [number, number][]
const INKS = [{ value: '#101418', label: t('Preta') }, { value: '#1b3fae', label: t('Azul') }]
const line = (stroke: Stroke) => 'M' + stroke.map(([x, y]) => `${x.toFixed(4)} ${y.toFixed(4)}`).join('L') + (stroke.length === 1 ? 'h0.001' : '')

/** Rubrica visual: desenhar e depois posicionar. Não é assinatura digital certificada. */
export function SignatureView({ url, onCancel, onDone }: { url?: string; onCancel: () => void; onDone: (signature: Signature) => void }) {
  const [strokes, setStrokes] = useState<Stroke[]>([])
  const [ink, setInk] = useState(INKS[0].value)
  const [placing, setPlacing] = useState(false)
  const [spot, setSpot] = useState({ x: 0.65, y: 0.82, w: 0.34 })
  const [ratio, setRatio] = useState(1)
  const drawing = useRef(false)
  const drag = useRef<{ x: number; y: number } | null>(null)
  const area = useRef<HTMLDivElement>(null)

  // Área de desenho em unidades de 1 × 0,5.
  const at = (event: PointerEvent<SVGSVGElement>): [number, number] => {
    const box = event.currentTarget.getBoundingClientRect()
    return [(event.clientX - box.left) / box.width, ((event.clientY - box.top) / box.height) * 0.5]
  }
  const all = strokes.flat()
  const minX = Math.min(...all.map((p) => p[0])), maxX = Math.max(...all.map((p) => p[0]))
  const minY = Math.min(...all.map((p) => p[1])), maxY = Math.max(...all.map((p) => p[1]))
  const w = Math.max(0.02, maxX - minX), h = Math.max(0.02, maxY - minY)
  /** Altura em fração da página: `ratio` é largura/altura da folha. */
  const spotH = ((spot.w * h) / w) * ratio

  function finish() {
    onDone({
      ink,
      width: ((0.011 * spot.w) / w) * Math.min(1, ratio),
      strokes: strokes.map((stroke) => stroke.map(([x, y]): [number, number] => [
        spot.x - spot.w / 2 + ((x - minX) / w) * spot.w,
        spot.y - spotH / 2 + ((y - minY) / h) * spotH,
      ])),
    })
  }

  if (!placing) return <Sheet title={t('Assinar')} closeLabel={t('Cancelar')} onClose={onCancel} action={<button className="link strong" disabled={!strokes.length} onClick={() => setPlacing(true)}>{t('Avançar')}</button>}>
    <svg className="sign-pad" viewBox="0 0 1 0.5" role="img" aria-label={t('Área para desenhar a assinatura')}
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); drawing.current = true; const p = at(event); setStrokes((s) => [...s, [p]]) }}
      onPointerMove={(event) => { if (!drawing.current) return; const p = at(event); setStrokes((s) => [...s.slice(0, -1), [...s[s.length - 1], p]]) }}
      onPointerUp={() => { drawing.current = false }} onPointerCancel={() => { drawing.current = false }}>
      <line x1="0.06" x2="0.94" y1="0.38" y2="0.38" />
      {strokes.map((stroke, i) => <path key={i} d={line(stroke)} stroke={ink} strokeWidth="0.011" />)}
    </svg>
    <Segmented label={t('Tinta')} value={ink} options={INKS} onChange={setInk} />
    <button className="button secondary" disabled={!strokes.length} onClick={() => setStrokes([])}>{t('Limpar')}</button>
    <p className="group-note">{t('É uma marca visual. Não tem a validade de uma assinatura digital com certificado.')}</p>
  </Sheet>

  return <div className="crop">
    <div className="crop-top"><button className="link" onClick={() => setPlacing(false)}>{t('Voltar')}</button><h1>{t('Posicionar')}</h1><button className="link strong" onClick={finish}>OK</button></div>
    <div className="crop-stage">
      <div className="sign-area" ref={area} style={{ aspectRatio: ratio, width: `min(100%, calc((100dvh - 230px) * ${ratio}))` }}>
        {url && <img src={url} alt={t('Página')} draggable={false} onLoad={(event) => setRatio(event.currentTarget.naturalWidth / event.currentTarget.naturalHeight)} />}
        <svg className="sign-mark" tabIndex={0} role="img" aria-label={t('Assinatura. Arraste ou use as setas para mover.')} viewBox={`${minX} ${minY} ${w} ${h}`} preserveAspectRatio="none"
          style={{ left: `${(spot.x - spot.w / 2) * 100}%`, top: `${(spot.y - spotH / 2) * 100}%`, width: `${spot.w * 100}%`, height: `${spotH * 100}%` }}
          onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); drag.current = { x: event.clientX, y: event.clientY } }}
          onPointerMove={(event) => {
            if (!drag.current) return
            const box = area.current!.getBoundingClientRect()
            const dx = (event.clientX - drag.current.x) / box.width, dy = (event.clientY - drag.current.y) / box.height
            drag.current = { x: event.clientX, y: event.clientY }
            setSpot((s) => ({ ...s, x: Math.min(1, Math.max(0, s.x + dx)), y: Math.min(1, Math.max(0, s.y + dy)) }))
          }}
          onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}
          onKeyDown={(event) => {
            const by = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] }[event.key]
            if (by) { event.preventDefault(); setSpot((s) => ({ ...s, x: s.x + by[0], y: s.y + by[1] })) }
          }}>
          {strokes.map((stroke, i) => <path key={i} d={line(stroke)} stroke={ink} strokeWidth="0.011" />)}
        </svg>
      </div>
    </div>
    <div className="crop-bottom"><label className="slider"><span>{t('Tamanho')}</span><input type="range" min={10} max={80} value={spot.w * 100} onChange={(event) => setSpot((s) => ({ ...s, w: Number(event.target.value) / 100 }))} /></label></div>
  </div>
}
