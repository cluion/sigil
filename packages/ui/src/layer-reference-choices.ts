import type { CommandPaletteItem } from './command-palette.js'

export const layerResultLabels = {
  results: ['圖層', 'Layers'],
  count: ['{count} 個圖層', '{count} layers'],
  one: ['1 個圖層', '1 layer'],
  empty: ['沒有符合的圖層', 'No matching layers'],
  more: ['顯示更多圖層', 'Show more layers'],
  range: ['第 {start}–{end} 個，共 {count} 個圖層', '{start}–{end} of {count} layers'],
} as const

export function createLayerReferenceChoices(
  frame: HTMLIFrameElement,
  items: () => readonly CommandPaletteItem[],
  source: string,
) {
  let cache:
    | {
        items: readonly CommandPaletteItem[]
        canvas: Document | null
        candidates: CommandPaletteItem[]
      }
    | undefined
  return () => {
    const canvas = frame.contentDocument
    const catalog = items()
    if (cache?.items === catalog && cache.canvas === canvas) return cache.candidates
    const ids = new Set(
      Array.from(
        canvas?.querySelectorAll<HTMLElement>('[data-sigil-id]') ?? [],
        (element) => element.dataset.sigilId,
      ),
    )
    const candidates = catalog.filter(
      ({ id, disabled }) => !disabled && id !== source && ids.has(id),
    )
    cache = { items: catalog, canvas, candidates }
    return candidates
  }
}
