import '@fontsource-variable/inter/wght.css'
import './style.css'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { SplitText } from 'gsap/SplitText'
import { decode, detectIn, locateIn, renderRaster, toCanvas, toRaster } from '../core/engine.ts'
import { rectToQuad } from '../core/geometry.ts'
import type { Point, Quad } from '../core/types.ts'
import { LANG, setLang } from '../i18n/index.ts'
import { EN } from './en.ts'

/* ---------- Idioma: traduz os textos do HTML antes de qualquer animação medir ou dividir palavras ---------- */
const say = (text: string) => (LANG === 'en' ? EN[text] ?? text : text)
if (LANG === 'en') {
  const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode as Text, text = node.data.trim()
    if (EN[text]) node.data = node.data.replace(text, () => EN[text])
  }
  document.querySelectorAll('[aria-label], meta[name=description]').forEach((element) => {
    const name = element.tagName === 'META' ? 'content' : 'aria-label'
    element.setAttribute(name, say(element.getAttribute(name)!))
  })
}
const language = document.querySelector<HTMLButtonElement>('#lang')!
language.textContent = LANG === 'en' ? 'Português' : 'English'
language.lang = LANG === 'en' ? 'pt-BR' : 'en'
language.addEventListener('click', () => setLang(LANG === 'en' ? 'pt' : 'en'))

gsap.registerPlugin(ScrollTrigger, SplitText)
const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const milliseconds = (value: number) => `${Math.max(1, Math.round(value))} ms ${LANG === 'en' ? 'here' : 'aqui'}.`

/* ---------- O motor de verdade, rodando sobre a foto ---------- */

async function prepare() {
  const bitmap = await decode(await (await fetch(new URL('demo/recibo.jpg', document.baseURI))).blob())
  const photo = $<HTMLCanvasElement>('#photo'), clean = $<HTMLCanvasElement>('#clean')
  photo.width = 900
  photo.height = 1200
  photo.getContext('2d')!.drawImage(bitmap, 0, 0, 900, 1200)
  const best = async <T>(work: () => Promise<T>, times: number) => {
    let result!: T, fastest = Infinity
    for (let i = 0; i < times; i++) { const start = performance.now(); result = await work(); fastest = Math.min(fastest, performance.now() - start) }
    return [result, fastest] as const
  }
  const [, detecting] = await best(() => detectIn(bitmap), 6)
  const quad = (await locateIn(bitmap))!
  const source = toRaster(bitmap, 1200)
  const [flat, rendering] = await best(() => renderRaster(source, { quad, filter: 'magic', brightness: 0, contrast: 0, rotation: 0, maxSide: 1200 }), 3)
  const image = toCanvas(flat)
  clean.width = image.width
  clean.height = image.height
  clean.getContext('2d')!.drawImage(image, 0, 0)
  $('#t-detect').textContent = milliseconds(detecting)
  $('#t-render').textContent = milliseconds(rendering)
  bitmap.close()
  return { quad, ratio: image.width / image.height }
}

/* ---------- Homografia em CSS: a foto se dobra até o papel ficar reto ---------- */

type M = number[]
const multiply = (a: M, b: M): M => [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => a[r * 3] * b[c] + a[r * 3 + 1] * b[c + 3] + a[r * 3 + 2] * b[c + 6]))
function invert([a, b, c, d, e, f, g, h, i]: M): M {
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)
  return [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d].map((v) => v / det)
}
const toCss = ([a, b, c, d, e, f, g, h, i]: M) => `matrix3d(${[a, d, 0, g, b, e, 0, h, 0, 0, 1, 0, c, f, 0, i].map((v) => (v / i).toFixed(9)).join(',')})`

function layout(quad: Quad, ratio: number) {
  const desk = $('#desk'), width = desk.clientWidth, height = desk.clientHeight
  const from = quad.map((p) => ({ x: p.x * width, y: p.y * height }))
  const h = Math.min(height * 0.9, (width * 0.84) / ratio), w = h * ratio
  const x = (width - w) / 2, y = (height - h) / 2
  const to: Point[] = [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }]
  const back = invert(rectToQuad(1, 1, from))
  const at = (t: number) => from.map((p, i) => ({ x: p.x + (to[i].x - p.x) * t, y: p.y + (to[i].y - p.y) * t }))
  return { at, transform: (t: number) => toCss(multiply(rectToQuad(1, 1, at(t)), back)), box: { x, y, w, h } }
}

