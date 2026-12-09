import { describe, it, expect, vi } from 'vitest'
import {
  createEngine,
  defineCommand,
  createCommandRegistry,
  matchShortcut,
  createDefaultEditingCommands,
  findComponentPath,
  mobileImageFallback,
  resolveComponentStructure,
} from '../src/index.js'
import type { CommandContext, ComponentNode } from '../src/index.js'

function ctxOf(
  engine = createEngine({ doc: { version: 1, root: { id: 'r', type: 'section', children: [] } } }),
): CommandContext {
  let clip = null as null | { id: string; type: string }
  return {
    engine,
    getDoc: () => engine.toJSON(),
    clipboard: {
      get: () => clip as never,
      set: (n) => {
        clip = n as never
      },
    },
  }
}

describe('selected component commands', () => {
  it('keeps generic component commands outside the data table grid', async () => {
    const cell = { id: 'start', type: 'text', tagName: 'td', content: '09:00' }
    const wrapper = {
      id: 'schedule',
      type: 'section',
      tagName: 'div',
      attributes: { 'data-table-block': 'v1' },
      children: [
        {
          id: 'table',
          type: 'section',
          tagName: 'table',
          children: [
            {
              id: 'body',
              type: 'section',
              tagName: 'tbody',
              children: [{ id: 'row', type: 'section', tagName: 'tr', children: [cell] }],
            },
          ],
        },
      ],
    }
    const engine = createEngine({
      doc: { version: 1, root: { id: 'page', type: 'section', children: [wrapper] } },
    })
    const ctx = ctxOf(engine)
    ctx.clipboard.set({ id: 'text', type: 'text', content: 'A note' })
    const commands = createCommandRegistry(createDefaultEditingCommands())
    engine.select(cell.id)
    for (const id of ['duplicate', 'delete', 'paste'])
      expect(await commands.run(id, ctx)).toBe(false)
    expect(engine.canUndo()).toBe(false)
    engine.select(wrapper.id)
    expect(await commands.run('duplicate', ctx)).toBe(true)
    expect(engine.getTree().children).toHaveLength(2)
    engine.undo()
    expect(engine.getTree().children).toEqual([wrapper])
  })

  it('keeps pasted list items inside lists and preserves ordinary paste outside a list', async () => {
    const item = { id: 'one', type: 'text', tagName: 'li', content: '報到' }
    const heading = { id: 'heading', type: 'text', tagName: 'h2', content: '流程' }
    const list = { id: 'steps', type: 'section', tagName: 'ol', children: [item] }
    const engine = createEngine({
      doc: { version: 1, root: { id: 'r', type: 'root', children: [heading, list] } },
    })
    const ctx = ctxOf(engine)
    const registry = createCommandRegistry(createDefaultEditingCommands())
    const paste = () => registry.run('paste', ctx)
    engine.select(item.id)
    await registry.run('copy', ctx)
    engine.select(heading.id)
    expect(await paste()).toBe(false)
    expect(engine.canUndo()).toBe(false)
    engine.select(list.id)
    expect(await paste()).toBe(true)
    const items = engine.getTree().children![1]!.children!
    expect(items.map((n) => n.content)).toEqual(['報到', '報到'])
    expect(items[1]!.id).not.toBe(item.id)
    engine.undo()
    expect(engine.getTree().children).toEqual([heading, list])
    engine.redo()
    expect(engine.getTree().children![1]!.children).toEqual(items)
    engine.update(list.id, { locked: true })
    engine.select(item.id)
    expect(await paste()).toBe(false)
    engine.update(list.id, { locked: false })
    engine.select(heading.id)
    await registry.run('copy', ctx)
    engine.select(item.id)
    expect(await paste()).toBe(false)
    engine.select(list.id)
    expect(await paste()).toBe(true)
    expect(engine.getTree().children?.at(-1)).toMatchObject({ tagName: 'h2', content: '流程' })
  })

  it('disables pasting a form into a form and allows the same clipboard outside', async () => {
    const form = {
      id: 'registration',
      type: 'section',
      tagName: 'form',
      children: [{ id: 'field', type: 'text', tagName: 'input' }],
    }
    const engine = createEngine({
      doc: { version: 1, root: { id: 'root', type: 'root', children: [form] } },
    })
    const ctx = ctxOf(engine)
    const registry = createCommandRegistry(createDefaultEditingCommands())
    engine.select(form.id)
    await registry.run('copy', ctx)
    engine.select('field')
    expect(await registry.run('paste', ctx)).toBe(false)
    expect(engine.canUndo()).toBe(false)
    engine.select(form.id)
    expect(await registry.run('paste', ctx)).toBe(true)
    expect(engine.getTree().children?.map(({ tagName }) => tagName)).toEqual(['form', 'form'])
  })

  it('keeps each duplicate and pasted section linked to itself across undo and redo', async () => {
    const source = {
      id: 'activity',
      type: 'section',
      attributes: { id: 'event-info' },
      children: [{ id: 'link', type: 'text', tagName: 'a', attributes: { href: '#event-info' } }],
    }
    const engine = createEngine({
      doc: { version: 1, root: { id: 'r', type: 'section', children: [source] } },
    })
    const ctx = ctxOf(engine)
    const registry = createCommandRegistry(createDefaultEditingCommands())
    engine.select(source.id)
    await registry.run('copy', ctx)
    await registry.run('duplicate', ctx)
    await registry.run('duplicate', ctx)
    await registry.run('paste', ctx)
    const sections = engine.getTree().children!
    const ids = sections.map((section) => section.attributes?.id)
    expect(ids).toEqual(['event-info', 'event-info-copy', 'event-info-copy-2', 'event-info-copy-3'])
    expect(sections.map((section) => section.children?.[0]?.attributes?.href)).toEqual(
      ids.map((id) => '#' + id),
    )
    expect(ctx.clipboard.get()).toEqual(source)
    engine.undo()
    expect(engine.getTree().children).toEqual(sections.slice(0, -1))
    engine.redo()
    expect(engine.getTree().children).toEqual(sections)
  })

  it('duplicates a subtree beside the source, preserves the clipboard and provides a single undo step', async () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'r',
          type: 'section',
          children: [
            {
              id: 'group',
              type: 'section',
              children: [{ id: 'child', type: 'text', content: '標題' }],
            },
            { id: 'last', type: 'text' },
          ],
        },
      },
    })
    const ctx = ctxOf(engine)
    const registry = createCommandRegistry(createDefaultEditingCommands())
    engine.select('child')
    expect(await registry.run('select-parent', ctx)).toBe(true)
    expect(engine.getSelection()).toBe('group')
    expect(await registry.run('duplicate', ctx)).toBe(true)
    const copy = engine.getTree().children![1]!
    expect(copy.id).not.toBe('group')
    expect(copy.children?.[0]?.id).not.toBe('child')
    expect(copy.children?.[0]?.content).toBe('標題')
    expect(engine.getSelection()).toBe(copy.id)
    expect(engine.getTree().children?.[2]?.id).toBe('last')
    expect(ctx.clipboard.get()).toBeNull()
    engine.undo()
    expect(engine.getTree().children?.map((n) => n.id)).toEqual(['group', 'last'])
    expect(engine.canUndo()).toBe(false)
    engine.redo()
    expect(engine.getTree().children?.[1]?.id).toBe(copy.id)
    engine.update(copy.id, { locked: true })
    expect(await registry.run('duplicate', ctx)).toBe(false)
    expect(await registry.run('delete', ctx)).toBe(false)
    expect(await registry.run('select-parent', ctx)).toBe(true)
    expect(engine.getSelection()).toBe('r')
    expect(await registry.run('duplicate', ctx)).toBe(false)
    expect(await registry.run('select-parent', ctx)).toBe(false)
  })
})

