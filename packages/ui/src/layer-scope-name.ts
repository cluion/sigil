import type { ComponentNode } from '@cluion/sigil-core'

type Part = { label: string; ordinal: string }

export function describeLayerScope(
  path: ComponentNode[],
  labelForNode: (node: ComponentNode, root: boolean) => string,
) {
  const parts: Part[] = []
  const titles: string[] = []
  for (const [index, node] of path.entries()) {
    const label = labelForNode(node, index === 0)
    const siblings = path[index - 1]?.children
    let count = 0
    let position = 0
    if (siblings && siblings.length > 1) {
      for (const sibling of siblings) {
        if (sibling === node || labelForNode(sibling, false) === label) {
          count++
          if (sibling === node) position = count
        }
      }
    }
    const ordinal = count > 1 ? ' (' + position + '/' + count + ')' : ''
    titles.push(label + ordinal)
    if (ordinal || index === path.length - 1) parts.push({ label, ordinal })
  }
  return { title: titles.join(' › '), titles, parts }
}

export function showLayerScopeName(
  element: HTMLElement,
  name: ReturnType<typeof describeLayerScope>,
  template: string,
) {
  const doc = element.ownerDocument
  const parts = name.parts.map(({ label, ordinal }, i) => {
    const part = doc.createElement('span')
    part.className = 'sigil-layer-search-scope-part'
    const text = doc.createElement('span')
    text.className = 'sigil-layer-search-scope-label'
    text.textContent = i === 0 ? template.replace('{name}', () => label) : ' › ' + label
    part.append(text)
    if (ordinal) {
      const rank = doc.createElement('span')
      rank.className = 'sigil-layer-search-scope-ordinal'
      rank.textContent = ordinal
      part.append(rank)
    }
    return part
  })
  element.replaceChildren(...parts)
  element.title = name.title
}