function scene(quad: Quad, ratio: number) {
  const photo = $('#photo'), clean = $('#clean'), beam = $('.beam')
  const outline = $<SVGPolygonElement>('#outline polygon'), dots = $<SVGGElement>('#outline g')
  dots.innerHTML = quad.map(() => '<circle r="9" />').join('')
  const circles = [...dots.children]
  const steps = gsap.utils.toArray<HTMLElement>('.scene .steps li')
  const state = { flat: 0, cut: 0 }
  let shape = layout(quad, ratio)

  const paint = () => {
    const corners = shape.at(state.flat)
    photo.style.transform = shape.transform(state.flat)
    // O recorte fecha das bordas da foto até os cantos da folha.
    const frame = [[0, 0], [1, 0], [1, 1], [0, 1]]
    photo.style.clipPath = `polygon(${quad.map((p, i) => `${(frame[i][0] + (p.x - frame[i][0]) * state.cut) * 100}% ${(frame[i][1] + (p.y - frame[i][1]) * state.cut) * 100}%`).join(',')})`
    outline.setAttribute('points', corners.map((p) => `${p.x},${p.y}`).join(' '))
    circles.forEach((c, i) => { c.setAttribute('cx', String(corners[i].x)); c.setAttribute('cy', String(corners[i].y)) })
    Object.assign(clean.style, { left: `${shape.box.x}px`, top: `${shape.box.y}px`, width: `${shape.box.w}px`, height: `${shape.box.h}px` })
    Object.assign(beam.style, { left: `${shape.box.x - 18}px`, top: `${shape.box.y}px`, width: `${shape.box.w + 36}px` })
  }
  paint()
  ScrollTrigger.addEventListener('refreshInit', () => { shape = layout(quad, ratio); paint() })

  const show = (i: number) => steps.forEach((step, n) => step.classList.toggle('on', n === i))
  show(0)
  const line = gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: { trigger: '.scene', start: 'top top', end: '+=320%', pin: '.scene .stage', scrub: 0.6, onUpdate: ({ progress }) => show(Math.min(3, Math.floor(progress * 4.1))) },
  })
  line.from(photo, { scale: 1, duration: 0.6 })
    .fromTo(outline, { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 1, ease: 'power2.inOut' }, 0.8)
    .fromTo(circles, { scale: 0, transformOrigin: '50% 50%' }, { scale: 1, duration: 0.3, stagger: 0.18, ease: 'back.out(3)' }, 0.95)
    .to(state, { cut: 1, duration: 0.5, onUpdate: paint }, 1.85)
    .to(state, { flat: 1, duration: 1, ease: 'power2.inOut', onUpdate: paint }, 2.05)
    .to(circles, { scale: 0, duration: 0.2 }, 3.05)
    .to(outline, { opacity: 0, duration: 0.2 }, 3.05)
    .fromTo(clean, { clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)', duration: 0.9 }, 3.1)
    .fromTo(beam, { y: 0, opacity: 1 }, { y: () => shape.box.h, duration: 0.9, immediateRender: false }, 3.1)
    .to(beam, { opacity: 0, duration: 0.1 }, 4)
  // `scale` da primeira etapa não pode sobrescrever a matriz da homografia.
  line.eventCallback('onUpdate', paint)
}

/* ---------- Prova de rede ---------- */

const outside = () => performance.getEntriesByType('resource').filter((entry) => /^https?:/.test(entry.name) && new URL(entry.name).origin !== location.origin && (entry as PerformanceResourceTiming).responseStatus > 0).length
$('#outside').textContent = String(outside())
$('#try').addEventListener('click', async () => {
  const result = $('#leak')
  result.textContent = say('Tentando enviar para example.com…')
  try {
    await fetch('https://example.com/?dado=teste', { mode: 'no-cors' })
    result.textContent = say('Passou: a proteção não está ligada neste endereço. Ela só vale na versão publicada, não na de desenvolvimento.')
  } catch { result.textContent = say('Barrado. O dado não saiu do seu aparelho.') }
  $('#outside').textContent = String(outside())
  gsap.from(result, { y: 10, autoAlpha: 0, duration: 0.5, ease: 'power3.out' })
})

/* ---------- Movimento ---------- */

const media = gsap.matchMedia()

