import { useSyncExternalStore } from 'react'
import type { FilterName, Quad } from '../core/types.ts'
import { createKey, open, seal, unwrapKey, wrapKey } from './crypto.ts'
import { eraseDocs, transact, type BlobRecord, type DocRecord, type Settings } from './db.ts'
import { DEFAULT_RETENTION, expiryOf } from './retention.ts'
import { forgetLang, t } from '../i18n/index.ts'

export type Word = { text: string; x: number; y: number; w: number; h: number }
/** Traço em coordenadas da página final (0–1). */
export type Signature = { strokes: [number, number][][]; ink: string; width: number }
export type PageInfo = {
  id: string
  quad: Quad
  aspect?: number
  rotation: number
  filter: FilterName
  brightness: number
  contrast: number
  signature?: Signature
  ocr?: { text: string; words: Word[] }
  /** Muda a cada novo processamento, para atualizar as imagens na tela. */
  rev: number
}
type Body = { title: string; pages: PageInfo[] }
export type Doc = Body & { id: string; createdAt: number; updatedAt: number; expiresAt: number }
export type BlobKind = 'source' | 'final' | 'thumb'

export type LibraryState = {
  status: 'loading' | 'locked' | 'ready' | 'failed'
  docs: Doc[]
  retentionDays: number
  hasPasscode: boolean
  error?: string
}

let state: LibraryState = { status: 'loading', docs: [], retentionDays: DEFAULT_RETENTION, hasPasscode: false }
let settings: Settings
let key: CryptoKey | null = null
const listeners = new Set<() => void>()

function set(update: Partial<LibraryState>) {
  state = { ...state, ...update }
  listeners.forEach((notify) => notify())
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
export const useLibrary = () => useSyncExternalStore(subscribe, () => state)
export const getDoc = (id: string) => state.docs.find((doc) => doc.id === id)

const encoder = new TextEncoder(), decoder = new TextDecoder()
const saveSettings = (next: Settings) => transact(['settings'], 'readwrite', (tx) => { tx.objectStore('settings').put(next) }).then(() => { settings = next })

function unlockedKey() {
  if (!key) throw new Error(t('Desbloqueie o Scanify para continuar.'))
  return key
}

export async function init() {
  try {
    await purgeExpired()
    let stored = await transact<Settings | undefined>(['settings'], 'readonly', (tx) => tx.objectStore('settings').get('settings'))
    if (!stored) {
      stored = { id: 'settings', retentionDays: DEFAULT_RETENTION, key: await createKey() }
      await saveSettings(stored)
    }
    settings = stored
    set({ retentionDays: stored.retentionDays, hasPasscode: !!stored.wrapped })
    if (stored.key) { key = stored.key; await load() }
    else set({ status: 'locked' })
  } catch {
    set({ status: 'failed', error: t('Este navegador bloqueou o armazenamento local. Saia da navegação privada ou libere o armazenamento do site.') })
  }
}

async function load() {
  const records = await transact<DocRecord[]>(['docs'], 'readonly', (tx) => tx.objectStore('docs').getAll())
  const docs: Doc[] = []
  for (const { body, ...meta } of records) {
    try {
      docs.push({ ...meta, ...(JSON.parse(decoder.decode(await open(unlockedKey(), body, meta.id))) as Body) })
    } catch { /* registro ilegível: fica fora da lista e some no vencimento */ }
  }
  docs.sort((a, b) => b.createdAt - a.createdAt)
  set({ status: 'ready', docs })
}

/* ---------- Bloqueio por código ---------- */

export async function unlock(passcode: string) {
  key = await unwrapKey(settings.wrapped!, passcode)
  await load()
}

export function lock() {
  if (!settings?.wrapped || state.status !== 'ready') return
  key = null
  set({ status: 'locked', docs: [] })
}

export async function setPasscode(passcode: string) {
  const wrapped = await wrapKey(unlockedKey(), passcode)
  await saveSettings({ id: 'settings', retentionDays: settings.retentionDays, identity: settings.identity, wrapped })
  set({ hasPasscode: true })
}

export async function removePasscode(passcode: string) {
  const original = await unwrapKey(settings.wrapped!, passcode)
  await saveSettings({ id: 'settings', retentionDays: settings.retentionDays, identity: settings.identity, key: original })
  key = original
  set({ hasPasscode: false })
}

/* ---------- Chave do envio protegido ---------- */

type KeyPair = { secret: Uint8Array<ArrayBuffer>; publicKey: Uint8Array<ArrayBuffer> }

/** Criada no primeiro uso. A parte secreta é gravada cifrada pela chave dos documentos. */
export function myIdentity(create: () => Promise<KeyPair>): Promise<KeyPair> {
  return enqueue(async () => {
    const saved = settings.identity
    if (saved) return { publicKey: saved.publicKey, secret: new Uint8Array(await open(unlockedKey(), saved.secret, 'identidade')) }
    const made = await create()
    await saveSettings({ ...settings, identity: { publicKey: made.publicKey, secret: await seal(unlockedKey(), made.secret, 'identidade') } })
    return made
  })
}

/* ---------- Retenção ---------- */

export async function purgeExpired(now = Date.now()) {
  const ids = await transact<IDBValidKey[]>(['docs'], 'readonly', (tx) =>
    tx.objectStore('docs').index('expiresAt').getAllKeys(IDBKeyRange.upperBound(now)))
  if (!ids.length) return
  await transact(['docs', 'blobs'], 'readwrite', (tx) => eraseDocs(tx, ids as string[]))
  set({ docs: state.docs.filter((doc) => !ids.includes(doc.id)) })
}

export function setRetention(days: number) {
  return enqueue(async () => {
    await saveSettings({ ...settings, retentionDays: days })
    await transact(['docs'], 'readwrite', (tx) => {
      tx.objectStore('docs').openCursor().onsuccess = (event) => {
        const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result
        if (!cursor) return
        const record = cursor.value as DocRecord
        cursor.update({ ...record, expiresAt: expiryOf(record.createdAt, days) })
        cursor.continue()
      }
    })
    set({ retentionDays: days, docs: state.docs.map((doc) => ({ ...doc, expiresAt: expiryOf(doc.createdAt, days) })) })
    await purgeExpired()
  })
}

/** Apaga documentos, imagens, chave e preferências, e recomeça com uma chave nova. */
export function wipeAll() {
  return enqueue(async () => {
    await transact(['settings', 'docs', 'blobs'], 'readwrite', (tx) => {
      for (const store of ['settings', 'docs', 'blobs']) tx.objectStore(store).clear()
    })
    key = null
    forgetLang()
    set({ docs: [], status: 'loading' })
    await init()
  })
}

/* ---------- Documentos ---------- */

// Gravações em fila: duas edições seguidas nunca se sobrescrevem.
let queue: Promise<unknown> = Promise.resolve()
function enqueue<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(work)
  queue = run.catch(() => undefined)
  return run
}

