import type {
  ComponentNode,
  PageMetadataPatch,
  ResponsiveDevice,
  SigilDoc,
  SigilDocMeta,
  Style,
} from '../model/types.js'
import { insertNode, removeNode, updateNode, moveNode, findNode, createId } from '../model/index.js'
import { acceptsUnwrapIn, canUnwrapContainer } from '../model/unwrap-container.js'
import { nativeListTag } from '../model/native-list.js'
import {
  findComponentPath,
  htmlAttributeName,
  updateAlongPath,
  updateAttributes,
} from '../model/tree.js'
import {
  DEVICES,
  planLayerVisibility,
  type LayerVisibilityEdit,
} from '../model/device-visibility.js'
import { isValidComponentName } from '../model/component-name.js'
import { isLinkDestination } from '../model/link-destination.js'
import { planLinkOpening, type LinkOpeningMode } from '../model/link-opening.js'
import {
  isPageDirection,
  isPageLanguageTag,
  isPageMetadataText,
  readPageMetadataUrl,
  readPageIcon,
} from '../model/page-metadata.js'
import {
  findResponsivePictureSource,
  isEditableResponsiveImageSource,
  isMobileImageUrl,
  readResponsiveImageSource,
} from '../model/mobile-image.js'
import { createStylePatch } from '../model/responsive-style.js'
import type {
  EngineEvent,
  EngineOptions,
  HistoryEngine,
  HistoryEntry,
  HistoryKind,
  ImageSourceFocusEdits,
  PageEdits,
  PageFieldEdits,
  Patch,
  RestoreComponentChanges,
  ReviewedImageSource,
} from './types.js'
import { describeChange, sameSnapshot, sameValue, updateKind } from './history.js'
import { reorderSiblings, siblingMoves } from './reorder.js'
import {
  planInsertChildren,
  planMoveChildren,
  planRemoveChildren,
  uniqueSubtreeIds,
  type ChildEdit,
  type ChildPatches,
  type Reorder,
} from './child-transfer.js'
import { listPatches } from './list-patches.js'
import {
  appendDeclarations,
  deviceLayer,
  historyStylePatches,
  restoreStyleLayer,
  type StylePatch,
} from './style-patches.js'

function editChildren(
  node: ComponentNode,
  visit: (child: ComponentNode) => ComponentNode,
): ComponentNode {
  let children: ComponentNode[] | undefined
  node.children?.forEach((child, index) => {
    const next = visit(child)
    if (next !== child) {
      children ??= node.children!.slice()
      children[index] = next
    }
  })
  return children ? { ...node, children } : node
}

type AttributePatch = NonNullable<
  Extract<EngineEvent, { type: 'tree' }>['attributeChanges']
>['patches'][number]

type TextPatch = NonNullable<
  Extract<EngineEvent, { type: 'tree' }>['textChanges']
>['patches'][number]
type VisibilityPatch = NonNullable<
  Extract<EngineEvent, { type: 'tree' }>['visibilityChanges']
>['patches'][number]
type LayerNamePatch = NonNullable<
  Extract<EngineEvent, { type: 'tree' }>['layerNameChanges']
>['patches'][number]
type LayerLockPatch = NonNullable<
  Extract<EngineEvent, { type: 'tree' }>['layerLockChanges']
>['patches'][number]

function historyTextPatches(from: ComponentNode, to: ComponentNode): TextPatch[] {
  const patches: TextPatch[] = []
  function visit(previous: ComponentNode, next: ComponentNode) {
    if (previous === next) return
    if (previous.content !== next.content)
      patches.push({ type: 'update', id: next.id, content: next.content ?? '' })
    if (previous.children !== next.children)
      next.children?.forEach((child, i) => visit(previous.children![i]!, child))
  }
  visit(from, to)
  return patches
}

function blocksLinkEdit(node: ComponentNode): boolean {
  return !!node.locked || !!node.shortcode || node.type === 'shortcode' || node.type === 'rich-text'
}

function blocksNavigationUpdate(node: ComponentNode): boolean {
  return (
    blocksLinkEdit(node) ||
    !!node.tagName?.includes('-') ||
    Object.keys(node.attributes ?? {}).some((key) => key.toLowerCase() === 'is')
  )
}

function planAttributeEdits(
  expectedRoot: ComponentNode,
  updates: ReadonlyMap<string, { name: string; value: string }>,
  blocked: (node: ComponentNode) => boolean,
  accepts: (
    node: ComponentNode,
    key: string,
    value: string,
    previous: string | undefined,
    parent?: ComponentNode,
  ) => boolean,
  options: { preserveAttributeCase?: boolean; allowEmptyValue?: boolean } = {},
) {
  const forward: AttributePatch[] = []
  const backward: AttributePatch[] = []
  if (!updates.size) return { tree: expectedRoot, forward, backward }
  const found = new Set<string>()
  function visit(node: ComponentNode, parent?: ComponentNode): ComponentNode {
    if (blocked(node)) return node
    const edit = updates.get(node.id)
    let next = node
    if (edit) {
      const { name: requested, value } = edit
      if (typeof requested !== 'string') return node
      const key = requested.toLowerCase()
      const existing = Object.keys(node.attributes ?? {}).filter(
        (attr) => attr.toLowerCase() === key,
      )
      if (
        existing.length > 1 ||
        (!options.preserveAttributeCase && existing[0] !== undefined && existing[0] !== requested)
      )
        return node
      const name = existing[0] ?? requested
      const previous = node.attributes?.[name]
      if (
        typeof value !== 'string' ||
        (!value && !options.allowEmptyValue) ||
        previous === value ||
        !accepts(node, key, value, previous, parent)
      )
        return node
      found.add(node.id)
      forward.push({ type: 'update', id: node.id, attrs: { [name]: value } })
      backward.push(
        previous === undefined
          ? { type: 'update', id: node.id, removeAttributes: [name] }
          : { type: 'update', id: node.id, attrs: { [name]: previous } },
      )
      next = { ...node, attributes: { ...node.attributes, [name]: value } }
    }
    return editChildren(next, (child) => visit(child, node))
  }
  const updated = visit(expectedRoot)
  if (found.size !== updates.size || forward.length !== found.size) return
  return { tree: updated, forward, backward }
}

function planLinkAttributes(
  root: ComponentNode,
  updates: ReadonlyMap<string, { name: string; value: string }>,
  blocked = blocksLinkEdit,
) {
  return planAttributeEdits(
    root,
    updates,
    blocked,
    (node, key, value) =>
      key === 'id' ||
      (key === 'href' && node.tagName?.toLowerCase() === 'a' && value.startsWith('#')),
  )
}

function planImageAltAttributes(root: ComponentNode, updates: ReadonlyMap<string, string>) {
  const attributes = new Map(Array.from(updates, ([id, value]) => [id, { name: 'alt', value }]))
  return planAttributeEdits(
    root,
    attributes,
    blocksNavigationUpdate,
    (node, key, value) =>
      key === 'alt' &&
      (node.tagName?.toLowerCase() ?? (node.type === 'image' ? 'img' : undefined)) === 'img' &&
      !node.children?.length &&
      (value === '' || !!value.trim()),
    { preserveAttributeCase: true, allowEmptyValue: true },
  )
}

const nonEntryInputTypes = new Set(['hidden', 'button', 'reset', 'submit', 'image'])

function planFormFieldSettings(
  expectedRoot: ComponentNode,
  updates: ReadonlyMap<string, { name?: string; required?: boolean }>,
): ReturnType<typeof planAttributeEdits> {
  const forward: AttributePatch[] = []
  const backward: AttributePatch[] = []
  let found = 0
  function visit(node: ComponentNode): ComponentNode {
    if (blocksNavigationUpdate(node)) return node
    const edit = updates.get(node.id)
    if (!edit) return editChildren(node, visit)
    const tag = node.tagName?.toLowerCase()
    const keys = Object.keys(node.attributes ?? {})
    const typeKey = keys.find((key) => htmlAttributeName(key) === 'type')
    const type = typeKey ? (node.attributes?.[typeKey]?.toLowerCase() ?? '') : ''
    if (
      (tag !== 'input' && tag !== 'select' && tag !== 'textarea') ||
      (tag === 'input' && nonEntryInputTypes.has(type)) ||
      (edit.name !== undefined &&
        (typeof edit.name !== 'string' || /[\p{Cc}\p{Cs}]/u.test(edit.name))) ||
      (edit.required !== undefined &&
        (typeof edit.required !== 'boolean' ||
          (tag === 'input' && (type === 'range' || type === 'color'))))
    )
      return node

    const patch: AttributePatch = { type: 'update', id: node.id }
    const undo: AttributePatch = { type: 'update', id: node.id }
    const values = [
      ...(edit.name !== undefined ? [['name', edit.name || undefined] as const] : []),
      ...(edit.required !== undefined
        ? [['required', edit.required ? '' : undefined] as const]
        : []),
    ]
    for (const [name, value] of values) {
      const spellings = keys.filter((key) => htmlAttributeName(key) === name)
      if (spellings.length > 1) return node
      const key = spellings[0] ?? name
      const previous = node.attributes?.[key]
      if (previous === value || (name === 'required' && value === '' && previous !== undefined))
        continue
      if (value === undefined) patch.removeAttributes = [...(patch.removeAttributes ?? []), key]
      else (patch.attrs ??= {})[key] = value
      if (previous === undefined) undo.removeAttributes = [...(undo.removeAttributes ?? []), key]
      else (undo.attrs ??= {})[key] = previous
    }
    found++
    if (!patch.attrs && !patch.removeAttributes?.length) return node
    forward.push(patch)
    backward.push(undo)
    const next = { ...node }
    updateAttributes(next, patch.attrs, patch.removeAttributes)
    return next
  }
  const tree = visit(expectedRoot)
  if (found !== updates.size || !forward.length) return
  return { tree, forward, backward }
}

