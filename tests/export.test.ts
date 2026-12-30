import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inflateSync } from 'node:zlib'
import { buildDocx } from '../src/export/docx.ts'
import { buildPdf } from '../src/export/pdf.ts'
import { crc32, dosTime, zip } from '../src/export/zip.ts'
import { buildPptx, buildXlsx } from '../src/convert/ooxml.ts'
import { safeName } from '../src/export/share.ts'

// JPEG cinza de 1×1 px.
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z', 'base64')

test('crc32 confere com o valor de referência', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926)
})

test('zip tem assinatura e índice corretos', async () => {
  const view = new DataView(await zip([{ name: 'ação.txt', data: 'olá' }, { name: 'b.txt', data: 'b' }]).arrayBuffer())
  assert.equal(view.getUint32(0, true), 0x04034b50)
  const end = view.byteLength - 22
  assert.equal(view.getUint32(end, true), 0x06054b50)
  assert.equal(view.getUint16(end + 10, true), 2)
  assert.equal(view.getUint32(view.getUint32(end + 16, true), true), 0x02014b50)
})

test('docx escapa marcação vinda do texto reconhecido', async () => {
  const xml = await buildDocx(['<w:evil> & "ok"', 'página 2']).text()
  assert.ok(xml.includes('&lt;w:evil&gt; &amp; "ok"'))
  assert.ok(xml.includes('w:type="page"'))
})

test('pdf inclui texto invisível pesquisável e aceita caracteres fora da fonte', async () => {
  const jpeg = new Uint8Array(JPEG).buffer
  const pdf = Buffer.from(await (await buildPdf('Teste', [{ jpeg, words: [{ text: 'Olá漢', x: 0.1, y: 0.1, w: 0.3, h: 0.05 }] }])).arrayBuffer())
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-')
  const raw = pdf.toString('latin1')
  const streams = [...raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].map((m) => {
    try { return inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1') } catch { return '' }
  }).join('\n')
  assert.match(streams, /3 Tr/)
  assert.match(streams, /<4F6CE120> Tj/i)
})

test('zip grava a data e a hora locais nos dois cabeçalhos', async () => {
  const when = new Date(2026, 11, 28, 19, 45, 32)
  assert.deepEqual(dosTime(when), [19 << 11 | 45 << 5 | 16, 46 << 9 | 12 << 5 | 28])
  const view = new DataView(await zip([{ name: 'a', data: 'x' }], undefined, when).arrayBuffer())
  const index = view.getUint32(view.byteLength - 6, true)
  assert.deepEqual([view.getUint16(10, true), view.getUint16(12, true)], dosTime(when))
  assert.deepEqual([view.getUint16(index + 12, true), view.getUint16(index + 14, true)], dosTime(when))
})

test('arquivos do Office levam data de criação atual', async () => {
  const before = Math.floor(Date.now() / 1000) * 1000
  for (const blob of [buildDocx(['a']), buildXlsx([{ name: 'a', rows: [['1']] }]), buildPptx([{ jpeg: new Uint8Array(JPEG), width: 1, height: 1, text: '' }])]) {
    const raw = await blob.text()
    const created = Date.parse(raw.match(/<dcterms:created[^>]*>([^<]+)/)![1])
    assert.ok(created >= before && created <= Date.now())
    assert.ok(raw.includes('PartName="/docProps/core.xml"') && raw.includes('Target="docProps/core.xml"'))
  }
})

test('nome do arquivo mantém a data legível', () => {
  assert.equal(safeName('Documento 28/12 19:45'), 'Documento 28-12 19h45')
  assert.equal(safeName('a/b: c?'), 'a b c')
})
