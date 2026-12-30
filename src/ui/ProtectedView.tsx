import { useEffect, useRef, useState } from 'react'
import { createIdentity, fingerprint, protect, readKey, unprotect, writeKey, type Identity } from '../export/envelope.ts'
import { canShare, download, share, toFile } from '../export/share.ts'
import { myIdentity } from '../storage/library.ts'
import { Deliver } from './Deliver.tsx'
import { FileDrop } from './FileDrop.tsx'
import { messageOf, NavBar, notify, Segmented, Spinner } from './kit.tsx'
import { t } from '../i18n/index.ts'

type Result = { files: File[]; title: string; keep: boolean }

/** Cifra um arquivo para outra pessoa, ou abre o que cifraram para mim. */
export function ProtectedView({ initial = 'send' }: { initial?: 'send' | 'receive' }) {
  const [tab, setTab] = useState(initial)
  return <div className="screen tool">
    <NavBar title="" />
    <h1 className="large-title">{t('Envio protegido')}</h1>
    <p className="tool-about">{t('Só a pessoa escolhida consegue abrir, por qualquer app que você envie. A proteção combina X25519 e ML-KEM-768, feito para resistir também a computadores quânticos.')}</p>
    <Segmented label={t('Ação')} value={tab} onChange={setTab} options={[{ value: 'send', label: t('Enviar') }, { value: 'receive', label: t('Receber') }]} />
    {tab === 'send' ? <Send /> : <Receive />}
  </div>
}

function Send() {
  const [text, setText] = useState('')
  const [key, setKey] = useState<{ value: Uint8Array<ArrayBuffer>; code: string }>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Result>()
  const input = useRef<HTMLInputElement>(null)

  async function use(value: string) {
    setText(value)
    setKey(undefined)
    setError('')
    if (!value.trim()) return
    try {
      const parsed = await readKey(value)
      setKey({ value: parsed, code: await fingerprint(parsed) })
    } catch (reason) { setError(messageOf(reason)) }
  }

  async function run(file: File) {
    setBusy(true)
    setError('')
    try {
      const blob = await protect(file, key!.value)
      setResult({ files: [toFile(blob, file.name.replace(/\.[^.]+$/, ''), 'scanify')], title: t('Arquivo protegido'), keep: false })
    } catch (reason) { setError(messageOf(reason)) } finally { setBusy(false) }
  }

  if (result) return <><Deliver {...result} note={t('O nome do arquivo .scanify fica visível no envio. O conteúdo e o nome original, não.')} /><button className="link center" onClick={() => setResult(undefined)}>{t('Proteger outro')}</button></>
  return <>
    <h2 className="group-title">{t('1. Chave de quem vai receber')}</h2>
    <div className="group"><input className="field" aria-label={t('Chave de quem vai receber')} placeholder={t('Cole a chave aqui')} autoComplete="off" spellCheck={false} value={text} onChange={(event) => use(event.target.value)} />
      <button className="row link" onClick={() => input.current?.click()}>{t('Abrir arquivo de chave')}</button></div>
    <input ref={input} hidden type="file" accept=".txt,text/plain" onChange={async (event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) use(file.size > 10_000 ? 'inválida' : await file.text()) }} />
    {key ? <><p className="group-note">{t('Confirme por ligação ou pessoalmente se a pessoa vê este mesmo código:')}</p><output className="key-code">{key.code}</output></>
      : <p className="group-note">{t('Peça à pessoa a chave que aparece em Envio protegido, na aba Receber.')}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {key && <><h2 className="group-title">{t('2. Arquivo')}</h2>{busy ? <Spinner label={t('Protegendo')} /> : <FileDrop label={t('Escolher arquivo')} accept="*/*" onFiles={([file]) => run(file)} />}</>}
  </>
}

function Receive() {
  const [me, setMe] = useState<{ identity: Identity; text: string; code: string }>()
  const [error, setError] = useState('')
  const [result, setResult] = useState<Result>()
  useEffect(() => {
    let active = true
    myIdentity(createIdentity).then(async (identity) => {
      const next = { identity, text: await writeKey(identity.publicKey), code: await fingerprint(identity.publicKey) }
      if (active) setMe(next)
    }).catch((reason) => active && setError(messageOf(reason)))
    return () => { active = false }
  }, [])

  async function run(file: File) {
    setError('')
    try {
      const opened = await unprotect(file, me!.identity)
      setResult({ files: [opened], title: opened.name, keep: opened.type === 'application/pdf' })
    } catch (reason) { setError(messageOf(reason)) }
  }

  if (error && !me) return <p className="form-error" role="alert">{error}</p>
  if (!me) return <div className="export-status"><Spinner label={t('Criando sua chave')} /></div>
  if (result) return <><Deliver {...result} note={t('O arquivo abriu com a sua chave. Isso não prova quem enviou: confirme com a pessoa.')} /><button className="link center" onClick={() => setResult(undefined)}>{t('Abrir outro')}</button></>
  const keyFile = toFile(new Blob([me.text], { type: 'text/plain' }), t('minha chave Scanify'), 'txt')
  return <>
    <h2 className="group-title">{t('Minha chave')}</h2>
    <div className="group">
      <button className="row link" onClick={() => navigator.clipboard.writeText(me.text).then(() => notify(t('Chave copiada.')), () => notify(t('Não foi possível copiar.')))}>{t('Copiar chave')}</button>
      <button className="row link" onClick={() => (canShare([keyFile]) ? share([keyFile]).catch((e) => notify(messageOf(e))) : (download(keyFile), notify(t('Chave salva.'))))}>{t('Enviar chave')}</button>
    </div>
    <p className="group-note">{t('Pode mandar por qualquer app: ela só serve para proteger, não para abrir. Seu código de conferência:')}</p>
    <output className="key-code">{me.code}</output>
    <h2 className="group-title">{t('Abrir arquivo recebido')}</h2>
    <FileDrop label={t('Escolher .scanify')} accept=".scanify" onFiles={([file]) => run(file)} />
    {error && <p className="form-error" role="alert">{error}</p>}
    <p className="group-note">{t('A chave que abre os arquivos fica só neste aparelho. Se você apagar os dados do app, os arquivos recebidos antes não abrem mais.')}</p>
  </>
}
