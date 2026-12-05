import { createId } from '@cluion/sigil-core'
import type { LayerClipboard, LayerClipboardSnapshot } from '@cluion/sigil-ui'
import { assertDocument, isRecord } from './document-validation'

const key = 'sigil:activity-layer-clipboard:v1'

export function createActivityLayerClipboard(
  getStorage: () => Storage,
  scope: string,
  maxDocumentBytes: number,
  getSourceLabel: () => string,
): LayerClipboard & { clear(): void } {
  function decode(value: unknown): LayerClipboardSnapshot | null {
    if (!isRecord(value) || value.scope !== scope) return null
    const { nodes, anchorIndex, sourceLabel } = value
    if (
      !Array.isArray(nodes) ||
      typeof anchorIndex !== 'number' ||
      !Number.isInteger(anchorIndex) ||
      anchorIndex < 0 ||
      anchorIndex >= nodes.length ||
      typeof sourceLabel !== 'string' ||
      sourceLabel.length > 1000
    )
      return null
    const group = {
      version: 1,
      root: { id: createId(), type: 'section', children: nodes },
    }
    assertDocument(group, maxDocumentBytes)
    return { nodes: group.root.children!, anchorIndex, sourceLabel }
  }

  return {
    read() {
      const storage = getStorage()
      const saved = storage.getItem(key)
      if (saved === null) return null
      try {
        const snapshot = decode(JSON.parse(saved))
        if (snapshot) return snapshot
      } catch {
        // Invalid data is discarded before it can reach the editor.
      }
      storage.removeItem(key)
      return null
    },
    write(snapshot) {
      const record = { ...snapshot, scope, sourceLabel: getSourceLabel().slice(0, 1000) }
      if (!decode(record)) throw new TypeError('Invalid layer clipboard')
      getStorage().setItem(key, JSON.stringify(record))
    },
    validatePaste(doc) {
      assertDocument(doc, maxDocumentBytes)
    },
    clear() {
      try {
        getStorage().removeItem(key)
      } catch {
        // Storage may be blocked. The next login uses a different scope.
      }
    },
  }
}