function imageForSource(node: ComponentNode, key: string, parent?: ComponentNode) {
  if (key === 'src') {
    if (
      node.type === 'image' &&
      (node.tagName ?? 'img').toLowerCase() === 'img' &&
      !Object.entries(node.attributes ?? {}).some(
        ([name, value]) => name.toLowerCase() === 'srcset' && !!value,
      )
    )
      return node
    return
  }
  const fallback = parent?.children?.at(-1)
  const variant = key === 'srcset' ? readResponsiveImageSource(node)?.device : undefined
  if (
    variant &&
    isEditableResponsiveImageSource(node) &&
    parent?.tagName?.toLowerCase() === 'picture' &&
    findResponsivePictureSource(parent, variant) === node &&
    fallback?.type === 'image' &&
    !parent.children?.some(blocksNavigationUpdate)
  )
    return fallback
}

function addImageSourceFocusEdits(
  previous: ComponentNode,
  edit: NonNullable<ReturnType<typeof planAttributeEdits>>,
  editableImages: ReadonlySet<string>,
  focus?: ImageSourceFocusEdits,
) {
  if (!focus?.positions.size) return edit
  const { device, positions } = focus
  if (!DEVICES.includes(device)) return
  for (const [id, point] of positions) {
    if (
      !editableImages.has(id) ||
      !point ||
      ![point.x, point.y].every((value) => Number.isFinite(value) && value >= 0 && value <= 100)
    )
      return
  }
  function withFocus(node: ComponentNode): ComponentNode {
    const point = positions.get(node.id)
    const next = point
      ? updateNode(
          node,
          node.id,
          createStylePatch(device, 'object-position', `${point.x}% ${point.y}%`),
        )
      : node
    return editChildren(next, withFocus)
  }
  edit.tree = withFocus(edit.tree)
  edit.forward.push(...historyStylePatches(previous, edit.tree, device))
  edit.backward.push(...historyStylePatches(edit.tree, previous, device))
  return edit
}

function planImageSourceEdits(
  expectedRoot: ComponentNode,
  source: string,
  replacement: string,
  targets: ReadonlyMap<string, string>,
  focus?: ImageSourceFocusEdits,
  alt?: { imageId: string; value: string },
) {
  if (!source || source === replacement || !targets.size || !isMobileImageUrl(replacement)) return
  const updates = new Map(Array.from(targets, ([id, name]) => [id, { name, value: replacement }]))
  const editableImages = new Set<string>()
  const edit = planAttributeEdits(
    expectedRoot,
    updates,
    blocksNavigationUpdate,
    (node, key, _value, previous, parent) => {
      if (previous !== source) return false
      const image = imageForSource(node, key, parent)
      if ((focus || alt) && image && (image.tagName ?? 'img').toLowerCase() === 'img')
        editableImages.add(image.id)
      return !!image
    },
  )
  if (!edit) return
  if (alt) {
    if (!editableImages.has(alt.imageId)) return
    const description = planImageAltAttributes(edit.tree, new Map([[alt.imageId, alt.value]]))
    if (!description) return
    edit.tree = description.tree
    edit.forward.push(...description.forward)
    edit.backward.unshift(...description.backward)
  }
  return addImageSourceFocusEdits(expectedRoot, edit, editableImages, focus)
}

function planLinkOpenings(root: ComponentNode, ids: ReadonlySet<string>, mode: LinkOpeningMode) {
  const pending = new Set(ids)
  const forward: AttributePatch[] = []
  const backward: AttributePatch[] = []
  function visit(node: ComponentNode): ComponentNode {
    if (!pending.size || blocksNavigationUpdate(node)) return node
    let next = node
    if (pending.has(node.id)) {
      const attrs = planLinkOpening(node, mode)
      if (!attrs) return node
      pending.delete(node.id)
      const names = Object.keys(attrs)
      if (names.length) {
        const previous: Record<string, string> = {}
        const removeAttributes: string[] = []
        for (const name of names) {
          const value = node.attributes?.[name]
          if (value === undefined) removeAttributes.push(name)
          else previous[name] = value
        }
        forward.push({ type: 'update', id: node.id, attrs })
        backward.push({
          type: 'update',
          id: node.id,
          ...(Object.keys(previous).length && { attrs: previous }),
          ...(removeAttributes.length && { removeAttributes }),
        })
        next = { ...node, attributes: { ...node.attributes, ...attrs } }
      }
    }
    return editChildren(next, visit)
  }
  const tree = visit(root)
  if (pending.size || !forward.length) return
  return { tree, forward, backward }
}

function editContainerChildren(
  node: ComponentNode,
  id: string,
  accepts: (node: ComponentNode, parent: ComponentNode | undefined) => boolean,
  edit: (children: ComponentNode[]) => ComponentNode[] | undefined,
  parent?: ComponentNode,
): ComponentNode {
  const children = node.children
  if (!children?.length || !accepts(node, parent)) return node
  if (node.id === id) {
    const updated = edit(children)
    return updated ? { ...node, children: updated } : node
  }
  for (let index = 0; index < children.length; index++) {
    const child = children[index]!
    const updated = editContainerChildren(child, id, accepts, edit, node)
    if (updated !== child) {
      const copy = children.slice()
      copy[index] = updated
      return { ...node, children: copy }
    }
  }
  return node
}

/**
 * 建立 Engine
 *
 * 管理不可變樹 歷史與選取
 */
