import type { ComponentNode, ResponsiveDevice, Style } from '../model/types.js'
import type { EngineEvent } from './types.js'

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

/** Both trees belong to the same style-only edit and have the same component structure. */
export function historyStylePatches(
  from: ComponentNode,
  to: ComponentNode,
  device: ResponsiveDevice,
): StylePatch[] {
  const patches: StylePatch[] = []
  function visit(previous: ComponentNode, next: ComponentNode) {
    if (previous === next) return
    const before = deviceLayer(previous, device)
    const after = deviceLayer(next, device)
    if (before !== after) {
      const removed = Object.keys(before ?? {}).filter(
        (key) => !after || !Object.hasOwn(after, key),
      )
      // Append every retained property in the recorded order to restore shorthand precedence.
      const style = { ...Object.fromEntries(removed.map((key) => [key, ''])), ...after }
      patches.push({ type: 'update', id: next.id, ...appendDeclarations(style, device) })
    }
    if (previous.children !== next.children)
      next.children?.forEach((child, index) => visit(previous.children![index]!, child))
  }
  visit(from, to)
  return patches
}
