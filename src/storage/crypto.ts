/** AES-256-GCM via Web Crypto. Um IV aleatório por gravação; o `context` amarra o dado ao registro. */
export type Sealed = { v: 1; iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer }
export type WrappedKey = { v: 1; salt: Uint8Array<ArrayBuffer>; iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer; iterations: number }

const encoder = new TextEncoder()
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n))
const ITERATIONS = 600_000

export const createKey = () =>
  crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt'])

export async function seal(key: CryptoKey, bytes: BufferSource, context: string): Promise<Sealed> {
  const iv = random(12)
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(context) }, key, bytes)
  return { v: 1, iv, data }
}

export const open = (key: CryptoKey, sealed: Sealed, context: string) =>
  crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.iv, additionalData: encoder.encode(context) }, key, sealed.data)

async function derive(passcode: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const base = await crypto.subtle.importKey('raw', encoder.encode(passcode.normalize('NFC')), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

export async function wrapKey(key: CryptoKey, passcode: string): Promise<WrappedKey> {
  const salt = random(16)
  const kek = await derive(passcode, salt, ITERATIONS)
  const { iv, data } = await seal(kek, await crypto.subtle.exportKey('raw', key), 'chave-mestra')
  return { v: 1, salt, iv, data, iterations: ITERATIONS }
}

/** Lança erro se o código estiver errado (a autenticação do GCM falha). */
export async function unwrapKey(wrapped: WrappedKey, passcode: string): Promise<CryptoKey> {
  const kek = await derive(passcode, wrapped.salt, wrapped.iterations)
  const raw = await open(kek, { v: 1, iv: wrapped.iv, data: wrapped.data }, 'chave-mestra')
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', true, ['encrypt', 'decrypt'])
}
