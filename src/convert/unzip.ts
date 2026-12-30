import { t } from '../i18n/index.ts'
/** Leitor ZIP para arquivos do Office, com limites contra arquivos malformados ou "bombas". */
const MAX_ENTRY = 80 * 1024 * 1024
const MAX_TOTAL = 250 * 1024 * 1024

export type Archive = { names: string[]; bytes: (name: string) => Promise<Uint8Array<ArrayBuffer> | null>; text: (name: string) => Promise<string> }

export function openZip(buffer: ArrayBuffer): Archive {
  const view = new DataView(buffer)
  let end = buffer.byteLength - 22
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new Error(t('Este arquivo não é um documento do Office válido (.docx, .xlsx ou .pptx).'))
  const entries = new Map<string, { offset: number; size: number; packed: number; method: number }>()
  const decoder = new TextDecoder()
  let at = view.getUint32(end + 16, true)
  for (let i = 0; i < view.getUint16(end + 10, true) && at + 46 <= buffer.byteLength; i++) {
    if (view.getUint32(at, true) !== 0x02014b50) break
    const nameLength = view.getUint16(at + 28, true)
    entries.set(decoder.decode(new Uint8Array(buffer, at + 46, nameLength)), {
      method: view.getUint16(at + 10, true), packed: view.getUint32(at + 20, true), size: view.getUint32(at + 24, true), offset: view.getUint32(at + 42, true),
    })
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
  }
  let total = 0
  const bytes: Archive['bytes'] = async (name) => {
    const entry = entries.get(name)
    if (!entry) return null
    const start = entry.offset + 30 + view.getUint16(entry.offset + 26, true) + view.getUint16(entry.offset + 28, true)
    const raw = new Uint8Array(buffer, start, entry.packed)
    if (entry.method === 0) return raw
    if (entry.method !== 8) throw new Error(t('Compactação não suportada neste arquivo.'))
    const reader = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
    const chunks: Uint8Array[] = []
    let size = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.length
      total += value.length
      if (size > MAX_ENTRY || total > MAX_TOTAL) { await reader.cancel(); throw new Error(t('O conteúdo deste arquivo é grande demais para abrir com segurança.')) }
      chunks.push(value)
    }
    const out = new Uint8Array(size)
    let position = 0
    for (const chunk of chunks) { out.set(chunk, position); position += chunk.length }
    return out
  }
  return { names: [...entries.keys()], bytes, text: async (name) => { const data = await bytes(name); return data ? decoder.decode(data) : '' } }
}
