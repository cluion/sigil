import {
  findNode,
  isHiddenOnDevice,
  updateNode,
  type ComponentNode,
  type ResponsiveDevice,
  type Style,
} from '@cluion/sigil-core'
import type { CanvasLayoutEditorOptions } from './canvas-layout-preview.js'
import { keepsInlinePriority } from './canvas-padding-draft.js'
import { inheritedStylePreview } from './canvas-style-preview.js'
import { visibleGridItemBoxes } from './grid-item-geometry.js'

const axes = ['grid-column', 'grid-row'] as const
export type GridSlot = Record<(typeof axes)[number], { start: number; span: number }>

export function sameGridSlot(first: GridSlot, second: GridSlot) {
  return axes.every(
    (axis) => first[axis].start === second[axis].start && first[axis].span === second[axis].span,
  )
}

export function findGridSwapCandidate(options: {
  grid: HTMLElement
  selected: HTMLElement
  parent: ComponentNode
  device: ResponsiveDevice
  current: GridSlot
  destination: GridSlot
  read(item: Element): GridSlot | undefined
}) {
  const { grid, selected, parent, device, current, destination, read } = options
  const view = grid.ownerDocument.defaultView
  const source = parent.children?.find((child) => child.id === selected.dataset.sigilId)
  if (!view || !source || selected.parentElement !== grid) return
  let sibling: GridPlacementChange | undefined
  for (const { element, id } of visibleGridItemBoxes(grid, view)) {
    if (element === selected) continue
    const slot = read(element)
    if (
      !slot ||
      !axes.every(
        (axis) =>
          slot[axis].start < destination[axis].start + destination[axis].span &&
          destination[axis].start < slot[axis].start + slot[axis].span,
      )
    )
      continue
    if (
      sibling ||
      !sameGridSlot(slot, destination) ||
      element.parentElement !== grid ||
      !('style' in element)
    )
      return
    const node = parent.children?.find((child) => child.id === id)
    if (
      !node ||
      node.locked ||
      node.shortcode ||
      node.type === 'shortcode' ||
      isHiddenOnDevice(node, device)
    )
      return
    sibling = move(node, element as HTMLElement, current)
  }
  if (sibling)
    return { id: sibling.node.id, selected: move(source, selected, destination), sibling }

  function move(node: ComponentNode, element: HTMLElement, next: GridSlot): GridPlacementChange {
    const values = Object.fromEntries(
      axes
        .filter((axis) => current[axis].start !== destination[axis].start)
        .map((axis) => [axis, `${next[axis].start} / span ${next[axis].span}`]),
    )
    return {
      element,
      node,
      values,
      matches() {
        const slot = read(element)
        return !!slot && sameGridSlot(slot, next)
      },
    }
  }
}

interface GridPlacementChange {
  element: HTMLElement
  node: ComponentNode
  values: Style
  matches(): boolean
}

export function createGridPlacementSwap(
  { engine, device, canContinue }: CanvasLayoutEditorOptions,
  grid: HTMLElement,
  changes: readonly [GridPlacementChange, GridPlacementChange],
  allowed: () => boolean,
) {
  if (!engine.updateStyles || !allowed()) return
  const tree = engine.getTree()
  const updates = new Map<string, Style>()
  const targets: Array<
    Omit<GridPlacementChange, 'values'> & {
      projection: NonNullable<ReturnType<typeof inheritedStylePreview>>
    }
  > = []
  for (const { node, element, values, matches } of changes) {
    const layer = device === 'desktop' ? node.style : node.responsiveStyles?.[device]
    const style = { ...values }
    for (const key of Object.keys(layer ?? {})) {
      const name = key.toLowerCase()
      if (key !== name && values[name]) style[key] = ''
    }
    const next = updateNode(node, node.id, {
      ...(device === 'desktop' ? { style } : { responsiveStyles: { [device]: style } }),
      appendStyleDeclarations: true,
    })
    if (!keepsInlinePriority(element, next, device)) return
    const projection = inheritedStylePreview(element, node, next, device)
    if (!projection) return
    updates.set(node.id, style)
    targets.push({ node, element, matches, projection })
  }
  let showing = false
  function valid() {
    return (
      engine.getTree() === tree &&
      grid.isConnected &&
      canContinue() &&
      targets.every(
        ({ element, projection }) =>
          element.parentElement === grid &&
          (showing ? projection.intact() : projection.atBaseline()),
      )
    )
  }
  function restore() {
    if (!showing) return
    showing = false
    const live = engine.getTree()
    for (const { node, projection } of targets) {
      projection.restore(live === tree ? node : findNode(live, node.id))
    }
  }
  return {
    get showing() {
      return showing
    },
    valid,
    restore,
    show() {
      if (!valid() || !allowed()) return false
      for (const { projection } of targets) projection.show()
      showing = true
      if (targets.every(({ matches }) => matches())) return true
      restore()
      return false
    },
    apply() {
      if (!showing || !valid() || !allowed() || !targets.every(({ matches }) => matches()))
        return false
      restore()
      return engine.updateStyles!(updates, device) === changes.length
    },
  }
}
