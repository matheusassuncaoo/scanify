import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createIdentity, fingerprint, protect, readKey, unprotect, writeKey } from '../src/export/envelope.ts'

const file = () => new File(['conteúdo secreto do RG'], 'rg frente.pdf', { type: 'application/pdf' })

test('quem tem a chave recupera nome, tipo e conteúdo', async () => {
  const me = await createIdentity()
  const out = await unprotect(await protect(file(), await readKey(await writeKey(me.publicKey))), me)
  assert.deepEqual([out.name, out.type, await out.text()], ['rg frente.pdf', 'application/pdf', 'conteúdo secreto do RG'])
})

test('nada legível no arquivo e cada envio é diferente', async () => {
  const me = await createIdentity()
  const [a, b] = await Promise.all([protect(file(), me.publicKey), protect(file(), me.publicKey)])
  const [x, y] = await Promise.all([a, b].map(async (blob) => Buffer.from(await blob.arrayBuffer())))
  assert.ok(!x.includes('secreto') && !x.includes('rg frente'))
  assert.ok(!x.equals(y))
})

test('outra chave não abre', async () => {
  const [me, other] = await Promise.all([createIdentity(), createIdentity()])
  await assert.rejects(unprotect(await protect(file(), me.publicKey), other), /outra chave/)
})

test('um byte alterado em qualquer parte é detectado', async () => {
  const me = await createIdentity()
  const good = new Uint8Array(await (await protect(file(), me.publicKey)).arrayBuffer())
  for (const at of [10, 700, 1110, 1130, 1145, good.length - 1]) {
    const bad = good.slice()
    bad[at] ^= 1
    await assert.rejects(unprotect(new Blob([bad]), me), /Não abriu/, `byte ${at}`)
  }
})

test('chave incompleta, adulterada ou arquivo qualquer são recusados', async () => {
  const me = await createIdentity()
  const text = await writeKey(me.publicKey)
  await assert.rejects(readKey(text.slice(0, -10)), /incompleta/)
  await assert.rejects(readKey(text.replace(/.(?=.{50}$)/, (c) => (c === 'A' ? 'B' : 'A'))), /incompleta/)
  await assert.rejects(readKey('oi'), /incompleta/)
  await assert.rejects(unprotect(new Blob(['x'.repeat(5000)]), me), /não é um arquivo protegido/)
})

test('nome malicioso é neutralizado e o código identifica a chave', async () => {
  const [me, other] = await Promise.all([createIdentity(), createIdentity()])
  const out = await unprotect(await protect(new File(['x'], '../../a\u202efdp.exe'), me.publicKey), me)
  assert.ok(!/[/\\\u202e]/.test(out.name) && !out.name.startsWith('.'))
  assert.match(await fingerprint(me.publicKey), /^([0-9A-F]{4} ){5}[0-9A-F]{4}$/)
  assert.notEqual(await fingerprint(me.publicKey), await fingerprint(other.publicKey))
})
