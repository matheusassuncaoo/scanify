import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { EN as PAGE } from '../src/apresentacao/en.ts'
import { EN } from '../src/i18n/en.ts'
import { detect } from '../src/i18n/index.ts'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const slots = (text: string) => (text.match(/\{\d+\}/g) ?? []).sort().join()

test('idioma segue a escolha, depois o aparelho, e cai no inglês', () => {
  assert.equal(detect('en', ['pt-BR']), 'en')
  assert.equal(detect(null, ['pt-PT', 'en']), 'pt')
  assert.equal(detect(null, ['es-ES', 'pt-BR', 'en']), 'pt')
  assert.equal(detect(null, ['ja-JP']), 'en')
  assert.equal(detect('xx', []), 'en')
})

test('todo texto usado no app tem tradução, com os mesmos valores', () => {
  const files = ['src', 'src/ui', 'src/core', 'src/storage', 'src/export', 'src/convert'].flatMap((folder) => readdirSync(new URL(`../${folder}`, import.meta.url)).filter((f) => /\.tsx?$/.test(f)).map((f) => `${folder}/${f}`))
  const missing: string[] = []
  for (const file of files) {
    const code = read(file)
    for (const [, text] of code.matchAll(/\bt\('((?:[^'\\]|\\.)*)'\)/g)) if (!(text.replace(/\\'/g, "'") in EN)) missing.push(`${file}: ${text}`)
    for (const [, text] of code.matchAll(/\b(?:label|detail|title|placeholder|aria-label)="([^"]+)"/g)) if (text !== 'Idioma / Language') missing.push(`${file}, sem t(): ${text}`)
    for (const [, text] of code.matchAll(/\bt`([^`]*)`/g)) {
      let index = 0
      const key = text.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, () => `{${index++}}`)
      if (!(key in EN)) missing.push(`${file}: ${key}`)
    }
  }
  assert.deepEqual(missing, [])
  for (const [pt, en] of Object.entries(EN)) assert.equal(slots(en), slots(pt), pt)
})

test('todo texto da apresentação tem tradução', () => {
  const body = read('apresentacao.html').replace(/<script[\s\S]*?<\/script>|<svg[\s\S]*?<\/svg>/g, '<i>')
  const same = new Set(['Scanify', 'English', '?', '0', '90', 'Matheus Assunção da Cunha', 'github.com/matheusassuncaoo'])
  const texts = [...body.matchAll(/>([^<>]+)</g)].map(([, text]) => text.trim()).filter((text) => text && !same.has(text))
  assert.deepEqual(texts.filter((text) => !(text in PAGE)), [])
})
