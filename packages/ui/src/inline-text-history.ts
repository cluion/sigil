import type { ComponentNode } from '@cluion/sigil-core'
import type { TextSelection } from './plain-text-selection.js'

export interface InlineTextHistorySelection {
  id: string
  range: Pick<TextSelection, 'text' | 'start' | 'end' | 'backward'>
}

interface Transition {
  tree: WeakRef<ComponentNode>
  changedId: string
  from: string
  to: InlineTextHistorySelection
}

/** Restore the editing selection and repaint its branch when revisiting a structural text edit. */
export function createInlineTextHistory() {
  const undo = new WeakMap<ComponentNode, Transition>()
  const redo = new WeakMap<ComponentNode, Transition>()
  return {
    record(
      before: ComponentNode,
      after: ComponentNode,
      changedId: string,
      from: InlineTextHistorySelection,
      to: InlineTextHistorySelection,
    ) {
      const replaced = redo.get(before)?.tree.deref()
      if (replaced) undo.delete(replaced)
      undo.set(after, { tree: new WeakRef(before), changedId, from: to.id, to: from })
      redo.set(before, { tree: new WeakRef(after), changedId, from: from.id, to })
    },
    next(direction: 'undo' | 'redo', tree: ComponentNode, id: string) {
      const step = (direction === 'undo' ? undo : redo).get(tree)
      const target = step?.tree.deref()
      if (target && step?.from === id) return { tree: target, selection: step.to }
    },
    changedBranch(before: ComponentNode, after: ComponentNode) {
      const backward = undo.get(before)
      if (backward?.tree.deref() === after) return backward.changedId
      const forward = redo.get(before)
      if (forward?.tree.deref() === after) return forward.changedId
    },
  }
}