describe('responsive image commands', () => {
  const image: ComponentNode = {
    id: 'image',
    type: 'image',
    attributes: { id: 'poster', src: '/wide.webp', alt: 'Workshop' },
  }
  const source: ComponentNode = {
    id: 'mobile',
    type: 'section',
    tagName: 'source',
    attributes: {
      'data-mobile-image': 'v1',
      media: '(max-width: 480px)',
      srcset: '/portrait.webp',
    },
  }
  const picture: ComponentNode = {
    id: 'picture',
    type: 'section',
    tagName: 'picture',
    attributes: { 'data-mobile-picture': 'v1' },
    style: { display: 'contents' },
    children: [source, image],
  }
  const inline: ComponentNode = {
    id: 'link',
    type: 'section',
    tagName: 'a',
    attributes: { href: '#poster', target: '_self', rel: 'external' },
    children: [picture],
  }
  const grid: ComponentNode = {
    ...inline,
    attributes: { ...inline.attributes, 'data-image-link': 'layout-v1' },
    style: {
      display: 'grid',
      'grid-template-columns': 'minmax(0, 1fr)',
      'grid-template-rows': 'minmax(0, 1fr)',
      width: '65%',
    },
  }
  const before = { id: 'before', type: 'text' }
  const after = { id: 'after', type: 'text' }
  function setup(owner: ComponentNode) {
    const root = { id: 'root', type: 'section', children: [before, owner, after] }
    const engine = createEngine({ doc: { version: 1, root } })
    const ctx = ctxOf(engine)
    const registry = createCommandRegistry(createDefaultEditingCommands())
    engine.select('image')
    return { engine, ctx, run: (id: string) => registry.run(id, ctx) }
  }

  it.each([picture, inline, grid])(
    'copies, duplicates, pastes, moves and deletes the displayed image ($tagName)',
    async (owner) => {
      const { engine, ctx, run } = setup(owner)
      const children = () => engine.getTree().children!
      const original = engine.toJSON()
      await run('copy')
      expect(ctx.clipboard.get()).toBe(owner)
      expect(engine.canUndo()).toBe(false)
      expect(await run('duplicate')).toBe(true)
      const copy = children()[2]!
      const fallback = mobileImageFallback(copy)!
      expect(copy.id).not.toBe(owner.id)
      expect(fallback.id).not.toBe(image.id)
      expect(fallback.attributes).toEqual({ ...image.attributes, id: 'poster-copy' })
      const copiedPicture = copy.tagName === 'a' ? copy.children![0]! : copy
      expect(copiedPicture.children![0]).toMatchObject({ attributes: source.attributes })
      expect(copiedPicture.children![0]!.id).not.toBe(source.id)
      expect(copy.style).toEqual(owner.style)
      if (copy.tagName === 'a')
        expect(copy.attributes).toEqual({ ...owner.attributes, href: '#poster-copy' })
      expect(engine.getSelection()).toBe(fallback.id)
      engine.undo()
      expect(engine.toJSON()).toEqual(original)
      expect(engine.canUndo()).toBe(false)
      engine.redo()
      expect(engine.getSelection()).toBe(fallback.id)

      expect(await run('paste')).toBe(true)
      const pasted = children().at(-1)!
      expect(engine.getSelection()).toBe(mobileImageFallback(pasted)!.id)
      expect(children().slice(0, -1)).toEqual([before, owner, copy, after])
      expect(await run('move-up')).toBe(true)
      expect(children()).toEqual([before, owner, copy, pasted, after])
      expect(await run('move-down')).toBe(true)
      expect(children()).toEqual([before, owner, copy, after, pasted])
      expect(await run('delete')).toBe(true)
      expect(children()).toEqual([before, owner, copy, after])
      expect(engine.getSelection()).toBeNull()
      engine.undo()
      expect(children().at(-1)).toBe(pasted)
      expect(engine.getSelection()).toBe(mobileImageFallback(pasted)!.id)
    },
  )

  it.each(['image', 'mobile', 'picture', 'link', 'root'])(
    'respects a lock on %s throughout the group',
    async (id) => {
      const { engine, run } = setup(grid)
      engine.update(id, { locked: true })
      const current = engine.toJSON()
      for (const selected of ['image', 'picture', 'link']) {
        engine.select(selected)
        const edit = resolveComponentStructure(findComponentPath(current.root, selected))!
        expect(edit.node.id).toBe('link')
        expect(edit.locked).toBe(true)
        for (const action of ['duplicate', 'move-up', 'move-down', 'delete'])
          expect(await run(action)).toBe(false)
      }
      expect(engine.toJSON()).toEqual(current)
    },
  )

  it('protects source order and lets an author act on an entire custom picture in Layers', async () => {
    const authored = { ...picture, attributes: { class: 'authored' } }
    const { engine, ctx, run } = setup(authored)
    ctx.clipboard.set(after)
    for (const selected of [image.id, source.id]) {
      engine.select(selected)
      for (const action of ['copy', 'paste', 'duplicate', 'move-up', 'move-down', 'delete'])
        expect(await run(action)).toBe(false)
      expect(ctx.clipboard.get()).toBe(after)
    }
    expect(engine.canUndo()).toBe(false)
    engine.select(authored.id)
    expect(await run('duplicate')).toBe(true)
    expect(
      engine.getTree().children![2]!.children?.map((child) => child.tagName ?? child.type),
    ).toEqual(['source', 'image'])
  })

  it.each(['duplicate', 'paste'])('respects undo or a new selection during %s', async (command) => {
    for (const effect of ['undo', 'select']) {
      const { engine, run } = setup(inline)
      await run('copy')
      const original = engine.getTree()
      const stop = engine.subscribe((event) => {
        if (event.type !== 'patch' || event.patch.type !== 'insert') return
        if (effect === 'undo') engine.undo()
        else engine.select(after.id)
      })
      await run(command)
      stop()
      if (effect === 'undo') {
        expect(engine.getTree()).toBe(original)
        expect(engine.getSelection()).toBe(image.id)
      } else {
        expect(engine.getTree().children).toHaveLength(4)
        expect(engine.getSelection()).toBe(after.id)
      }
    }
  })

  it('preserves shared or decorated links at their authored location', async () => {
    for (const link of [
      { ...inline, children: [picture, { id: 'caption', type: 'text', content: 'Caption' }] },
      { ...inline, name: 'Editorial link' },
      { ...inline, attributes: { href: '/event', 'aria-label': 'Details' } },
      { ...inline, style: { padding: '2rem' } },
    ]) {
      const { engine, ctx, run } = setup(link)
      expect(await run('copy')).toBe(true)
      expect(ctx.clipboard.get()).toBe(picture)
      expect(await run('delete')).toBe(true)
      expect(engine.getTree().children![1]).toEqual({
        ...link,
        children: link.children!.filter((child) => child !== picture),
      })
    }
  })

  it('does not paste a linked picture inside an existing link or into a locked branch', async () => {
    const { engine, ctx, run } = setup(grid)
    await run('copy')
    const label = { id: 'label', type: 'text', content: 'Register' }
    engine.insert('root', {
      id: 'branch',
      type: 'section',
      children: [
        {
          id: 'shared',
          type: 'text',
          tagName: 'a',
          attributes: { href: '/event' },
          children: [label],
        },
      ],
    })
    engine.select(label.id)
    expect(await run('paste')).toBe(false)
    engine.select('shared')
    expect(await run('paste')).toBe(true)
    expect(engine.getSelection()).not.toBe('shared')
    engine.update('branch', { locked: true })
    engine.select('shared')
    const saved = engine.toJSON()
    expect(await run('paste')).toBe(false)
    expect(engine.toJSON()).toEqual(saved)
    expect(ctx.clipboard.get()).toBe(grid)
  })
})

