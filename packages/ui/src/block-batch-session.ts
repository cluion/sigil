import type { BlockBatchDraft } from './block-batch-dialog.js'
import {
  isOrderedListStart,
  pastedTableAlignments,
  type PastedTextBlock,
} from './block-text-import.js'
import { isViewportWidth } from './viewport-width.js'

interface TemplateCopyEdit {
  path: number[]
  kind: string
  original: string | null
  value: string
}

export type BatchSessionItem =
  | { kind: 'text'; label: string; category: string; block: PastedTextBlock; markdown: boolean }
  | { kind: 'block'; id: string; label: string; copy?: TemplateCopyEdit[] }

export type BatchSessionDraft = Omit<BlockBatchDraft, 'picked' | 'pasted'> & {
  items: BatchSessionItem[]
}

export interface BatchDraftEntry<T = BatchSessionDraft> {
  id: string
  updatedAt: number
  name?: string
  target?: string
  draft: T
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isTextBlock(value: unknown): value is PastedTextBlock {
  if (!isRecord(value)) return false
  if ('table' in value) {
    const { table, headers, rows, alignments, spreadsheetFormat, generatedHeaders } = value
    return (
      !('text' in value) &&
      !('listTag' in value) &&
      typeof table === 'string' &&
      !!table.trim() &&
      (spreadsheetFormat === undefined ||
        spreadsheetFormat === 'tsv' ||
        spreadsheetFormat === 'csv') &&
      (generatedHeaders === undefined ||
        (generatedHeaders === true && spreadsheetFormat !== undefined)) &&
      Array.isArray(headers) &&
      headers.length > 0 &&
      headers.every((name) => typeof name === 'string' && !!name.trim()) &&
      Array.isArray(rows) &&
      rows.length > 0 &&
      rows.every(
        (row) =>
          Array.isArray(row) &&
          row.length === headers.length &&
          row.every((cell) => typeof cell === 'string'),
      ) &&
      Array.isArray(alignments) &&
      alignments.length === headers.length &&
      alignments.every((align) => pastedTableAlignments.some((allowed) => allowed === align))
    )
  }
  if (value.listTag === 'ul' || value.listTag === 'ol')
    return (
      Array.isArray(value.items) &&
      value.items.length > 0 &&
      value.items.every((item) => typeof item === 'string') &&
      !('text' in value) &&
      (value.start === undefined ||
        (value.listTag === 'ol' &&
          typeof value.start === 'number' &&
          isOrderedListStart(value.start)))
    )
  return (
    !('listTag' in value) &&
    typeof value.text === 'string' &&
    (value.headingLevel === undefined || [1, 2, 3, 4, 5, 6].some((n) => n === value.headingLevel))
  )
}

function isItem(value: unknown): value is BatchSessionItem {
  if (!isRecord(value) || typeof value.label !== 'string') return false
  if (value.kind === 'text')
    return (
      typeof value.markdown === 'boolean' &&
      typeof value.category === 'string' &&
      isTextBlock(value.block) &&
      (!('table' in value.block) ||
        value.markdown === (value.block.spreadsheetFormat === undefined))
    )
  return (
    value.kind === 'block' &&
    typeof value.id === 'string' &&
    (value.copy === undefined ||
      (Array.isArray(value.copy) &&
        value.copy.every(
          (edit) =>
            isRecord(edit) &&
            Array.isArray(edit.path) &&
            edit.path.every((index) => Number.isSafeInteger(index) && index >= 0) &&
            typeof edit.kind === 'string' &&
            (edit.original === null || typeof edit.original === 'string') &&
            typeof edit.value === 'string',
        )))
  )
}

function isPlacement(value: unknown): boolean {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id) return false
  if (value.anchorParent !== undefined && typeof value.anchorParent !== 'string') return false
  const { position, reviewed } = value
  if (
    position !== 'before' &&
    position !== 'after' &&
    position !== 'first' &&
    position !== 'last' &&
    position !== 'section-end' &&
    position !== 'before-submit'
  )
    return false
  if (
    value.rootOnly !== undefined &&
    (value.rootOnly !== true ||
      value.anchorParent !== undefined ||
      (position !== 'first' && position !== 'last'))
  )
    return false
  return (
    reviewed === undefined ||
    (isRecord(reviewed) &&
      reviewed.position === position &&
      typeof reviewed.key === 'string' &&
      typeof reviewed.parent === 'string' &&
      (reviewed.previous === undefined || typeof reviewed.previous === 'string') &&
      (reviewed.next === undefined || typeof reviewed.next === 'string'))
  )
}

