// Copia para public/ os motores de OCR e PDF que vêm das dependências, para servir tudo da própria origem.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = new URL('../', import.meta.url)
const copy = (from, to) => cpSync(fileURLToPath(new URL(`node_modules/${from}`, root)), fileURLToPath(new URL(`public/${to}`, root)), { recursive: true })
for (const folder of ['ocr', 'pdf/wasm']) mkdirSync(new URL(`public/${folder}`, root), { recursive: true })

copy('tesseract.js/dist/worker.min.js', 'ocr/worker.min.js')
for (const core of ['tesseract-core-simd-lstm.wasm.js', 'tesseract-core-lstm.wasm.js']) copy(`tesseract.js-core/${core}`, `ocr/${core}`)
for (const lang of ['por', 'eng']) copy(`@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`, `ocr/${lang}.traineddata.gz`)

copy('pdfjs-dist/cmaps', 'pdf/cmaps')
copy('pdfjs-dist/standard_fonts', 'pdf/fonts')
for (const file of ['jbig2.wasm', 'openjpeg.wasm', 'qcms_bg.wasm']) copy(`pdfjs-dist/wasm/${file}`, `pdf/wasm/${file}`)

// Licenças de tudo que vai no build. Apache, OFL, MIT e ISC exigem que o texto acompanhe o app.
const { dependencies } = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'))
const seen = new Map()
const collect = (name) => {
  if (seen.has(name)) return
  const folder = new URL(`node_modules/${name}/`, root)
  if (!existsSync(folder)) return
  const info = JSON.parse(readFileSync(new URL('package.json', folder), 'utf8'))
  const texts = readdirSync(folder).filter((file) => /^(licen[cs]e|copying|notice)/i.test(file)).map((file) => readFileSync(new URL(file, folder), 'utf8').trim())
  seen.set(name, `${name} ${info.version} (${info.license ?? 'ver texto'})\n\n${texts.join('\n\n') || 'Texto no repositório do projeto: ' + (info.repository?.url ?? info.homepage ?? '')}`)
  Object.keys(info.dependencies ?? {}).forEach(collect)
}
Object.keys(dependencies).forEach(collect)
for (const extra of ['@tesseract.js-data/por', '@tesseract.js-data/eng', 'workbox-core']) collect(extra)
const own = readFileSync(new URL('LICENSE', root), 'utf8').trim()
writeFileSync(new URL('public/licencas.txt', root), [`Scanify\n\n${own}`, ...[...seen].sort(([a], [b]) => a.localeCompare(b)).map(([, text]) => text)].join(`\n\n${'='.repeat(72)}\n\n`) + '\n')
