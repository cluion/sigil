import { describe, it, expect } from 'vitest'
import { createEngine, type ComponentNode, type EngineEvent } from '../src/index.js'

const source: ComponentNode = {
  id: 'link',
  type: 'text',
  tagName: 'a',
  attributes: { HREF: '#old', target: '_blank' },
}
const destination: ComponentNode = { id: 'heading', type: 'text', tagName: 'h2', content: '目的地' }
const edits = new Map([
  ['link', { name: 'HREF', value: '#new' }],
  ['heading', { name: 'id', value: 'new' }],
])
function setup(...children: ComponentNode[]) {
  const engine = createEngine({
    doc: { version: 1, root: { id: 'root', type: 'section', children } },
  })
  const events: Extract<EngineEvent, { type: 'tree' }>[] = []
  engine.subscribe((e) => {
    if (e.type === 'tree') {
      expect(e.tree).toBe(engine.getTree())
      events.push(e)
    }
  })
  return { engine, events }
}

describe('原子寫入頁內連結屬性', () => {
  it('訂閱者只收到整組已完成的變更，復原精準移除新增的屬性，重做重用正向 patches', () => {
    const { engine, events } = setup(source, destination)
    const before = engine.getTree()
    expect(engine.updateLinkAttributes!(before, edits)).toBe(true)
    const after = engine.getTree()
    const forward = [
      { type: 'update', id: 'link', attrs: { HREF: '#new' } },
      { type: 'update', id: 'heading', attrs: { id: 'new' } },
    ]
    expect(events).toEqual([
      { type: 'tree', tree: after, attributeChanges: { from: before, patches: forward } },
    ])
    engine.undo()
    expect(events[1]).toEqual({
      type: 'tree',
      tree: before,
      attributeChanges: {
        from: after,
        patches: [
          { type: 'update', id: 'link', attrs: { HREF: '#old' } },
          { type: 'update', id: 'heading', removeAttributes: ['id'] },
        ],
      },
    })
    engine.redo()
    expect(events[2]).toEqual(events[0])
  })

  it.each([
    'locked',
    'shortcode',
    'rich-text',
    'stale',
    'missing',
    'ambiguous-key',
    'wrong-case',
    'non-link',
    'external',
  ] as const)('無法完整套用時維持原樹和歷程 (%s)', (reason) => {
    let node = source
    let choice = edits
    if (reason === 'locked')
      node = { id: 'locked', type: 'section', locked: true, children: [source] }
    if (reason === 'shortcode' || reason === 'rich-text')
      node = { id: 'opaque', type: reason, children: [source] }
    if (reason === 'missing') node = { ...source, id: 'elsewhere' }
    if (reason === 'ambiguous-key')
      node = { ...source, attributes: { href: '#other', HREF: '#old' } }
    if (reason === 'wrong-case') node = { ...source, attributes: { href: '#old' } }
    if (reason === 'non-link') node = { ...source, tagName: 'div' }
    if (reason === 'external')
      choice = new Map(edits).set('link', { name: 'HREF', value: 'https://example.org/' })
    const { engine, events } = setup(node, destination)
    const before = engine.getTree()
    expect(engine.updateLinkAttributes!(reason === 'stale' ? { ...before } : before, choice)).toBe(
      false,
    )
    expect(engine.getTree()).toBe(before)
    expect(engine.canUndo()).toBe(false)
    expect(events).toEqual([])
  })

  it('混合其他修改的 batch 不會讓復原只重播連結欄位', () => {
    const { engine, events } = setup(source, destination)
    const before = engine.getTree()
    engine.batch(() => {
      expect(engine.updateLinkAttributes!(before, edits)).toBe(true)
      engine.update('heading', { content: '新標題' })
    })
    engine.undo()
    expect(events.at(-1)).toEqual({ type: 'tree', tree: before })
    expect(engine.canUndo()).toBe(false)
  })

  it('訂閱者在歷程通知內復原時，不發送已被取代的正向提示', () => {
    const { engine, events } = setup(source, destination)
    const before = engine.getTree()
    engine.subscribe((e) => {
      if (e.type === 'history' && e.canUndo) engine.undo()
    })
    expect(engine.updateLinkAttributes!(before, edits)).toBe(false)
    expect(engine.getTree()).toBe(before)
    expect(events).toHaveLength(1)
    expect(events[0]!.attributeChanges!.from.children![0]!.attributes!.HREF).toBe('#new')
  })
})

