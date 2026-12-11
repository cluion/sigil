import type { ProjectStore } from './adapters.js'
import type { Engine, HistoryEngine } from './engine/types.js'
import type { EditorHooks } from './hooks.js'
import { runBeforeSave, runAfterSave, runOnSaveError } from './hooks.js'
import { sameValue } from './engine/history.js'
import type { SigilDoc } from './model/types.js'

export interface ProjectPersistence {
  /** Capture this revision now and wait for its serialized write; rejects on failure. */
  save(): Promise<SigilDoc>
  isDirty(): boolean
  isSaving(): boolean
  /** Prevent queued/new writes; an adapter request already sent cannot be cancelled. */
  destroy(): void
}

/** Shared persistence lifecycle for the product shell and SDK. */
export function createProjectPersistence(options: {
  engine: Engine
  store: ProjectStore
  hooks?: EditorHooks
  /** The initial document is a local working copy awaiting its first acknowledged write. */
  initiallyDirty?: boolean
  /** Saved reference supplied by a host that opens a recovered working copy. */
  initialSavedDocument?: SigilDoc
  /** Observer only; exceptions must not change write outcomes or queue accounting. */
  onStateChange?: () => void
}): ProjectPersistence & {
  getSavedHistoryId(): number | undefined
  getSavedDocument(): SigilDoc | undefined
  getSavedDocumentVersion(): number | undefined
} {
  const { engine, store, hooks } = options
  const history = engine as Partial<HistoryEngine>
  let savedTree = options.initiallyDirty ? undefined : engine.getTree()
  const initial = engine.toJSON()
  let savedMetadata = { ...initial.meta }
  let savedStylesheets = structuredClone(initial.stylesheets)
  let savedDocument = options.initialSavedDocument ?? (options.initiallyDirty ? undefined : initial)
  if (savedDocument) savedDocument = structuredClone(savedDocument)
  let savedVersion = savedDocument ? 0 : undefined
  let savedHistoryId: number | undefined
  let pending = 0
  let destroyed = false
  let tail: Promise<void> = Promise.resolve()

  function notify(): void {
    if (destroyed) return
    try {
      options.onStateChange?.()
    } catch {
      // State observers cannot turn an acknowledged write into a rejected save.
    }
  }

  const unsubscribe = engine.subscribe((event) => {
    if (
      event.type === 'patch' ||
      event.type === 'tree' ||
      event.type === 'metadata' ||
      event.type === 'stylesheets'
    )
      notify()
  })

  return {
    async save() {
      if (destroyed) throw new Error('Cannot save a destroyed editor')
      const submittedTree = engine.getTree()
      const submittedHistoryId =
        typeof history.checkpointHistory === 'function' ? history.checkpointHistory() : undefined
      // Hooks and adapters receive detached data, never mutable engine/history references.
      const snapshot = structuredClone(engine.toJSON())
      const submittedMetadata = { ...snapshot.meta }
      pending += 1
      notify()
      const result = tail.then(async () => {
        try {
          if (destroyed) throw new Error('Cannot save a destroyed editor')
          const doc = structuredClone(await runBeforeSave(hooks, snapshot, engine))
          if (destroyed) throw new Error('Cannot save a destroyed editor')
          await store.save(structuredClone(doc))
          if (!destroyed) {
            // Checkpoint the submitted revision, not whatever is currently being edited.
            savedTree = submittedTree
            savedMetadata = submittedMetadata
            savedStylesheets = snapshot.stylesheets
            savedHistoryId = submittedHistoryId
            savedDocument = structuredClone(doc)
            savedVersion = (savedVersion ?? 0) + 1
            try {
              await runAfterSave(hooks, structuredClone(doc), engine)
            } catch {
              // A notification failure cannot undo an acknowledged adapter write.
            }
          }
          return doc
        } catch (error) {
          if (!destroyed) await runOnSaveError(hooks, error, snapshot, engine)
          throw error
        } finally {
          pending -= 1
          notify()
        }
      })
      // A failed write must not poison subsequent explicit retries.
      tail = result.then(
        () => {},
        () => {},
      )
      return result
    },
    isDirty() {
      if (engine.getTree() !== savedTree) return true
      const { meta: current, stylesheets } = engine.toJSON()
      return (
        current?.seoTitle !== savedMetadata?.seoTitle ||
        current?.description !== savedMetadata?.description ||
        current?.canonicalUrl !== savedMetadata?.canonicalUrl ||
        current?.shareImageUrl !== savedMetadata?.shareImageUrl ||
        current?.shareImageAlt !== savedMetadata?.shareImageAlt ||
        current?.icon !== savedMetadata?.icon ||
        current?.language !== savedMetadata?.language ||
        current?.direction !== savedMetadata?.direction ||
        !sameValue(stylesheets ?? [], savedStylesheets ?? [])
      )
    },
    getSavedHistoryId: () => savedHistoryId,
    getSavedDocument: () => savedDocument && structuredClone(savedDocument),
    getSavedDocumentVersion: () => savedVersion,
    isSaving: () => pending > 0,
    destroy() {
      destroyed = true
      unsubscribe()
    },
  }
}
