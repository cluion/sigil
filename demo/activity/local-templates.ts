import { sameTemplateSnapshot, type TemplateDef, type TemplateStore } from '@cluion/sigil-core'
import { isRecord } from '../../examples/laravel/resources/js/document-validation'
import { decodeDraft, encodeDraft } from './photo-draft'
import { MissingPhotoError } from './local-photos'

const prefix = 'sigil-demo-activity-template-v1:'

function templateRecord(id: IDBValidKey, raw: unknown) {
  if (typeof id !== 'string' || typeof raw !== 'string') throw new Error('無法讀取本機範本。')
  const entry: unknown = JSON.parse(raw)
  if (
    !isRecord(entry) ||
    typeof entry.label !== 'string' ||
    !entry.label.trim() ||
    typeof entry.document !== 'string' ||
    (entry.category !== undefined && typeof entry.category !== 'string') ||
    (entry.usageNote !== undefined && typeof entry.usageNote !== 'string') ||
    (entry.icon !== undefined && typeof entry.icon !== 'string')
  )
    throw new Error('無法讀取本機範本。')
  return {
    id,
    label: entry.label,
    document: entry.document,
    ...(entry.category !== undefined && { category: entry.category }),
    ...(entry.usageNote !== undefined && { usageNote: entry.usageNote }),
    ...(entry.icon !== undefined && { icon: entry.icon }),
  }
}

async function readTemplate({
  document,
  ...metadata
}: ReturnType<typeof templateRecord>): Promise<TemplateDef> {
  const { root } = await decodeDraft(document)
  return { ...metadata, node: root }
}

function openLibrary(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('sigil-demo-activity-templates', 1)
    let blocked = false
    request.onblocked = () => {
      blocked = true
      reject(new Error('其他分頁正在使用舊版範本庫。'))
    }
    request.onupgradeneeded = () => {
      if (blocked) {
        request.transaction!.abort()
        return
      }
      try {
        // The schema and legacy records commit together. Later opens use only IndexedDB.
        const store = request.result.createObjectStore('templates')
        for (const key of Object.keys(localStorage)) {
          if (!key.startsWith(prefix)) continue
          const raw = localStorage.getItem(key)
          if (raw !== null) store.add(raw, key.slice(prefix.length))
        }
      } catch {
        request.transaction!.abort()
      }
    }
    request.onerror = () => reject(request.error)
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

function query<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function withTemplates<T>(
  mode: IDBTransactionMode,
  use: (store: IDBObjectStore) => Promise<T>,
): Promise<T> {
  const db = await openLibrary()
  try {
    const transaction = db.transaction('templates', mode)
    const committed = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve()
      transaction.onabort = () => reject(transaction.error ?? new Error('範本操作已中止。'))
    })
    const [result] = await Promise.all([use(transaction.objectStore('templates')), committed])
    return result
  } finally {
    db.close()
  }
}

async function encodeTemplate({
  label,
  category,
  usageNote,
  icon,
  node,
}: TemplateDef): Promise<string> {
  // The activity draft encoder replaces embedded photos with local library references.
  const document = await encodeDraft({ version: 1, root: structuredClone(node) })
  return JSON.stringify({ label, category, usageNote, icon, document })
}

export function createLocalTemplates(
  reportMissingPhotos: (labels: string[]) => void,
): TemplateStore {
  let generation = 0
  return {
    async list() {
      const request = ++generation
      const [ids, rows] = await withTemplates('readonly', (store) =>
        Promise.all([query(store.getAllKeys()), query<unknown[]>(store.getAll())]),
      )
      const results = await Promise.all(
        ids.map(async (id, index) => {
          const record = templateRecord(id, rows[index])
          try {
            return await readTemplate(record)
          } catch (error) {
            if (error instanceof MissingPhotoError) return record.label
            throw error
          }
        }),
      )
      if (request === generation)
        reportMissingPhotos(results.filter((result) => typeof result === 'string'))
      return results.filter((result) => typeof result !== 'string')
    },
    async save(template) {
      const raw = await encodeTemplate(template)
      await withTemplates('readwrite', async (store) => {
        await query(store.put(raw, template.id))
      })
    },
    async updateIfCurrent(expected, next, canWrite) {
      if (expected.id !== next.id || canWrite?.() === false) return false
      const original: unknown = await withTemplates('readonly', (store) =>
        query(store.get(expected.id)),
      )
      if (
        original === undefined ||
        !sameTemplateSnapshot(await readTemplate(templateRecord(expected.id, original)), expected)
      )
        return false
      const raw = await encodeTemplate(next)
      return withTemplates('readwrite', async (store) => {
        // Only database requests may be awaited while the conditional write transaction is active.
        const current: unknown = await query(store.get(expected.id))
        if (canWrite?.() === false || current !== original) return false
        await query(store.put(raw, expected.id))
        return true
      })
    },
    async remove(id) {
      await withTemplates('readwrite', (store) => query(store.delete(id)))
    },
  }
}
