import { useRef, useState } from 'react'
import { FileUp } from 'lucide-react'
import { notify } from './kit.tsx'
import { t } from '../i18n/index.ts'

export function FileDrop({ label, accept, multiple, onFiles }: { label: string; accept: string; multiple?: boolean; onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  // Extensões e tipos aceitos valem também para arquivos arrastados.
  const rules = accept.split(',')
  const take = (list: FileList | null) => {
    const files = Array.from(list ?? []).filter((f) => rules.some((r) => r === '*/*' || (r.startsWith('.') ? f.name.toLowerCase().endsWith(r) : f.type === r)))
    if (list?.length && !files.length) notify(t('Este tipo de arquivo não serve aqui.'))
    if (files.length) onFiles(multiple ? files : files.slice(0, 1))
  }
  return <button className={`drop ${over ? 'over' : ''}`} onClick={() => input.current?.click()}
    onDragOver={(event) => { event.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
    onDrop={(event) => { event.preventDefault(); setOver(false); take(event.dataTransfer.files) }}>
    <input ref={input} hidden type="file" accept={accept} multiple={multiple} onClick={(event) => event.stopPropagation()} onChange={(event) => { take(event.target.files); event.target.value = '' }} />
    <span className="drop-icon"><FileUp size={34} strokeWidth={1.7} aria-hidden /></span><strong>{label}</strong><small>{t('O arquivo fica neste aparelho')}</small>
  </button>
}

export function PasswordForm({ wrong, onSubmit }: { wrong: boolean; onSubmit: (password: string) => void }) {
  const [value, setValue] = useState('')
  return <form className="password" onSubmit={(event) => { event.preventDefault(); onSubmit(value); setValue('') }}>
    <p>{t('Este PDF tem senha.')}</p>
    <div className="group"><input className="field" type="password" autoComplete="off" autoFocus placeholder={t('Senha do PDF')} aria-label={t('Senha do PDF')} value={value} onChange={(event) => setValue(event.target.value)} /></div>
    {wrong && <p className="form-error" role="alert">{t('Senha incorreta.')}</p>}
    <button className="button" disabled={!value}>{t('Abrir')}</button>
  </form>
}