function isDraft(value: unknown): value is BatchSessionDraft {
  return (
    isRecord(value) &&
    value.version === 1 &&
    typeof value.query === 'string' &&
    (value.catalogPicker === undefined ||
      (isRecord(value.catalogPicker) &&
        (value.catalogPicker.source === 'all' ||
          value.catalogPicker.source === 'pinned' ||
          value.catalogPicker.source === 'recent') &&
        (value.catalogPicker.category === undefined ||
          typeof value.catalogPicker.category === 'string'))) &&
    (value.device === 'desktop' || value.device === 'tablet' || value.device === 'mobile') &&
    (value.viewportWidth === undefined ||
      (typeof value.viewportWidth === 'number' && isViewportWidth(value.viewportWidth))) &&
    (value.comparisonDevice === undefined ||
      value.comparisonDevice === 'desktop' ||
      value.comparisonDevice === 'tablet' ||
      value.comparisonDevice === 'mobile') &&
    (value.comparisonWidth === undefined ||
      (value.comparisonDevice !== undefined &&
        typeof value.comparisonWidth === 'number' &&
        isViewportWidth(value.comparisonWidth))) &&
    (value.linkedScrolling === undefined || typeof value.linkedScrolling === 'boolean') &&
    (value.placement === undefined || isPlacement(value.placement)) &&
    (value.pageMode === 'sample' || value.pageMode === 'before' || value.pageMode === 'after') &&
    typeof value.selectInserted === 'boolean' &&
    Array.isArray(value.items) &&
    value.items.length > 0 &&
    value.items.every(isItem)
  )
}

export function createBlockBatchSession(win: Window, scope: string) {
  const key = (rootId: string) => 'sigil:block-batch-session:' + JSON.stringify([scope, rootId])
  const entryKey = (rootId: string, id: string) =>
    id === 'legacy' ? key(rootId) : key(rootId) + ':' + id
  function readEntry(raw: string | null, id: string): BatchDraftEntry | undefined {
    if (raw === null) return
    try {
      const snapshot: unknown = JSON.parse(raw)
      if (!isDraft(snapshot)) return
      return {
        id,
        draft: snapshot,
        name:
          'name' in snapshot && typeof snapshot.name === 'string'
            ? snapshot.name.trim() || undefined
            : undefined,
        updatedAt:
          'updatedAt' in snapshot &&
          typeof snapshot.updatedAt === 'number' &&
          Number.isFinite(snapshot.updatedAt)
            ? snapshot.updatedAt
            : 0,
        target:
          'target' in snapshot && typeof snapshot.target === 'string' ? snapshot.target : undefined,
      }
    } catch {
      // A damaged checkpoint does not prevent continuing other batches.
    }
  }
  function write(rootId: string, id: string, entry?: BatchDraftEntry): void {
    try {
      if (entry)
        win.sessionStorage.setItem(
          entryKey(rootId, id),
          JSON.stringify({
            ...entry.draft,
            version: 1,
            updatedAt: entry.updatedAt,
            name: entry.name,
            target: entry.target,
          }),
        )
      else win.sessionStorage.removeItem(entryKey(rootId, id))
    } catch {
      // Continue to hold the draft in the panel when browser storage is unavailable.
    }
  }
  return {
    read(rootId: string): BatchDraftEntry[] {
      const entries: BatchDraftEntry[] = []
      try {
        const storage = win.sessionStorage
        const base = key(rootId)
        const prefix = base + ':'
        const legacy = readEntry(storage.getItem(base), 'legacy')
        if (legacy) entries.push(legacy)
        for (let index = 0; index < storage.length; index++) {
          const candidate = storage.key(index)
          if (!candidate?.startsWith(prefix)) continue
          const id = candidate.slice(prefix.length)
          if (!id || id === 'legacy') continue
          const entry = readEntry(storage.getItem(candidate), id)
          if (entry) entries.push(entry)
        }
      } catch {
        // A missing or inaccessible checkpoint does not prevent creating a batch.
      }
      return entries.sort((first, second) => second.updatedAt - first.updatedAt)
    },
    write,
    rename(rootId: string, id: string, name?: string): void {
      try {
        const entry = readEntry(win.sessionStorage.getItem(entryKey(rootId, id)), id)
        if (entry) write(rootId, id, { ...entry, name })
      } catch {
        // The name can still be used in the current panel.
      }
    },
  }
}
