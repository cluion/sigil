import type { ComponentNode, ResponsiveDevice } from '@cluion/sigil-core'
import { normalizeSearchText, readAuthoredPageTexts } from '@cluion/sigil-ui'
import { readDraftDocument } from './photo-draft'

export interface DraftContentMatch {
  id: string
  device: ResponsiveDevice
  text: string
  label?: string
}

export interface DraftContentResults {
  hits: Map<string, DraftContentMatch[]>
  unavailable: number
}

function indexText(root: ComponentNode) {
  const labels = new Map<string, string>()
  function collectLabels(node: ComponentNode, parentLabel?: string) {
    const label = node.name?.trim() || node.attributes?.['aria-label']?.trim() || parentLabel
    if (node.content && label) labels.set(node.id, label)
    for (const child of node.children ?? []) collectLabels(child, label)
  }
  collectLabels(root)
  return readAuthoredPageTexts(root).map((source) => ({
    ...source,
    label: labels.get(source.id),
    searchKey: normalizeSearchText(source.text),
  }))
}

type DraftText = ReturnType<typeof indexText>

function matchingContent(entries: DraftText, phrase: string): DraftContentMatch[] {
  return entries.filter((entry) => entry.searchKey.includes(phrase))
}

export function findDraftContentMatches(root: ComponentNode, phrase: string): DraftContentMatch[] {
  return matchingContent(indexText(root), phrase)
}

export function createDraftContentSearch(
  currentKey: string,
  currentTree: () => ComponentNode,
  readSaved: (key: string) => string | null,
) {
  let live: { tree: ComponentNode; text: DraftText } | undefined
  const saved = new Map<string, { raw: string; text?: DraftText }>()

  function read(key: string): DraftText | undefined {
    if (key === currentKey) {
      const tree = currentTree()
      if (live?.tree !== tree) live = { tree, text: indexText(tree) }
      return live.text
    }
    const raw = readSaved(key)
    if (raw === null) {
      saved.delete(key)
      return
    }
    const previous = saved.get(key)
    if (previous?.raw === raw) return previous.text
    let text: DraftText | undefined
    try {
      text = indexText(readDraftDocument(raw).root)
    } catch {
      // Leave invalid drafts in the name index so the author can see their load error.
    }
    saved.set(key, { raw, text })
    return text
  }

  return {
    currentTextIds: () => read(currentKey)?.map(({ id }) => id) ?? [],
    forget(key: string | null) {
      if (key === null) saved.clear()
      else saved.delete(key)
    },
    async search(
      keys: readonly string[],
      phrase: string,
      signal: AbortSignal,
    ): Promise<DraftContentResults | undefined> {
      const hits = new Map<string, DraftContentMatch[]>()
      let unavailable = 0
      for (const [index, key] of keys.entries()) {
        if (signal.aborted) return
        if (index && index % 4 === 0) {
          await new Promise<void>((resolve) => window.setTimeout(resolve, 0))
          if (signal.aborted) return
        }
        let entries: DraftText | undefined
        try {
          entries = read(key)
        } catch {
          // Some browsers block storage reads while another document is being opened.
        }
        if (!entries) {
          unavailable++
          continue
        }
        const matches = matchingContent(entries, phrase)
        if (matches.length) hits.set(key, matches)
      }
      return { hits, unavailable }
    },
  }
}