media.add('(prefers-reduced-motion: no-preference)', () => {
  document.fonts.ready.then(() => {
    SplitText.create('.hero h1', { type: 'lines,words', mask: 'lines', autoSplit: true, onSplit: ({ words }) => gsap.from(words, { yPercent: 115, rotate: 4, duration: 1.1, stagger: 0.055, ease: 'expo.out' }) })
  })
  gsap.from('.hero > p, .hero .actions', { y: 26, autoAlpha: 0, duration: 1, delay: 0.55, stagger: 0.12, ease: 'power3.out' })
  gsap.to('.hero', { yPercent: -18, autoAlpha: 0, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'center 35%', end: 'bottom top', scrub: true } })
  gsap.from('.count', { scale: 0.5, autoAlpha: 0, ease: 'power2.out', scrollTrigger: { trigger: '.zero', start: 'top 85%', end: 'top 30%', scrub: 0.5 } })
  gsap.utils.toArray<HTMLElement>('.choices dl > div, .limits li').forEach((item) => {
    gsap.from(item, { y: 46, autoAlpha: 0, duration: 0.9, ease: 'power3.out', scrollTrigger: { trigger: item, start: 'top 88%' } })
  })
  gsap.from('.end h2', { letterSpacing: '.06em', autoAlpha: 0, scrollTrigger: { trigger: '.end', start: 'top 80%', end: 'top 35%', scrub: 0.5 } })
})

/** A dor: anúncios cobrem o documento, cópias vão para lugares desconhecidos e depois tudo volta para o aparelho. */
function pain() {
  const steps = gsap.utils.toArray<HTMLElement>('.pain .steps li')
  const copies = gsap.utils.toArray<HTMLElement>('.copy'), places = gsap.utils.toArray<HTMLElement>('.where')
  const show = (i: number) => steps.forEach((step, n) => step.classList.toggle('on', n === i))
  show(0)
  const middle = (el: HTMLElement) => ({ x: el.offsetLeft + el.offsetWidth / 2, y: el.offsetTop + el.offsetHeight / 2 })
  const to = (axis: 'x' | 'y') => (i: number) => middle(places[i])[axis] - middle(copies[i])[axis]
  gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: { trigger: '.pain', start: 'top top', end: '+=340%', pin: '.pain .stage', scrub: 0.6, invalidateOnRefresh: true, onUpdate: ({ progress }) => show(progress < 0.14 ? 0 : progress < 0.4 ? 1 : progress < 0.72 ? 2 : 3) },
  })
    .from('.ad', { scale: 0, rotate: () => gsap.utils.random(-25, 25), duration: 0.45, stagger: 0.32, ease: 'back.out(1.8)' }, 0.7)
    .to('.ad', { y: () => innerHeight, rotate: () => gsap.utils.random(-50, 50), duration: 0.6, stagger: 0.05, ease: 'power2.in' }, 2.4)
    .from(places, { scale: 0, autoAlpha: 0, duration: 0.35, stagger: 0.12, ease: 'back.out(2)' }, 2.7)
    .set(copies, { autoAlpha: 1 }, 3)
    .to(copies, { x: to('x'), y: to('y'), scale: 0.3, rotate: (i) => [-14, 12, -8][i], duration: 0.8, stagger: 0.14, ease: 'power2.inOut' }, 3)
    .to('.real', { opacity: 0.25, duration: 0.5 }, 3.1)
    .to(copies, { x: 0, y: 0, scale: 1, rotate: 0, duration: 0.7, stagger: 0.08, ease: 'power2.inOut' }, 4.5)
    .to(places, { scale: 0, autoAlpha: 0, duration: 0.3, stagger: 0.06 }, 4.6)
    .to('.real', { opacity: 1, duration: 0.3 }, 5.1)
    .set(copies, { autoAlpha: 0 }, 5.4)
    .fromTo('.phone', { '--ring': 0 }, { '--ring': 1, duration: 0.4 }, 5.3)
    .from('.safe', { scale: 0, autoAlpha: 0, duration: 0.4, ease: 'back.out(2)' }, 5.4)
    .to({}, { duration: 0.6 })
}

