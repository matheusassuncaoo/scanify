import { useSyncExternalStore } from 'react'

type InstallEvent = Event & { prompt: () => Promise<unknown> }
let pending: InstallEvent | null = null
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((listener) => listener())

window.addEventListener('beforeinstallprompt', (event) => { event.preventDefault(); pending = event as InstallEvent; notify() })
window.addEventListener('appinstalled', () => { pending = null; notify() })

export const isInstalled = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

export const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

export const useInstall = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l) } }, () => pending)

export async function install() {
  const event = pending
  pending = null
  await event?.prompt()
  notify()
}
