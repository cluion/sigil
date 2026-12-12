import { describe, it, expect } from 'vitest'
import { createEngine, findNode, updateNode, toHTML } from '../src/index.js'
import type { ComponentNode, EngineEvent } from '../src/index.js'

describe('layer flags — name / locked / hidden', () => {
  it('updateNode 設定與清除 name／locked／hidden', () => {
    const tree: ComponentNode = {
      id: 'r',
      type: 'section',
      children: [{ id: 't', type: 'text', content: 'x' }],
    }
    let next = updateNode(tree, 't', { name: '標題', locked: true, hidden: true })
    expect(next.children?.[0]).toMatchObject({ name: '標題', locked: true, hidden: true })
    next = updateNode(next, 't', { name: '', locked: false, hidden: false })
    expect(next.children?.[0]?.name).toBeUndefined()
    expect(next.children?.[0]?.locked).toBeUndefined()
    expect(next.children?.[0]?.hidden).toBeUndefined()
  })

  it('engine 鎖定時拒絕 remove／move／改 content', () => {
    const e = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'r',
          type: 'section',
          children: [
            { id: 'a', type: 'text', content: 'A', locked: true },
            { id: 'b', type: 'text', content: 'B' },
          ],
        },
      },
    })
    e.remove('a')
    expect(e.getTree().children).toHaveLength(2)
    e.move('a', 'r', 1)
    expect(e.getTree().children?.[0]?.id).toBe('a')
    e.update('a', { content: 'Z' })
    expect(e.getTree().children?.[0]?.content).toBe('A')
    // 可解鎖
    e.update('a', { locked: false })
    e.update('a', { content: 'Z' })
    expect(e.getTree().children?.[0]?.content).toBe('Z')
    e.remove('a')
    expect(e.getTree().children).toHaveLength(1)
  })

  it('hidden 匯出 HTML 帶 display:none', () => {
    const html = toHTML({
      version: 1,
      root: {
        id: 'r',
        type: 'section',
        children: [{ id: 't', type: 'text', content: 'hi', hidden: true }],
      },
    })
    expect(html).toContain('display:none')
    expect(html).toContain('hi')
  })

  it('鎖定節點仍可改 name／hidden', () => {
    const e = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'r',
          type: 'section',
          children: [{ id: 't', type: 'text', content: 'x', locked: true }],
        },
      },
    })
    e.update('t', { name: '別名', hidden: true })
    const n = e.getTree().children?.[0]
    expect(n?.name).toBe('別名')
    expect(n?.hidden).toBe(true)
    expect(n?.locked).toBe(true)
  })

  it('原子修改已核對同層圖層的鎖定狀態，復原與重做保留其他圖層', () => {
    const root: ComponentNode = {
      id: 'page',
      type: 'section',
      children: [
        { id: 'first', type: 'text', content: 'A' },
        { id: 'second', type: 'text', content: 'B', hidden: true },
        {
          id: 'branch',
          type: 'section',
          locked: true,
          children: [{ id: 'third', type: 'text', content: 'C', locked: true }],
        },
      ],
    }
    const engine = createEngine({ doc: { version: 1, root } })
    const initial = engine.getTree()
    const ids = ['first', 'second']
    const events: EngineEvent[] = []
    engine.subscribe((event) => events.push(event))
    expect(engine.setChildrenLocked!(initial, 'page', ['first', 'third'], true)).toBe(0)
    expect(engine.setChildrenLocked!(initial, 'page', ['first', 'first'], true)).toBe(0)
    expect(engine.setChildrenLocked!(initial, 'branch', ['third'], false)).toBe(0)
    expect(engine.getTree()).toBe(initial)
    expect(events).toHaveLength(0)

    expect(engine.setChildrenLocked!(initial, 'page', ids, true)).toBe(2)
    const locked = engine.getTree()
    expect(locked.children?.[2]).toBe(initial.children?.[2])
    expect(locked.children?.[1]).toMatchObject({ hidden: true, locked: true, content: 'B' })
    expect(engine.getHistory().entries.map((entry) => entry.kind)).toEqual(['initial', 'lock'])
    expect(events.at(-1)).toMatchObject({
      type: 'tree',
      layerLockChanges: {
        from: initial,
        patches: ids.map((id) => ({ type: 'update', id, locked: true })),
      },
    })
    expect(engine.setChildrenLocked!(initial, 'page', ids, false)).toBe(0)
    expect(engine.setChildrenLocked!(locked, 'page', ids, true)).toBe(0)
    engine.update('first', { content: 'Blocked' })
    expect(engine.getTree()).toBe(locked)
    expect(engine.setChildrenLocked!(locked, 'page', ids, false)).toBe(2)
    const unlocked = engine.getTree()
    expect(unlocked.children?.slice(0, 2).map((node) => node.locked)).toEqual([
      undefined,
      undefined,
    ])
    expect(engine.getHistory().entries.map((entry) => entry.kind)).toEqual([
      'initial',
      'lock',
      'unlock',
    ])
    engine.undo()
    expect(engine.getTree()).toBe(locked)
    engine.undo()
    expect(engine.getTree()).toBe(initial)
    engine.redo()
    expect(engine.getTree()).toBe(locked)
    engine.redo()
    expect(engine.getTree()).toBe(unlocked)
  })

  it('跨容器鎖定可一次復原，受上層鎖定的目標不會被部分解鎖', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'page',
          type: 'section',
          children: [
            { id: 'left', type: 'section', children: [{ id: 'a', type: 'text' }] },
            { id: 'right', type: 'section', children: [{ id: 'b', type: 'text' }] },
          ],
        },
      },
    })
    const initial = engine.getTree()
    const ids = ['a', 'right', 'b']
    const events: EngineEvent[] = []
    engine.subscribe((event) => events.push(event))
    expect(engine.setLayersLocked!(initial, ['a', 'page'], true)).toBe(0)
    expect(engine.setLayersLocked!(initial, ['a', 'missing'], true)).toBe(0)
    expect(engine.setLayersLocked!(initial, ['a', 'a'], true)).toBe(0)
    expect(events).toHaveLength(0)

    expect(engine.setLayersLocked!(initial, ids, true)).toBe(3)
    const locked = engine.getTree()
    expect(ids.every((id) => findNode(locked, id)?.locked === true)).toBe(true)
    expect(events.at(-1)).toMatchObject({
      type: 'tree',
      layerLockChanges: {
        from: initial,
        patches: ids.map((id) => ({ type: 'update', id, locked: true })),
      },
    })
    expect(engine.setLayersLocked!(initial, ['a', 'right'], false)).toBe(0)
    expect(engine.setLayersLocked!(locked, ids, false)).toBe(0)
    expect(engine.getTree()).toBe(locked)

    expect(engine.setLayersLocked!(locked, ['a', 'right'], false)).toBe(2)
    const unlocked = engine.getTree()
    expect(findNode(unlocked, 'b')).toBe(findNode(locked, 'b'))
    expect(engine.getHistory().entries.map(({ kind }) => kind)).toEqual([
      'initial',
      'lock',
      'unlock',
    ])
    engine.undo()
    expect(engine.getTree()).toBe(locked)
    engine.undo()
    expect(engine.getTree()).toBe(initial)
    engine.redo()
    expect(engine.getTree()).toBe(locked)
    engine.redo()
    expect(engine.getTree()).toBe(unlocked)
  })
})
