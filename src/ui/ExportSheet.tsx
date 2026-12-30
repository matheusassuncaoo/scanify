import { useEffect, useState } from 'react'
import { FileImage, FileText, FileType, LetterText } from 'lucide-react'
import { decode, toCanvas, toJpeg, toRaster } from '../core/engine.ts'
import { buildDocx } from '../export/docx.ts'
import { buildPdf, type PdfPage } from '../export/pdf.ts'
import { bundleOf, canShare, download, formatSize, share, toFile } from '../export/share.ts'
import { getDoc, readBlob } from '../storage/library.ts'
import { messageOf, notify, Segmented, Sheet, Spinner, Toggle } from './kit.tsx'
import { recognizeDoc } from './recognition.ts'
import { t } from '../i18n/index.ts'

type Format = 'pdf' | 'jpg' | 'docx' | 'txt'
type Quality = 'high' | 'medium' | 'small'
const QUALITY = { medium: { side: 2000, q: 0.78 }, small: { side: 1300, q: 0.62 } }
const FORMATS = [
  { value: 'pdf', label: 'PDF', icon: FileText },
  { value: 'jpg', label: 'JPG', icon: FileImage },
  { value: 'docx', label: 'Word', icon: FileType },
  { value: 'txt', label: t('Texto'), icon: LetterText },
] as const

async function pageImage(docId: string, pageId: string, quality: Quality) {
  const blob = await readBlob(docId, pageId, 'final')
  if (quality === 'high') return blob
  const bitmap = await decode(blob)
  try {
    return await toJpeg(toCanvas(toRaster(bitmap, QUALITY[quality].side)), QUALITY[quality].q)
  } finally { bitmap.close() }
}

export function ExportSheet({ docId, onClose }: { docId: string; onClose: () => void }) {
  const doc = getDoc(docId)
  const [format, setFormat] = useState<Format>('pdf')
  const [quality, setQuality] = useState<Quality>('high')
  const [searchable, setSearchable] = useState(() => !!doc?.pages.length && doc.pages.every((page) => page.ocr))
  const [result, setResult] = useState<{ key: string; files: File[]; bundle: File } | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')
  const key = `${format}/${quality}/${searchable}`
  const ready = result?.key === key ? result : null

  // O arquivo é montado antes do toque: compartilhar exige um gesto recente do usuário.
  useEffect(() => {
    let active = true
    const build = async () => {
      setError('')
      if (format === 'docx' || format === 'txt' || (format === 'pdf' && searchable)) {
        await recognizeDoc(docId, (p) => active && setProgress(p), () => !active)
        if (active) setProgress(null)
      }
      const fresh = getDoc(docId)
      if (!active || !fresh) return
      const { title, pages } = fresh
      let files: File[]
      if (format === 'txt') files = [toFile(new Blob([pages.map((p) => p.ocr?.text ?? '').join('\n\n')], { type: 'text/plain' }), title, 'txt')]
      else if (format === 'docx') files = [toFile(buildDocx(pages.map((p) => p.ocr?.text ?? '')), title, 'docx')]
      else {
        const images: Blob[] = []
        for (const page of pages) { if (!active) return; images.push(await pageImage(docId, page.id, quality)) }
        if (format === 'jpg') files = images.map((image, i) => toFile(image, pages.length > 1 ? `${title} ${i + 1}` : title, 'jpg'))
        else files = [toFile(await buildPdf(title, await Promise.all(images.map(async (image, i): Promise<PdfPage> => ({ jpeg: await image.arrayBuffer(), words: searchable ? pages[i].ocr?.words : undefined })))), title, 'pdf')]
      }
      const bundle = await bundleOf(files, title)
      if (active) setResult({ key, files, bundle })
    }
    build().catch((reason) => { if (active) { setProgress(null); setError(messageOf(reason)) } })
    return () => { active = false }
  }, [docId, format, quality, searchable, key])

  const onShare = () => ready && share(ready.files).then((sent) => sent && onClose(), (reason) => notify(messageOf(reason)))
  const onSave = () => { if (ready) { download(ready.bundle); notify(t`Salvo: ${ready.bundle.name}`); onClose() } }
  const shareable = ready && canShare(ready.files)

  return <Sheet title={t('Exportar')} onClose={onClose}>
    <div className="formats" role="radiogroup" aria-label={t('Formato')}>{FORMATS.map(({ value, label, icon: Icon }) => <label key={value} className={format === value ? 'on' : ''}>
      <input type="radio" name="formato" checked={format === value} onChange={() => setFormat(value)} /><Icon size={26} aria-hidden />{label}
    </label>)}</div>
    {(format === 'pdf' || format === 'jpg') && <Segmented label={t('Qualidade')} value={quality} onChange={setQuality} options={[{ value: 'high', label: t('Alta') }, { value: 'medium', label: t('Média') }, { value: 'small', label: t('Pequena') }]} />}
    {format === 'pdf' && <div className="group"><Toggle label={t('Texto pesquisável')} detail={t('Reconhece o texto para buscar e copiar no PDF.')} checked={searchable} onChange={setSearchable} /></div>}
    {format === 'docx' && <p className="group-note">{t('Gera texto editável. O visual da página, tabelas e imagens não são reproduzidos.')}</p>}
    <div className="export-status" aria-live="polite">
      {error ? <p className="form-error">{error}</p> : ready ? <span>{ready.bundle.name} ({formatSize(ready.bundle.size)})</span>
        : progress !== null ? <progress value={progress} aria-label={t('Reconhecendo o texto')} /> : <Spinner label={t('Preparando arquivo')} />}
    </div>
    <div className="stack">
      {(shareable || !ready) && 'share' in navigator && <button className="button" disabled={!ready} onClick={onShare}>{t('Compartilhar')}</button>}
      <button className={`button ${shareable ? 'secondary' : ''}`} disabled={!ready} onClick={onSave}>{t('Salvar no aparelho')}</button>
    </div>
  </Sheet>
}
