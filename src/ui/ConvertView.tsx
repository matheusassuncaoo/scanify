import { useEffect, useRef, useState } from 'react'
import { PasswordNeeded } from '../convert/reader.ts'
import { convert, type ConvertId, type Outcome } from '../convert/tools.ts'
import { Deliver } from './Deliver.tsx'
import { FileDrop, PasswordForm } from './FileDrop.tsx'
import { messageOf, NavBar } from './kit.tsx'
import { CONVERT_TOOLS } from './toolbox.ts'
import { t } from '../i18n/index.ts'

type Stage = { at: 'pick'; error?: string } | { at: 'password'; wrong: boolean } | { at: 'run'; progress: number } | { at: 'done'; outcome: Outcome }

export function ConvertView({ tool }: { tool: ConvertId }) {
  const { label, from, accept, multiple, about } = CONVERT_TOOLS[tool]
  const [stage, setStage] = useState<Stage>({ at: 'pick' })
  const files = useRef<File[]>([])
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])

  async function run(password?: string) {
    setStage({ at: 'run', progress: 0 })
    try {
      const outcome = await convert(tool, files.current, { password, onProgress: (progress) => alive.current && setStage({ at: 'run', progress }), cancelled: () => !alive.current })
      if (alive.current) setStage({ at: 'done', outcome })
    } catch (error) {
      if (!alive.current) return
      if (error instanceof PasswordNeeded) setStage({ at: 'password', wrong: error.wrong })
      else setStage({ at: 'pick', error: messageOf(error) })
    }
  }

  return <div className="screen tool">
    <NavBar title="" />
    <h1 className="large-title">{label}</h1>
    <p className="tool-about">{about}</p>
    {stage.at === 'pick' && <>
      <FileDrop label={t`Escolher ${from}`} accept={accept} multiple={multiple} onFiles={(list) => { files.current = list; run() }} />
      {stage.error && <p className="form-error" role="alert">{stage.error}</p>}
    </>}
    {stage.at === 'password' && <PasswordForm wrong={stage.wrong} onSubmit={run} />}
    {stage.at === 'run' && <div className="converting" role="status"><div className="morph" aria-hidden><i /><i /><i /></div><span>{t('Convertendo neste aparelho…')}</span><progress value={stage.progress || undefined} aria-label={t('Progresso')} /></div>}
    {stage.at === 'done' && <><Deliver {...stage.outcome} keep={tool.endsWith('-pdf')} /><button className="link center" onClick={() => setStage({ at: 'pick' })}>{t('Converter outro')}</button></>}
  </div>
}
