import { useMemo, useState } from 'react'
import { EllipsisVertical, LockKeyhole, Search, Settings } from 'lucide-react'
import { deleteDocs, updateDoc, useLibrary, type Doc } from '../storage/library.ts'
import { daysLeft, expiryLabel } from '../storage/retention.ts'
import { ExportSheet } from './ExportSheet.tsx'
import { Dock, normalize } from './Home.tsx'
import { pageCount } from './importing.ts'
import { Rise, ActionSheet, messageOf, notify, PromptSheet, shared, Thumb } from './kit.tsx'
import { go } from './nav.ts'
import { LOCALE, t } from '../i18n/index.ts'

const date = new Intl.DateTimeFormat(LOCALE, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
export function DocsView() {
  const { docs, retentionDays, hasPasscode } = useLibrary()
  const [query, setQuery] = useState('')
  const [menu, setMenu] = useState<Doc | null>(null)
  const [dialog, setDialog] = useState<{ kind: 'rename' | 'export' | 'delete'; doc: Doc } | null>(null)

  const visible = useMemo(() => {
    const words = normalize(query).split(/\s+/).filter(Boolean)
    if (!words.length) return docs
    return docs.filter((doc) => {
      const text = normalize([doc.title, ...doc.pages.map((page) => page.ocr?.text ?? '')].join(' '))
      return words.every((word) => text.includes(word))
    })
  }, [docs, query])

  return <div className="screen home">
    <div className="home-head"><h1 className="large-title">{t('Documentos')}</h1><button className="icon" aria-label={t('Ajustes')} onClick={() => go({ name: 'settings' })}><Settings size={23} /></button></div>

    {docs.length > 0 && <div className="search"><Search size={18} aria-hidden /><input type="search" placeholder={t('Buscar por nome ou texto')} aria-label={t('Buscar documentos')} value={query} onChange={(event) => setQuery(event.target.value)} /></div>}

    {docs.length === 0 ? <div className="empty">
      <div className="paper" aria-hidden><i /><i /><i /><i /><b /><b /><b /><b /><u /></div>
      <h2>{t('Nada por aqui ainda')}</h2>
      <p>{t('Toque em Digitalizar e aponte a câmera para uma folha.')}</p>
    </div> : visible.length === 0 ? <p className="no-results">{t('Nada encontrado para “')}{query}{t('”. O texto das páginas só entra na busca depois de reconhecido.')}</p>
      : <ul className="group docs">{visible.map((doc, index) => <Rise key={doc.id} order={index}>
        <button className="doc-row" onClick={() => go({ name: 'doc', docId: doc.id })}>
          <span className="doc-thumb" style={shared(doc.pages[0]?.id, index)}><Thumb docId={doc.id} pageId={doc.pages[0]?.id} rev={doc.pages[0]?.rev} /></span>
          <span className="row-text"><strong>{doc.title}</strong><small>{pageCount(doc.pages.length)}, {date.format(doc.createdAt)}</small><small className={daysLeft(doc.expiresAt) <= 7 ? 'soon' : ''}>{expiryLabel(doc.expiresAt)}</small></span>
        </button>
        <button className="icon" aria-label={t`Opções de ${doc.title}`} onClick={() => setMenu(doc)}><EllipsisVertical size={20} /></button>
      </Rise>)}</ul>}

    <p className="local-note"><LockKeyhole size={14} aria-hidden /> {hasPasscode ? t('Cifrado com seu código.') : t('Guardado só neste aparelho.')} {t('Some')} {retentionDays === 1 ? t('1 dia') : t`${retentionDays} dias`} {t('após digitalizar.')}</p>

    <Dock at="docs" />
    {menu && <ActionSheet title={menu.title} onClose={() => setMenu(null)} choices={[
      { label: t('Exportar'), run: () => setDialog({ kind: 'export', doc: menu }) },
      { label: t('Renomear'), run: () => setDialog({ kind: 'rename', doc: menu }) },
      { label: t('Apagar'), danger: true, run: () => setDialog({ kind: 'delete', doc: menu }) },
    ]} />}
    {dialog?.kind === 'rename' && <PromptSheet title={t('Renomear')} label={t('Nome do documento')} initial={dialog.doc.title} onClose={() => setDialog(null)} onSave={(title) => updateDoc(dialog.doc.id, () => ({ title })).catch((e) => notify(messageOf(e)))} />}
    {dialog?.kind === 'export' && <ExportSheet docId={dialog.doc.id} onClose={() => setDialog(null)} />}
    {dialog?.kind === 'delete' && <ActionSheet title={t`Apagar “${dialog.doc.title}”? Não há lixeira nem cópia em outro lugar.`} onClose={() => setDialog(null)} choices={[
      { label: t('Apagar documento'), danger: true, run: () => { deleteDocs([dialog.doc.id]).catch((e) => notify(messageOf(e))) } },
    ]} />}
  </div>
}
