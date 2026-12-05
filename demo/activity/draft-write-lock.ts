const database = 'sigil-demo-draft-locks'
const store = 'writes'

export class DraftLockError extends Error {
  constructor() {
    super('無法安全地儲存本機草稿。請允許瀏覽器儲存網站資料後再試。')
  }
}

function openLocks(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(database, 1)
    let blocked = false
    request.onupgradeneeded = () => request.result.createObjectStore(store)
    request.onblocked = () => {
      blocked = true
      reject(new DraftLockError())
    }
    request.onerror = () => reject(new DraftLockError())
    request.onsuccess = () => {
      const db = request.result
      if (blocked) db.close()
      else {
        db.onversionchange = () => db.close()
        resolve(db)
      }
    }
  })
}

export async function withDraftWriteLock<T>(key: string, write: () => T): Promise<T> {
  if (navigator.locks) return navigator.locks.request(key, write)
  let db: IDBDatabase
  try {
    db = await openLocks()
  } catch {
    throw new DraftLockError()
  }
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(store, 'readwrite')
      transaction.onabort = () => reject(new DraftLockError())
      // The request runs only after earlier writers have released the store.
      transaction.objectStore(store).get(key).onsuccess = () => {
        try {
          resolve(write())
        } catch (error) {
          reject(error)
        }
      }
    })
  } finally {
    db.close()
  }
}
