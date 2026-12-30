import { useRef, useState } from 'react'
import {
  ArrowRight, BookOpen, Camera, Droplets, FileImage, FileInput, FileOutput, FilePlus2, FileSpreadsheet, FileText, FolderClosed, Files, House, IdCard, Images,
  LayoutGrid, LockKeyhole, PenLine, Presentation, RotateCw, ScanText, ShieldCheck, Scissors, Search, Settings, Signature, SwatchBook, Trash2, type LucideIcon,
} from 'lucide-react'
import { createDoc, getDoc, useLibrary } from '../storage/library.ts'
import { expiryLabel } from '../storage/retention.ts'
import type { ScanMode } from '../pages.ts'
import { defaultTitle, IMAGE_TYPES, importAll } from './importing.ts'
import { install, isApple, isInstalled, useInstall } from './install.ts'
import { messageOf, notify, shared, Rise, Spinner, Thumb } from './kit.tsx'
import { back, go, replace } from './nav.ts'
import { CONVERT_TOOLS, EDIT_TOOLS, type ToolId } from './toolbox.ts'
import { TextSheet } from './TextSheet.tsx'
import { dismissNotice, noticeSeen, t } from '../i18n/index.ts'

type Hue = 'teal' | 'blue' | 'green' | 'orange' | 'red' | 'violet'
type Tile = { label: string; icon: LucideIcon; hue: Hue; to: ScanMode | ToolId | 'text' | 'filters' | 'protected'; words?: string }
const scan = (to: ScanMode, label: string, icon: LucideIcon, hue: Hue, words = ''): Tile => ({ to, label, icon, hue, words })
const file = (to: ToolId, icon: LucideIcon, hue: Hue, words = ''): Tile => ({ to, label: to in EDIT_TOOLS ? EDIT_TOOLS[to as keyof typeof EDIT_TOOLS].label : CONVERT_TOOLS[to as keyof typeof CONVERT_TOOLS].label, icon, hue, words })

const SCAN_MODES: string[] = ['document', 'id', 'book', 'test', 'board', 'slide'] satisfies ScanMode[]
const SECTIONS: { title: string; tiles: Tile[] }[] = [
  { title: t('Digitalizar'), tiles: [
    scan('id', t('Identidade'), IdCard, 'teal', t('rg cnh cartao frente verso')),
    scan('book', t('Livro'), BookOpen, 'blue', t('paginas')),
    scan('test', t('Prova'), PenLine, 'violet', t('caneta exercicio')),
    scan('board', t('Quadro'), SwatchBook, 'green', t('branco lousa')),
    scan('slide', t('Slide'), Presentation, 'orange', t('projecao tela')),
    { to: 'text', label: t('Imagem para texto'), icon: ScanText, hue: 'teal', words: t('ocr copiar') },
    { to: 'filters', label: t('Filtros'), icon: Droplets, hue: 'blue', words: t('preto branco cinza clarear cor foto') },
  ] },
  { title: t('Converter'), tiles: [
    file('jpg-pdf', FileInput, 'red', t('jpg png foto')), file('word-pdf', FileText, 'blue', 'docx'), file('excel-pdf', FileSpreadsheet, 'green', t('xlsx planilha')), file('ppt-pdf', Presentation, 'orange', 'pptx powerpoint slides'),
    file('pdf-jpg', FileImage, 'red', t('imagem')), file('pdf-word', FileOutput, 'blue', t('docx editar')), file('pdf-excel', FileSpreadsheet, 'green', t('xlsx tabela')), file('pdf-ppt', Presentation, 'orange', 'pptx powerpoint'),
  ] },
  { title: t('Editar PDF'), tiles: [
    file('merge', FilePlus2, 'red', t('unir combinar')), file('split', Scissors, 'red', t('separar extrair')), file('organize', LayoutGrid, 'blue', t('ordem reordenar')), file('rotate', RotateCw, 'blue', t('virar')),
    file('delete', Trash2, 'blue', t('remover excluir')), file('watermark', Droplets, 'violet', t('carimbo')), file('protect', LockKeyhole, 'teal', t('criptografar senha')), file('sign', Signature, 'teal', t('rubrica')),
  ] },
  { title: t('Enviar com segurança'), tiles: [
    { to: 'protected', label: t('Envio protegido'), icon: ShieldCheck, hue: 'teal', words: t('criptografia quantica cifrar chave abrir scanify receber') },
  ] },
]
export const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export function Dock({ at }: { at: 'home' | 'docs' }) {
  return <nav className="dock" aria-label={t('Principal')}>
    <button aria-current={at === 'home' ? 'page' : undefined} onClick={() => at === 'docs' && back()}><House size={24} aria-hidden /><span>{t('Início')}</span></button>
    <button className="dock-main" onClick={() => go({ name: 'camera' })}><Camera size={26} aria-hidden /><span>{t('Digitalizar')}</span></button>
    <button aria-current={at === 'docs' ? 'page' : undefined} onClick={() => at === 'home' && go({ name: 'docs' })}><FolderClosed size={24} aria-hidden /><span>{t('Documentos')}</span></button>
  </nav>
}

