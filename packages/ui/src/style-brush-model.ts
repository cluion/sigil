import {
  updateNode,
  type ComponentNode,
  type Engine,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { componentClassNames } from './component-class-names.js'
import { componentDisplayName, type ComponentDisplayNameOptions } from './component-name.js'
import { isCanvasPickableBranch } from './device-compare-target.js'
import { layerKind } from './layer-kind.js'
import {
  applyStyleTransferTargets,
  hasStyleTransferChildren,
  styleSnapshot,
  styleTransferTargetStatus,
  type StyleTransferSnapshot,
  type StyleTransferTarget,
} from './style-transfer-targets.js'
import { styleTransferChanges, styleTransferGroup } from './style-transfer-values.js'

interface IndexedTarget {
  node: ComponentNode
  locked: boolean
  parent?: IndexedTarget
  status?: StyleTransferTarget['status']
  scopeVersion?: number
}

export function createStyleBrushModel(
  engine: Engine,
  copied: StyleTransferSnapshot,
  device: ResponsiveDevice,
  options: ComponentDisplayNameOptions = {},
) {
  const available = styleSnapshot(copied.name, copied.device, copied.values, copied.id)
  const declarations = Object.entries(available.values).map(([key, value]) => ({
    key,
    value,
    group: styleTransferGroup(key),
  }))
  let snapshot = scopedSnapshot(
    new Set(declarations.filter(({ group }) => copied.selected.has(group)).map(({ key }) => key)),
  )
  const scope = {
    ...options,
    acceptsBranch: (node: ComponentNode) => isCanvasPickableBranch(node, device),
  }
  const rootId = engine.getTree().id
  const chosen = new Set<string>()
  const ready = new Set<string>()
  const index = new Map<string, IndexedTarget>()
  let indexedTree: ComponentNode | undefined
  let classIndex: Map<string, IndexedTarget[]> | undefined
  let scopeVersion = 0

  function scopedSnapshot(keys: ReadonlySet<string>) {
    const active = declarations.filter(({ key }) => keys.has(key))
    return {
      ...available,
      values: Object.fromEntries(active.map(({ key, value }) => [key, value])),
      selected: new Set(active.map(({ group }) => group)),
      included: new Set(active.map(({ key }) => key)),
    }
  }

  function status(entry: IndexedTarget) {
    if (entry.scopeVersion !== scopeVersion) {
      entry.status = styleTransferTargetStatus(entry.node, entry.locked, snapshot, device)
      entry.scopeVersion = scopeVersion
    }
    return entry.status!
  }

  function updateReady(prune: boolean) {
    ready.clear()
    for (const id of chosen) {
      const entry = index.get(id)
      if (entry && status(entry) === 'ready') ready.add(id)
      else if (prune) chosen.delete(id)
    }
  }

  function refresh() {
    const root = engine.getTree()
    if (indexedTree === root) return
    indexedTree = root
    index.clear()
    classIndex = undefined
    // Index IDs once per tree. Compare declarations only for components the user points at.
    function visit(node: ComponentNode, parent?: IndexedTarget) {
      if (!scope.acceptsBranch(node)) return
      const entry = { node, locked: !!(parent?.locked || node.locked), parent }
      index.set(node.id, entry)
      if (hasStyleTransferChildren(node, options)) {
        for (const child of node.children!) visit(child, entry)
      }
    }
    if (root.id === rootId) visit(root)
    updateReady(true)
  }

  function name(entry: IndexedTarget) {
    return componentDisplayName(entry.node, { ...options, root: entry.node === indexedTree })
  }

  function add(id: string): boolean {
    refresh()
    const entry = index.get(id)
    if (!entry || chosen.has(id) || status(entry) !== 'ready') return false
    chosen.add(id)
    ready.add(id)
    return true
  }

  function readClassIndex() {
    if (classIndex) return classIndex
    classIndex = new Map()
    for (const entry of index.values()) {
      for (const token of componentClassNames(entry.node)) {
        const entries = classIndex.get(token)
        if (entries) entries.push(entry)
        else classIndex.set(token, [entry])
      }
    }
    return classIndex
  }

  return {
    groups: available.groups,
    declarations,
    get included(): ReadonlySet<string> {
      return snapshot.included
    },
    setDeclarations(keys: ReadonlySet<string>) {
      const next = scopedSnapshot(keys)
      if (!next.included.size) return
      refresh()
      snapshot = next
      scopeVersion++
      updateReady(false)
    },
    target(id: string): Pick<StyleTransferTarget, 'id' | 'name' | 'status'> | undefined {
      refresh()
      const entry = index.get(id)
      if (!entry) return
      return { id, name: name(entry), status: status(entry) }
    },
    get selected(): ReadonlySet<string> {
      refresh()
      return ready
    },
    reviewTargets() {
      refresh()
      return Array.from(chosen, (id) => {
        const entry = index.get(id)!
        const ancestors: string[] = []
        for (let parent = entry.parent; parent?.parent; parent = parent.parent) {
          ancestors.push(name(parent))
        }
        return { id, name: name(entry), ancestors: ancestors.reverse(), ready: ready.has(id) }
      })
    },
    matchingSiblings(): { anchorId: string; candidates: ReadonlySet<string> } | undefined {
      refresh()
      if (chosen.size !== 1) return
      const anchorId = chosen.values().next().value!
      const anchor = index.get(anchorId)!
      const siblings = anchor.parent?.node.children
      if (!siblings || siblings.length < 2) return
      const kind = layerKind(anchor.node, options.richText)
      const candidates = new Set<string>()
      for (const sibling of siblings) {
        if (
          sibling.id === anchorId ||
          sibling.type !== anchor.node.type ||
          layerKind(sibling, options.richText) !== kind
        )
          continue
        const entry = index.get(sibling.id)
        if (entry && status(entry) === 'ready') candidates.add(sibling.id)
      }
      return candidates.size ? { anchorId, candidates } : undefined
    },
    matchingClasses(): { name: string; candidates: string[] }[] {
      refresh()
      if (chosen.size !== 1) return []
      const anchorId = chosen.values().next().value!
      const anchor = index.get(anchorId)!
      const tokens = componentClassNames(anchor.node)
      if (!tokens.length) return []
      const byClass = readClassIndex()
      return tokens.map((name) => {
        const candidates = (byClass.get(name) ?? [])
          .filter((entry) => entry !== anchor && status(entry) === 'ready')
          .map(({ node }) => node.id)
        return { name, candidates }
      })
    },
    add,
    toggle(id: string): boolean {
      refresh()
      if (chosen.delete(id)) {
        ready.delete(id)
        return false
      }
      return add(id)
    },
    remove(id: string): boolean {
      ready.delete(id)
      return chosen.delete(id)
    },
    clear() {
      chosen.clear()
      ready.clear()
    },
    preview(id: string) {
      refresh()
      const before = index.get(id)?.node
      if (!before || !ready.has(id)) return
      const changes = styleTransferChanges(snapshot.values, before, device, snapshot.selected)
      const after = updateNode(before, id, {
        ...(device === 'desktop'
          ? { style: changes }
          : { responsiveStyles: { [device]: changes } }),
        appendStyleDeclarations: true,
      })
      return { before, after }
    },
    apply(): number {
      refresh()
      return applyStyleTransferTargets(engine, snapshot, device, new Set(ready), scope)
    },
  }
}
