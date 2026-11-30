import { useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, ArrowLeft, Camera, Check, ChevronLeft, ChevronRight, FileImage, FileText, ImagePlus, LockKeyhole, RotateCw, ScanLine, ShieldCheck, SlidersHorizontal, Trash2, X } from 'lucide-react'
import './App.css'

type Page = { id: string; url: string; rotation: number; contrast: number; grayscale: boolean }
type Screen = 'home' | 'camera' | 'editor'

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

async function renderPage(page: Page) {
  const image = new Image()
  image.src = page.url
  await image.decode()
  const turned = page.rotation % 180 !== 0
  const canvas = document.createElement('canvas')
  canvas.width = turned ? image.naturalHeight : image.naturalWidth
  canvas.height = turned ? image.naturalWidth : image.naturalHeight
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Não foi possível preparar a imagem.')
  context.translate(canvas.width / 2, canvas.height / 2)
  context.rotate((page.rotation * Math.PI) / 180)
  context.filter = `contrast(${page.contrast}%)${page.grayscale ? ' grayscale(100%)' : ''}`
  context.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2)
  return canvas
}

function jpegBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(
    (blob) => blob ? resolve(blob) : reject(new Error('Não foi possível criar o arquivo.')),
    'image/jpeg', 0.88,
  ))
}

