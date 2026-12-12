import { type ComponentNode, type Patch, type RichTextResolver } from '@cluion/sigil-core'
import { isOpaqueComponent } from './component-name.js'
import { sameOwnFields } from './single-changed-node.js'

/** Retag native headings without rebuilding unrelated mounted content. */
export function headingLevelHistoryPatches(
  before: ComponentNode,
  after: ComponentNode,
  richText?: Pick<RichTextResolver, 'supports'>,
): Extract<Patch, { type: 'update' }>[] | undefined {
  const patches: Extract<Patch, { type: 'update' }>[] = []
  const options = { richText }
  function visit(old: ComponentNode, next: ComponentNode): boolean {
    if (old === next) return true
    if (old.id !== next.id || isOpaqueComponent(old, options) || isOpaqueComponent(next, options))
      return false
    if (old.tagName !== next.tagName) {
      if (
        !next.tagName ||
        !/^h[1-6]$/i.test(next.tagName) ||
        !/^h[1-6]$/i.test(old.tagName ?? '') ||
        old.children !== next.children ||
        !sameOwnFields({ ...old, tagName: next.tagName }, next)
      )
        return false
      patches.push({ type: 'update', id: next.id, tagName: next.tagName })
      return true
    }
    if (!sameOwnFields(old, next)) return false
    const before = old.children ?? []
    const after = next.children ?? []
    return before.length === after.length && before.every((child, i) => visit(child, after[i]!))
  }
  return visit(before, after) && patches.length ? patches : undefined
}
