import type { ComponentNode, I18n, ReactiveI18n, RichTextResolver } from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import type { MenuActionItem } from './context-menu.js'
import { uiText } from './i18n.js'
import { describeSelectionDestination } from './selection-navigation-label.js'

export interface CanvasOverlapMenu {
  label: string
  items: MenuActionItem[]
  previewItem?: (id: string | null) => void
}

export const canvasOverlapPreviewCss = `
[data-sigil-overlap-cover]{opacity:.15!important}
[data-sigil-id][data-sigil-overlap-target]{outline:2px dashed #0f766e!important;outline-offset:-2px!important}
`

export function canvasOverlapLayers(
  document: Document,
  point: { x: number; y: number },
  firstId: string,
) {
  const hits = new Set<Element>()
  for (const element of document.elementsFromPoint?.(point.x, point.y) ?? []) {
    const layer = element.closest('[data-sigil-id]')
    if (layer) hits.add(layer)
  }
  // Ancestor boxes are normal hits inside any component. Show the separate overlapping branches.
  const ancestors = new Set<Element>()
  for (const layer of hits) {
    for (
      let parent = layer.parentElement;
      parent && !ancestors.has(parent);
      parent = parent.parentElement
    ) {
      ancestors.add(parent)
    }
  }
  const layers = new Map<string, Element>()
  for (const layer of hits) {
    const id = layer.getAttribute('data-sigil-id')
    if (id && !ancestors.has(layer)) layers.set(id, layer)
  }
  if (layers.size >= 2 && layers.has(firstId)) return layers
}

export function canvasOverlapMenu(options: {
  document: Document
  root: ComponentNode
  layers: ReadonlyMap<string, Element>
  firstId: string
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  select(node: ComponentNode): void
}) {
  const { document, layers, firstId, root, i18n, richText, select } = options
  const names = new Map<string, number>()
  const candidates = Array.from(layers.keys()).flatMap((id) => {
    const destination = describeSelectionDestination(root, id, (node, isRoot) =>
      componentDisplayName(node, { root: isRoot, i18n, richText }),
    )
    const target = destination.steps.at(-1)
    if (!target) return []
    names.set(target.label, (names.get(target.label) ?? 0) + 1)
    return [{ target, path: destination.title }]
  })
  if (candidates.length < 2) return
  let previewed: Element | undefined
  const covers = new Set<Element>()

  function previewItem(id: string | null): void {
    previewed?.removeAttribute('data-sigil-overlap-target')
    previewed = undefined
    for (const cover of covers) cover.removeAttribute('data-sigil-overlap-cover')
    covers.clear()

    const target = id ? layers.get(id) : undefined
    if (!target?.isConnected) return
    for (const layer of layers.values()) {
      if (layer === target) break
      if (!layer.isConnected) continue
      // An opaque background can belong to the covering branch's container.
      let cover: Element = layer
      while (cover.parentElement && !cover.parentElement.contains(target)) {
        cover = cover.parentElement
      }
      if (!cover.contains(target)) covers.add(cover)
    }
    for (const cover of covers) cover.setAttribute('data-sigil-overlap-cover', '')
    previewed = target
    previewed.setAttribute('data-sigil-overlap-target', '')
  }
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? document.documentElement.lang
  return {
    label: uiText(
      i18n,
      'canvas.select_overlapping_layer',
      /^en(?:-|$)/i.test(locale) ? 'Select overlapping layer' : '選取重疊元件',
    ),
    items: candidates.map(({ target, path }) => ({
      id: target.node.id,
      label: names.get(target.label) === 1 ? target.label : path,
      current: target.node.id === firstId,
      run: () => select(target.node),
    })),
    previewItem,
  }
}
