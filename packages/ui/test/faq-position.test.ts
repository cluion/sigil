import { createEngine, findNode, type ComponentNode } from '@cluion/sigil-core'
import { describe, expect, it } from 'vitest'
import {
  applyFAQPosition,
  canPositionFAQ,
  previewFAQPosition,
  readFAQPosition,
  sameFAQPosition,
} from '../src/faq-position.js'

function item(id: string): ComponentNode {
  return {
    id,
    type: 'section',
    tagName: 'details',
    children: [
      { id: id + '-q', type: 'text', tagName: 'summary', content: '在哪裡報到？' },
      { id: id + '-a', type: 'text', tagName: 'p', content: '請至櫃台 ' + id },
    ],
  }
}
function text(id: string): ComponentNode {
  return { id, type: 'text', tagName: 'h2', content: id }
}
function setup(children = [text('title'), ...['a', 'b', 'c', 'd'].map(item)]) {
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        id: 'page',
        type: 'section',
        children: [
          {
            id: 'faq',
            type: 'section',
            attributes: { 'data-faq-accordion': 'true' },
            children,
          },
        ],
      },
    },
  })
  engine.select('c')
  const read = () => readFAQPosition(engine.getTree(), 'c')!
  const ids = () => findNode(engine.getTree(), 'faq')!.children!.map((child) => child.id)
  return { engine, read, ids }
}

