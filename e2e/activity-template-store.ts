import type { Page } from '@playwright/test'

interface StoredTemplate {
  label: string
  category?: string
  icon?: string
  document: string
}

export function storedActivityTemplates(page: Page): Promise<Record<string, StoredTemplate>> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('sigil-demo-activity-templates')
      open.onsuccess = () => resolve(open.result)
      open.onerror = () => reject(open.error)
    })
    try {
      return await new Promise<Record<string, StoredTemplate>>((resolve, reject) => {
        const transaction = db.transaction('templates')
        const store = transaction.objectStore('templates')
        const keys = store.getAllKeys()
        const values = store.getAll()
        transaction.oncomplete = () =>
          resolve(
            Object.fromEntries(
              keys.result.map((id, index) => [String(id), JSON.parse(values.result[index])]),
            ),
          )
        transaction.onabort = () => reject(transaction.error)
      })
    } finally {
      db.close()
    }
  })
}
