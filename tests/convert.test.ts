import assert from 'node:assert/strict'
import { test } from 'node:test'
import { composePdf, toUser } from '../src/convert/edit.ts'
import { toLines, toParagraphs, toTable } from '../src/convert/layout.ts'
import { buildXlsx, parseNumber } from '../src/convert/ooxml.ts'
import { openZip } from '../src/convert/unzip.ts'
import { zip } from '../src/export/zip.ts'

const word = (text: string, x: number, y: number, w = 0.1) => ({ text, x, y, w, h: 0.015 })

async function sample(rotations: number[]) {
  const { PDFDocument, degrees } = await import('@cantoo/pdf-lib')
  const pdf = await PDFDocument.create()
  for (const [i, rotation] of rotations.entries()) {
    const page = pdf.addPage([300, 400 + i])
    page.drawText(`pagina ${i}`, { x: 20, y: 300, size: 12 })
    page.setRotation(degrees(rotation))
  }
  return (await pdf.save()).slice().buffer as ArrayBuffer
}

test('zip gravado é lido de volta, com acentos no nome', async () => {
  const archive = openZip(await zip([{ name: 'ação.txt', data: 'olá' }]).arrayBuffer())
  assert.deepEqual(archive.names, ['ação.txt'])
  assert.equal(await archive.text('ação.txt'), 'olá')
  assert.equal(await archive.bytes('nada'), null)
})

test('arquivo que não é Office é recusado com mensagem clara', () => {
  assert.throws(() => openZip(new ArrayBuffer(100)), /não é um documento do Office/)
})

test('números brasileiros viram valor; códigos com zero à esquerda, não', () => {
  assert.equal(parseNumber('1.850,00'), 1850)
  assert.equal(parseNumber('0,5'), 0.5)
  for (const text of ['007', '123.456.789-00', 'abc', '']) assert.equal(parseNumber(text), null, text)
})

test('colunas alinhadas viram tabela', () => {
  const rows = [['Item', 'Valor'], ['Mesa', '920,50'], ['Cadeira', '15,00']]
  const words = rows.flatMap(([a, b], i) => [word(a, 0.1, 0.1 + i * 0.04), word(b, 0.7, 0.1 + i * 0.04)])
  assert.deepEqual(toTable(toLines(words, 0.7)), rows)
})

test('linhas seguidas formam um parágrafo e espaço maior separa', () => {
  const words = [word('primeira linha', 0.1, 0.1, 0.8), word('continua', 0.1, 0.12, 0.3), word('Outro', 0.1, 0.3, 0.2)]
  assert.deepEqual(toParagraphs(toLines(words, 0.7), 842).map((p) => p.text), ['primeira linha continua', 'Outro'])
})

test('planilha gerada escapa marcação', async () => {
  const archive = openZip(await buildXlsx([{ name: 'A', rows: [['<x> & y', '10,5']] }]).arrayBuffer())
  const sheet = archive.names.find((name) => name.includes('worksheets/sheet'))!
  const all = (await Promise.all(archive.names.map(archive.text))).join('')
  assert.ok(all.includes('&lt;x&gt; &amp; y') && !all.includes('<x>'))
  assert.ok((await archive.text(sheet)).includes('10.5'))
})

test('posição na tela é convertida em todas as rotações', () => {
  const box = { x: 0, y: 0, width: 100, height: 200 }
  assert.deepEqual(toUser(0, 0, 0, box), { x: 0, y: 200 })
  assert.deepEqual(toUser(0, 0, 90, box), { x: 0, y: 0 })
  assert.deepEqual(toUser(0, 0, 180, box), { x: 100, y: 0 })
  assert.deepEqual(toUser(0, 0, 270, box), { x: 100, y: 200 })
})

test('compor reordena, soma rotação e mantém o tamanho', async () => {
  const { PDFDocument } = await import('@cantoo/pdf-lib')
  const data = await sample([0, 90])
  const blob = await composePdf([{ data }], [{ source: 0, index: 1, turn: 90 }, { source: 0, index: 0, turn: 0 }], { title: 't', watermark: 'CÓPIA' })
  const pages = (await PDFDocument.load(await blob.arrayBuffer())).getPages()
  assert.deepEqual(pages.map((p) => [p.getHeight(), p.getRotation().angle]), [[401, 180], [400, 0]])
})

test('senha cifra o PDF e só a correta abre', async () => {
  const { PDFDocument } = await import('@cantoo/pdf-lib')
  const blob = await composePdf([{ data: await sample([0]) }], [{ source: 0, index: 0, turn: 0 }], { title: 'segredo', password: 'abc' })
  const bytes = await blob.arrayBuffer()
  assert.ok(Buffer.from(bytes).includes('/Encrypt'))
  await assert.rejects(PDFDocument.load(bytes, { password: 'errada' }))
  assert.equal((await PDFDocument.load(bytes, { password: 'abc' })).getPageCount(), 1)
})
