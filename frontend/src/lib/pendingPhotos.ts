export type PendingPhoto = { id: number; name: string; file: File }

type PhotoMeta = { id: number; scope: string; name: string; type: string; size: number; savedAt: number }

export const pendingPhotoLimits = { count: 120, bytes: 120 * 1024 * 1024, maxAgeMs: 7 * 24 * 60 * 60 * 1000 }

const dbName = 'pendingPhotos'
const metaStore = 'meta'
const dataStore = 'data'

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function finished(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null)
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(dbName, 1)
      req.onupgradeneeded = () => {
        req.result.createObjectStore(metaStore, { keyPath: 'id', autoIncrement: true })
        req.result.createObjectStore(dataStore)
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
      req.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

async function withStores<T>(mode: IDBTransactionMode, fallback: T, work: (meta: IDBObjectStore, data: IDBObjectStore) => Promise<T>): Promise<T> {
  const db = await openDb()
  if (!db) {
    return fallback
  }
  try {
    const tx = db.transaction([metaStore, dataStore], mode)
    const done = finished(tx)
    const result = await work(tx.objectStore(metaStore), tx.objectStore(dataStore))
    await done
    return result
  } catch {
    return fallback
  } finally {
    db.close()
  }
}

function isExpired(meta: PhotoMeta, now: number): boolean {
  return now - meta.savedAt > pendingPhotoLimits.maxAgeMs || meta.savedAt > now + pendingPhotoLimits.maxAgeMs
}

async function liveMetas(meta: IDBObjectStore, data: IDBObjectStore, now: number): Promise<PhotoMeta[]> {
  const all = (await request(meta.getAll())) as PhotoMeta[]
  const expired = all.filter((m) => isExpired(m, now))
  await Promise.all(expired.flatMap((m) => [request(meta.delete(m.id)), request(data.delete(m.id))]))
  return all.filter((m) => !isExpired(m, now))
}

export async function savePendingPhoto(scope: string, name: string, file: File, now = Date.now()): Promise<number | null> {
  let bytes: ArrayBuffer
  try {
    bytes = await file.arrayBuffer()
  } catch {
    return null
  }
  return withStores('readwrite', null, async (meta, data) => {
    const live = await liveMetas(meta, data, now)
    const usedBytes = live.reduce((sum, m) => sum + m.size, 0)
    if (live.length + 1 > pendingPhotoLimits.count || usedBytes + bytes.byteLength > pendingPhotoLimits.bytes) {
      return null
    }
    const id = Number(await request(meta.add({ scope, name, type: file.type, size: bytes.byteLength, savedAt: now })))
    await request(data.put(bytes, id))
    return id
  })
}

export async function loadPendingPhotos(scope: string, now = Date.now()): Promise<PendingPhoto[]> {
  return withStores('readwrite', [], async (meta, data) => {
    const mine = (await liveMetas(meta, data, now)).filter((m) => m.scope === scope).sort((a, b) => a.id - b.id)
    const photos = await Promise.all(
      mine.map(async (m) => {
        const bytes = (await request(data.get(m.id))) as ArrayBuffer | undefined
        return bytes ? { id: m.id, name: m.name, file: new File([bytes], m.name, { type: m.type }) } : null
      }),
    )
    return photos.filter((photo) => photo !== null)
  })
}

export async function deletePendingPhoto(id: number): Promise<void> {
  await withStores('readwrite', undefined, async (meta, data) => {
    await Promise.all([request(meta.delete(id)), request(data.delete(id))])
  })
}

export async function movePendingPhotos(from: string, to: string): Promise<number> {
  return withStores('readwrite', 0, async (meta) => {
    const mine = ((await request(meta.getAll())) as PhotoMeta[]).filter(({ scope }) => scope === from)
    await Promise.all(mine.map((photo) => request(meta.put({ ...photo, scope: to }))))
    return mine.length
  })
}

export async function clearPendingPhotos(scope: string): Promise<void> {
  await withStores('readwrite', undefined, async (meta, data) => {
    const all = (await request(meta.getAll())) as PhotoMeta[]
    await Promise.all(all.filter((m) => m.scope === scope).flatMap((m) => [request(meta.delete(m.id)), request(data.delete(m.id))]))
  })
}
