import {
  createTypeRegistry,
  getEffectiveStyle,
  mergeResponsiveStyles,
  mergeStyle,
  type ComponentNode,
  type ComponentUpdate,
  type Engine,
  type ResponsiveDevice,
  type Style,
  type TypeRegistry,
} from '@cluion/sigil-core'
import {
  componentDisplayName,
  isOpaqueComponent,
  type ComponentDisplayNameOptions,
} from './component-name.js'
import { findComponentPath, hasDocumentChildren } from './component-path.js'
import { layerKind, layerResultKindLabel } from './layer-kind.js'
import {
  styleTransferChanges,
  styleTransferGroup,
  styleTransferGroups,
  type StyleTransferGroup,
} from './style-transfer-values.js'

export const styleTransferDeviceOrder = ['desktop', 'tablet', 'mobile'] as const

export interface StyleTransferSnapshot {
  /** A live copy identifies its source. A saved preset can target any component. */
  readonly id?: string
  readonly name: string
  readonly device: ResponsiveDevice
  readonly values: Style
  readonly selected: ReadonlySet<StyleTransferGroup>
}

export interface StyleSnapshot extends StyleTransferSnapshot {
  groups: StyleTransferGroup[]
  selected: Set<StyleTransferGroup>
}

export function styleSnapshot(
  name: string,
  device: ResponsiveDevice,
  values: Style,
  id?: string,
): StyleSnapshot {
  const available = new Set(Object.keys(values).map(styleTransferGroup))
  const groups = styleTransferGroups.filter((group) => available.has(group))
  return { id, name, device, values: { ...values }, groups, selected: new Set(groups) }
}

export function copyComponentStyles(
  node: ComponentNode,
  device: ResponsiveDevice,
  options: ComponentDisplayNameOptions = {},
): StyleSnapshot | undefined {
  const values = getEffectiveStyle(node, device)
  if (!Object.keys(values).length) return
  return styleSnapshot(componentDisplayName(node, options), device, values, node.id)
}

export interface StyleTransferTarget {
  id: string
  name: string
  path: string
  type: string
  status: 'ready' | 'source' | 'locked' | 'same'
  search: string
}

interface StyleTransferUpdateOptions extends ComponentDisplayNameOptions {
  acceptsBranch?: (node: ComponentNode) => boolean
}

function fold(value: string): string {
  return value.normalize('NFKC').toLowerCase()
}

const defaultRegistry = createTypeRegistry()
export interface StyleTreeOptions extends ComponentDisplayNameOptions {
  registry?: TypeRegistry
}

export function hasStyleTransferChildren(node: ComponentNode, options: StyleTreeOptions): boolean {
  if (!node.children?.length || isOpaqueComponent(node, options)) return false
  const tag = node.tagName ?? (options.registry ?? defaultRegistry).get(node.type)?.tagName ?? 'div'
  return hasDocumentChildren(tag.toLowerCase())
}

function isSource(
  node: ComponentNode,
  snapshot: StyleTransferSnapshot,
  device: ResponsiveDevice,
): boolean {
  return node.id === snapshot.id && snapshot.device === device
}

export function styleTransferTargetStatus(
  node: ComponentNode,
  locked: boolean,
  snapshot: StyleTransferSnapshot,
  device: ResponsiveDevice,
): StyleTransferTarget['status'] {
  if (isSource(node, snapshot, device)) return 'source'
  if (locked) return 'locked'
  return Object.keys(styleTransferChanges(snapshot.values, node, device, snapshot.selected)).length
    ? 'ready'
    : 'same'
}

type StyleTransferDeviceEffect = (device: ResponsiveDevice, effect: 'write' | 'inherit') => void

