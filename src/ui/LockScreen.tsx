import { useState } from 'react'
import { LockKeyhole } from 'lucide-react'
import { unlock, wipeAll } from '../storage/library.ts'
import { ActionSheet, messageOf, notify, Spinner } from './kit.tsx'
import { t } from '../i18n/index.ts'

export function LockScreen() {
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)

  async function submit() {
    setBusy(true)
    try { await unlock(code) } catch { setError(t('Código incorreto.')); setCode(''); setBusy(false) }
  }

  return <main className="lock">
    <LockKeyhole size={44} strokeWidth={1.6} aria-hidden />
    <h1>{t('Scanify bloqueado')}</h1>
    <form onSubmit={(event) => { event.preventDefault(); submit() }}>
      <input className="field" type="password" autoComplete="current-password" autoFocus placeholder={t('Código de acesso')} aria-label={t('Código de acesso')} value={code} disabled={busy} onChange={(event) => { setCode(event.target.value); setError('') }} />
      <button className="button" disabled={!code || busy}>{busy ? <Spinner label={t('Abrindo')} /> : t('Desbloquear')}</button>
    </form>
    <p className="form-error" role="alert">{error}</p>
    <button className="link" onClick={() => setConfirm(true)}>{t('Esqueci o código')}</button>
    {confirm && <ActionSheet title={t('Sem o código, os documentos não podem ser recuperados. Você pode apagar tudo e recomeçar.')} onClose={() => setConfirm(false)} choices={[{ label: t('Apagar tudo e recomeçar'), danger: true, run: () => { wipeAll().catch((e) => notify(messageOf(e))) } }]} />}
  </main>
}