function ScanifyApp() {
  const [screen, setScreen] = useState<Screen>('home')
  const [pages, setPages] = useState<Page[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [showHelp, setShowHelp] = useState(false)
  const galleryInput = useRef<HTMLInputElement>(null)
  const cameraInput = useRef<HTMLInputElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const cameraRequested = useRef(false)
  const pagesRef = useRef<Page[]>([])
  const selected = pages.find((page) => page.id === selectedId) ?? pages[0]
  const selectedIndex = selected ? pages.findIndex((page) => page.id === selected.id) : -1

  useEffect(() => { pagesRef.current = pages }, [pages])
  useEffect(() => () => {
    stream.current?.getTracks().forEach((track) => track.stop())
    pagesRef.current.forEach((page) => URL.revokeObjectURL(page.url))
  }, [])
  useEffect(() => {
    if (screen === 'camera' && video.current && stream.current) video.current.srcObject = stream.current
  }, [screen])

  function stopCamera() {
    cameraRequested.current = false
    stream.current?.getTracks().forEach((track) => track.stop())
    stream.current = null
    if (video.current) video.current.srcObject = null
  }

  async function openCamera() {
    cameraRequested.current = true
    setMessage('')
    setCameraError('')
    setScreen('camera')
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('A câmera ao vivo precisa de HTTPS ou localhost. Você ainda pode usar a câmera do celular ou escolher uma foto.')
      return
    }
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' } } })
      if (!cameraRequested.current) { media.getTracks().forEach((track) => track.stop()); return }
      stream.current = media
      if (video.current) video.current.srcObject = stream.current
    } catch {
      setCameraError('Não foi possível abrir a câmera. Confira a permissão ou escolha uma foto da galeria.')
    }
  }

  function addFiles(files: FileList | null) {
    if (!files?.length) return
    const supported = new Set(['image/jpeg', 'image/png', 'image/webp'])
    const valid = Array.from(files).filter((file) => supported.has(file.type) && file.size <= 25 * 1024 * 1024)
    if (!valid.length) { setMessage('Selecione JPG, PNG ou WebP de até 25 MB por imagem.'); return }
    const added = valid.map((file) => ({ id: crypto.randomUUID(), url: URL.createObjectURL(file), rotation: 0, contrast: 100, grayscale: false }))
    stopCamera()
    setPages((current) => [...current, ...added])
    setSelectedId(added[0].id)
    setScreen('editor')
    setMessage(valid.length < files.length ? 'Alguns arquivos foram ignorados. Aceitamos JPG, PNG e WebP de até 25 MB.' : '')
    if (galleryInput.current) galleryInput.current.value = ''
    if (cameraInput.current) cameraInput.current.value = ''
  }

  async function takePhoto() {
    const element = video.current
    if (!element?.videoWidth) return
    const canvas = document.createElement('canvas')
    canvas.width = element.videoWidth
    canvas.height = element.videoHeight
    canvas.getContext('2d')?.drawImage(element, 0, 0)
    try {
      const page = { id: crypto.randomUUID(), url: URL.createObjectURL(await jpegBlob(canvas)), rotation: 0, contrast: 100, grayscale: false }
      setPages((current) => [...current, page])
      setSelectedId(page.id)
      setMessage('Página capturada. Fotografe outra ou toque em Revisar.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Falha na captura.') }
  }

  function updatePage(update: Partial<Page>) {
    if (selected) setPages((current) => current.map((page) => page.id === selected.id ? { ...page, ...update } : page))
  }

  function removePage() {
    if (!selected) return
    URL.revokeObjectURL(selected.url)
    const remaining = pages.filter((page) => page.id !== selected.id)
    setPages(remaining)
    setSelectedId(remaining[Math.min(selectedIndex, remaining.length - 1)]?.id ?? null)
    if (!remaining.length) setScreen('home')
  }

  async function downloadImage() {
    if (!selected) return
    setBusy(true)
    try {
      saveBlob(await jpegBlob(await renderPage(selected)), `scanify-pagina-${selectedIndex + 1}.jpg`)
      setMessage('Imagem pronta para download.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Falha ao gerar a imagem.') }
    finally { setBusy(false) }
  }

  async function downloadPdf() {
    if (!pages.length) return
    setBusy(true)
    setMessage('Preparando PDF no seu dispositivo…')
    try {
      const { PDFDocument } = await import('pdf-lib')
      const pdf = await PDFDocument.create()
      for (const page of pages) {
        const canvas = await renderPage(page)
        const image = await pdf.embedJpg(await (await jpegBlob(canvas)).arrayBuffer())
        const portrait = canvas.height >= canvas.width
        const width = portrait ? 595.28 : 841.89
        const height = portrait ? 841.89 : 595.28
        const scale = Math.min((width - 48) / image.width, (height - 48) / image.height)
        const drawWidth = image.width * scale
        const drawHeight = image.height * scale
        pdf.addPage([width, height]).drawImage(image, { x: (width - drawWidth) / 2, y: (height - drawHeight) / 2, width: drawWidth, height: drawHeight })
      }
      const bytes = await pdf.save()
      saveBlob(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }), 'scanify-documento.pdf')
      setMessage('PDF pronto para download.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Falha ao gerar o PDF.') }
    finally { setBusy(false) }
  }

  return <div className="app-shell">
    <input ref={galleryInput} className="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => addFiles(event.target.files)} />
    <input ref={cameraInput} className="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={(event) => addFiles(event.target.files)} />
    <header className="topbar">
      <button className="brand" onClick={() => { stopCamera(); setScreen('home') }} aria-label="Scanify, voltar ao início"><span className="brand-mark"><ScanLine size={22} strokeWidth={2.5} /></span><span>scanify<span className="brand-dot">.</span></span></button>
      <div className="topbar-right"><span className="privacy-pill"><span className="privacy-dot" /> Privado por natureza</span><button className="about-button" onClick={() => setShowHelp(true)}>Sobre</button></div>
    </header>

    <main>
      {screen === 'home' && <div className="home-layout">
        <section className="hero"><div className="eyebrow"><span className="eyebrow-line" /> SEU ESPAÇO DE DOCUMENTOS</div><h1>Seus documentos.<br /><em>Nas suas mãos.</em></h1><p className="hero-copy">Digitalize, organize e exporte com simplicidade. Tudo acontece no seu dispositivo, do primeiro clique ao arquivo final.</p><div className="hero-actions"><button className="primary-button" onClick={openCamera}><Camera size={21} /> Abrir câmera <span className="button-arrow">↗</span></button><button className="secondary-button" onClick={() => galleryInput.current?.click()}><ImagePlus size={21} /> Escolher da galeria</button></div><p className="hero-note"><LockKeyhole size={15} /> Sem conta. Sem upload. Seus arquivos ficam com você.</p></section>
        <aside className="showcase" aria-label="Exemplo de digitalização"><div className="showcase-glow" /><div className="showcase-card back-card" /><div className="showcase-card document-card"><div className="doc-top"><span className="doc-logo"><ScanLine size={16} /></span><span>DOCUMENTO DIGITALIZADO</span></div><div className="doc-title-line" /><div className="doc-title-line short" /><div className="doc-rule" /><div className="doc-line" /><div className="doc-line" /><div className="doc-line medium" /><div className="doc-gap" /><div className="doc-line" /><div className="doc-line medium" /><div className="doc-signature">Scanify</div></div><div className="float-badge badge-one"><span className="badge-icon"><ScanLine size={18} /></span><span><strong>Pronto para exportar</strong><small>PDF ou imagem</small></span><Check size={17} /></div><div className="float-badge badge-two"><ShieldCheck size={18} /><span>Processado localmente</span></div></aside>
      </div>}

      {screen === 'camera' && <section className="workspace camera-workspace"><div className="workspace-header"><button className="back-button" onClick={() => { stopCamera(); setScreen(pages.length ? 'editor' : 'home') }}><ArrowLeft size={18} /> Voltar</button><span className="step-label">CAPTURA</span></div><div className="workspace-title"><h1>Enquadre o documento</h1><p>Posicione a página na área de captura e mantenha a câmera estável.</p></div><div className="camera-panel">{cameraError ? <div className="camera-fallback"><Camera size={42} /><p>{cameraError}</p><button className="secondary-button" onClick={() => cameraInput.current?.click()}>Usar câmera do dispositivo</button></div> : <video ref={video} autoPlay playsInline muted aria-label="Prévia da câmera" />}{!cameraError && <div className="viewfinder" aria-hidden="true"><span /><span /><span /><span /></div>}</div><div className="camera-actions"><button className="text-button" onClick={() => galleryInput.current?.click()}><ImagePlus size={20} /> Galeria</button><button className="shutter" onClick={takePhoto} disabled={!!cameraError} aria-label="Fotografar documento"><span /></button><button className="text-button" onClick={() => { stopCamera(); setScreen(pages.length ? 'editor' : 'home') }}>{pages.length ? `Revisar (${pages.length})` : 'Voltar'} <ChevronRight size={18} /></button></div></section>}

      {screen === 'editor' && selected && <section className="workspace editor-workspace"><div className="workspace-header"><button className="back-button" onClick={() => setScreen('home')}><ArrowLeft size={18} /> Início</button><span className="step-label">SEU DOCUMENTO</span></div><div className="workspace-title"><h1>Seu documento está aqui</h1><p>Revise as páginas, faça ajustes e escolha como salvar.</p></div><div className="editor-grid"><div className="preview-column"><div className="preview-frame"><img src={selected.url} alt={`Prévia da página ${selectedIndex + 1}`} style={{ transform: `rotate(${selected.rotation}deg)`, filter: `contrast(${selected.contrast}%)${selected.grayscale ? ' grayscale(100%)' : ''}` }} /></div><div className="page-navigation"><button className="icon-button" disabled={selectedIndex === 0} onClick={() => setSelectedId(pages[selectedIndex - 1].id)} aria-label="Página anterior"><ChevronLeft /></button><span>Página {selectedIndex + 1} de {pages.length}</span><button className="icon-button" disabled={selectedIndex === pages.length - 1} onClick={() => setSelectedId(pages[selectedIndex + 1].id)} aria-label="Próxima página"><ChevronRight /></button></div><div className="thumbnail-row">{pages.map((page, index) => <button key={page.id} className={`thumbnail ${selected.id === page.id ? 'active' : ''}`} onClick={() => setSelectedId(page.id)} aria-label={`Selecionar página ${index + 1}`}><img src={page.url} alt="" /><span>{index + 1}</span></button>)}<button className="add-thumbnail" onClick={() => galleryInput.current?.click()} aria-label="Adicionar página"><ImagePlus size={22} /></button></div></div><div className="tools-column"><div className="tool-card"><div className="card-heading"><span className="heading-icon"><SlidersHorizontal size={19} /></span><div><h2>Ajustar imagem</h2><p>Deixe a página do seu jeito.</p></div></div><button className="tool-row" onClick={() => updatePage({ rotation: (selected.rotation + 90) % 360 })}><RotateCw size={19} /><span>Girar 90°</span><ChevronRight size={17} /></button><div className="slider-row"><label htmlFor="contrast">Contraste <strong>{selected.contrast}%</strong></label><input id="contrast" type="range" min="70" max="170" value={selected.contrast} onChange={(event) => updatePage({ contrast: Number(event.target.value) })} /></div><button className={`tool-row toggle-row ${selected.grayscale ? 'is-on' : ''}`} onClick={() => updatePage({ grayscale: !selected.grayscale })}><FileImage size={19} /><span>Preto e branco</span><span className="switch" /></button><button className="tool-row danger-row" onClick={removePage}><Trash2 size={19} /><span>Excluir esta página</span></button></div><div className="tool-card export-card"><div className="card-heading"><span className="heading-icon"><ArrowDownToLine size={19} /></span><div><h2>Salvar documento</h2><p>O arquivo é criado no seu dispositivo.</p></div></div><button className="export-option" disabled={busy} onClick={downloadPdf}><span className="export-icon pdf"><FileText size={21} /></span><span><strong>Baixar PDF</strong><small>Todas as {pages.length} {pages.length === 1 ? 'página' : 'páginas'}</small></span><ArrowDownToLine size={18} /></button><button className="export-option" disabled={busy} onClick={downloadImage}><span className="export-icon jpg"><FileImage size={21} /></span><span><strong>Baixar JPG</strong><small>Página selecionada</small></span><ArrowDownToLine size={18} /></button></div><button className="add-more" onClick={openCamera}><Camera size={19} /> Fotografar outra página</button></div></div></section>}
      {message && <div className="toast" role="status">{message}<button onClick={() => setMessage('')} aria-label="Fechar aviso"><X size={16} /></button></div>}
    </main>
    <footer><span>Scanify © 2026 · Código aberto</span><span><LockKeyhole size={14} /> Seus documentos não saem daqui</span></footer>
    {showHelp && <div className="modal-backdrop" onClick={() => setShowHelp(false)}><div className="modal" role="dialog" aria-modal="true" aria-labelledby="about-title" onClick={(event) => event.stopPropagation()}><button className="modal-close" onClick={() => setShowHelp(false)} aria-label="Fechar"><X /></button><span className="modal-icon"><ShieldCheck /></span><h2 id="about-title">Privacidade em primeiro lugar</h2><p>Nesta versão, fotos e arquivos são processados no navegador, apenas durante a sessão. O Scanify não envia seus documentos para um servidor. Exporte o resultado antes de fechar a página.</p><p className="modal-small">Protótipo inicial: OCR, detecção automática de bordas e projetos salvos ainda estão em desenvolvimento.</p><button className="primary-button" onClick={() => setShowHelp(false)}>Entendi <Check size={18} /></button></div></div>}
  </div>
}

export default ScanifyApp
