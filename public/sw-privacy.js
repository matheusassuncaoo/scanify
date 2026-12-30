/*
 * Carregado no início do service worker. Duas funções:
 * 1. Recusar qualquer requisição para fora da origem do app, inclusive as feitas por workers.
 * 2. Apagar documentos vencidos com o app fechado, quando o navegador oferece Periodic Background Sync.
 * O banco é descrito em src/storage/db.ts; mantenha nomes e versão iguais.
 */
self.addEventListener('fetch', (event) => {
  if (new URL(event.request.url).origin !== self.location.origin) event.respondWith(Response.error())
})

function purgeExpired() {
  return new Promise((resolve) => {
    const request = indexedDB.open('scanify', 1)
    // Banco ainda não criado: cancela para não deixar um banco vazio.
    request.onupgradeneeded = () => request.transaction.abort()
    request.onerror = () => resolve()
    request.onsuccess = () => {
      const db = request.result
      const tx = db.transaction(['docs', 'blobs'], 'readwrite')
      const blobs = tx.objectStore('blobs')
      tx.objectStore('docs').index('expiresAt').openCursor(IDBKeyRange.upperBound(Date.now())).onsuccess = ({ target }) => {
        const cursor = target.result
        if (!cursor) return
        blobs.index('docId').getAllKeys(cursor.value.id).onsuccess = (found) => found.target.result.forEach((key) => blobs.delete(key))
        cursor.delete()
        cursor.continue()
      }
      tx.oncomplete = tx.onabort = () => { db.close(); resolve() }
    }
  })
}

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'apagar-vencidos') event.waitUntil(purgeExpired())
})
