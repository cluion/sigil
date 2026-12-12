import type { SigilDoc } from '@cluion/sigil-core'
import { assertDocument, isRecord } from './document-validation'

export interface ActivityDraft {
  baseRevision: number
  capturedAt: number
  doc: SigilDoc
}

export function createActivityDraftStore(options: {
  getStorage(): Storage
  session: string
  pageKey: string
  maxDocumentBytes: number
}) {
  const prefix = 'sigil:activity-draft:v1:' + options.session + ':'
  const key = prefix + options.pageKey
  const enabled = !!options.session
  function sessionKeys(storage: Storage) {
    const keys: string[] = []
    for (let i = 0; i < storage.length; i++) {
      const candidate = storage.key(i)
      if (candidate?.startsWith(prefix)) keys.push(candidate)
    }
    return keys
  }

  return {
    read(): ActivityDraft | undefined {
      if (!enabled) return
      try {
        const raw = options.getStorage().getItem(key)
        if (!raw || raw.length > options.maxDocumentBytes + 128) return
        const record: unknown = JSON.parse(raw)
        if (!isRecord(record)) return
        const { baseRevision, capturedAt, doc } = record
        if (
          typeof baseRevision !== 'number' ||
          !Number.isSafeInteger(baseRevision) ||
          baseRevision < 1 ||
          typeof capturedAt !== 'number' ||
          !Number.isSafeInteger(capturedAt) ||
          capturedAt < 1 ||
          capturedAt > 8.64e15
        )
          return
        assertDocument(doc, options.maxDocumentBytes)
        return { baseRevision, capturedAt, doc }
      } catch {
        // An unavailable or invalid journal cannot enter the editor.
        return undefined
      }
    },
    write(baseRevision: number, doc: SigilDoc): boolean {
      if (!enabled || !Number.isSafeInteger(baseRevision) || baseRevision < 1) return false
      try {
        // Use the same admission limits as page load and backup import.
        const snapshot = JSON.stringify({ baseRevision, capturedAt: Date.now(), doc })
        if (snapshot.length > options.maxDocumentBytes + 128) return false
        const value = JSON.parse(snapshot) as ActivityDraft
        assertDocument(value.doc, options.maxDocumentBytes)
        options.getStorage().setItem(key, snapshot)
        return true
      } catch {
        return false
      }
    },
    clear(): boolean {
      if (!enabled) return false
      try {
        options.getStorage().removeItem(key)
        return true
      } catch {
        return false
      }
    },
    hasSessionDrafts(): boolean {
      if (!enabled) return false
      try {
        return sessionKeys(options.getStorage()).length > 0
      } catch {
        return false
      }
    },
    clearSession(): void {
      if (!enabled) return
      try {
        const storage = options.getStorage()
        for (const existing of sessionKeys(storage)) storage.removeItem(existing)
      } catch {
        // A new login uses a different session key even when cleanup is blocked.
      }
    },
  }
}