/** Cada exemplo encena o próprio resultado; o desenho parado já mostra o final. */
const MINIS: Record<string, (q: (s: string) => Element[], line: gsap.core.Timeline) => void> = {
  rg: (q, t) => t.from(q('.a'), { x: -150, rotate: -22, opacity: 0, duration: 0.8 }).from(q('.b'), { x: 150, rotate: 22, opacity: 0, duration: 0.8 }, 0.25),
  recibo: (q, t) => t.from(q('.mark'), { scaleX: 0, duration: 0.7 }).from(q('.chip'), { scale: 0, transformOrigin: '50% 50%', duration: 0.6, ease: 'back.out(2)' }, 0.5),
  contrato: (q, t) => t.from(q('.pen'), { opacity: 0, duration: 0.05 }).from(q('.pen'), { strokeDashoffset: 1, duration: 1.3, ease: 'power1.inOut' }).from(q('.chip'), { scale: 0, transformOrigin: '50% 50%', duration: 0.6, ease: 'back.out(2)' }, 1.1),
  prova: (q, t) => t.to(q('.red path'), { strokeDashoffset: 1, opacity: 0, duration: 0.6, stagger: 0.25, ease: 'power1.inOut' }, 0.7),
  livro: (q, t) => t.from(q('.a'), { x: 10, duration: 0.8 }, 0.3).from(q('.b'), { x: -10, duration: 0.8 }, 0.3).from(q('.a .ln, .b .ln'), { scaleX: 0, duration: 0.5, stagger: 0.03 }, 0.6),
  planilha: (q, t) => t.from(q('.a'), { x: -40, opacity: 0, duration: 0.6 }).from(q('.arrow'), { strokeDashoffset: 1, duration: 0.5 }, 0.4).from(q('.b'), { x: -60, opacity: 0, duration: 0.7 }, 0.7),
}

function examples() {
  const perform = (card: HTMLElement, trigger: ScrollTrigger.Vars) => {
    const line = gsap.timeline({ defaults: { ease: 'power3.out' }, scrollTrigger: { trigger: card, toggleActions: 'play none none reverse', ...trigger } })
    MINIS[card.dataset.mini!](gsap.utils.selector(card), line)
  }
  const cards = gsap.utils.toArray<HTMLElement>('.rail article')
  media.add('(prefers-reduced-motion: no-preference) and (min-width: 800px)', () => {
    const track = $('.rail')
    const distance = () => track.scrollWidth - innerWidth
    const slide = gsap.to(track, { x: () => -distance(), ease: 'none', scrollTrigger: { trigger: '.examples', start: 'top top', end: () => `+=${distance()}`, pin: true, scrub: 0.6, invalidateOnRefresh: true } })
    for (const card of cards) {
      gsap.from(card, { rotateY: 28, z: -160, autoAlpha: 0.25, ease: 'none', scrollTrigger: { trigger: card, containerAnimation: slide, start: 'left 105%', end: 'left 62%', scrub: true } })
      perform(card, { containerAnimation: slide, start: 'left 72%' })
    }
  })
  media.add('(prefers-reduced-motion: no-preference) and (max-width: 799px)', () => {
    for (const card of cards) {
      gsap.from(card, { y: 60, autoAlpha: 0, duration: 0.8, ease: 'power3.out', scrollTrigger: { trigger: card, start: 'top 92%' } })
      perform(card, { start: 'top 65%' })
    }
  })
}

/** O prazo corre com a rolagem e o documento se desfaz. */
function days() {
  const state = { left: 90 }
  gsap.timeline({ defaults: { ease: 'none' }, scrollTrigger: { trigger: '.days', start: 'top 45%', end: 'bottom 65%', scrub: 0.5 } })
    .to(state, { left: 0, duration: 1, onUpdate: () => { $('#left').textContent = String(Math.round(state.left)) } })
    .to('.sheet', { opacity: 0, scale: 0.86, filter: 'blur(14px)', duration: 0.55 }, 0.45)
}

if (matchMedia('(prefers-reduced-motion: reduce)').matches) document.documentElement.classList.add('still')
else { pain(); days() }

prepare().then(({ quad, ratio }) => {
  document.documentElement.classList.add('ready')
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  if (still) document.documentElement.classList.add('still')
  // A ordem importa: cada trecho fixado empurra os seguintes.
  else scene(quad, ratio)
  examples()
  ScrollTrigger.sort()
  ScrollTrigger.refresh()
}).catch(() => {
  $('#t-detect').textContent = $('#t-render').textContent = ''
  $('.scene').classList.add('still')
  document.documentElement.classList.add('ready')
  examples()
  ScrollTrigger.sort()
  ScrollTrigger.refresh()
})
