import type { Attrs, ComponentNode, ComponentUpdate } from './types.js'
import { createId } from './id.js'
import { DEVICES } from './device-visibility.js'
import { assertContentsSource } from './contents-source.js'
import { containsNativeForm, wouldNestForm } from './native-form.js'
import { mergeResponsiveStyles, mergeStyle } from './responsive-style.js'

/**
 * 深找節點 by id
 */
export function findNode(root: ComponentNode, id: string): ComponentNode | null {
  if (root.id === id) return root
  for (const child of root.children ?? []) {
    const found = findNode(child, id)
    if (found) return found
  }
  return null
}

/** Return the root-to-node path, or an empty array for an unknown component. */
export function findComponentPath(root: ComponentNode, id: string): ComponentNode[] {
  const path: ComponentNode[] = []
  function visit(node: ComponentNode): boolean {
    path.push(node)
    if (node.id === id) return true
    for (const child of node.children ?? []) {
      if (visit(child)) return true
    }
    path.pop()
    return false
  }
  visit(root)
  return path
}

/**
 * 找父節點 by 子 id
 */
export function findParent(root: ComponentNode, id: string): ComponentNode | null {
  for (const child of root.children ?? []) {
    if (child.id === id) return root
    const found = findParent(child, id)
    if (found) return found
  }
  return null
}

/**
 * 沿路徑更新目標 id 節點，未變子樹共享
 */
export function updateAlongPath(
  root: ComponentNode,
  id: string,
  fn: (n: ComponentNode) => ComponentNode,
): ComponentNode {
  if (root.id === id) return fn(root)
  if (!root.children) return root
  let changed = false
  const next = root.children.map((c) => {
    const updated = updateAlongPath(c, id, fn)
    if (updated !== c) changed = true
    return updated
  })
  return changed ? { ...root, children: next } : root
}

/**
 * 過濾掉指定 id 的節點，未變子樹共享
 */
function filterNode(node: ComponentNode, id: string): ComponentNode {
  if (!node.children) return node
  let changed = false
  const next: ComponentNode[] = []
  for (const c of node.children) {
    if (c.id === id) {
      changed = true
      continue
    }
    const filtered = filterNode(c, id)
    if (filtered !== c) changed = true
    next.push(filtered)
  }
  return changed ? { ...node, children: next } : node
}

/**
 * 不可變插入，回傳新 root
 */
export function insertNode(
  root: ComponentNode,
  parentId: string,
  node: ComponentNode,
  index?: number,
): ComponentNode {
  if (containsNativeForm(node) && wouldNestForm(findComponentPath(root, parentId), node))
    return root
  return updateAlongPath(root, parentId, (n) => {
    const children = n.children ? [...n.children] : []
    children.splice(index ?? children.length, 0, node)
    return { ...n, children }
  })
}

/**
 * 不可變移除並保留 root
 */
export function removeNode(root: ComponentNode, id: string): ComponentNode {
  if (root.id === id) return root
  return filterNode(root, id)
}

export function updateAttributes(
  node: ComponentNode,
  attrs?: Attrs,
  remove?: readonly string[],
): void {
  if (!attrs && !remove?.length) return
  const next = { ...node.attributes, ...attrs }
  if (attrs) {
    const written = new Map(Object.keys(attrs).map((key) => [htmlAttributeName(key), key]))
    for (const key of Object.keys(next)) {
      const spelling = written.get(htmlAttributeName(key))
      if (spelling !== undefined && spelling !== key) delete next[key]
    }
  }
  if (remove?.length) {
    const names = new Set(remove.map(htmlAttributeName))
    for (const key of Object.keys(next)) if (names.has(htmlAttributeName(key))) delete next[key]
    if (!Object.keys(next).length) {
      delete node.attributes
      return
    }
  }
  node.attributes = next
}

export function htmlAttributeName(key: string): string {
  return key.replace(/[A-Z]/g, (letter) => letter.toLowerCase())
}

/**
 * 不可變更新，attributes／style／responsiveStyles 合併，其餘欄位取代
 */