function styleTransferLayers(
  node: ComponentNode,
  snapshot: StyleTransferSnapshot,
  devices: readonly ResponsiveDevice[],
  onDeviceEffect?: StyleTransferDeviceEffect,
): Pick<ComponentUpdate, 'style' | 'responsiveStyles'> | undefined {
  let projected = node
  const layers: Pick<ComponentUpdate, 'style' | 'responsiveStyles'> = {}
  for (const device of styleTransferDeviceOrder) {
    if (!devices.includes(device) || isSource(node, snapshot, device)) continue
    const changes = styleTransferChanges(snapshot.values, projected, device, snapshot.selected)
    if (!Object.keys(changes).length) {
      if (
        onDeviceEffect &&
        projected !== node &&
        Object.keys(styleTransferChanges(snapshot.values, node, device, snapshot.selected)).length
      )
        onDeviceEffect(device, 'inherit')
      continue
    }
    onDeviceEffect?.(device, 'write')
    if (device === 'desktop') {
      layers.style = changes
      projected = { ...projected, style: mergeStyle(projected.style, changes, true) }
    } else {
      ;(layers.responsiveStyles ??= {})[device] = changes
      projected = {
        ...projected,
        responsiveStyles: mergeResponsiveStyles(
          projected.responsiveStyles,
          { [device]: changes },
          true,
        ),
      }
    }
  }
  return layers.style || layers.responsiveStyles ? layers : undefined
}

export function visitStyleComponents(
  root: ComponentNode,
  options: StyleTreeOptions,
  callback: (node: ComponentNode, name: string, path: string, locked: boolean) => void,
): void {
  function visit(node: ComponentNode, name: string, path: string, locked: boolean) {
    callback(node, name, path, locked)
    if (!hasStyleTransferChildren(node, options)) return
    const occurrences = new Map<string, number>()
    const used = new Set<string>()
    for (const child of node.children!) {
      const label = componentDisplayName(child, options)
      let index = occurrences.get(label) ?? 0
      let segment: string
      do {
        index++
        segment = index === 1 ? label : label + ' · ' + index
      } while (used.has(segment))
      occurrences.set(label, index)
      used.add(segment)
      visit(child, segment, path + ' › ' + segment, locked || !!child.locked)
    }
  }
  const name = componentDisplayName(root, { ...options, root: true })
  visit(root, name, name, !!root.locked)
}

export function collectStyleTransferTargets(
  root: ComponentNode,
  snapshot: StyleTransferSnapshot,
  device: ResponsiveDevice | readonly ResponsiveDevice[],
  options: ComponentDisplayNameOptions & { targetIds?: ReadonlySet<string> } = {},
): StyleTransferTarget[] {
  const targets: StyleTransferTarget[] = []
  visitStyleComponents(root, options, (node, name, path, locked) => {
    if (options.targetIds && !options.targetIds.has(node.id)) return
    const type = layerResultKindLabel(node, layerKind(node, options.richText), options.i18n)
    const status =
      typeof device === 'string'
        ? styleTransferTargetStatus(node, locked, snapshot, device)
        : locked
          ? 'locked'
          : styleTransferLayers(node, snapshot, device)
            ? 'ready'
            : 'same'
    targets.push({
      id: node.id,
      name,
      path,
      type,
      status,
      search: fold([path, type, node.type, node.tagName, node.id, node.attributes?.id].join(' ')),
    })
  })
  return targets
}

export function filterStyleTransferTargets(
  targets: readonly StyleTransferTarget[],
  query: string,
): readonly StyleTransferTarget[] {
  const terms = fold(query).trim().split(/\s+/u).filter(Boolean)
  return terms.length
    ? targets.filter((target) => terms.every((term) => target.search.includes(term)))
    : targets
}

export function previewSelectedStyle(
  root: ComponentNode,
  id: string,
  snapshot: StyleTransferSnapshot,
  device: ResponsiveDevice,
  options: ComponentDisplayNameOptions,
) {
  const path = findComponentPath(root, id)
  const node = path.at(-1)
  if (!node || path.some((part) => part.locked)) return
  const changes = styleTransferChanges(snapshot.values, node, device, snapshot.selected)
  if (!Object.keys(changes).length) return
  const label = path
    .map((part) => componentDisplayName(part, { ...options, root: part === root }))
    .join(' › ')
  return { target: { id, path: label }, changes }
}

