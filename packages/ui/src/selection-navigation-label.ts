import type { ComponentNode } from '@cluion/sigil-core'
import { findComponentPath } from './component-path.js'

interface Step {
  node: ComponentNode
  index: number
  label: string
}

interface Destination {
  root: ComponentNode
  steps: Step[]
  title: string
  name: string
  context: string
}

/** Keep the destination's location across immutable edits, including sibling reordering. */
export function describeSelectionDestination(
  root: ComponentNode,
  id: string,
  labelForNode: (node: ComponentNode, root: boolean) => string,
  previous?: Destination,
): Destination {
  if (previous?.root === root && previous.steps.at(-1)?.node.id === id) return previous
  const cached = previous?.steps
  let node: ComponentNode | undefined = root
  const steps: Step[] = []
  if (cached?.at(-1)?.node.id === id) {
    for (const [depth, step] of cached.entries()) {
      if (depth) node = node?.children?.[step.index]
      if (!node || node.id !== step.node.id) break
      steps.push(node === step.node ? step : { ...step, node, label: labelForNode(node, !depth) })
    }
  }
  if (steps.at(-1)?.node.id !== id) {
    steps.length = 0
    const path = findComponentPath(root, id)
    for (const [depth, item] of path.entries()) {
      const index = depth ? path[depth - 1]!.children!.indexOf(item) : 0
      steps.push({ node: item, index, label: labelForNode(item, !depth) })
    }
  }
  const parts = steps.map(({ label, index }, depth) =>
    (steps[depth - 1]?.node.children?.length ?? 0) > 1 ? index + 1 + '. ' + label : label,
  )
  return {
    root,
    steps,
    title: parts.join(' › '),
    name: parts.at(-1) ?? '',
    context: parts.slice(0, -1).join(' › '),
  }
}