export function createEngine(opts: EngineOptions = {}): HistoryEngine {
  const idFactory = opts.idFactory ?? createId
  const {
    root: initialRoot,
    meta: initialMeta,
    stylesheets: initialStylesheets,
    ...documentFields
  } = opts.doc ?? {
    version: 1 as const,
    root: { id: idFactory(), type: 'section', children: [] },
  }
  let root: ComponentNode = initialRoot
  let meta = initialMeta
  let stylesheets = initialStylesheets
  let selection: string | null = null
  let suspendedSelection: string | null = null
  type GroupSelection = { kind: 'wrap' | 'unwrap'; wrapperId: string; memberId: string }
  // Remember a fallback chosen by navigation until the user selects another component.
  let followedGroups = new WeakSet<GroupSelection>()
  let pendingGroupSelection: GroupSelection | undefined
  type HistoryHints = {
    textEdit?: { delivered: boolean }
    attributePatches?: { forward: AttributePatch[]; backward: AttributePatch[] }
    linkedNavigation?: {
      structure:
        | { insert: Extract<Patch, { type: 'insert' }> }
        | { before: ComponentNode; after: ComponentNode }
      forward: AttributePatch[]
      backward: AttributePatch[]
    }
    reorder?: Reorder
    childPatches?: ChildPatches
    listId?: string
    styleDevice?: ResponsiveDevice | 'all'
    visibilityPatches?: { forward: VisibilityPatch[]; backward: VisibilityPatch[] }
    layerNamePatches?: { forward: LayerNamePatch[]; backward: LayerNamePatch[] }
    layerLockPatches?: { forward: LayerLockPatch[]; backward: LayerLockPatch[] }
  }
  type HistoryFrame = HistoryHints & {
    entry: HistoryEntry
    tree: ComponentNode
    meta: SigilDocMeta | undefined
    stylesheets: SigilDoc['stylesheets']
    groups?: GroupSelection[]
  }
  const initial: HistoryEntry = Object.freeze({ id: 0, kind: 'initial', target: '' })
  const frames: HistoryFrame[] = [{ entry: initial, tree: root, meta, stylesheets }]
  let cursor = 0
  let navigation = 0
  let nextId = 1
  let cachedEntries: readonly HistoryEntry[] | undefined
  const listeners = new Set<(e: EngineEvent) => void>()
  type Change = Omit<HistoryEntry, 'id'>
  type PendingBatch = HistoryHints & {
    change?: Change
    targetId?: string | null
    multiple: boolean
    groups?: GroupSelection[]
  }
  let batch: PendingBatch | null = null
  let lastMerge: { key: string; time: number; before: ComponentNode } | undefined
  const MERGE_MS = 500

  function emit(e: EngineEvent): boolean {
    const startedAt = navigation
    for (const listener of listeners) {
      if (e.type === 'tree' && e.tree !== root) e = { type: 'tree', tree: root }
      listener(e)
      // A subscriber can synchronously jump to another tree, superseding this event.
      if (navigation !== startedAt) return false
      // A nested select has already notified the remaining subscribers.
      if (e.type === 'selection' && e.id !== selection) break
    }
    return true
  }

  function emitHistory(): boolean {
    return emit({ type: 'history', canUndo: cursor > 0, canRedo: cursor + 1 < frames.length })
  }

  function append(change: Change, groups?: GroupSelection[], hints?: HistoryHints): void {
    frames.length = cursor + 1
    const frame: HistoryFrame = {
      tree: root,
      meta,
      stylesheets,
      entry: Object.freeze({ id: nextId++, ...change }),
    }
    if (groups) frame.groups = groups
    if (hints?.textEdit) frame.textEdit = hints.textEdit
    if (hints?.reorder) frame.reorder = hints.reorder
    if (hints?.childPatches) frame.childPatches = hints.childPatches
    if (hints?.attributePatches) frame.attributePatches = hints.attributePatches
    if (hints?.linkedNavigation) frame.linkedNavigation = hints.linkedNavigation
    if (hints?.listId) frame.listId = hints.listId
    if (hints?.styleDevice) frame.styleDevice = hints.styleDevice
    if (hints?.visibilityPatches) frame.visibilityPatches = hints.visibilityPatches
    if (hints?.layerNamePatches) frame.layerNamePatches = hints.layerNamePatches
    if (hints?.layerLockPatches) frame.layerLockPatches = hints.layerLockPatches
    frames.push(frame)
    cursor++
    cachedEntries = undefined
  }

  function record(
    kind: HistoryKind,
    node: ComponentNode | null,
    key?: string,
    before?: ComponentNode,
    effects?: HistoryHints & {
      removed?: string | null
      group?: GroupSelection
    },
  ): boolean {
    const removed = effects?.removed
    if (removed != null || !batch?.change) {
      suspendedSelection = removed ?? null
    }
    const change = node ? describeChange(kind, node) : { kind, target: '' }
    const group = effects?.group
    pendingGroupSelection = group?.kind === 'wrap' ? group : undefined
    if (batch) {
      if (group) (batch.groups ??= []).push(group)
      if (!batch.change) {
        if (effects?.textEdit) batch.textEdit = effects.textEdit
        if (effects?.reorder) batch.reorder = effects.reorder
        if (effects?.childPatches) batch.childPatches = effects.childPatches
        if (effects?.attributePatches) batch.attributePatches = effects.attributePatches
        if (effects?.linkedNavigation) batch.linkedNavigation = effects.linkedNavigation
        if (effects?.listId) batch.listId = effects.listId
        if (effects?.styleDevice) batch.styleDevice = effects.styleDevice
        if (effects?.visibilityPatches) batch.visibilityPatches = effects.visibilityPatches
        if (effects?.layerNamePatches) batch.layerNamePatches = effects.layerNamePatches
        if (effects?.layerLockPatches) batch.layerLockPatches = effects.layerLockPatches
        batch.change = change
        batch.targetId = node?.id ?? null
      } else {
        delete batch.textEdit
        delete batch.reorder
        delete batch.childPatches
        delete batch.attributePatches
        delete batch.linkedNavigation
        delete batch.listId
        delete batch.styleDevice
        delete batch.visibilityPatches
        delete batch.layerNamePatches
        delete batch.layerLockPatches
        batch.multiple = true
        if (batch.targetId !== node?.id) batch.targetId = null
        batch.change =
          batch.targetId && batch.change.kind === kind
            ? change
            : { kind: 'group', target: batch.targetId ? change.target : '' }
      }
      return true
    }
    const now = Date.now()
    if (key && node && lastMerge?.key === key && now - lastMerge.time < MERGE_MS) {
      if (sameSnapshot(lastMerge.before, node)) {
        frames.pop()
        root = frames[--cursor]!.tree
        cachedEntries = undefined
        lastMerge = undefined
      } else {
        const frame = frames[cursor]!
        frame.tree = root
        if (frame.entry.target !== change.target || frame.entry.detail !== change.detail) {
          frame.entry = Object.freeze({ id: frame.entry.id, ...change })
          cachedEntries = undefined
        }
        lastMerge.time = now
      }
    } else {
      append(change, group ? [group] : undefined, effects)
      lastMerge = key && before ? { key, time: now, before } : undefined
    }
    return emitHistory()
  }

  function commitAttributeEdits(
    expectedRoot: ComponentNode,
    edit: ReturnType<typeof planAttributeEdits>,
  ): boolean {
    if (!edit || root !== expectedRoot) return false
    const { tree: updated, forward, backward } = edit
    root = updated
    navigation++
    if (record('update', null, undefined, undefined, { attributePatches: { forward, backward } })) {
      emit(
        root === updated
          ? {
              type: 'tree',
              tree: updated,
              attributeChanges: { from: expectedRoot, patches: forward },
            }
          : { type: 'tree', tree: root },
      )
    }
    return updated === root
  }

  function swapImageSources(
    expectedRoot: ComponentNode,
    first: ReviewedImageSource,
    second: ReviewedImageSource,
    focus?: ImageSourceFocusEdits,
  ): boolean {
    if (root !== expectedRoot || !Array.isArray(first) || !Array.isArray(second)) return false
    const [firstId, firstName, firstSource] = first
    const [secondId, secondName, secondSource] = second
    if (
      firstId === secondId ||
      firstSource === secondSource ||
      typeof firstSource !== 'string' ||
      typeof secondSource !== 'string' ||
      !isMobileImageUrl(firstSource) ||
      !isMobileImageUrl(secondSource)
    )
      return false
    const updates = new Map([
      [firstId, { name: firstName, value: secondSource }],
      [secondId, { name: secondName, value: firstSource }],
    ])
    const editableImages = new Set<string>()
    const edit = planAttributeEdits(
      expectedRoot,
      updates,
      blocksNavigationUpdate,
      (node, key, _value, previous, parent) => {
        if (previous !== (node.id === firstId ? firstSource : secondSource)) return false
        const image = imageForSource(node, key, parent)
        if (focus && image && (image.tagName ?? 'img').toLowerCase() === 'img')
          editableImages.add(image.id)
        return !!image
      },
    )
    return (
      !!edit &&
      commitAttributeEdits(
        expectedRoot,
        addImageSourceFocusEdits(expectedRoot, edit, editableImages, focus),
      )
    )
  }

  function applyLayerNames(
    expectedRoot: ComponentNode,
    names: ReadonlyMap<string, string>,
    parentId?: string,
  ): number {
    if (root !== expectedRoot || !names?.size) return 0
    const path = parentId === undefined ? [expectedRoot] : findComponentPath(expectedRoot, parentId)
    const parent = path.at(-1)
    if (!parent?.children || path.some((node) => node.locked)) return 0

    const pending = new Map(names)
    const forward: LayerNamePatch[] = []
    const backward: LayerNamePatch[] = []
    let target: ComponentNode | null = null
    function rename(node: ComponentNode): ComponentNode {
      const name = pending.get(node.id)
      if (node.locked || name === undefined || !isValidComponentName(name)) return node
      pending.delete(node.id)
      if (name === (node.name ?? '')) return node
      forward.push({ type: 'update', id: node.id, name })
      backward.push({ type: 'update', id: node.id, name: node.name ?? '' })
      target = { ...node, name }
      return target
    }
    function visit(node: ComponentNode): ComponentNode {
      return node.locked || !pending.size ? node : editChildren(rename(node), visit)
    }
    const updated = editChildren(parent, parentId === undefined ? visit : rename)
    if (pending.size || !forward.length || root !== expectedRoot) return 0
    const tree =
      parentId === undefined ? updated : updateAlongPath(expectedRoot, parentId, () => updated)
    root = tree
    navigation++
    if (
      record('rename', forward.length === 1 ? target : null, undefined, undefined, {
        layerNamePatches: { forward, backward },
      })
    ) {
      emit(
        root === tree
          ? { type: 'tree', tree, layerNameChanges: { from: expectedRoot, patches: forward } }
          : { type: 'tree', tree: root },
      )
    }
    return root === tree ? forward.length : 0
  }

  function applyLayerLocks(
    expectedRoot: ComponentNode,
    ids: readonly string[],
    locked: boolean,
    parentId?: string,
  ): number {
    if (root !== expectedRoot || !Array.isArray(ids) || !ids.length || typeof locked !== 'boolean')
      return 0
    const pending = new Set(ids)
    if (pending.size !== ids.length) return 0
    const path = parentId === undefined ? [expectedRoot] : findComponentPath(expectedRoot, parentId)
    const parent = path.at(-1)
    if (!parent?.children || path.some((node) => node.locked)) return 0

    const patches: LayerLockPatch[] = []
    let target: ComponentNode | null = null
    function change(node: ComponentNode): ComponentNode {
      if (!pending.delete(node.id) || !!node.locked === locked) return node
      patches.push({ type: 'update', id: node.id, locked })
      target = updateNode(node, node.id, { locked })
      return target
    }
    function visit(node: ComponentNode): ComponentNode {
      if (!pending.size) return node
      const updated = change(node)
      return node.locked ? updated : editChildren(updated, visit)
    }
    const next = editChildren(parent, parentId === undefined ? visit : change)
    if (pending.size || !patches.length || root !== expectedRoot) return 0

    const tree = parentId === undefined ? next : updateAlongPath(expectedRoot, parentId, () => next)
    root = tree
    navigation++
    const backward = patches.map((patch) => ({ ...patch, locked: !locked }))
    if (
      record(
        locked ? 'lock' : 'unlock',
        patches.length === 1 ? target : null,
        undefined,
        undefined,
        {
          layerLockPatches: { forward: patches, backward },
        },
      )
    )
      emit(
        root === tree
          ? { type: 'tree', tree, layerLockChanges: { from: expectedRoot, patches } }
          : { type: 'tree', tree: root },
      )
    return root === tree ? patches.length : 0
  }

  function navigationEvent(
    tree: ComponentNode,
    from: ComponentNode,
    hint: NonNullable<HistoryHints['linkedNavigation']>,
    forward: boolean,
  ): Extract<EngineEvent, { type: 'tree' }> {
    const { structure } = hint
    const anchors = forward ? hint.forward : hint.backward
    if ('insert' in structure) {
      const { insert } = structure
      return {
        type: 'tree',
        tree,
        linkedNavigationChanges: {
          from,
          parentId: insert.parentId,
          structure: forward ? insert : { type: 'remove', id: insert.node.id },
          anchors,
        },
      }
    }
    const node = forward ? structure.after : structure.before
    return {
      type: 'tree',
      tree,
      linkedNavigationUpdate: {
        from,
        structure: { type: 'replace', id: node.id, node },
        anchors,
      },
    }
  }

  function navigate(index: number): boolean {
    if (batch || index === cursor || index < 0 || index >= frames.length) return false
    lastMerge = undefined
    pendingGroupSelection = undefined
    const from = cursor
    const previous = root
    const previousMeta = meta
    const previousStylesheets = stylesheets
    cursor = index
    navigation++
    root = frames[index]!.tree
    meta = frames[index]!.meta
    stylesheets = frames[index]!.stylesheets
    const previousSelection = selection
    let candidate = suspendedSelection ?? selection
    const forward = index > from
    function follow(group: GroupSelection): void {
      const removingWrapper = forward === (group.kind === 'unwrap')
      if (removingWrapper && candidate === group.wrapperId) {
        candidate = group.memberId
        followedGroups.add(group)
      } else if (!removingWrapper && candidate === group.memberId && followedGroups.has(group)) {
        candidate = group.wrapperId
      }
    }
    if (candidate !== null) {
      for (let i = from; i !== index; i += forward ? 1 : -1) {
        const groups = frames[forward ? i + 1 : i]!.groups
        if (!groups) continue
        if (forward) groups.forEach(follow)
        else for (let j = groups.length - 1; j >= 0; j--) follow(groups[j]!)
      }
    }
    const nextSelection = candidate !== null && findNode(root, candidate) ? candidate : null
    const suspended = nextSelection === null ? candidate : null
    suspendedSelection = suspended
    selection = nextSelection
    const adjacent = Math.abs(from - index) === 1 ? frames[Math.max(from, index)] : undefined
    const reorder = adjacent?.reorder
    const event: EngineEvent = { type: 'tree', tree: root }
    if (reorder) {
      event.reorderedChildren = {
        from: previous,
        parentId: reorder.parentId,
        moves: forward ? reorder.forward : reorder.backward,
      }
    } else if (adjacent?.linkedNavigation) {
      Object.assign(event, navigationEvent(root, previous, adjacent.linkedNavigation, forward))
    } else if (adjacent?.childPatches) {
      event.childChanges = {
        from: previous,
        parentIds: adjacent.childPatches.parentIds,
        patches: forward ? adjacent.childPatches.forward : adjacent.childPatches.backward,
      }
    } else if (adjacent?.textEdit?.delivered) {
      event.textChanges = { from: previous, patches: historyTextPatches(previous, root) }
    } else if (adjacent?.attributePatches) {
      event.attributeChanges = {
        from: previous,
        patches: forward ? adjacent.attributePatches.forward : adjacent.attributePatches.backward,
      }
    } else if (adjacent?.styleDevice) {
      event.styleChanges = {
        from: previous,
        patches: historyStylePatches(previous, root, adjacent.styleDevice),
      }
    } else if (adjacent?.layerNamePatches) {
      const { layerNamePatches } = adjacent
      event.layerNameChanges = {
        from: previous,
        patches: forward ? layerNamePatches.forward : layerNamePatches.backward,
      }
    } else if (adjacent?.visibilityPatches) {
      const { visibilityPatches } = adjacent
      event.visibilityChanges = {
        from: previous,
        patches: forward ? visibilityPatches.forward : visibilityPatches.backward,
      }
    } else if (adjacent?.layerLockPatches) {
      const { layerLockPatches } = adjacent
      event.layerLockChanges = {
        from: previous,
        patches: forward ? layerLockPatches.forward : layerLockPatches.backward,
      }
    } else if (adjacent?.listId) {
      const patches = listPatches(
        findNode(previous, adjacent.listId)!,
        findNode(root, adjacent.listId)!,
      )
      if (patches) event.listChanges = { from: previous, patches }
    }
    if (root !== previous && !emit(event)) return true
    if (meta !== previousMeta && !emit({ type: 'metadata' })) return true
    if (stylesheets !== previousStylesheets && !emit({ type: 'stylesheets' })) return true
    if (
      previousSelection !== nextSelection &&
      selection === nextSelection &&
      suspendedSelection === suspended &&
      !emit({ type: 'selection', id: nextSelection })
    )
      return true
    emitHistory()
    return true
  }

  function beforeIdOf(parentId: string, index?: number): string | null {
    if (index === undefined) return null
    const parent = findNode(root, parentId)
    const children = parent?.children ?? []
    return index < children.length ? (children[index]?.id ?? null) : null
  }

  function applyChildEdit(
    edit: ChildEdit | undefined,
    targetId: string,
    index: number,
    kind: 'move' | 'insert',
  ): boolean {
    if (!edit) return false
    const previous = root
    root = edit.tree
    navigation++
    const event: EngineEvent = { type: 'tree', tree: root }
    const hints: HistoryHints = {}
    if ('reordered' in edit.effects) {
      hints.reorder = edit.effects.reordered
      event.reorderedChildren = {
        from: previous,
        parentId: targetId,
        moves: hints.reorder.forward,
      }
    } else {
      hints.childPatches = edit.effects.patches
      event.childChanges = {
        from: previous,
        parentIds: hints.childPatches.parentIds,
        patches: hints.childPatches.forward,
      }
    }
    if (record(kind, edit.members[0]!, undefined, undefined, hints)) {
      emit(root === edit.tree ? event : { type: 'tree', tree: root })
    }
    if (root === edit.tree) return true
    if (root === previous) return false
    const current = findNode(root, targetId)?.children
    return !!current && edit.members.every((node, i) => current[index + i]?.id === node.id)
  }

  function wrapChildren(
    parentId: string,
    ids: readonly string[],
    wrapper: ComponentNode,
    allowGaps: boolean,
  ): void {
    if (!ids.length || !wrapper.id || wrapper.children?.length || findNode(root, wrapper.id)) return
    let group: ComponentNode | undefined
    let beforeIds: string[] | undefined
    const previous = root
    const updated = editContainerChildren(
      root,
      parentId,
      (node) =>
        !node.locked && !node.shortcode && node.type !== 'shortcode' && node.type !== 'rich-text',
      (children) => {
        const first = children.findIndex((child) => child.id === ids[0])
        if (first < 0) return
        const members: ComponentNode[] = []
        const skipped: ComponentNode[] = []
        let end = first
        for (; end < children.length; end++) {
          const child = children[end]!
          if (child.locked) return
          if (child.id === ids[members.length]) {
            members.push(child)
            if (members.length === ids.length) break
          } else if (allowGaps) skipped.push(child)
          else return
        }
        if (members.length !== ids.length) return
        group = { ...wrapper, children: members }
        if (skipped.length) beforeIds = children.slice(first, end + 1).map((child) => child.id)
        return [...children.slice(0, first), group, ...skipped, ...children.slice(end + 1)]
      },
    )
    if (!group) return
    root = updated
    navigation++
    const origin =
      selection !== null && ids.includes(selection)
        ? { kind: 'wrap' as const, wrapperId: wrapper.id, memberId: selection }
        : undefined
    if (!record('wrap', group, undefined, undefined, origin ? { group: origin } : undefined)) return
    emit(
      root === updated
        ? {
            type: 'tree',
            tree: root,
            wrappedChildren: {
              from: previous,
              parentId,
              wrapper: group,
              ...(beforeIds && { beforeIds }),
            },
          }
        : { type: 'tree', tree: root },
    )
  }

  function applyLayerVisibility(
    expectedRoot: ComponentNode,
    ids: readonly string[],
    edit: LayerVisibilityEdit,
    parentId?: string,
  ): number {
    if (root !== expectedRoot || !Array.isArray(ids) || !ids.length || !edit) return 0
    const { hidden, devices } = edit
    if (
      (hidden !== undefined && typeof hidden !== 'boolean') ||
      (devices !== undefined &&
        (!devices ||
          typeof devices !== 'object' ||
          Object.entries(devices).some(
            ([device, value]) =>
              !DEVICES.some((key) => key === device) || typeof value !== 'boolean',
          )))
    )
      return 0
    if (hidden === undefined && (!devices || !Object.keys(devices).length)) return 0
    const visibility = { hidden, devices }
    const pending = new Set(ids)
    if (pending.size !== ids.length) return 0
    const path = parentId === undefined ? [expectedRoot] : findComponentPath(expectedRoot, parentId)
    const parent = path.at(-1)
    if (!parent?.children || path.some((node) => node.locked)) return 0

    const forward: VisibilityPatch[] = []
    const backward: VisibilityPatch[] = []
    let target: ComponentNode | null = null
    function presentation(node: ComponentNode): VisibilityPatch {
      return { type: 'update', id: node.id, hidden: !!node.hidden, hiddenOn: node.hiddenOn ?? [] }
    }
    function change(node: ComponentNode): ComponentNode {
      if (node.locked || !pending.delete(node.id)) return node
      const planned = planLayerVisibility(node, visibility)
      if (!planned) return node
      const changed = { ...node }
      if (planned.hidden) changed.hidden = true
      else delete changed.hidden
      if (planned.hiddenOn.length) changed.hiddenOn = planned.hiddenOn
      else delete changed.hiddenOn
      backward.push(presentation(node))
      forward.push(presentation(changed))
      target = changed
      return changed
    }
    function visit(node: ComponentNode): ComponentNode {
      return node.locked || !pending.size ? node : editChildren(change(node), visit)
    }
    const updated = editChildren(parent, parentId === undefined ? visit : change)
    if (pending.size || !forward.length || root !== expectedRoot) return 0

    const tree =
      parentId === undefined ? updated : updateAlongPath(expectedRoot, parentId, () => updated)
    root = tree
    navigation++
    if (
      record('visibility', forward.length === 1 ? target : null, undefined, undefined, {
        visibilityPatches: { forward, backward },
      })
    ) {
      emit(
        root === tree
          ? { type: 'tree', tree, visibilityChanges: { from: expectedRoot, patches: forward } }
          : { type: 'tree', tree: root },
      )
    }
    return root === tree ? forward.length : 0
  }

  function historyIndex(id: number): number {
    if (!Number.isSafeInteger(id)) return -1
    let low = 0,
      high = frames.length - 1
    while (low <= high) {
      const mid = Math.floor((low + high) / 2),
        entryId = frames[mid]!.entry.id
      if (entryId === id) return mid
      if (entryId < id) low = mid + 1
      else high = mid - 1
    }
    return -1
  }

  function planRestoredComponent(target: ComponentNode, fields: RestoreComponentChanges) {
    if (!fields || typeof fields !== 'object') return
    const updated = { ...target }
    const patch: Extract<Patch, { type: 'update' }> = { type: 'update', id: target.id }
    for (const field of ['content', 'name', 'className'] as const) {
      if (!Object.hasOwn(fields, field)) continue
      const value = fields[field]
      if (value !== undefined && typeof value !== 'string') return
      if (field === 'content' && (target.shortcode || target.contentsSource)) return
      const legacyClass =
        field === 'className' &&
        Object.keys(target.attributes ?? {}).some((name) => htmlAttributeName(name) === 'class')
      if (target[field] === value && !legacyClass) continue
      if (legacyClass) {
        patch.removeAttributes = ['class']
        updateAttributes(updated, undefined, patch.removeAttributes)
      }
      if (value === undefined) delete updated[field]
      else updated[field] = value
      patch[field] = value ?? ''
    }
    for (const device of DEVICES) {
      const edit = fields.styleLayers?.[device]
      if (!edit) continue
      const previous = deviceLayer(target, device)
      const restored = restoreStyleLayer(previous, edit)
      if (sameValue(previous ?? {}, restored, true)) continue
      const hasStyle = Object.keys(restored).length > 0
      if (device === 'desktop') {
        if (hasStyle) updated.style = restored
        else delete updated.style
      } else {
        const responsiveStyles = { ...updated.responsiveStyles }
        if (hasStyle) responsiveStyles[device] = restored
        else delete responsiveStyles[device]
        if (Object.keys(responsiveStyles).length) updated.responsiveStyles = responsiveStyles
        else delete updated.responsiveStyles
      }
    }
    const [stylePatch] = historyStylePatches(target, updated, 'all')
    const fieldsChanged = Object.keys(patch).length > 2
    if (!stylePatch && !fieldsChanged) return
    if (stylePatch) Object.assign(patch, stylePatch)
    const styleOnly = !!stylePatch && !fieldsChanged
    const kind = styleOnly ? 'style' : stylePatch ? 'update' : updateKind(fields)
    return { updated, patch, kind, styleOnly }
  }

  function restoreComponentChanges(
    expectedRoot: ComponentNode,
    id: string,
    fields: RestoreComponentChanges,
  ) {
    if (root !== expectedRoot) return false
    const path = findComponentPath(root, id)
    const target = path.at(-1)
    if (!target || path.some((node) => node.locked)) return false
    const planned = planRestoredComponent(target, fields)
    if (!planned || root !== expectedRoot) return false
    const { updated, patch, kind, styleOnly } = planned
    const next = updateAlongPath(root, id, () => updated)
    root = next
    navigation++
    return (
      record(kind, updated, undefined, undefined, styleOnly ? { styleDevice: 'all' } : undefined) &&
      root === next &&
      emit({ type: 'patch', patch }) &&
      root === next
    )
  }

  function planPageMetadata(previous: SigilDocMeta | undefined, patch: PageMetadataPatch) {
    if (!patch || typeof patch !== 'object') return
    const next = { ...previous }
    for (const field of ['seoTitle', 'description', 'shareImageAlt'] as const) {
      if (!Object.hasOwn(patch, field)) continue
      const value = patch[field]
      if (value !== undefined && !isPageMetadataText(field, value)) return
      if (value?.trim()) next[field] = value.trim()
      else delete next[field]
    }
    for (const field of ['canonicalUrl', 'shareImageUrl'] as const) {
      if (!Object.hasOwn(patch, field)) continue
      const value = patch[field]
      if (value !== undefined && typeof value !== 'string') return
      const input = value?.trim()
      if (!input) {
        delete next[field]
        continue
      }
      const url = readPageMetadataUrl(input)
      if (!url) return
      next[field] = url
    }
    if (Object.hasOwn(patch, 'icon')) {
      if (patch.icon === undefined) delete next.icon
      else if (readPageIcon(patch.icon)) next.icon = patch.icon
      else return
    }
    if (Object.hasOwn(patch, 'language')) {
      if (patch.language !== undefined && typeof patch.language !== 'string') return
      const language = patch.language?.trim()
      if (language && !isPageLanguageTag(language)) return
      if (language) next.language = language
      else delete next.language
    }
    if (Object.hasOwn(patch, 'direction')) {
      if (patch.direction === undefined) delete next.direction
      else if (isPageDirection(patch.direction)) next.direction = patch.direction
      else return
    }
    if (sameValue(previous ?? {}, next)) return
    return { updated: Object.keys(next).length ? next : undefined }
  }

  function copyStylesheets(sheets: PageFieldEdits['stylesheets']) {
    if (!Array.isArray(sheets)) return
    const ids = new Set<string>()
    const copy: NonNullable<SigilDoc['stylesheets']> = []
    for (const sheet of sheets) {
      if (
        !sheet ||
        typeof sheet.id !== 'string' ||
        !sheet.id.trim() ||
        typeof sheet.rules !== 'string' ||
        ids.has(sheet.id)
      )
        return
      ids.add(sheet.id)
      copy.push({ id: sheet.id, rules: sheet.rules })
    }
    return copy
  }

  function planPageFieldRestore(
    expected: Pick<SigilDoc, 'root' | 'meta' | 'stylesheets'>,
    changes: PageFieldEdits,
    structure?: Pick<PageEdits, 'moves' | 'removals' | 'insertions'>,
  ) {
    const { root: previous, meta: previousMeta } = expected
    if (root !== previous || meta !== previousMeta) return
    const pending = new Map(changes.components)
    const metadata = changes.metadata && planPageMetadata(previousMeta, changes.metadata)
    if (changes.metadata && !metadata) return
    const previousStylesheets = stylesheets
    let nextStylesheets = previousStylesheets
    if (changes.stylesheets !== undefined) {
      if (previousStylesheets !== expected.stylesheets) return
      const copy = copyStylesheets(changes.stylesheets)
      if (!copy) return
      if (!sameValue(previousStylesheets ?? [], copy)) nextStylesheets = copy
    }
    function visit(node: ComponentNode): ComponentNode {
      if (!pending.size || node.locked) return node
      const fields = pending.get(node.id)
      const planned = fields && planRestoredComponent(node, fields)
      if (planned) pending.delete(node.id)
      return editChildren(planned?.updated ?? node, visit)
    }
    let tree = visit(previous)
    if (pending.size) return
    for (const move of structure?.moves ?? []) {
      if (
        !move ||
        typeof move.sourceId !== 'string' ||
        typeof move.id !== 'string' ||
        typeof move.parentId !== 'string'
      )
        return
      const edit = planMoveChildren(tree, move.sourceId, [move.id], move.parentId, move.index)
      if (!edit) return
      tree = edit.tree
    }
    for (const removal of structure?.removals ?? []) {
      if (!removal || typeof removal.parentId !== 'string' || typeof removal.id !== 'string') return
      const edit = planRemoveChildren(tree, removal.parentId, [removal.id])
      if (!edit) return
      tree = edit.tree
    }
    for (const insertion of structure?.insertions ?? []) {
      if (!insertion?.node || typeof insertion.parentId !== 'string') return
      const edit = planInsertChildren(tree, insertion.parentId, [insertion.node], insertion.index)
      if (!edit) return
      tree = edit.tree
    }
    if (
      (!metadata && tree === previous && nextStylesheets === previousStylesheets) ||
      root !== previous ||
      meta !== previousMeta ||
      stylesheets !== previousStylesheets
    )
      return
    return { tree, nextMeta: metadata ? metadata.updated : previousMeta, nextStylesheets }
  }

  function projectPageEdits(
    expected: Pick<SigilDoc, 'root' | 'meta' | 'stylesheets'>,
    changes: PageFieldEdits,
    structure?: Pick<PageEdits, 'moves' | 'removals' | 'insertions'>,
  ) {
    const planned = planPageFieldRestore(expected, changes, structure)
    if (!planned) return
    const { tree, nextMeta, nextStylesheets } = planned
    return {
      ...documentFields,
      ...(nextMeta && { meta: nextMeta }),
      ...(nextStylesheets && { stylesheets: nextStylesheets }),
      root: tree,
    }
  }

  function commitPageEdits(
    expected: Pick<SigilDoc, 'root' | 'meta' | 'stylesheets'>,
    changes: PageFieldEdits,
    structure?: Pick<PageEdits, 'moves' | 'removals' | 'insertions'>,
  ): boolean {
    const planned = planPageFieldRestore(expected, changes, structure)
    if (!planned) return false
    const { tree, nextMeta, nextStylesheets } = planned
    const previous = root
    const previousMeta = meta
    const previousStylesheets = stylesheets
    root = tree
    meta = nextMeta
    stylesheets = nextStylesheets
    navigation++
    if (!record('group', null) || root !== tree || meta !== nextMeta) return false
    if (tree !== previous && !emit({ type: 'tree', tree })) return false
    if (nextMeta !== previousMeta && !emit({ type: 'metadata' })) return false
    if (nextStylesheets !== previousStylesheets && !emit({ type: 'stylesheets' })) return false
    return root === tree && meta === nextMeta && stylesheets === nextStylesheets
  }

  return {
    getTree() {
      return root
    },
    toJSON() {
      return { ...documentFields, ...(meta && { meta }), ...(stylesheets && { stylesheets }), root }
    },
    updateStylesheets(expected, next) {
      if (stylesheets !== expected) return false
      const updated = copyStylesheets(next)
      if (!updated) return false
      if (stylesheets !== expected || sameValue(stylesheets ?? [], updated)) return false
      stylesheets = updated
      navigation++
      return record('style', null) && emit({ type: 'stylesheets' }) && stylesheets === updated
    },
    updatePageMetadata(expected, patch) {
      if (meta !== expected) return false
      const planned = planPageMetadata(meta, patch)
      if (!planned || meta !== expected) return false
      const { updated } = planned
      meta = updated
      navigation++
      return record('page-metadata', null) && emit({ type: 'metadata' }) && meta === updated
    },
    previewPageFields: projectPageEdits,
    restorePageFields: commitPageEdits,
    previewPageEdits(expected, changes) {
      if (
        !Array.isArray(changes?.insertions) ||
        (changes.moves !== undefined && !Array.isArray(changes.moves)) ||
        (changes.removals !== undefined && !Array.isArray(changes.removals)) ||
        stylesheets !== expected.stylesheets
      )
        return
      return projectPageEdits(expected, changes, changes)
    },
    applyPageEdits(expected, changes) {
      if (
        !Array.isArray(changes?.insertions) ||
        (changes.moves !== undefined && !Array.isArray(changes.moves)) ||
        (changes.removals !== undefined && !Array.isArray(changes.removals)) ||
        stylesheets !== expected.stylesheets
      )
        return false
      return commitPageEdits(expected, changes, changes)
    },
    getSelection() {
      return selection
    },

    insert(parentId, node, index) {
      const beforeId = beforeIdOf(parentId, index)
      const prev = root
      root = insertNode(root, parentId, node, index)
      if (root === prev) return node.id
      if (!record('insert', node)) return node.id
      emit({ type: 'patch', patch: { type: 'insert', parentId, beforeId, node } })
      return node.id
    },

    remove(id) {
      const node = findNode(root, id)
      if (!node || node.locked || node === root) return
      root = removeNode(root, id)
      const lost = selection !== null && findNode(node, selection) ? selection : null
      if (lost !== null) selection = null
      if (!record('remove', node, undefined, undefined, { removed: lost })) return
      if (!emit({ type: 'patch', patch: { type: 'remove', id } })) return
      if (lost && selection === null) emit({ type: 'selection', id: null })
    },

    update(id, patch) {
      const node = findNode(root, id)
      if (!node) return
      if (node.locked) {
        // 鎖定時只允許圖層狀態
        const keys = Object.keys(patch)
        const ok = keys.every((k) => k === 'locked' || k === 'hidden' || k === 'name')
        if (!ok) return
      }
      const tagChanged = patch.tagName !== undefined && patch.tagName !== node.tagName
      if (patch.tagName !== undefined && !tagChanged && Object.keys(patch).length === 1) return
      const replaceChildren = patch.children !== undefined
      const updated = updateNode(node, id, patch)
      if (sameSnapshot(node, updated)) return
      const previous = root
      root = updateAlongPath(root, id, (current) =>
        current === node ? updated : updateNode(current, id, patch),
      )
      const keys = Object.keys(patch)
      const listEdits =
        keys.length === 1 && (tagChanged || replaceChildren)
          ? listPatches(node, updated)
          : undefined
      const editedTree = root
      const field =
        keys.length === 1 && (keys[0] === 'content' || keys[0] === 'className') ? keys[0] : null
      const lostSelection =
        replaceChildren &&
        selection !== null &&
        selection !== id &&
        !!findNode(node, selection) &&
        !findNode(updated, selection)
          ? selection
          : null
      if (lostSelection !== null) selection = null
      if (
        !record(updateKind(patch), updated, field ? id + ':' + field : undefined, node, {
          removed: lostSelection,
          listId: listEdits ? id : undefined,
        })
      )
        return
      if (listEdits) {
        if (
          !emit(
            root === editedTree
              ? { type: 'tree', tree: root, listChanges: { from: previous, patches: listEdits } }
              : { type: 'tree', tree: root },
          )
        )
          return
        if (lostSelection && selection === null) emit({ type: 'selection', id: null })
        return
      }
      if (
        replaceChildren ||
        (tagChanged && (node.shortcode || patch.shortcode || patch.type !== undefined))
      ) {
        if (!emit({ type: 'patch', patch: { type: 'replace', id, node: updated } })) return
        if (lostSelection && selection === null) emit({ type: 'selection', id: null })
        return
      }
      const p: Extract<Patch, { type: 'update' }> = { type: 'update', id }
      if (tagChanged) p.tagName = patch.tagName
      if (patch.attributes) p.attrs = patch.attributes
      if (patch.removeAttributes?.length) p.removeAttributes = patch.removeAttributes
      if (patch.style) p.style = patch.style
      if (patch.responsiveStyles !== undefined) p.responsiveStyles = patch.responsiveStyles
      if (patch.appendStyleDeclarations) p.appendStyleDeclarations = true
      if (patch.content !== undefined) p.content = patch.content
      if (patch.className !== undefined) p.className = patch.className
      if (patch.shortcode !== undefined) p.shortcode = patch.shortcode
      if (patch.name !== undefined) p.name = patch.name
      if (patch.locked !== undefined) p.locked = patch.locked
      if (patch.hidden !== undefined) p.hidden = patch.hidden
      if (patch.hiddenOn !== undefined) p.hiddenOn = updated.hiddenOn ?? []
      emit({ type: 'patch', patch: p })
    },

    restoreComponentFields: restoreComponentChanges,
    restoreComponentChanges,

    updateTextContents(updates) {
      if (!updates.size) return
      const patches: TextPatch[] = []
      function visit(node: ComponentNode): ComponentNode {
        if (node.locked || node.shortcode || node.type === 'shortcode' || node.type === 'rich-text')
          return node
        let next = node
        const content = updates.get(node.id)
        if (typeof content === 'string' && content !== (node.content ?? '')) {
          next = { ...node, content }
          patches.push({ type: 'update', id: node.id, content })
        }
        return editChildren(next, visit)
      }
      const previous = root
      const updated = visit(previous)
      if (updated === previous) return
      root = updated
      navigation++
      // A history subscriber can undo before the forward text changes reach the canvas.
      const textEdit = { delivered: false }
      if (!record('replace-text', updated, undefined, undefined, { textEdit })) return
      const delivered = emit(
        root === updated
          ? { type: 'tree', tree: updated, textChanges: { from: previous, patches } }
          : { type: 'tree', tree: root },
      )
      textEdit.delivered = delivered && root === updated
    },

    updateHeadingLevels(expectedRoot, levels) {
      if (root !== expectedRoot || !levels?.size) return false
      const pending = new Map(levels)
      if ([...pending.values()].some((level) => !Number.isInteger(level) || level < 1 || level > 6))
        return false
      let target: ComponentNode | null = null
      let valid = true
      function visit(node: ComponentNode): ComponentNode {
        if (!valid || blocksNavigationUpdate(node)) return node
        const level = pending.get(node.id)
        let next = node
        if (level !== undefined) {
          if (
            !/^h[1-6]$/i.test(node.tagName ?? '') ||
            Object.keys(node.attributes ?? {}).some((key) => /^(role|aria-level)$/i.test(key))
          ) {
            valid = false
            return node
          }
          pending.delete(node.id)
          if (node.tagName !== 'h' + level) {
            next = { ...node, tagName: 'h' + level }
            target ??= next
          }
        }
        return editChildren(next, visit)
      }
      const updated = visit(expectedRoot)
      if (!valid || pending.size || updated === expectedRoot || root !== expectedRoot) return false
      root = updated
      navigation++
      if (record('update', target)) emit({ type: 'tree', tree: root })
      return root === updated
    },

    updateLinkAttributes(expectedRoot, updates) {
      if (root !== expectedRoot || !updates.size) return false
      return commitAttributeEdits(expectedRoot, planLinkAttributes(expectedRoot, updates))
    },

    updateImageAltTexts(expectedRoot, updates) {
      if (root !== expectedRoot || !updates.size) return false
      return commitAttributeEdits(expectedRoot, planImageAltAttributes(expectedRoot, updates))
    },

    updateFormFieldSettings(expectedRoot, updates) {
      if (root !== expectedRoot || !updates.size) return false
      return commitAttributeEdits(expectedRoot, planFormFieldSettings(expectedRoot, updates))
    },

    updateLinkDestinations(expectedRoot, updates) {
      if (root !== expectedRoot || !updates.size) return false
      const edit = planAttributeEdits(
        expectedRoot,
        updates,
        blocksNavigationUpdate,
        (node, key, value, previous) =>
          key === 'href' &&
          node.tagName?.toLowerCase() === 'a' &&
          previous !== undefined &&
          isLinkDestination(value),
      )
      return commitAttributeEdits(expectedRoot, edit)
    },

    updateLinkOpenings(expectedRoot, ids, mode) {
      if (root !== expectedRoot || !ids.size || (mode !== 'new-tab' && mode !== 'same-tab'))
        return false
      return commitAttributeEdits(expectedRoot, planLinkOpenings(expectedRoot, ids, mode))
    },

    replaceImageSources(expectedRoot, source, replacement, targets, focus) {
      if (root !== expectedRoot) return false
      return commitAttributeEdits(
        expectedRoot,
        planImageSourceEdits(expectedRoot, source, replacement, targets, focus),
      )
    },

    swapImageSources,
    swapImageSourcesWithFocus: swapImageSources,

    replaceImageSourceWithAlt(expectedRoot, source, replacement, target, alt, focus) {
      if (root !== expectedRoot || !alt || typeof alt.value !== 'string') return false
      return commitAttributeEdits(
        expectedRoot,
        planImageSourceEdits(expectedRoot, source, replacement, new Map([target]), focus, alt),
      )
    },

    insertLinkedNavigation(expectedRoot, parentId, index, nav, anchors) {
      if (
        root !== expectedRoot ||
        nav.tagName?.toLowerCase() !== 'nav' ||
        nav.shortcode ||
        nav.type === 'rich-text' ||
        nav.type === 'shortcode'
      )
        return false
      const path = findComponentPath(root, parentId)
      if (
        !path.length ||
        path.some(
          (node) =>
            node.shortcode || node.type === 'shortcode' || node.type === 'rich-text' || node.locked,
        )
      )
        return false
      for (const edit of anchors.values())
        if (typeof edit.name !== 'string' || edit.name.toLowerCase() !== 'id') return false
      const ids = planLinkAttributes(expectedRoot, anchors)
      if (!ids) return false
      const edit = planInsertChildren(ids.tree, parentId, [nav], index)
      if (!edit || !('patches' in edit.effects) || root !== expectedRoot) return false
      const insert = edit.effects.patches.forward[0]
      if (insert?.type !== 'insert') return false
      root = edit.tree
      navigation++
      const linkedNavigation = {
        structure: { insert },
        forward: ids.forward,
        backward: ids.backward,
      }
      if (record('insert', nav, undefined, undefined, { linkedNavigation })) {
        emit(
          root === edit.tree
            ? navigationEvent(root, expectedRoot, linkedNavigation, true)
            : { type: 'tree', tree: root },
        )
      }
      return root === edit.tree
    },

    updateLinkedNavigation(expectedRoot, nav, anchors) {
      if (root !== expectedRoot || nav.tagName?.toLowerCase() !== 'nav') return false
      const path = findComponentPath(root, nav.id)
      const before = path.at(-1)
      if (!before || before.tagName?.toLowerCase() !== 'nav' || path.some(blocksNavigationUpdate))
        return false
      if (!uniqueSubtreeIds(root, [nav], before)) return false
      function protectedBranch(node: ComponentNode): boolean {
        return (
          blocksNavigationUpdate(node) ||
          anchors.has(node.id) ||
          !!node.children?.some(protectedBranch)
        )
      }
      if (protectedBranch(before) || protectedBranch(nav)) return false
      for (const edit of anchors.values())
        if (typeof edit.name !== 'string' || edit.name.toLowerCase() !== 'id') return false
      const ids = planLinkAttributes(expectedRoot, anchors, blocksNavigationUpdate)
      if (!ids || root !== expectedRoot) return false
      const replace = !sameSnapshot(before, nav)
      if (!replace && !ids.forward.length) return false
      const tree = replace ? updateAlongPath(ids.tree, nav.id, () => nav) : ids.tree
      const lost =
        selection && findNode(before, selection) && !findNode(nav, selection) ? selection : null
      if (lost) selection = null
      root = tree
      navigation++
      const patches = { forward: ids.forward, backward: ids.backward }
      const linkedNavigation = { structure: { before, after: nav }, ...patches }
      const hints = replace ? { linkedNavigation } : { attributePatches: patches }
      if (record('update', nav, undefined, undefined, { ...hints, removed: lost })) {
        const event: EngineEvent =
          root !== tree
            ? { type: 'tree', tree: root }
            : replace
              ? navigationEvent(root, expectedRoot, linkedNavigation, true)
              : {
                  type: 'tree',
                  tree,
                  attributeChanges: { from: expectedRoot, patches: ids.forward },
                }
        if (emit(event) && lost && selection === null) emit({ type: 'selection', id: null })
      }
      return root === tree
    },

    updateStyles(updates, device) {
      if (!DEVICES.includes(device)) throw new RangeError('Unsupported responsive device')
      if (!updates.size) return 0
      const changedLayers = new Map<string, Style | undefined>()
      let target: ComponentNode | null = null
      const patches: StylePatch[] = []
      function visit(node: ComponentNode): ComponentNode {
        if (node.locked) return node
        let next = node
        const declarations = updates.get(node.id)
        if (declarations && Object.keys(declarations).length) {
          const patch = appendDeclarations({ ...declarations }, device)
          const updated = updateNode(node, node.id, patch)
          if (!sameSnapshot(node, updated)) {
            next = updated
            target = updated
            patches.push({ type: 'update', id: node.id, ...patch })
            changedLayers.set(node.id, deviceLayer(updated, device))
          }
        }
        return editChildren(next, visit)
      }
      const previous = root
      const updated = visit(root)
      if (updated === previous) return 0
      root = updated
      navigation++
      if (
        record('style', patches.length === 1 ? target : null, undefined, undefined, {
          styleDevice: device,
        })
      ) {
        emit(
          root === updated
            ? { type: 'tree', tree: updated, styleChanges: { from: previous, patches } }
            : { type: 'tree', tree: root },
        )
      }
      if (root === updated) return patches.length
      if (root === previous) return 0
      // Listeners may navigate or replace layers before the caller receives its result.
      let retained = 0
      function check(node: ComponentNode) {
        if (
          changedLayers.has(node.id) &&
          sameValue(deviceLayer(node, device), changedLayers.get(node.id), true)
        )
          retained++
        node.children?.forEach(check)
      }
      check(root)
      return retained
    },

    updateStyleLayers(expectedRoot, updates) {
      if (root !== expectedRoot || !updates.size) return false
      let matched = 0
      const patches: StylePatch[] = []
      function visit(node: ComponentNode): ComponentNode {
        if (node.locked) return node
        const edit = updates.get(node.id)
        let next = node
        if (edit) {
          matched++
          const patch: Omit<StylePatch, 'type' | 'id'> = { appendStyleDeclarations: true }
          if (edit.style && Object.keys(edit.style).length) patch.style = { ...edit.style }
          for (const breakpoint of ['tablet', 'mobile'] as const) {
            const style = edit.responsiveStyles?.[breakpoint]
            if (style && Object.keys(style).length)
              (patch.responsiveStyles ??= {})[breakpoint] = { ...style }
          }
          const updated = updateNode(node, node.id, patch)
          if (!sameSnapshot(node, updated)) {
            next = updated
            patches.push({ type: 'update', id: node.id, ...patch })
          }
        }
        return editChildren(next, visit)
      }
      const next = visit(expectedRoot)
      if (root !== expectedRoot || matched !== updates.size || next === expectedRoot) return false
      root = next
      navigation++
      if (record('style', null, undefined, undefined, { styleDevice: 'all' })) {
        emit(
          root === next
            ? { type: 'tree', tree: next, styleChanges: { from: expectedRoot, patches } }
            : { type: 'tree', tree: root },
        )
      }
      return root === next
    },

    updateDeviceVisibility(expectedRoot, parentId, ids, visible) {
      return typeof parentId === 'string'
        ? applyLayerVisibility(expectedRoot, ids, { devices: visible }, parentId)
        : 0
    },
    updateLayerVisibility(expectedRoot, parentId, ids, edit) {
      return typeof parentId === 'string'
        ? applyLayerVisibility(expectedRoot, ids, edit, parentId)
        : 0
    },
    updateLayersVisibility(expectedRoot, ids, edit) {
      return applyLayerVisibility(expectedRoot, ids, edit)
    },

    setChildrenLocked(expectedRoot, parentId, ids, locked) {
      return typeof parentId === 'string' ? applyLayerLocks(expectedRoot, ids, locked, parentId) : 0
    },
    setLayersLocked(expectedRoot, ids, locked) {
      return applyLayerLocks(expectedRoot, ids, locked)
    },

    renameChildren(expectedRoot, parentId, names) {
      return typeof parentId === 'string' ? applyLayerNames(expectedRoot, names, parentId) : 0
    },

    renameLayers(expectedRoot, names) {
      return applyLayerNames(expectedRoot, names)
    },

    move(id, newParentId, index) {
      const prev = root
      root = moveNode(root, id, newParentId, index)
      if (root === prev) return
      const siblings = findNode(root, newParentId)!.children!
      const position = siblings.findIndex((child) => child.id === id)
      const beforeId = siblings[position + 1]?.id ?? null
      if (!record('move', siblings[position]!)) return
      emit({ type: 'patch', patch: { type: 'move', id, newParentId, beforeId } })
    },

    moveChildren(parentId, ids, targetId, index) {
      return applyChildEdit(
        planMoveChildren(root, parentId, ids, targetId, index),
        targetId,
        index,
        'move',
      )
    },

    insertChildren(parentId, nodes, index) {
      return applyChildEdit(
        planInsertChildren(root, parentId, nodes, index),
        parentId,
        index,
        'insert',
      )
    },

    removeChildren(expectedRoot, parentId, ids) {
      if (root !== expectedRoot) return false
      const edit = planRemoveChildren(root, parentId, ids)
      if (!edit) return false
      const selected = selection
      const lost =
        selected !== null && edit.members.some((node) => !!findNode(node, selected))
          ? selected
          : null
      if (lost !== null) selection = null
      root = edit.tree
      navigation++
      const recorded = record(
        'remove',
        edit.members.length === 1 ? edit.members[0]! : null,
        undefined,
        undefined,
        {
          removed: lost,
          childPatches: edit.patches,
        },
      )
      if (recorded) {
        const event: EngineEvent =
          root === edit.tree
            ? {
                type: 'tree',
                tree: root,
                childChanges: {
                  from: expectedRoot,
                  parentIds: edit.patches.parentIds,
                  patches: edit.patches.forward,
                },
              }
            : { type: 'tree', tree: root }
        if (emit(event) && lost !== null && selection === null)
          emit({ type: 'selection', id: null })
      }
      return root === edit.tree || (root !== expectedRoot && ids.every((id) => !findNode(root, id)))
    },

    reorderChildren(parentId, expectedIds, orderedIds) {
      if (!Array.isArray(expectedIds) || !Array.isArray(orderedIds)) return false
      const previous = root
      let reorder: Reorder | undefined
      const traversable = (node: ComponentNode, parent?: ComponentNode) => {
        if (node.locked || node.shortcode || node.type === 'rich-text' || node.type === 'shortcode')
          return false
        if (node.tagName?.toLowerCase() === 'form') return !blocksNavigationUpdate(node)
        if (node.tagName?.toLowerCase() === 'li') {
          const ownerTag = parent?.tagName?.toLowerCase()
          return node.id !== parentId && (ownerTag === 'ul' || ownerTag === 'ol')
        }
        return acceptsUnwrapIn(node) || !!nativeListTag(node)
      }
      const updated = editContainerChildren(root, parentId, traversable, (children) => {
        const ordered = reorderSiblings(children, expectedIds, orderedIds)
        if (!ordered) return
        reorder = {
          parentId,
          forward: siblingMoves(children, ordered),
          backward: siblingMoves(ordered, children),
        }
        return ordered
      })
      if (!reorder) return false
      root = updated
      navigation++
      const parent = findNode(updated, parentId)!
      if (record('reorder', parent, undefined, undefined, { reorder })) {
        emit(
          root === updated
            ? {
                type: 'tree',
                tree: root,
                reorderedChildren: { from: previous, parentId, moves: reorder.forward },
              }
            : { type: 'tree', tree: root },
        )
      }
      if (root === updated) return true
      const current = findNode(root, parentId)?.children
      return (
        !!current &&
        current.length === orderedIds.length &&
        current.every((child, i) => child.id === orderedIds[i])
      )
    },

    wrapChildren(parentId, ids, wrapper) {
      wrapChildren(parentId, ids, wrapper, false)
    },

    wrapSelectedChildren(expectedRoot, parentId, ids, wrapper) {
      if (expectedRoot !== root || ids.length < 2 || new Set(ids).size !== ids.length) return
      wrapChildren(parentId, ids, wrapper, true)
    },

    unwrapChildren(parentId, wrapperId, expectedIds) {
      if (!expectedIds.length || wrapperId === parentId) return
      let removed: ComponentNode | undefined
      const previous = root
      const updated = editContainerChildren(
        root,
        parentId,
        (node) => acceptsUnwrapIn(node),
        (children) => {
          const at = children.findIndex((child) => child.id === wrapperId)
          const wrapper = children[at]
          if (!wrapper || !canUnwrapContainer(wrapper)) return
          const members = wrapper.children!
          if (
            members.length !== expectedIds.length ||
            !members.every((child, i) => child.id === expectedIds[i]) ||
            new Set(expectedIds).size !== members.length
          )
            return
          removed = wrapper
          return [...children.slice(0, at), ...members, ...children.slice(at + 1)]
        },
      )
      if (!removed) return
      root = updated
      navigation++
      const relation: GroupSelection = {
        kind: 'unwrap',
        wrapperId,
        memberId: removed.children![0]!.id,
      }
      const wasSelected = selection === wrapperId
      if (wasSelected) {
        selection = relation.memberId
        followedGroups.add(relation)
      }
      if (!record('unwrap', removed, undefined, undefined, { group: relation })) return
      if (
        !emit(
          root === updated
            ? {
                type: 'tree',
                tree: root,
                unwrappedChildren: { from: previous, parentId, wrapper: removed },
              }
            : { type: 'tree', tree: root },
        )
      )
        return
      if (wasSelected && selection === relation.memberId && followedGroups.has(relation))
        emit({ type: 'selection', id: selection })
    },

    batch(fn) {
      if (batch) return fn()
      const pending: PendingBatch = { multiple: false }
      lastMerge = undefined
      batch = pending
      try {
        fn()
      } finally {
        batch = null
        if (pending.change) {
          const {
            tree: previous,
            meta: previousMeta,
            stylesheets: previousStylesheets,
          } = frames[cursor]!
          if (
            pending.multiple &&
            sameSnapshot(previous, root) &&
            sameValue(previousMeta ?? {}, meta ?? {}) &&
            sameValue(previousStylesheets ?? [], stylesheets ?? [])
          ) {
            const treeChanged = previous !== root
            const metaChanged = previousMeta !== meta
            const stylesheetsChanged = previousStylesheets !== stylesheets
            root = previous
            meta = previousMeta
            stylesheets = previousStylesheets
            const restored =
              selection === null &&
              suspendedSelection !== null &&
              findNode(root, suspendedSelection)
                ? suspendedSelection
                : null
            if (restored !== null) {
              selection = restored
              suspendedSelection = null
            }
            // The last patch was observed with a provisional root reference.
            if (
              (!treeChanged || emit({ type: 'tree', tree: root })) &&
              (!metaChanged || emit({ type: 'metadata' })) &&
              (!stylesheetsChanged || emit({ type: 'stylesheets' })) &&
              restored !== null &&
              selection === restored
            )
              emit({ type: 'selection', id: restored })
          } else {
            append(pending.change, pending.groups, pending)
            emitHistory()
          }
        }
      }
    },

    select(id) {
      // Selecting a just-created group continues the selection used to create it.
      if (pendingGroupSelection?.wrapperId !== id || pendingGroupSelection.memberId !== selection)
        followedGroups = new WeakSet()
      pendingGroupSelection = undefined
      suspendedSelection = null
      selection = id
      emit({ type: 'selection', id })
    },

    undo() {
      navigate(cursor - 1)
    },
    redo() {
      navigate(cursor + 1)
    },
    canUndo() {
      return cursor > 0
    },
    canRedo() {
      return cursor + 1 < frames.length
    },

    getHistory() {
      cachedEntries ??= Object.freeze(frames.map((frame) => frame.entry))
      return { entries: cachedEntries, currentId: frames[cursor]!.entry.id }
    },

    getHistoryDocument(id) {
      const frame = frames[historyIndex(id)]
      if (frame)
        return {
          ...documentFields,
          ...(frame.meta && { meta: frame.meta }),
          ...(frame.stylesheets && { stylesheets: frame.stylesheets }),
          root: frame.tree,
        }
    },

    checkpointHistory() {
      if (batch) return
      lastMerge = undefined
      return frames[cursor]!.entry.id
    },

    goToHistory(id) {
      return !batch && navigate(historyIndex(id))
    },

    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },

    destroy() {
      listeners.clear()
    },
  }
}