export function writeStyleTransferChanges(
  engine: Engine,
  id: string,
  device: ResponsiveDevice,
  changes: Style,
): void {
  engine.update(id, {
    ...(device === 'desktop' ? { style: changes } : { responsiveStyles: { [device]: changes } }),
    appendStyleDeclarations: true,
  })
}

export function collectStyleTransferUpdates(
  root: ComponentNode,
  snapshot: StyleTransferSnapshot,
  device: ResponsiveDevice,
  ids: ReadonlySet<string>,
  options: StyleTransferUpdateOptions = {},
): Map<string, Style> {
  const updates = new Map<string, Style>()
  function visit(node: ComponentNode) {
    if (node.locked || options.acceptsBranch?.(node) === false) return
    if (ids.has(node.id) && !isSource(node, snapshot, device)) {
      const changes = styleTransferChanges(snapshot.values, node, device, snapshot.selected)
      if (Object.keys(changes).length) updates.set(node.id, changes)
    }
    if (hasStyleTransferChildren(node, options)) node.children!.forEach(visit)
  }
  if (ids.size && snapshot.selected.size) visit(root)
  return updates
}

export function collectStyleTransferLayers(
  root: ComponentNode,
  snapshot: StyleTransferSnapshot,
  devices: readonly ResponsiveDevice[],
  ids: ReadonlySet<string>,
  options: StyleTransferUpdateOptions & { onDeviceEffect?: StyleTransferDeviceEffect } = {},
) {
  const updates = new Map<string, NonNullable<ReturnType<typeof styleTransferLayers>>>()
  function visit(node: ComponentNode) {
    if (node.locked || options.acceptsBranch?.(node) === false) return
    if (ids.has(node.id)) {
      const layers = styleTransferLayers(node, snapshot, devices, options.onDeviceEffect)
      if (layers) updates.set(node.id, layers)
    }
    if (hasStyleTransferChildren(node, options)) node.children!.forEach(visit)
  }
  if (ids.size && snapshot.selected.size) visit(root)
  return updates
}

export function applyStyleTransferTargets(
  engine: Engine,
  snapshot: StyleTransferSnapshot,
  device: ResponsiveDevice,
  ids: ReadonlySet<string>,
  options: StyleTransferUpdateOptions = {},
): number {
  if (!ids.size || !snapshot.selected.size) return 0
  function changesFor(node: ComponentNode) {
    return styleTransferChanges(snapshot.values, node, device, snapshot.selected)
  }
  if (engine.updateStyles) {
    const updates = collectStyleTransferUpdates(engine.getTree(), snapshot, device, ids, options)
    return updates.size ? engine.updateStyles(updates, device) : 0
  }

  // Older engines notify synchronously for each write. Recheck the current path after every notification.
  const written = new Set<string>()
  engine.batch(() => {
    for (const id of ids) {
      const path = findComponentPath(engine.getTree(), id)
      const target = path.at(-1)
      if (
        !target ||
        isSource(target, snapshot, device) ||
        path.some((node) => node.locked || options.acceptsBranch?.(node) === false) ||
        path.slice(0, -1).some((node) => !hasStyleTransferChildren(node, options))
      )
        continue
      const changes = changesFor(target)
      if (!Object.keys(changes).length) continue
      writeStyleTransferChanges(engine, id, device, changes)
      written.add(id)
    }
  })
  let changed = 0
  function check(node: ComponentNode) {
    if (written.has(node.id) && !Object.keys(changesFor(node)).length) changed++
    node.children?.forEach(check)
  }
  if (written.size) check(engine.getTree())
  return changed
}