describe('matchShortcut', () => {
  it('mod+s 匹配 ctrl/meta + s', () => {
    expect(matchShortcut('mod+s', new KeyboardEvent('keydown', { key: 's', ctrlKey: true }))).toBe(
      true,
    )
    expect(matchShortcut('mod+s', new KeyboardEvent('keydown', { key: 's', metaKey: true }))).toBe(
      true,
    )
    expect(matchShortcut('mod+s', new KeyboardEvent('keydown', { key: 's' }))).toBe(false)
  })

  it('mod+shift+z 需 shift', () => {
    expect(
      matchShortcut(
        'mod+shift+z',
        new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, shiftKey: true }),
      ),
    ).toBe(true)
    expect(
      matchShortcut('mod+shift+z', new KeyboardEvent('keydown', { key: 'z', ctrlKey: true })),
    ).toBe(false)
  })

  it('matches a modified Mac letter using its physical key when Option changes the character', () => {
    const mac = { metaKey: true, altKey: true, key: '˚', code: 'KeyK' }
    const press = (init: KeyboardEventInit) =>
      matchShortcut('mod+alt+k', new KeyboardEvent('keydown', init))
    expect(press(mac)).toBe(true)
    expect(press({ ...mac, key: 'j' })).toBe(false)
    expect(press({ ...mac, code: 'KeyJ' })).toBe(false)
    expect(press({ ...mac, metaKey: false, ctrlKey: true })).toBe(false)
    expect(press({ ctrlKey: true, altKey: true, key: 'k' })).toBe(true)
  })

  it('Delete 不吃 mod', () => {
    expect(matchShortcut('Delete', new KeyboardEvent('keydown', { key: 'Delete' }))).toBe(true)
    expect(
      matchShortcut('Delete', new KeyboardEvent('keydown', { key: 'Delete', ctrlKey: true })),
    ).toBe(false)
  })
})