async function toRecord({ id, createdAt, updatedAt, expiresAt, title, pages }: Doc): Promise<DocRecord> {
  return { id, createdAt, updatedAt, expiresAt, body: await seal(unlockedKey(), encoder.encode(JSON.stringify({ title, pages })), id) }
}

const blobKey = (docId: string, pageId: string, kind: BlobKind) => `${docId}/${pageId}/${kind}`

async function toBlobRecords(docId: string, pageId: string, blobs: Partial<Record<BlobKind, Blob>>) {
  return Promise.all(Object.entries(blobs).map(async ([kind, blob]): Promise<BlobRecord> => {
    const id = blobKey(docId, pageId, kind as BlobKind)
    return { id, docId, body: await seal(unlockedKey(), await blob.arrayBuffer(), id) }
  }))
}

export function createDoc(title: string): Doc {
  const now = Date.now()
  return { id: crypto.randomUUID(), title, createdAt: now, updatedAt: now, expiresAt: expiryOf(now, state.retentionDays), pages: [] }
}

/** Grava página e documento na mesma transação; cria o documento se for novo. */
export function addPage(draft: Doc, page: PageInfo, blobs: Record<BlobKind, Blob>) {
  return enqueue(async () => {
    const current = getDoc(draft.id) ?? draft
    const doc = { ...current, pages: [...current.pages, page], updatedAt: Date.now() }
    const [record, images] = await Promise.all([toRecord(doc), toBlobRecords(doc.id, page.id, blobs)])
    await transact(['docs', 'blobs'], 'readwrite', (tx) => {
      tx.objectStore('docs').put(record)
      for (const image of images) tx.objectStore('blobs').put(image)
    })
    set({ docs: getDoc(doc.id) ? state.docs.map((d) => (d.id === doc.id ? doc : d)) : [doc, ...state.docs] })
  })
}

export function updateDoc(id: string, change: (doc: Doc) => Partial<Body>) {
  return enqueue(async () => {
    const current = getDoc(id)
    if (!current) return
    const doc = { ...current, ...change(current), updatedAt: Date.now() }
    const kept = new Set(doc.pages.map((page) => page.id))
    const removed = current.pages.filter((page) => !kept.has(page.id))
    const record = await toRecord(doc)
    await transact(['docs', 'blobs'], 'readwrite', (tx) => {
      tx.objectStore('docs').put(record)
      for (const page of removed) for (const kind of ['source', 'final', 'thumb'] as const) tx.objectStore('blobs').delete(blobKey(id, page.id, kind))
    })
    set({ docs: state.docs.map((d) => (d.id === id ? doc : d)) })
  })
}

export function updatePage(docId: string, pageId: string, change: Partial<PageInfo>, blobs: Partial<Record<BlobKind, Blob>> = {}) {
  return enqueue(async () => {
    const current = getDoc(docId)
    if (!current?.pages.some((page) => page.id === pageId)) return
    const doc = { ...current, updatedAt: Date.now(), pages: current.pages.map((page) => (page.id === pageId ? { ...page, ...change } : page)) }
    const [record, images] = await Promise.all([toRecord(doc), toBlobRecords(docId, pageId, blobs)])
    await transact(['docs', 'blobs'], 'readwrite', (tx) => {
      tx.objectStore('docs').put(record)
      for (const image of images) tx.objectStore('blobs').put(image)
    })
    set({ docs: state.docs.map((d) => (d.id === docId ? doc : d)) })
  })
}

export function deleteDocs(ids: string[]) {
  return enqueue(async () => {
    await transact(['docs', 'blobs'], 'readwrite', (tx) => eraseDocs(tx, ids))
    set({ docs: state.docs.filter((doc) => !ids.includes(doc.id)) })
  })
}

export async function readBlob(docId: string, pageId: string, kind: BlobKind): Promise<Blob> {
  const id = blobKey(docId, pageId, kind)
  const record = await transact<BlobRecord | undefined>(['blobs'], 'readonly', (tx) => tx.objectStore('blobs').get(id))
  if (!record) throw new Error(t('Esta página não está mais no dispositivo.'))
  return new Blob([await open(unlockedKey(), record.body, id)], { type: 'image/jpeg' })
}
