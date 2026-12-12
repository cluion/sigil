import { findComponentPath, findNode, findParent, cloneWithNewIds } from './model/tree.js'
import { resolveComponentStructure } from './model/component-structure.js'
import { mobileImageFallback } from './model/mobile-image.js'
import { resolveHtmlIdConflicts } from './model/html-ids.js'
import { canPlaceListChild, nativeListTag } from './model/native-list.js'
import { wouldNestForm } from './model/native-form.js'
import type { ComponentNode } from './model/types.js'
import { defineCommand, type CommandContext, type CommandDefinition } from './commands.js'

type Structure = NonNullable<ReturnType<typeof resolveComponentStructure>>

// The toolbar queries multiple commands for the same immutable tree and selection.
const lastStructure = new WeakMap<ComponentNode, { id: string; value: Structure | null }>()

function selection(ctx: CommandContext) {
  const root = ctx.engine.getTree()
  const id = ctx.engine.getSelection()
  if (!id) return null
  const last = lastStructure.get(root)
  if (last?.id === id) return last.value
  const value = resolveComponentStructure(findComponentPath(root, id))
  lastStructure.set(root, { id, value })
  return value
}

function editable(ctx: CommandContext) {
  const selected = selection(ctx)
  return selected?.parent && !selected.locked && !selected.parent.locked ? selected : null
}

function insertCopy(
  ctx: CommandContext,
  parentId: string,
  copy: ComponentNode,
  nextSelection?: string,
  index?: number,
) {
  const previous = ctx.engine.getSelection()
  ctx.engine.insert(parentId, copy, index)
  if (!nextSelection || ctx.engine.getSelection() !== previous) return
  // A subscriber can undo the insertion or remove an image before focus is restored.
  const inserted = findNode(ctx.engine.getTree(), copy.id)
  if (inserted && findNode(inserted, nextSelection)) ctx.engine.select(nextSelection)
}

function pasteTarget(ctx: CommandContext, clip: ComponentNode): ComponentNode | undefined {
  const selected = selection(ctx)
  const id = ctx.engine.getSelection()
  if (id && (!selected || (selected.node.id !== id && selected.locked))) return
  let destination = selected?.parent ?? ctx.engine.getTree()
  if (selected && clip.tagName?.toLowerCase() === 'li' && nativeListTag(selected.node))
    destination = selected.node
  const path = findComponentPath(ctx.engine.getTree(), destination.id)
  if (wouldNestForm(path, clip)) return
  if (mobileImageFallback(clip)) {
    const linked = clip.tagName?.toLowerCase() === 'a'
    if (path.some((node) => node.locked || (linked && node.tagName?.toLowerCase() === 'a'))) return
  }
  return !destination.locked && canPlaceListChild(destination, clip) ? destination : undefined
}

function moveSibling(offset: 1 | -1): CommandDefinition {
  function target(ctx: CommandContext) {
    const current = editable(ctx)
    const children = current?.parent?.children
    if (!current || !children) return
    const index = children.indexOf(current.node) + offset
    if (index >= 0 && index < children.length) return { current, index }
  }
  return defineCommand({
    id: offset === -1 ? 'move-up' : 'move-down',
    label: offset === -1 ? 'Move Up' : 'Move Down',
    when: (c) => !!target(c),
    run: (c) => {
      const move = target(c)
      if (move) c.engine.move(move.current.node.id, move.current.parent!.id, move.index)
    },
  })
}

/**
 * 預設編輯命令：undo／redo／delete／copy／paste／save
 *
 * save 僅在 ctx.save 存在時可觸發
 */
export function createDefaultEditingCommands(): CommandDefinition[] {
  const copiedImage = new WeakMap<CommandContext['engine'], string>()
  return [
    defineCommand({
      id: 'undo',
      label: 'Undo',
      shortcut: 'mod+z',
      toolbar: true,
      toolbarGroup: 'history',
      when: (c) => c.engine.canUndo(),
      run: (c) => {
        c.engine.undo()
      },
    }),
    defineCommand({
      id: 'redo',
      label: 'Redo',
      shortcut: ['mod+shift+z', 'mod+y'],
      toolbar: true,
      toolbarGroup: 'history',
      when: (c) => c.engine.canRedo(),
      run: (c) => {
        c.engine.redo()
      },
    }),
    defineCommand({
      id: 'select-parent',
      label: 'Select parent',
      when: (c) => {
        const id = c.engine.getSelection()
        return !!id && !!findParent(c.engine.getTree(), id)
      },
      run: (c) => {
        const id = c.engine.getSelection()
        const parent = id && findParent(c.engine.getTree(), id)
        if (parent) c.engine.select(parent.id)
      },
    }),
    defineCommand({
      id: 'duplicate',
      label: 'Duplicate component',
      when: (c) => !!editable(c),
      run: (c) => {
        const current = editable(c)
        if (!current?.parent?.children) return
        const index = current.parent.children.indexOf(current.node)
        const copy = resolveHtmlIdConflicts(cloneWithNewIds(current.node), c.engine.getTree())
        insertCopy(c, current.parent.id, copy, current.selectionIn(copy).id, index + 1)
      },
    }),
    defineCommand({
      id: 'delete',
      label: 'Delete',
      shortcut: ['Delete', 'Backspace'],
      when: (c) => {
        const current = selection(c)
        return !!current?.parent && !current.locked
      },
      run: (c) => {
        const current = selection(c)
        if (current?.parent && !current.locked) c.engine.remove(current.node.id)
      },
    }),
    defineCommand({
      id: 'copy',
      label: 'Copy',
      shortcut: 'mod+c',
      when: (c) => !!selection(c),
      run: (c) => {
        const current = selection(c)
        if (!current) return
        const image = mobileImageFallback(current.node)
        if (image && image.id === c.engine.getSelection()) copiedImage.set(c.engine, image.id)
        else copiedImage.delete(c.engine)
        c.clipboard.set(current.node)
      },
    }),
    defineCommand({
      id: 'paste',
      label: 'Paste',
      shortcut: 'mod+v',
      when: (c) => {
        const clip = c.clipboard.get()
        return !!clip && !!pasteTarget(c, clip)
      },
      run: (c) => {
        const clip = c.clipboard.get()
        if (!clip) return
        const target = pasteTarget(c, clip)
        if (!target) return
        const copy = resolveHtmlIdConflicts(cloneWithNewIds(clip), c.engine.getTree())
        const imageId = copiedImage.get(c.engine)
        const next =
          imageId && mobileImageFallback(clip)?.id === imageId
            ? mobileImageFallback(copy)?.id
            : undefined
        insertCopy(c, target.id, copy, next)
      },
    }),
    moveSibling(-1),
    moveSibling(1),
    defineCommand({
      id: 'save',
      label: 'Save',
      shortcut: 'mod+s',
      toolbar: 'primary',
      toolbarGroup: 'end',
      when: (c) => typeof c.save === 'function',
      run: (c) => {
        return c.save?.()
      },
    }),
  ]
}
