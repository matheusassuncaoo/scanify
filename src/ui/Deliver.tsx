import { useEffect, useState } from 'react'
import { importPdf } from '../convert/keep.ts'
import { bundleOf, canShare, download, formatSize, share } from '../export/share.ts'
import { messageOf, notify, Spinner } from './kit.tsx'
import { replace } from './nav.ts'
import { t } from '../i18n/index.ts'

/** Arquivo pronto: compartilhar, salvar ou, no caso de PDF, guardar no Scanify. */
export function Deliver({ files, title, note, keep }: { files: File[]; title: string; note?: string; keep?: boolean }) {
  const [bundle, setBundle] = useState<File>()
  const [working, setWorking] = useState('')
  useEffect(() => { let active = true; bundleOf(files, title).then((b) => active && setBundle(b)); return () => { active = false } }, [files, title])
  if (!bundle) return <div className="export-status"><Spinner label={t('Preparando')} /></div>

  const onKeep = async () => {
    try {
      const docId = await importPdf(files[0], title, (i, n) => setWorking(t`Guardando ${i} de ${n}…`))
      replace({ name: 'doc', docId })
    } catch (error) { setWorking(''); notify(messageOf(error)) }
  }

  return <div className="deliver">
    <div className="ready"><svg viewBox="0 0 52 52" aria-hidden><circle cx="26" cy="26" r="24" pathLength="1" /><path d="M15 27l8 8 15-17" pathLength="1" /></svg><strong>{files.length > 1 ? t`${files.length} arquivos prontos` : t('Pronto')}</strong><small>{bundle.name} ({formatSize(bundle.size)})</small></div>
    {note && <p className="group-note">{note}</p>}
    <div className="stack">
      {canShare(files) && <button className="button" onClick={() => share(files).catch((e) => notify(messageOf(e)))}>{t('Compartilhar')}</button>}
      <button className={`button ${canShare(files) ? 'secondary' : ''}`} onClick={() => { download(bundle); notify(t`Salvo: ${bundle.name}`) }}>{t('Salvar no aparelho')}</button>
      {keep && files.length === 1 && <button className="button secondary" onClick={onKeep}>{t('Guardar no Scanify')}</button>}
    </div>
    {working && <div className="working"><Spinner label={working} />{working}</div>}
  </div>
}
