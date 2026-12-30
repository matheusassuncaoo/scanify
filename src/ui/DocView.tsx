import { useRef, useState } from 'react'
import { Camera, EllipsisVertical, Images, ScanText, Share } from 'lucide-react'
import { importAll, IMAGE_TYPES, pageCount } from './importing.ts'
import { deleteDocs, getDoc, updateDoc, useLibrary, type PageInfo } from '../storage/library.ts'
import { expiryLabel } from '../storage/retention.ts'
import { ExportSheet } from './ExportSheet.tsx'
import { ActionSheet, messageOf, NavBar, notify, PromptSheet, shared, Rise, Spinner, Thumb } from './kit.tsx'
import { back, go } from './nav.ts'
import { TextSheet } from './TextSheet.tsx'
import { t } from '../i18n/index.ts'

export function DocView({ docId }: { docId: string }) {
  useLibrary()
  const doc = getDoc(docId)
  const [dialog, setDialog] = useState<'menu' | 'rename' | 'delete' | 'export' | 'text' | null>(null)
  const [pageMenu, setPageMenu] = useState<PageInfo | null>(null)
  const [working, setWorking] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const fail = (error: unknown) => notify(messageOf(error))

  if (!doc) return <div className="screen"><NavBar title={t('Documento')} /><p className="no-results">{t('Este documento foi apagado ou passou do prazo.')}</p></div>

  const move = (page: PageInfo, by: number) => updateDoc(docId, ({ pages }) => {
    const next = [...pages]
    const from = next.findIndex((p) => p.id === page.id)
    next.splice(from + by, 0, ...next.splice(from, 1))
    return { pages: next }
  }).catch(fail)

  const removePage = (page: PageInfo) => {
    if (doc.pages.length === 1) { setDialog('delete'); return }
    updateDoc(docId, ({ pages }) => ({ pages: pages.filter((p) => p.id !== page.id) })).catch(fail)
  }

  const position = pageMenu ? doc.pages.findIndex((p) => p.id === pageMenu.id) : -1

  return <div className="screen doc">
    <NavBar title={doc.title} trailing={<button className="icon" aria-label={t('Mais opções')} onClick={() => setDialog('menu')}><EllipsisVertical size={22} /></button>} />
    <input ref={input} hidden type="file" accept={IMAGE_TYPES} multiple onChange={(event) => { const files = Array.from(event.target.files ?? []); event.target.value = ''; if (files.length) importAll(doc, files, setWorking).catch(fail) }} />
    <p className="doc-meta">{pageCount(doc.pages.length)}. {expiryLabel(doc.expiresAt)}</p>
    <ol className="pages">{doc.pages.map((page, index) => <Rise key={page.id} order={index}>
      <button className="page-card" style={shared(page.id, index)} aria-label={t`Editar página ${index + 1}`} onClick={() => go({ name: 'page', docId, pageId: page.id })}><Thumb docId={docId} pageId={page.id} rev={page.rev} /></button>
      <div className="page-foot"><span>{index + 1}</span><button className="icon small" aria-label={t`Opções da página ${index + 1}`} onClick={() => setPageMenu(page)}><EllipsisVertical size={18} /></button></div>
    </Rise>)}</ol>

    <div className="toolbar">
      <button onClick={() => go({ name: 'camera', docId })}><Camera size={23} aria-hidden /><span>{t('Digitalizar')}</span></button>
      <button onClick={() => input.current?.click()}><Images size={23} aria-hidden /><span>{t('Importar')}</span></button>
      <button onClick={() => setDialog('text')}><ScanText size={23} aria-hidden /><span>{t('Texto')}</span></button>
      <button className="accent" onClick={() => setDialog('export')}><Share size={23} aria-hidden /><span>{t('Exportar')}</span></button>
    </div>

    {working && <div className="working"><Spinner label={working} />{working}</div>}
    {dialog === 'menu' && <ActionSheet onClose={() => setDialog(null)} choices={[
      { label: t('Renomear'), run: () => setDialog('rename') },
      { label: t('Apagar documento'), danger: true, run: () => setDialog('delete') },
    ]} />}
    {dialog === 'rename' && <PromptSheet title={t('Renomear')} label={t('Nome do documento')} initial={doc.title} onClose={() => setDialog(null)} onSave={(title) => updateDoc(docId, () => ({ title })).catch(fail)} />}
    {dialog === 'delete' && <ActionSheet title={t`Apagar “${doc.title}”? Não há lixeira nem cópia em outro lugar.`} onClose={() => setDialog(null)} choices={[
      { label: t('Apagar documento'), danger: true, run: () => { deleteDocs([docId]).then(back, fail) } },
    ]} />}
    {dialog === 'export' && <ExportSheet docId={docId} onClose={() => setDialog(null)} />}
    {dialog === 'text' && <TextSheet docId={docId} onClose={() => setDialog(null)} />}
    {pageMenu && <ActionSheet title={t`Página ${position + 1}`} onClose={() => setPageMenu(null)} choices={[
      { label: t('Editar'), run: () => go({ name: 'page', docId, pageId: pageMenu.id }) },
      ...(position > 0 ? [{ label: t('Mover para antes'), run: () => { move(pageMenu, -1) } }] : []),
      ...(position < doc.pages.length - 1 ? [{ label: t('Mover para depois'), run: () => { move(pageMenu, 1) } }] : []),
      { label: t('Apagar página'), danger: true, run: () => removePage(pageMenu) },
    ]} />}
  </div>
}
