import { useEffect, useState } from 'react'
import { lock, removePasscode, setPasscode, setRetention, useLibrary, wipeAll } from '../storage/library.ts'
import { daysLeft, expiryOf, RETENTION_OPTIONS } from '../storage/retention.ts'
import { NEWS } from './news.ts'
import { ActionSheet, messageOf, NavBar, notify, Segmented, Sheet } from './kit.tsx'
import { LANG, setLang, t } from '../i18n/index.ts'

/** Consulta só o próprio site. Havendo versão nova, o aviso aparece no Início. */
async function checkUpdate() {
  try {
    const registration = await navigator.serviceWorker?.getRegistration()
    if (!registration) { notify(t('Recarregue a página para buscar a versão mais nova.')); return }
    await registration.update()
    notify(registration.installing || registration.waiting ? t('Há uma versão nova. Volte ao Início para atualizar.') : t('Você já tem a versão mais nova.'))
  } catch { notify(t('Sem conexão para procurar atualização.')) }
}

export function Settings() {
  const { docs, retentionDays, hasPasscode } = useLibrary()
  const [dialog, setDialog] = useState<'set' | 'remove' | 'wipe' | 'news' | null>(null)
  const [shorten, setShorten] = useState<{ days: number; lost: number } | null>(null)
  const [usage, setUsage] = useState<number>()
  const [persistent, setPersistent] = useState<boolean>()
  const fail = (error: unknown) => notify(messageOf(error))

  useEffect(() => {
    navigator.storage?.estimate?.().then((e) => setUsage(e.usage)).catch(() => undefined)
    navigator.storage?.persisted?.().then(setPersistent).catch(() => undefined)
  }, [docs])

  function choose(days: number) {
    const lost = docs.filter((doc) => daysLeft(expiryOf(doc.createdAt, days)) === 0).length
    if (lost) setShorten({ days, lost })
    else setRetention(days).catch(fail)
  }

  return <div className="screen settings">
    <NavBar title="" />
    <h1 className="large-title">{t('Ajustes')}</h1>

    <h2 className="group-title">{t('Idioma')} / Language</h2>
    <Segmented label="Idioma / Language" value={LANG} onChange={setLang} options={[{ value: 'pt', label: 'Português' }, { value: 'en', label: 'English' }]} />

    <h2 className="group-title">{t('Apagar automaticamente após')}</h2>
    <Segmented label={t('Prazo')} value={retentionDays} onChange={choose} options={RETENTION_OPTIONS.map((days) => ({ value: days, label: days === 1 ? t('1 dia') : t`${days} dias` }))} />
    <p className="group-note">{t('O prazo conta da digitalização. Se o app estiver fechado no vencimento, a limpeza acontece na próxima abertura, antes de qualquer documento aparecer.')}</p>

    <h2 className="group-title">{t('Código de acesso')}</h2>
    <div className="group">
      {hasPasscode ? <>
        <button className="row link" onClick={() => { lock() }}>{t('Bloquear agora')}</button>
        <button className="row link" onClick={() => setDialog('set')}>{t('Trocar código')}</button>
        <button className="row link danger" onClick={() => setDialog('remove')}>{t('Desativar código')}</button>
      </> : <button className="row link" onClick={() => setDialog('set')}>{t('Criar código')}</button>}
    </div>
    <p className="group-note">{hasPasscode ? t('Os documentos só abrem com o código. Se você o esquecer, não há como recuperá-los.') : t('Sem código, quem usar este navegador desbloqueado consegue abrir seus documentos.')}</p>

    <h2 className="group-title">{t('Neste aparelho')}</h2>
    <dl className="group">
      <div className="row"><dt>{t('Documentos')}</dt><dd>{docs.length}</dd></div>
      {usage !== undefined && <div className="row"><dt>{t('Espaço usado, com o app')}</dt><dd>{(usage / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} MB</dd></div>}
      {persistent !== undefined && <div className="row"><dt>{t('Protegido contra limpeza do sistema')}</dt><dd>{persistent ? t('Sim') : t('Não')}</dd></div>}
    </dl>
    {persistent === false && <p className="group-note">{t('O navegador pode apagar os dados antes do prazo se faltar espaço. Instalar o app costuma ativar a proteção. Exporte o que não pode perder.')}</p>}

    <h2 className="group-title">{t('Privacidade')}</h2>
    <div className="group prose">
      <p>{t('Fotos, texto reconhecido e assinaturas são processados e guardados apenas aqui, cifrados com AES-256. Não há conta, servidor de documentos, anúncio nem rastreador.')}</p>
      <p>{t('A política de segurança do app impede conexões com outros sites. A localização e outros dados ocultos das fotos são descartados na importação.')}</p>
      <p>{t('O Scanify não usa cookies. Ele guarda neste aparelho só o que precisa para funcionar: os documentos, os ajustes, o idioma e os arquivos do próprio app.')}</p>
      <p>{t('Quem hospeda este site recebe seu endereço IP ao entregar o app, como em qualquer página.')}</p>
      <p>{t('Arquivos que você exporta ou compartilha saem do controle do Scanify e não são apagados por ele.')}</p>
    </div>

    <h2 className="group-title">{t('Sobre')}</h2>
    <div className="group">
      <button className="row link" onClick={() => setDialog('news')}>{t('Novidades da versão')} {__APP_VERSION__}</button>
      <button className="row link" onClick={checkUpdate}>{t('Procurar atualização')}</button>
      <a className="row link" href="https://github.com/matheusassuncaoo/scanify/blob/main/PRIVACY.md" target="_blank" rel="noopener noreferrer">{t('Política de privacidade completa')}</a>
      <a className="row link" href="./licencas.txt" target="_blank" rel="noopener">{t('Licenças')}</a>
      <a className="row link" href="https://github.com/matheusassuncaoo/scanify" target="_blank" rel="noopener noreferrer">{t('Código no GitHub')}</a>
    </div>
    <p className="group-note">{t('Um projeto de Matheus Assunção da Cunha. Código aberto, licença MIT.')}</p>

    <div className="group"><button className="row link danger" onClick={() => setDialog('wipe')}>{t('Apagar todos os dados')}</button></div>

    {dialog === 'news' && <Sheet title={t('Novidades')} onClose={() => setDialog(null)}>{NEWS.map(({ version, items }) => <section key={version} className="news"><h2>{t('Versão')} {version}</h2><ul>{items.map((item) => <li key={item}>{item}</li>)}</ul></section>)}</Sheet>}
    {dialog === 'set' && <PasscodeSheet onClose={() => setDialog(null)} />}
    {dialog === 'remove' && <RemoveSheet onClose={() => setDialog(null)} />}
    {dialog === 'wipe' && <ActionSheet title={t('Apagar todos os documentos, o código e os ajustes? Não há como desfazer.')} onClose={() => setDialog(null)} choices={[{ label: t('Apagar tudo'), danger: true, run: () => { wipeAll().then(() => notify(t('Tudo foi apagado.')), fail) } }]} />}
    {shorten && <ActionSheet title={t`${shorten.lost} ${shorten.lost === 1 ? t('documento já passou') : t('documentos já passaram')} desse prazo e ${shorten.lost === 1 ? t('será apagado') : t('serão apagados')} agora.`} onClose={() => setShorten(null)} choices={[{ label: t('Mudar prazo e apagar'), danger: true, run: () => { setRetention(shorten.days).catch(fail) } }]} />}
  </div>
}

function PasscodeSheet({ onClose }: { onClose: () => void }) {
  const [code, setCode] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const problem = code.length < 6 ? t('Use pelo menos 6 caracteres. Uma frase é mais segura que números.') : again && again !== code ? t('Os códigos não são iguais.') : ''
  const save = async () => {
    setBusy(true)
    try { await setPasscode(code); notify(t('Código ativado.')); onClose() } catch (error) { notify(messageOf(error)); setBusy(false) }
  }
  return <Sheet title={t('Código de acesso')} closeLabel={t('Cancelar')} onClose={onClose} action={<button className="link strong" form="codigo" disabled={busy || !!problem || again !== code}>{t('Ativar')}</button>}>
    <form id="codigo" className="group" onSubmit={(event) => { event.preventDefault(); save() }}>
      <input className="field" type="password" autoComplete="new-password" autoFocus placeholder={t('Novo código')} aria-label={t('Novo código')} value={code} onChange={(event) => setCode(event.target.value)} />
      <input className="field" type="password" autoComplete="new-password" placeholder={t('Repita o código')} aria-label={t('Repita o código')} value={again} onChange={(event) => setAgain(event.target.value)} />
    </form>
    <p className="group-note" role="status">{problem || t('Guarde bem: não existe recuperação de código.')}</p>
  </Sheet>
}

function RemoveSheet({ onClose }: { onClose: () => void }) {
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const submit = () => removePasscode(code).then(() => { notify(t('Código desativado.')); onClose() }, () => setError(t('Código incorreto.')))
  return <Sheet title={t('Desativar código')} closeLabel={t('Cancelar')} onClose={onClose} action={<button className="link strong" form="remover" disabled={!code}>{t('Desativar')}</button>}>
    <form id="remover" className="group" onSubmit={(event) => { event.preventDefault(); submit() }}>
      <input className="field" type="password" autoComplete="current-password" autoFocus placeholder={t('Código atual')} aria-label={t('Código atual')} value={code} onChange={(event) => { setCode(event.target.value); setError('') }} />
    </form>
    {error && <p className="form-error" role="alert">{error}</p>}
  </Sheet>
}
