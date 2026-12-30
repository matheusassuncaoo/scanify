import { useEffect } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { lock, purgeExpired, useLibrary } from './storage/library.ts'
import { CameraView } from './ui/CameraView.tsx'
import { DocView } from './ui/DocView.tsx'
import { DocsView } from './ui/DocsView.tsx'
import { Home } from './ui/Home.tsx'
import { forgetThumbs, Spinner, Toast } from './ui/kit.tsx'
import { LockScreen } from './ui/LockScreen.tsx'
import { isEditTool } from './ui/toolbox.ts'
import { useScreen, type Screen } from './ui/nav.ts'
import { PageEditor } from './ui/PageEditor.tsx'
import { ConvertView } from './ui/ConvertView.tsx'
import { ProtectedView } from './ui/ProtectedView.tsx'
import { PdfEditor } from './ui/PdfEditor.tsx'
import { Settings } from './ui/Settings.tsx'
import { t } from './i18n/index.ts'

const LOCK_AFTER = 2 * 60_000

function View({ screen }: { screen: Screen }) {
  switch (screen.name) {
    case 'home': return <Home />
    case 'docs': return <DocsView />
    case 'settings': return <Settings />
    case 'protected': return <ProtectedView />
    case 'tool': return isEditTool(screen.tool) ? <PdfEditor tool={screen.tool} /> : <ConvertView tool={screen.tool} />
    case 'camera': return <CameraView docId={screen.docId} initialMode={screen.mode} />
    case 'doc': return <DocView docId={screen.docId} />
    case 'page': return <PageEditor docId={screen.docId} pageId={screen.pageId} />
  }
}

export default function App() {
  const { status, error, docs } = useLibrary()
  const screen = useScreen()
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW({
    onRegisteredSW: async (_url, registration) => {
      // Onde existir (Chrome com o app instalado), limpa vencidos mesmo com o app fechado.
      const periodic = (registration as unknown as { periodicSync?: { register: (tag: string, options: { minInterval: number }) => Promise<void> } } | undefined)?.periodicSync
      await periodic?.register('apagar-vencidos', { minInterval: 12 * 3_600_000 }).catch(() => undefined)
    },
  })

  useEffect(() => {
    let hiddenAt = 0
    const purge = () => { purgeExpired().catch(() => undefined) }
    const onVisibility = () => {
      if (document.hidden) { hiddenAt = Date.now(); return }
      if (hiddenAt && Date.now() - hiddenAt > LOCK_AFTER) lock()
      purge()
    }
    const timer = window.setInterval(purge, 15 * 60_000)
    document.addEventListener('visibilitychange', onVisibility)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisibility) }
  }, [])

  useEffect(() => { if (status !== 'ready') forgetThumbs() }, [status])

  // Pede armazenamento durável só quando já existe algo a proteger.
  const hasDocs = docs.length > 0
  useEffect(() => { if (hasDocs) navigator.storage?.persist?.().catch(() => undefined) }, [hasDocs])
  useEffect(() => { window.scrollTo(0, 0) }, [screen])

  return <>
    {status === 'loading' && <div className="boot"><Spinner label={t('Abrindo')} /></div>}
    {status === 'failed' && <main className="lock"><h1>{t('Não foi possível abrir')}</h1><p>{error}</p><button className="button" onClick={() => location.reload()}>{t('Tentar de novo')}</button></main>}
    {status === 'locked' && <LockScreen />}
    {status === 'ready' && <main key={JSON.stringify(screen)}><View screen={screen} /></main>}
    {needRefresh && screen.name === 'home' && <div className="update"><span>{t('Nova versão disponível')}</span><button className="pill" onClick={() => updateServiceWorker(true)}>{t('Atualizar')}</button></div>}
    <Toast />
  </>
}
