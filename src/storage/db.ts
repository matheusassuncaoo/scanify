import type { Sealed, WrappedKey } from './crypto.ts'
import { t } from '../i18n/index.ts'

/*
 * IndexedDB sem bibliotecas. ATENÇÃO: public/sw-privacy.js apaga documentos
 * vencidos usando estes mesmos nomes e a mesma versão; mude nos dois lugares.
 */
export const DB_NAME = 'scanify'
export const DB_VERSION = 1

export type DocRecord = { id: string; createdAt: number; updatedAt: number; expiresAt: number; body: Sealed }
export type BlobRecord = { id: string; docId: string; body: Sealed }
export type Settings = { id: 'settings'; retentionDays: number; key?: CryptoKey; wrapped?: WrappedKey; identity?: { publicKey: Uint8Array<ArrayBuffer>; secret: Sealed } }

let connection: Promise<IDBDatabase> | null = null

export function database(): Promise<IDBDatabase> {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      db.createObjectStore('settings', { keyPath: 'id' })
      db.createObjectStore('docs', { keyPath: 'id' }).createIndex('expiresAt', 'expiresAt')
      db.createObjectStore('blobs', { keyPath: 'id' }).createIndex('docId', 'docId')
    }
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => { db.close(); connection = null }
      db.onclose = () => { connection = null }
      resolve(db)
    }
    request.onerror = () => { connection = null; reject(request.error) }
  })
  return connection
}

type Store = 'settings' | 'docs' | 'blobs'

/** Executa numa transação e só resolve quando ela foi confirmada em disco. */
export async function transact<T>(stores: Store[], mode: IDBTransactionMode, work: (tx: IDBTransaction) => IDBRequest<T> | void): Promise<T> {
  const db = await database()
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(stores, mode)
    const request = work(tx)
    tx.oncomplete = () => resolve(request ? request.result : (undefined as T))
    tx.onabort = tx.onerror = () => reject(
      tx.error?.name === 'QuotaExceededError'
        ? new Error(t('O dispositivo está sem espaço para salvar. Exporte e apague documentos antigos.'))
        : (tx.error ?? new Error(t('Falha ao salvar no dispositivo.'))))
  })
}

export function eraseDocs(tx: IDBTransaction, ids: string[]) {
  const blobs = tx.objectStore('blobs')
  for (const id of ids) {
    tx.objectStore('docs').delete(id)
    blobs.index('docId').getAllKeys(id).onsuccess = (event) => {
      for (const key of (event.target as IDBRequest<IDBValidKey[]>).result) blobs.delete(key)
    }
  }
}
