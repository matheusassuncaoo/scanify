import { useEffect, useState } from 'react'
import { getDoc, updatePage, useLibrary } from '../storage/library.ts'
import { messageOf, notify, Sheet } from './kit.tsx'
import { recognizeDoc } from './recognition.ts'
import { t } from '../i18n/index.ts'

export function TextSheet({ docId, onClose }: { docId: string; onClose: () => void }) {
  useLibrary()
  const doc = getDoc(docId)
  const [progress, setProgress] = useState<number | null>(0)
  const [error, setError] = useState('')
  const [edits, setEdits] = useState<Record<string, string>>({})

  useEffect(() => {
    let active = true
    recognizeDoc(docId, (p) => active && setProgress(p), () => !active)
      .catch((reason) => active && setError(messageOf(reason)))
      .finally(() => active && setProgress(null))
    return () => { active = false }
  }, [docId])

  if (!doc) return null
  const textOf = (id: string) => edits[id] ?? doc.pages.find((p) => p.id === id)?.ocr?.text ?? ''
  const all = doc.pages.map((page) => textOf(page.id)).join('\n\n').trim()

  const save = (id: string) => {
    const page = doc.pages.find((p) => p.id === id)
    if (page?.ocr && edits[id] !== undefined && edits[id] !== page.ocr.text) updatePage(docId, id, { ocr: { ...page.ocr, text: edits[id] } }).catch((e) => notify(messageOf(e)))
  }

  return <Sheet title={t('Texto')} onClose={onClose} action={<button className="link strong" disabled={!all} onClick={() => navigator.clipboard.writeText(all).then(() => notify(t('Texto copiado.')), () => notify(t('Não foi possível copiar.')))}>{t('Copiar')}</button>}>
    {progress !== null && <div className="progress"><span>{t('Reconhecendo neste aparelho…')}</span><progress value={progress} aria-label={t('Progresso do reconhecimento')} /></div>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {doc.pages.map((page, index) => page.ocr && <section key={page.id} className="ocr">
      <h3 className="group-title">{t('Página')} {index + 1}</h3>
      {page.ocr.text || edits[page.id] ? <textarea aria-label={t`Texto da página ${index + 1}`} value={textOf(page.id)} onChange={(event) => setEdits({ ...edits, [page.id]: event.target.value })} onBlur={() => save(page.id)} /> : <p className="group-note">{t('Nenhum texto encontrado nesta página.')}</p>}
    </section>)}
    <p className="group-note">{t('Confira números e nomes: o reconhecimento pode errar. Suas correções valem para Word e TXT; o PDF pesquisável usa a leitura original.')}</p>
  </Sheet>
}
