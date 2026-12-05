import { findNode, type ComponentNode } from '@cluion/sigil-core'

interface ListCaret {
  id: string
  caret: number
}

interface Destination extends ListCaret {
  tree: WeakRef<ComponentNode>
  selectedId: string
}

function hasCaret(tree: ComponentNode, point: ListCaret): boolean {
  const node = findNode(tree, point.id)
  return (
    node?.tagName?.toLowerCase() === 'li' &&
    node.type === 'text' &&
    !node.children?.length &&
    Number.isInteger(point.caret) &&
    point.caret >= 0 &&
    point.caret <= (node.content?.length ?? 0)
  )
}

/** Inline list shortcuts follow the engine's exact history snapshots and restore the item caret. */
export function createInlineListHistory() {
  let undo = new WeakMap<ComponentNode, Destination>()
  let redo = new WeakMap<ComponentNode, Destination>()
  return {
    record(before: ComponentNode, after: ComponentNode, from: ListCaret, to: ListCaret): void {
      if (before === after || !hasCaret(before, from) || !hasCaret(after, to)) return
      // Replacing a redo branch also retires its previous inverse.
      const replaced = redo.get(before)?.tree.deref()
      if (replaced) undo.delete(replaced)
      undo.set(after, { ...from, tree: new WeakRef(before), selectedId: to.id })
      redo.set(before, { ...to, tree: new WeakRef(after), selectedId: from.id })
    },
    resolve(
      direction: 'undo' | 'redo',
      current: ComponentNode,
      selectedId: string | null,
      dirty: boolean,
    ) {
      if (dirty || !selectedId) return
      const target = (direction === 'undo' ? undo : redo).get(current)
      if (target?.selectedId !== selectedId) return
      const tree = target.tree.deref()
      if (tree) return { tree, id: target.id, caret: target.caret }
    },
    clear(): void {
      undo = new WeakMap()
      redo = new WeakMap()
    },
  }
}
