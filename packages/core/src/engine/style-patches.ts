import type { ComponentNode, ResponsiveDevice, Style } from '../model/types.js'
import { DEVICES } from '../model/device-visibility.js'
import type { EngineEvent, StyleLayerRestore } from './types.js'

export type StylePatch = NonNullable<
  Extract<EngineEvent, { type: 'tree' }>['styleChanges']
>['patches'][number]

export function deviceLayer(node: ComponentNode, device: ResponsiveDevice): Style | undefined {
  return device === 'desktop' ? node.style : node.responsiveStyles?.[device]
}

export function appendDeclarations(style: Style, device: ResponsiveDevice) {
  return {
    ...(device === 'desktop' ? { style } : { responsiveStyles: { [device]: style } }),
    appendStyleDeclarations: true,
  }
}

export function restoreStyleLayer(current: Style | undefined, edit: StyleLayerRestore): Style {
  const reference = edit.reference ?? {}
  const referenceOrder = Object.keys(reference)
  const values = new Map(Object.entries(current ?? {}))
  for (const property of edit.properties) {
    if (property === '__proto__') continue
    if (Object.hasOwn(reference, property)) values.set(property, reference[property]!)
    else values.delete(property)
  }
  let order = Object.keys(current ?? {}).filter((property) => values.has(property))
  const kept = new Set(order)
  if (edit.restoreOrder) {
    // Use the existing slots for properties that belong only to the draft.
    const common = referenceOrder.filter((property) => kept.has(property))
    let index = 0
    order = order.map((property) =>
      Object.hasOwn(reference, property) ? common[index++]! : property,
    )
  }
  let preceding: string | undefined
  for (const [index, property] of referenceOrder.entries()) {
    if (!values.has(property)) continue
    if (!kept.has(property)) {
      // A restored declaration takes a slot next to a surviving reference declaration.
      const following =
        preceding === undefined
          ? referenceOrder.slice(index + 1).find((key) => kept.has(key))
          : undefined
      const slot =
        preceding !== undefined
          ? order.indexOf(preceding) + 1
          : following !== undefined
            ? order.indexOf(following)
            : order.length
      order.splice(slot, 0, property)
    }
    preceding = property
  }
  return Object.fromEntries(order.map((property) => [property, values.get(property)!]))
}

/** Both trees belong to the same style-only edit and have the same component structure. */
export function historyStylePatches(
  from: ComponentNode,
  to: ComponentNode,
  scope: ResponsiveDevice | 'all',
): StylePatch[] {
  const patches: StylePatch[] = []
  const devices = scope === 'all' ? DEVICES : [scope]
  function visit(previous: ComponentNode, next: ComponentNode) {
    if (previous === next) return
    const patch: StylePatch = { type: 'update', id: next.id, appendStyleDeclarations: true }
    for (const device of devices) {
      const before = deviceLayer(previous, device)
      const after = deviceLayer(next, device)
      if (before === after) continue
      const removed = Object.keys(before ?? {}).filter(
        (key) => !after || !Object.hasOwn(after, key),
      )
      // Append every retained property in the recorded order to restore shorthand precedence.
      const style = { ...Object.fromEntries(removed.map((key) => [key, ''])), ...after }
      if (device === 'desktop') patch.style = style
      else (patch.responsiveStyles ??= {})[device] = style
    }
    if (patch.style || patch.responsiveStyles) patches.push(patch)
    if (previous.children !== next.children)
      next.children?.forEach((child, index) => visit(previous.children![index]!, child))
  }
  visit(from, to)
  return patches
}