describe('批次更新原生連結的目的地', () => {
  const peer: ComponentNode = {
    id: 'peer',
    type: 'text',
    tagName: 'a',
    content: '另一個連結',
    attributes: { href: '#before', rel: 'noopener', class: 'primary' },
    responsiveStyles: { mobile: { color: 'red' } },
  }

  function changes(value: string) {
    return new Map([
      ['link', { name: 'HREF', value }],
      ['peer', { name: 'href', value }],
    ])
  }

  it.each([
    'https://example.com/events',
    '/tickets',
    'mailto:hello@example.com',
    'tel:+886212345678',
    '#agenda',
  ])('只更新 href 並可一次復原和重做 (%s)', (value) => {
    const { engine, events } = setup(source, peer, destination)
    const before = engine.getTree()
    engine.select('link')
    expect(engine.updateLinkDestinations!(before, changes(value))).toBe(true)
    const after = engine.getTree()
    expect(after.children).toEqual([
      { ...source, attributes: { ...source.attributes, HREF: value } },
      { ...peer, attributes: { ...peer.attributes, href: value } },
      destination,
    ])
    expect(after.children![2]).toBe(destination)
    expect(engine.getSelection()).toBe('link')
    expect(events[0]?.attributeChanges?.patches).toHaveLength(2)
    engine.undo()
    expect(engine.getTree()).toBe(before)
    expect(engine.canUndo()).toBe(false)
    engine.redo()
    expect(engine.getTree()).toBe(after)
  })

  it.each([
    'javascript:alert(1)',
    'https://person:password@example.com',
    '//example.com',
    'https://example.com/%0a',
  ])('任一目的地無效時保留整份文件 (%s)', (value) => {
    const { engine, events } = setup(source, peer)
    const before = engine.getTree()
    const updates = changes('#agenda')
    updates.set('peer', { name: 'href', value })
    expect(engine.updateLinkDestinations!(before, updates)).toBe(false)
    expect(engine.getTree()).toBe(before)
    expect(engine.canUndo()).toBe(false)
    expect(events).toEqual([])
  })

  it.each([
    'stale',
    'ancestor-locked',
    'locked',
    'ambiguous',
    'mistyped-key',
    'non-link',
    'no-href',
    'shortcode',
    'custom-ancestor',
    'unmodified',
  ])('任何成員無法核對時保留整份文件 (%s)', (reason) => {
    const members: Record<string, ComponentNode> = {
      'ancestor-locked': { id: 'lock', type: 'section', locked: true, children: [peer] },
      locked: { ...peer, locked: true },
      ambiguous: { ...peer, attributes: { HREF: '#another', href: '#before' } },
      'mistyped-key': { ...peer, attributes: { HREF: '#before' } },
      'non-link': { ...peer, tagName: 'button' },
      'no-href': { ...peer, attributes: { id: 'peer' } },
      shortcode: { ...peer, type: 'shortcode' },
      'custom-ancestor': {
        id: 'custom',
        type: 'section',
        tagName: 'host-widget',
        children: [peer],
      },
    }
    const { engine, events } = setup(source, members[reason] ?? peer)
    const before = engine.getTree()
    const root = reason === 'stale' ? { ...before } : before
    const updates = changes(reason === 'unmodified' ? '#before' : '#agenda')
    expect(engine.updateLinkDestinations!(root, updates)).toBe(false)
    expect(engine.getTree()).toBe(before)
    expect(engine.canUndo()).toBe(false)
    expect(events).toEqual([])
  })
})

describe('批次設定原生連結的分頁方式', () => {
  const first = {
    ...source,
    attributes: { HREF: '/booking#morning', TARGET: '_self', REL: 'external Opener noreferrer' },
  }
  const second = { ...source, id: 'peer', attributes: { href: 'https://example.com/faq' } }
  const ready = {
    ...source,
    id: 'ready',
    attributes: { href: '/ready', target: '_BLANK', rel: 'NoOpEnEr' },
  }
  const ids = new Set([first.id, second.id, ready.id])

  it('沿用網址及屬性大小寫，並以一筆歷程保留已完成或新加的屬性', () => {
    const { engine, events } = setup(first, second, ready)
    const before = engine.getTree()
    expect(engine.updateLinkOpenings!(before, ids, 'new-tab')).toBe(true)
    const after = engine.getTree()
    expect(after.children!.map((node) => node.attributes)).toEqual([
      { ...first.attributes, TARGET: '_blank', REL: 'external noreferrer noopener' },
      { ...second.attributes, target: '_blank', rel: 'noopener' },
      ready.attributes,
    ])
    expect(after.children![2]).toBe(ready)
    expect(events[0]?.attributeChanges?.patches).toHaveLength(2)
    expect(engine.updateLinkOpenings!(after, ids, 'new-tab')).toBe(false)
    engine.undo()
    expect(engine.getTree()).toBe(before)
    expect(events.at(-1)?.attributeChanges?.patches[1]).toEqual({
      type: 'update',
      id: 'peer',
      removeAttributes: ['target', 'rel'],
    })
    engine.redo()
    expect(engine.getTree()).toBe(after)
    expect(engine.updateLinkOpenings!(after, ids, 'same-tab')).toBe(true)
    expect(engine.getTree().children![0]?.attributes).toEqual({
      ...first.attributes,
      TARGET: '_self',
      REL: 'external noreferrer noopener',
    })
  })

  const unavailableLinks: ComponentNode[] = [
    { ...second, id: 'elsewhere' },
    { ...second, locked: true },
    { id: 'locked', type: 'section', locked: true, children: [second] },
    { ...second, attributes: { href: 'mailto:book@example.com' } },
    { ...second, attributes: { href: '/programme.pdf', download: '' } },
    { ...second, attributes: { href: '/faq', target: '_self', TARGET: '_blank' } },
  ]
  it.each(unavailableLinks)('任一位置無法更新時，整批保持原設定', (unavailable) => {
    const { engine, events } = setup(first, unavailable, ready)
    const before = engine.getTree()
    expect(engine.updateLinkOpenings!({ ...before }, ids, 'new-tab')).toBe(false)
    expect(engine.updateLinkOpenings!(before, ids, 'new-tab')).toBe(false)
    expect(engine.getTree()).toBe(before)
    expect(engine.canUndo()).toBe(false)
    expect(events).toEqual([])
  })
})
