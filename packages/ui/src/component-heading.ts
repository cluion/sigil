import { findNode, type ComponentNode, type Engine, type Patch } from '@cluion/sigil-core'
import {
  componentDisplayName,
  componentNameUsesChildren,
  type ComponentDisplayNameOptions,
} from './component-name.js'
import { uiText } from './i18n.js'

function affectsHeading(selected: ComponentNode, patch: Patch): boolean {
  const id = patch.type === 'insert' ? patch.parentId : patch.id
  if (selected.id === id || (patch.type === 'move' && patch.newParentId === selected.id))
    return true
  if (!componentNameUsesChildren(selected)) return false
  return (
    !!findNode(selected, id) || (patch.type === 'move' && !!findNode(selected, patch.newParentId))
  )
}

export function createComponentHeading(
  element: HTMLElement,
  engine: Engine,
  opts?: ComponentDisplayNameOptions,
  showId = false,
) {
  let current: ComponentNode | null = null

  function show(node: ComponentNode | null): void {
    current = node
    if (!node) {
      element.textContent = ''
      return
    }
    const name = componentDisplayName(node, {
      root: node.id === engine.getTree().id,
      i18n: opts?.i18n,
      richText: opts?.richText,
    })
    const text = showId
      ? name +
        uiText(opts?.i18n, 'props.node_id_open', '（') +
        node.id +
        uiText(opts?.i18n, 'props.node_id_close', '）')
      : name
    if (element.textContent !== text) element.textContent = text
  }

  function refresh(patch?: Patch): void {
    if (!current || current.id !== engine.getSelection()) return
    if (patch && !affectsHeading(current, patch)) return
    const node = findNode(engine.getTree(), current.id)
    if (node) show(node)
  }

  return { show, refresh }
}
