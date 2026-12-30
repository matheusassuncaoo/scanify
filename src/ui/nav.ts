import { useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import type { ScanMode } from '../pages.ts'
import type { ToolId } from './toolbox.ts'

export type Screen =
  | { name: 'home' }
  | { name: 'docs' }
  | { name: 'settings' }
  | { name: 'protected' }
  | { name: 'tool'; tool: ToolId }
  | { name: 'camera'; docId?: string; mode?: ScanMode }
  | { name: 'doc'; docId: string }
  | { name: 'page'; docId: string; pageId: string }

type Entry = { screen: Screen; depth: number }

/** Telas no histórico do navegador, para o gesto/botão voltar do sistema funcionar. */
const listeners = new Set<() => void>()
const HOME: Entry = { screen: { name: 'home' }, depth: 0 }
let current: Entry = (history.state as Entry | null)?.screen ? (history.state as Entry) : HOME

const reduced = matchMedia('(prefers-reduced-motion: reduce)')

/** Troca de tela com View Transitions, quando há suporte; sem ele, a troca é imediata. */
function change(entry: Entry, instant = false) {
  const immersive = [entry, current].some(({ screen }) => screen.name === 'camera')
  const direction = immersive ? 'zoom' : entry.depth < current.depth ? 'back' : 'forward'
  const apply = () => { current = entry; listeners.forEach((notify) => notify()) }
  if (instant || reduced.matches || document.hidden || !listeners.size || !document.startViewTransition) { apply(); return }
  document.documentElement.dataset.nav = direction
  const transition = document.startViewTransition(() => flushSync(apply))
  // Uma transição interrompida por outra não é erro.
  transition.ready.catch(() => undefined)
  transition.finished.catch(() => undefined)
}
// Se o sistema já animou o gesto de voltar, não anima de novo.
window.addEventListener('popstate', (event) => change((event.state as Entry | null) ?? HOME, event.hasUAVisualTransition))

export function go(screen: Screen) {
  const entry = { screen, depth: current.depth + 1 }
  history.pushState(entry, '')
  change(entry)
}

export function replace(screen: Screen) {
  const entry = { screen, depth: current.depth }
  history.replaceState(entry, '')
  change(entry)
}

export function back() {
  if (current.depth > 0) history.back()
  else replace({ name: 'home' })
}

export const useScreen = () =>
  useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener) } }, () => current.screen)

/** Atalhos do ícone do app (manifest) chegam como ?acao=... */
const action = new URLSearchParams(location.search).get('acao')
if (action) {
  history.replaceState(HOME, '', location.pathname)
  current = HOME
  if (action === 'escanear') go({ name: 'camera' })
  if (action === 'identidade') go({ name: 'camera', mode: 'id' })
}