describe('單題位置與相鄰問答', () => {
  it('題號略過區塊標題，移到第一題或最後一題均能預覽真正的相鄰答案', () => {
    const { read, engine } = setup()
    const scope = read()
    expect([scope.min, scope.current, scope.max]).toEqual([1, 3, 4])
    expect(scope.questions.map((q) => q.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(previewFAQPosition(scope, 1)).toEqual({ previous: undefined, next: scope.questions[0] })
    expect(previewFAQPosition(scope, 4)).toEqual({ previous: scope.questions[3], next: undefined })
    expect(previewFAQPosition(scope, 3)?.previous?.answer).toBe('請至櫃台 b')
    expect(previewFAQPosition(scope, 2)?.next?.answer).toBe('請至櫃台 b')
    for (const n of [0, 5, 1.5, NaN, Infinity]) expect(previewFAQPosition(scope, n)).toBeUndefined()
    expect(applyFAQPosition(engine, scope, 3)).toBe('unchanged')
    expect(applyFAQPosition(engine, scope, -1)).toBe('stale')
    expect(engine.canUndo()).toBe(false)
  })

  it('宿主可更新答案原文，移動保留節點身分與選取，一次復原只還原順序', () => {
    const { engine, read, ids } = setup()
    const opening = read()
    engine.update('a-a', { content: '東門服務台' })
    const edited = engine.getTree()
    const source = findNode(edited, 'c')
    expect(sameFAQPosition(opening, read())).toBe(true)
    expect(previewFAQPosition(read(), 1)?.next?.answer).toBe('東門服務台')
    expect(applyFAQPosition(engine, opening, 1)).toBe('moved')
    expect(ids()).toEqual(['title', 'c', 'a', 'b', 'd'])
    expect(findNode(engine.getTree(), 'c')).toBe(source)
    expect(engine.getSelection()).toBe('c')
    engine.undo()
    expect(engine.getTree()).toBe(edited)
    engine.redo()
    expect(ids()).toEqual(['title', 'c', 'a', 'b', 'd'])
    expect(applyFAQPosition(engine, read(), 4)).toBe('moved')
    expect(ids()).toEqual(['title', 'a', 'b', 'd', 'c'])
  })

  it.each(['note', 'locked item', 'locked question', 'locked answer', 'extra iframe', 'adapter'])(
    '固定 %s 兩側的問答不互相跨越，右側仍可移動',
    (kind) => {
      const middle = kind === 'note' ? text('middle') : item('middle')
      if (kind === 'locked item') middle.locked = true
      if (kind === 'locked question') middle.children![0]!.locked = true
      if (kind === 'locked answer') middle.children![1]!.locked = true
      if (kind === 'extra iframe')
        middle.children!.push({ id: 'frame', tagName: 'iframe', type: 'section' })
      const resolver = { supports: (n: ComponentNode) => kind === 'adapter' && n.id === 'middle-a' }
      const { engine, ids } = setup([item('left'), middle, item('b'), item('c')])
      const root = engine.getTree()
      expect(canPositionFAQ(root, 'left', resolver)).toBe(false)
      expect(readFAQPosition(root, 'middle', resolver)).toBeUndefined()
      expect(canPositionFAQ(root, 'c', resolver)).toBe(true)
      const scope = readFAQPosition(root, 'c', resolver)!
      expect(scope.min).toBe(kind === 'note' || kind === 'adapter' ? 2 : 3)
      expect(scope.max).toBe(scope.min + 1)
      expect(applyFAQPosition(engine, scope, 1, resolver)).toBe('stale')
      expect(applyFAQPosition(engine, scope, scope.min, resolver)).toBe('moved')
      expect(ids()).toEqual(['left', 'middle', 'c', 'b'])
    },
  )

  it('只詢問相鄰問答的控制狀態，祖先、欄位或鄰題變更均能觀察到', () => {
    const { engine } = setup([item('a'), item('b'), item('c'), item('d'), item('e')])
    const asked = new Set<string>()
    const watched = new Set<string>()
    const richText = {
      supports: (node: ComponentNode) => {
        asked.add(node.id)
        return false
      },
    }
    expect(canPositionFAQ(engine.getTree(), 'c', richText, watched)).toBe(true)
    expect(watched).toEqual(
      new Set(['page', 'faq', 'b', 'b-q', 'b-a', 'c', 'c-q', 'c-a', 'd', 'd-q', 'd-a']),
    )
    expect(asked.has('a')).toBe(false)
    expect(asked.has('e')).toBe(false)
    engine.update('page', { locked: true })
    expect(canPositionFAQ(engine.getTree(), 'c')).toBe(false)
    expect(readFAQPosition(engine.getTree(), 'c')).toBeUndefined()
  })

  it.each(['insert', 'remove', 'reorder', 'lock', 'opaque', 'selection', 'group'])(
    '宿主 %s 後，舊題號不能套用到新的位置',
    (change) => {
      const { engine, read } = setup()
      const opening = read()
      if (change === 'insert') engine.insert('faq', item('new'), 1)
      if (change === 'remove') engine.remove('d')
      if (change === 'reorder') engine.move('b', 'faq', 1)
      if (change === 'lock') engine.update('b-q', { locked: true })
      if (change === 'selection') engine.select('a')
      if (change === 'group')
        engine.update('faq', { attributes: { 'data-faq-accordion': 'false' } })
      const latest = engine.getTree()
      const resolver = { supports: (n: ComponentNode) => change === 'opaque' && n.id === 'b-a' }
      expect(applyFAQPosition(engine, opening, 1, resolver)).toBe('stale')
      expect(engine.getTree()).toBe(latest)
    },
  )

  it('宿主檢查權限時變更選取，或提交後同步復原，不回報移動成功', () => {
    const { engine, read, ids } = setup()
    const opening = read()
    expect(
      applyFAQPosition(engine, opening, 1, {
        supports(node) {
          if (node.id === 'a') engine.select('d')
          return false
        },
      }),
    ).toBe('stale')
    expect(engine.canUndo()).toBe(false)
    engine.select('c')
    const stop = engine.subscribe((event) => {
      if (event.type === 'tree' && event.reorderedChildren && engine.canUndo()) engine.undo()
    })
    expect(applyFAQPosition(engine, opening, 1)).toBe('stale')
    expect(ids()).toEqual(['title', 'a', 'b', 'c', 'd'])
    stop()
  })
})