describe('createCommandRegistry', () => {
  it('defineCommand + run', async () => {
    const run = vi.fn()
    const reg = createCommandRegistry([defineCommand({ id: 'ping', label: 'Ping', run })])
    const ctx = ctxOf()
    expect(await reg.run('ping', ctx)).toBe(true)
    expect(run).toHaveBeenCalledOnce()
    expect(await reg.run('missing', ctx)).toBe(false)
  })

  it('回傳命令執行時是否完成操作', async () => {
    const registry = createCommandRegistry([
      { id: 'blocked', run: () => false },
      { id: 'deferred', run: async () => false },
      { id: 'handled', run: async () => true },
    ])
    const ctx = ctxOf()
    expect(await registry.run('blocked', ctx)).toBe(false)
    expect(await registry.run('deferred', ctx)).toBe(false)
    expect(await registry.run('handled', ctx)).toBe(true)
  })

  it('match 快捷鍵並尊重 when', () => {
    const run = vi.fn()
    const reg = createCommandRegistry([
      defineCommand({
        id: 'save',
        shortcut: 'mod+s',
        when: (c) => c.engine.canUndo() === false,
        run,
      }),
    ])
    const ctx = ctxOf()
    const e = new KeyboardEvent('keydown', { key: 's', ctrlKey: true })
    const hit = reg.match(e, ctx)
    expect(hit?.id).toBe('save')
  })

  it('when false 則 match 略過', () => {
    const reg = createCommandRegistry([
      defineCommand({
        id: 'x',
        shortcut: 'mod+s',
        when: () => false,
        run: () => {},
      }),
    ])
    const e = new KeyboardEvent('keydown', { key: 's', ctrlKey: true })
    expect(reg.match(e, ctxOf())).toBeUndefined()
  })
})

