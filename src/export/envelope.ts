import { t } from '../i18n/index.ts'
/**
 * Envio protegido (.scanify): qualquer arquivo cifrado para uma pessoa específica.
 *
 * Troca de chave híbrida X-Wing = X25519 + ML-KEM-768 (FIPS 203): continua segura enquanto
 * pelo menos um dos dois resistir. O segredo passa por HKDF-SHA-256 e o conteúdo usa AES-256-GCM.
 *
 * Formato: "SCNFY1" | chave encapsulada (1120) | IV (12) | AES-GCM( tam. do nome u16 | nome | tipo u16 | tipo | arquivo )
 * Tudo antes do conteúdo cifrado, mais a chave pública de destino, é autenticado (AAD).
 * Não prova quem enviou: qualquer um com a chave pública pode cifrar para ela.
 */
export type Identity = { secret: Uint8Array<ArrayBuffer>; publicKey: Uint8Array<ArrayBuffer> }

const MAGIC = new TextEncoder().encode('SCNFY1')
const PREFIX = 'SCANIFY-CHAVE-1.'
const PUBLIC = 1216, ENCAPSULATED = 1120, IV = 12
const HEADER = MAGIC.length + ENCAPSULATED + IV
export const MAX_PROTECTED = 200 * 1024 * 1024

const kem = async () => (await import('@noble/post-quantum/hybrid.js')).ml_kem768_x25519
const bytes = (data: Uint8Array) => new Uint8Array(data)

function join(...parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const part of parts) { out.set(part, at); at += part.length }
  return out
}

export async function createIdentity(): Promise<Identity> {
  const { secretKey, publicKey } = (await kem()).keygen()
  return { secret: bytes(secretKey), publicKey: bytes(publicKey) }
}

/** Texto da chave pública, com verificação contra cópia incompleta. */
export async function writeKey(publicKey: Uint8Array<ArrayBuffer>) {
  const check = new Uint8Array(await crypto.subtle.digest('SHA-256', publicKey)).slice(0, 4)
  return PREFIX + btoa(String.fromCharCode(...join(publicKey, check))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function readKey(text: string): Promise<Uint8Array<ArrayBuffer>> {
  const invalid = new Error(t('Esta não é uma chave do Scanify, ou ela está incompleta.'))
  const clean = text.replace(/\s+/g, '')
  if (!clean.startsWith(PREFIX) || clean.length > 4000) throw invalid
  let raw: Uint8Array<ArrayBuffer>
  try { raw = Uint8Array.from(atob(clean.slice(PREFIX.length).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)) } catch { throw invalid }
  if (raw.length !== PUBLIC + 4) throw invalid
  const key = raw.slice(0, PUBLIC)
  const check = new Uint8Array(await crypto.subtle.digest('SHA-256', key))
  if (!raw.slice(PUBLIC).every((b, i) => b === check[i])) throw invalid
  return key
}

/** Código curto (96 bits) para as duas pessoas compararem por outro meio. */
export async function fingerprint(publicKey: Uint8Array<ArrayBuffer>) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', join(new TextEncoder().encode('scanify codigo'), publicKey)))
  return Array.from(hash.slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase().match(/.{4}/g)!.join(' ')
}

async function contentKey(shared: Uint8Array, use: 'encrypt' | 'decrypt') {
  const base = await crypto.subtle.importKey('raw', bytes(shared), 'HKDF', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: new TextEncoder().encode('scanify envelope v1') }, base, { name: 'AES-GCM', length: 256 }, false, [use])
}

export async function protect(file: File, recipient: Uint8Array<ArrayBuffer>): Promise<Blob> {
  if (file.size > MAX_PROTECTED) throw new Error(t('Arquivo grande demais para o envio protegido (limite de 200 MB).'))
  const { cipherText, sharedSecret } = (await kem()).encapsulate(recipient)
  const iv = crypto.getRandomValues(new Uint8Array(IV))
  const header = join(MAGIC, cipherText, iv)
  const text = (value: string) => { const data = new TextEncoder().encode(value); return join(new Uint8Array([data.length >> 8, data.length & 255]), data) }
  const plain = join(text(file.name.slice(0, 200)), text(file.type.slice(0, 200)), new Uint8Array(await file.arrayBuffer()))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: join(header, recipient) }, await contentKey(sharedSecret, 'encrypt'), plain)
  return new Blob([header, data], { type: 'application/octet-stream' })
}

export async function unprotect(blob: Blob, me: Identity): Promise<File> {
  if (blob.size > MAX_PROTECTED + 4096) throw new Error(t('Arquivo grande demais para abrir.'))
  const all = new Uint8Array(await blob.arrayBuffer())
  if (all.length < HEADER + 20 || !MAGIC.every((b, i) => all[i] === b)) throw new Error(t('Este não é um arquivo protegido do Scanify.'))
  const header = all.slice(0, HEADER)
  let plain: Uint8Array<ArrayBuffer>
  try {
    const shared = (await kem()).decapsulate(header.slice(MAGIC.length, MAGIC.length + ENCAPSULATED), me.secret)
    plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: header.slice(-IV), additionalData: join(header, me.publicKey) }, await contentKey(shared, 'decrypt'), all.subarray(HEADER)))
  } catch { throw new Error(t('Não abriu. O arquivo foi protegido para outra chave ou está danificado.')) }
  let at = 0
  const text = () => { const size = (plain[at] << 8) | plain[at + 1]; const value = new TextDecoder().decode(plain.subarray(at + 2, at + 2 + size)); at += 2 + size; return value }
  const name = text(), type = text()
  // O nome veio de outra pessoa: sem caminhos nem caracteres de controle.
  // oxlint-disable-next-line no-control-regex
  return new File([plain.subarray(at)], name.replace(/[\\/:*?"<>|\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, '_').replace(/^\.+/, '') || 'arquivo', { type })
}