export function updateNode(root: ComponentNode, id: string, patch: ComponentUpdate): ComponentNode {
  return updateAlongPath(root, id, (n) => {
    const next: ComponentNode = { ...n }
    if (patch.type !== undefined) next.type = patch.type
    if (patch.tagName !== undefined) next.tagName = patch.tagName
    if (patch.contentsSource !== undefined) {
      if (next.tagName?.toLowerCase() !== 'a')
        throw new TypeError('contentsSource requires an anchor element')
      assertContentsSource(patch.contentsSource)
      next.contentsSource = { ...patch.contentsSource, labels: { ...patch.contentsSource.labels } }
    } else if (patch.tagName !== undefined && patch.tagName.toLowerCase() !== 'a') {
      delete next.contentsSource
    }
    if (next.contentsSource && next.tagName?.toLowerCase() !== 'a') delete next.contentsSource
    if (patch.className !== undefined) next.className = patch.className
    if (patch.content !== undefined) next.content = patch.content
    if (patch.children !== undefined) next.children = patch.children
    if (patch.shortcode !== undefined) next.shortcode = patch.shortcode
    updateAttributes(next, patch.attributes, patch.removeAttributes)
    // 合併 style patch
    if (patch.style !== undefined) {
      const merged = mergeStyle(n.style, patch.style, patch.appendStyleDeclarations)
      if (Object.keys(merged).length) next.style = merged
      else delete next.style
    }
    // 合併 breakpoint patch
    if (patch.responsiveStyles !== undefined) {
      const merged = mergeResponsiveStyles(
        n.responsiveStyles,
        patch.responsiveStyles,
        patch.appendStyleDeclarations,
      )
      if (Object.keys(merged).length) next.responsiveStyles = merged
      else delete next.responsiveStyles
    }
    // 正規化圖層欄位
    if (patch.name !== undefined) {
      const nme = patch.name.trim()
      if (nme) next.name = nme
      else delete next.name
    }
    if (patch.locked !== undefined) {
      if (patch.locked) next.locked = true
      else delete next.locked
    }
    if (patch.hidden !== undefined) {
      if (patch.hidden) next.hidden = true
      else delete next.hidden
    }
    const hiddenOn = patch.hiddenOn
    if (hiddenOn !== undefined) {
      if (!Array.isArray(hiddenOn) || !hiddenOn.every((device) => DEVICES.includes(device)))
        throw new TypeError('hiddenOn must be an array of desktop, tablet or mobile devices')
      const devices = DEVICES.filter((device) => hiddenOn.includes(device))
      if (devices.length) next.hiddenOn = devices
      else delete next.hiddenOn
    }
    return next
  })
}

/**
 * 將節點移到移除來源後的目的索引，省略索引時排在最後。
 */
export function moveNode(
  root: ComponentNode,
  id: string,
  newParentId: string,
  index?: number,
): ComponentNode {
  if (id === root.id) return root
  const parent = findParent(root, id)
  if (!parent?.children || parent.locked) return root
  const from = parent.children.findIndex((child) => child.id === id)
  const node = parent.children[from]!
  if (node.locked) return root

  if (parent.id === newParentId) {
    const children = [...parent.children]
    children.splice(from, 1)
    children.splice(index ?? children.length, 0, node)
    if (children[from] === node) return root
    return updateAlongPath(root, parent.id, (current) => ({ ...current, children }))
  }

  const destination = findNode(root, newParentId)
  if (!destination || destination.locked || findNode(node, newParentId)) return root
  const detached = removeNode(root, id)
  const moved = insertNode(detached, newParentId, node, index)
  return moved === detached ? root : moved
}

/**
 * 複製節點並重建 id
 */
export function cloneWithNewIds(
  node: ComponentNode,
  idFactory: () => string = createId,
): ComponentNode {
  const ids = new Map<string, string>()
  const links: ComponentNode[] = []
  function clone(source: ComponentNode): ComponentNode {
    const copy: ComponentNode = { ...source, id: idFactory() }
    ids.set(source.id, copy.id)
    if (source.hiddenOn) copy.hiddenOn = [...source.hiddenOn]
    if (source.contentsSource) links.push(copy)
    if (source.children) copy.children = source.children.map(clone)
    // A generated name belongs to the original fieldset. Give its duplicate a separate selection.
    if (
      source.tagName === 'fieldset' &&
      source.attributes?.['data-sigil-radio-group'] === 'v1' &&
      source.attributes.name === source.id
    ) {
      copy.attributes = { ...source.attributes, name: copy.id }
      for (const row of copy.children ?? []) {
        if (row.tagName !== 'label') continue
        for (const input of row.children ?? []) {
          if (
            input.tagName === 'input' &&
            input.attributes?.type === 'radio' &&
            input.attributes.name === source.id
          )
            input.attributes = { ...input.attributes, name: copy.id }
        }
      }
    }
    return copy
  }
  const cloned = clone(node)
  for (const link of links) {
    const ref = link.contentsSource!
    link.contentsSource = {
      ...ref,
      headingId: ids.get(ref.headingId) ?? ref.headingId,
      labels: { ...ref.labels },
    }
  }
  return cloned
}
