import { createId } from '@cluion/sigil-core'
import type { LayerClipboard, LayerClipboardSnapshot } from '@cluion/sigil-ui'
import { isRecord } from '../../examples/laravel/resources/js/document-validation'
import { assertDraftStructure, decodeDraft, encodeDraft } from './photo-draft'

const clipboardKey = 'sigil:demo-activity:layer-clipboard:v1'
const limit = 6
const writeFailed = '無法將暫存圖層帶到其他草稿。本頁仍可貼上剛複製的圖層。'
const readFailed = '部分暫存圖層無法讀取。可回來源草稿重新複製。'

interface StoredCopy {
  document: string
  anchorIndex: number
  sourceLabel: string
}

interface Copy {
  snapshot: LayerClipboardSnapshot
  packed: Promise<StoredCopy | null>
}

async function restoreCopy(stored: unknown): Promise<Copy> {
  if (
    !isRecord(stored) ||
    typeof stored.document !== 'string' ||
    typeof stored.anchorIndex !== 'number' ||
    !Number.isInteger(stored.anchorIndex) ||
    typeof stored.sourceLabel !== 'string' ||
    stored.sourceLabel.length > 1000
  )
    throw new Error('Invalid draft layer clipboard')
  const { document, anchorIndex, sourceLabel } = stored
  const { root } = await decodeDraft(document)
  if (root.type !== 'section' || !root.children?.[anchorIndex])
    throw new Error('Invalid draft layer clipboard anchor')
  return {
    snapshot: { nodes: root.children, anchorIndex, sourceLabel },
    packed: Promise.resolve({ document, anchorIndex, sourceLabel }),
  }
}

function persist(storage: Storage, copies: StoredCopy[]): number {
  for (let count = copies.length; count > 0; count--) {
    try {
      storage.setItem(clipboardKey, JSON.stringify(copies.slice(0, count)))
      return count
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== 'QuotaExceededError') throw error
    }
  }
  return 0
}

export function createDraftLayerClipboard(
  getStorage: () => Storage,
  sourceName: () => string,
  warn: (message: string) => void,
) {
  let copies: Copy[] = []
  let pending: Promise<void> | undefined
  const listeners = new Set<() => void>()

  const clipboard: LayerClipboard = {
    read: () => copies[0]?.snapshot ?? null,
    readRecent: () => copies.slice(1).map(({ snapshot }) => snapshot),
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    write(snapshot) {
      const sourceLabel = sourceName().slice(0, 1000)
      const detached = { ...structuredClone(snapshot), sourceLabel }
      const { nodes, anchorIndex } = detached
      const packed = encodeDraft({
        version: 1,
        root: { id: createId(), type: 'section', children: structuredClone([...nodes]) },
      }).then(
        (document) => ({ document, anchorIndex, sourceLabel }),
        () => null,
      )
      const next = [{ snapshot: detached, packed }, ...copies].slice(0, limit)
      copies = next
      const write = Promise.all(next.map((copy) => copy.packed))
        .then((results) => {
          if (copies !== next) return
          const usable = results.filter((item) => item !== null)
          const count = persist(getStorage(), usable)
          warn(
            !count || !results[0]
              ? writeFailed
              : count !== next.length
                ? '部分較早的暫存圖層只能在本頁使用。'
                : '',
          )
        })
        .catch(() => {
          if (copies === next) warn(writeFailed)
        })
      pending = write
      void write.then(() => {
        if (pending === write) pending = undefined
      })
    },
    validatePaste: assertDraftStructure,
  }

  return {
    clipboard,
    async restore() {
      const before = copies
      let next: Copy[]
      let warning = ''
      try {
        const raw = getStorage().getItem(clipboardKey)
        const stored: unknown = raw === null ? [] : JSON.parse(raw)
        if (!Array.isArray(stored) || stored.length > limit)
          throw new Error('Invalid clipboard list')
        const results = await Promise.allSettled(stored.map(restoreCopy))
        next = results.flatMap((item) => (item.status === 'fulfilled' ? [item.value] : []))
        if (next.length !== stored.length) warning = readFailed
      } catch {
        if (copies === before) warn(readFailed)
        return
      }
      if (copies !== before) return
      copies = next
      warn(warning)
      for (const listener of listeners) listener()
    },
    finishPending() {
      if (pending) {
        return (async () => {
          while (pending) await pending
        })()
      }
    },
  }
}
