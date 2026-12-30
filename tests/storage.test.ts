import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createKey, open, seal, unwrapKey, wrapKey } from '../src/storage/crypto.ts'
import { DAY, DEFAULT_RETENTION, daysLeft, expiryLabel, expiryOf } from '../src/storage/retention.ts'

const text = (value: BufferSource) => new TextDecoder().decode(value)
const bytes = (value: string) => new TextEncoder().encode(value)

test('conteúdo cifrado não contém o texto e volta intacto', async () => {
  const key = await createKey()
  const sealed = await seal(key, bytes('CPF 000.000.000-00'), 'doc-1')
  assert.ok(!text(sealed.data).includes('CPF'))
  assert.equal(text(await open(key, sealed, 'doc-1')), 'CPF 000.000.000-00')
})

test('registro trocado de lugar ou adulterado é recusado', async () => {
  const key = await createKey()
  const sealed = await seal(key, bytes('segredo'), 'doc-1')
  await assert.rejects(open(key, sealed, 'doc-2'))
  new Uint8Array(sealed.data)[0] ^= 1
  await assert.rejects(open(key, sealed, 'doc-1'))
})

test('só o código certo libera a chave', async () => {
  const key = await createKey()
  const sealed = await seal(key, bytes('segredo'), 'x')
  const wrapped = await wrapKey(key, 'código-certo')
  await assert.rejects(unwrapKey(wrapped, 'codigo-errado'))
  assert.equal(text(await open(await unwrapKey(wrapped, 'código-certo'), sealed, 'x')), 'segredo')
})

test('prazo padrão é de 90 dias a partir da digitalização', () => {
  const created = Date.UTC(2026, 0, 1)
  const expires = expiryOf(created, DEFAULT_RETENTION)
  assert.equal(expires - created, 90 * DAY)
  assert.equal(daysLeft(expires, created), 90)
  assert.equal(daysLeft(expires, expires + 1), 0)
  assert.equal(expiryLabel(expires, created + 88 * DAY), 'Some em 2 dias')
})