describe('move-up / move-down 命令', () => {
  function setup() {
    const engine = createEngine({
      doc: {
        version: 1 as const,
        root: {
          id: 'r',
          type: 'section',
          children: [
            { id: 'a', type: 'text', content: 'A' },
            { id: 'b', type: 'text', content: 'B' },
            { id: 'c', type: 'text', content: 'C' },
          ],
        },
      },
    })
    const cmds = createDefaultEditingCommands()
    const up = cmds.find((c) => c.id === 'move-up')!
    const down = cmds.find((c) => c.id === 'move-down')!
    return { engine, up, down, ctx: ctxOf(engine) }
  }

  it('move-up when：第一個子節點不能上移', () => {
    const { engine, up, ctx } = setup()
    engine.select('a')
    expect(up.when!(ctx)).toBe(false)
  })

  it('move-up when：非第一個可上移', () => {
    const { engine, up, ctx } = setup()
    engine.select('b')
    expect(up.when!(ctx)).toBe(true)
  })

  it('move-up run：b 上移到第一位', () => {
    const { engine, up, ctx } = setup()
    engine.select('b')
    up.run(ctx)
    expect(engine.getTree().children?.map((c) => c.id)).toEqual(['b', 'a', 'c'])
  })

  it('move-down when：最後一個不能下移', () => {
    const { engine, down, ctx } = setup()
    engine.select('c')
    expect(down.when!(ctx)).toBe(false)
  })

  it('move-down run：b 下移到最後', () => {
    const { engine, down, ctx } = setup()
    engine.select('b')
    down.run(ctx)
    expect(engine.getTree().children?.map((c) => c.id)).toEqual(['a', 'c', 'b'])
  })

  it('root 不能移動', () => {
    const { engine, up, down, ctx } = setup()
    engine.select('r')
    expect(up.when!(ctx)).toBe(false)
    expect(down.when!(ctx)).toBe(false)
  })

  it.each(['b', 'r'])('鎖定來源或父節點 %s 時不能上移或下移', (id) => {
    const { engine, up, down, ctx } = setup()
    engine.update(id, { locked: true })
    engine.select('b')
    expect(up.when!(ctx)).toBe(false)
    expect(down.when!(ctx)).toBe(false)
  })
})