export function Home() {
  const { docs, retentionDays } = useLibrary()
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState(() => !noticeSeen())
  const [working, setWorking] = useState('')
  const [text, setText] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const purpose = useRef<'import' | 'text' | 'filters'>('import')
  const canInstall = useInstall()

  function open(tile: Tile) {
    if (tile.to === 'protected') go({ name: 'protected' })
    else if (tile.to === 'text' || tile.to === 'filters') pick(tile.to)
    else if (SCAN_MODES.includes(tile.to)) go({ name: 'camera', mode: tile.to as ScanMode })
    else go({ name: 'tool', tool: tile.to as ToolId })
  }

  function pick(what: 'import' | 'text' | 'filters') {
    purpose.current = what
    input.current!.multiple = what !== 'filters'
    input.current!.click()
  }

  async function onFiles(list: FileList | null) {
    const files = Array.from(list ?? [])
    input.current!.value = ''
    if (!files.length) return
    const doc = createDoc(defaultTitle())
    try {
      if (!(await importAll(doc, files, setWorking))) return
      const saved = getDoc(doc.id)
      if (!saved) return
      if (purpose.current === 'text') setText(doc.id)
      else if (purpose.current === 'filters') go({ name: 'page', docId: doc.id, pageId: saved.pages[0].id })
      else go({ name: 'doc', docId: doc.id })
    } catch (error) { setWorking(''); notify(messageOf(error)) }
  }

  const words = normalize(query).split(/\s+/).filter(Boolean)
  const sections = SECTIONS.map((section) => ({ ...section, tiles: section.tiles.filter((tile) => { const all = normalize(`${tile.label} ${tile.words}`); return words.every((w) => all.includes(w)) }) })).filter((s) => s.tiles.length)

  return <div className="screen home">
    <div className="home-head"><h1 className="large-title">Scanify</h1><button className="icon" aria-label={t('Ajustes')} onClick={() => go({ name: 'settings' })}><Settings size={23} /></button></div>
    <input ref={input} hidden type="file" accept={IMAGE_TYPES} onChange={(event) => onFiles(event.target.files)} />

    <div className="search"><Search size={18} aria-hidden /><input type="search" placeholder={t('Buscar ferramenta')} aria-label={t('Buscar ferramenta')} value={query} onChange={(event) => setQuery(event.target.value)} /></div>

    {!words.length && <>
      <section className="hero">
        <div><h2>{t('Do papel ao PDF')}</h2><p>{t('Acha as bordas, endireita e limpa. Sem enviar nada.')}</p>
          <div className="hero-actions"><button className="button" onClick={() => go({ name: 'camera' })}><Camera size={20} aria-hidden />{t('Digitalizar')}</button><button className="button secondary" onClick={() => pick('import')}><Images size={20} aria-hidden />{t('Da galeria')}</button></div></div>
        <div className="paper" aria-hidden><i /><i /><i /><i /><b /><b /><b /><b /><u /></div>
      </section>

      {!isInstalled() && (canInstall || isApple()) && <div className="group install">
        <span className="row-text">{t('Instale o Scanify')}<small>{canInstall ? t('Fica na tela inicial e abre sem internet.') : t('No Safari, toque em Compartilhar e em Adicionar à Tela de Início. Sem isso, o iPhone pode apagar os documentos após 7 dias sem uso.')}</small></span>
        {canInstall && <button className="pill" onClick={install}>{t('Instalar')}</button>}
      </div>}

      {docs.length > 0 && <section>
        <div className="section-head"><h2>{t('Recentes')}</h2><button className="link" onClick={() => go({ name: 'docs' })}>{t('Ver todos')}</button></div>
        <ul className="recents">{docs.slice(0, 8).map((doc, i) => <Rise key={doc.id} order={i}><button onClick={() => go({ name: 'doc', docId: doc.id })}>
          <span className="recent-page" style={shared(doc.pages[0]?.id, i)}><Thumb docId={doc.id} pageId={doc.pages[0]?.id} rev={doc.pages[0]?.rev} /></span><strong>{doc.title}</strong><small>{expiryLabel(doc.expiresAt)}</small>
        </button></Rise>)}</ul>
      </section>}
    </>}

    {sections.map((section) => <section key={section.title}>
      <div className="section-head"><h2>{section.title}</h2></div>
      <ul className="tiles">{section.tiles.map((tile, i) => <Rise key={tile.to} order={i}>
        <button onClick={() => open(tile)} disabled={!!working}><span className={`tile-icon ${tile.hue}`}><tile.icon size={25} strokeWidth={1.9} aria-hidden /></span><span>{tile.label}</span></button>
      </Rise>)}</ul>
    </section>)}
    {!sections.length && <p className="no-results">{t('Nenhuma ferramenta com “')}{query}”.</p>}

    {notice && <div className="group install" role="region" aria-label={t('Privacidade')}>
      <span className="row-text">{t('Sem cookies e sem rastreadores')}<small>{t('Seus documentos, ajustes e idioma ficam só neste aparelho.')} <button className="inline-link" onClick={() => go({ name: 'settings' })}>{t('Saiba mais')}</button></small></span>
      <button className="pill" onClick={() => { dismissNotice(); setNotice(false) }}>{t('Entendi')}</button>
    </div>}

    <p className="local-note"><LockKeyhole size={14} aria-hidden /> {t('Tudo roda neste aparelho. Documentos somem')} {retentionDays === 1 ? t('1 dia') : t`${retentionDays} dias`} {t('após digitalizar.')}</p>
    <a className="story-link" href="./apresentacao.html"><Files size={16} aria-hidden />{t('Como o Scanify foi feito')}<ArrowRight size={16} aria-hidden /></a>
    <Dock at="home" />
    {working && <div className="working"><Spinner label={working} />{working}</div>}
    {text && <TextSheet docId={text} onClose={() => { const docId = text; setText(null); replace({ name: 'home' }); go({ name: 'doc', docId }) }} />}
  </div>
}
