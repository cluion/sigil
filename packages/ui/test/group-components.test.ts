import { createEngine, createTypeRegistry, findNode, type ComponentNode } from '@cluion/sigil-core'
import { describe, expect, it, vi } from 'vitest'
import {
  canGroupComponent,
  getGroupCandidates,
  groupComponents,
  isValidGroupName,
} from '../src/group-components.js'

function section(id: string, children: ComponentNode[] = []): ComponentNode {
  return { id, type: 'section', children }
}
function text(id: string, extra: Partial<ComponentNode> = {}): ComponentNode {
  return { id, type: 'text', content: id, ...extra }
}
function setup(root: ComponentNode, selected: string) {
  const engine = createEngine({ doc: { version: 1, root } })
  engine.select(selected)
  return engine
}

describe('相鄰元件的版面容器', () => {
  it('只列出可包的連續同層範圍，可從任一端或單一圖片開始', () => {
    const root = section('page', [
      text('unrelated'),
      text('locked', { locked: true }),
      text('one'),
      { id: 'cover', type: 'image' },
      text('three'),
      text('rich', { type: 'rich-text' }),
      text('later'),
    ])
    const opts = getGroupCandidates(root, 'cover')!
    expect(opts.parent).toBe(root)
    expect(opts.siblings.map((n) => n.id)).toEqual(['one', 'cover', 'three'])
    expect(opts.startIndex).toBe(1)
    expect(canGroupComponent(root, 'cover')).toBe(true)
    expect(getGroupCandidates(root, 'locked')).toBeNull()
    expect(canGroupComponent(root, 'rich')).toBe(false)
    const engine = setup(root, 'cover')
    expect(groupComponents(engine, 'cover', 'later')).toBeNull()
    const id = groupComponents(engine, 'cover', 'cover')!
    expect(findNode(engine.getTree(), id)).toMatchObject({
      type: 'section',
      tagName: 'div',
      children: [root.children![3]],
    })
    expect(findNode(engine.getTree(), id)?.style).toBeUndefined()
  })

  it.each(['native', 'legacy'])('%s 向前包覆保留原件、順序、錨點及斷點，一步復原和重做', (mode) => {
    const first = text('heading', {
      tagName: 'h2',
      attributes: { ID: 'workshop' },
      responsiveStyles: { mobile: { 'font-size': '22px' } },
    })
    const button = text('more', {
      type: 'button',
      tagName: 'a',
      attributes: { href: '#workshop', 'aria-labelledby': 'workshop' },
    })
    const image: ComponentNode = {
      id: 'cover',
      type: 'image',
      style: { width: '100%' },
      attributes: { src: '/art.jpg', alt: '印版' },
    }
    const unrelated = section('other')
    const root = section('page', [unrelated, first, button, image, text('end')])
    const engine = setup(root, 'cover')
    const api = mode === 'legacy' ? { ...engine, wrapChildren: undefined } : engine
    const id = groupComponents(api, 'cover', 'heading', {
      expectedParentId: 'page',
      expectedIds: ['heading', 'more', 'cover'],
      name: '  工作坊  ',
      layout: 'row',
    })!
    expect(engine.getSelection()).toBe(id)
    expect(engine.getTree().children?.map((n) => n.id)).toEqual(['other', id, 'end'])
    expect(engine.getTree().children?.[0]).toBe(unrelated)
    const wrapper = findNode(engine.getTree(), id)!
    expect(wrapper.name).toBe('工作坊')
    expect(wrapper.tagName).toBe('div')
    expect(wrapper.style).toEqual({ display: 'flex', 'flex-direction': 'row', 'flex-wrap': 'wrap' })
    expect(wrapper.children?.[0]).toBe(first)
    expect(wrapper.children?.[1]).toBe(button)
    expect(wrapper.children?.[2]).toBe(image)
    expect(engine.getHistory().entries).toHaveLength(2)
    engine.undo()
    expect(engine.getTree()).toBe(root)
    expect(engine.canUndo()).toBe(false)
    engine.redo()
    expect(findNode(engine.getTree(), id)).toBe(wrapper)
    expect(engine.getSelection()).toBe(id)
  })

  it('不可進入鎖定、富文字、shortcode 或需要特殊直屬子元素的結構；整個普通區段可以保留其受管內容', () => {
    const richText = { supports: (node: ComponentNode) => node.id === 'managed' }
    const protectedSection = section('whole', [
      { ...section('guard', [text('hidden-inside')]), locked: true },
      { ...section('managed', [text('managed-inside')]) },
      { ...section('slot', [text('slot-inside')]), shortcode: { name: 'interactive', props: {} } },
    ])
    const root = section('page', [
      protectedSection,
      {
        ...section('details', [text('summary', { tagName: 'summary' }), text('answer')]),
        tagName: 'details',
      },
      { ...section('p', [text('inline')]), tagName: 'p' },
      { ...section('list', [text('item', { tagName: 'li' })]), tagName: 'ul' },
      text('stray', { tagName: 'tr' }),
      text('end'),
    ])
    for (const id of [
      'page',
      'guard',
      'hidden-inside',
      'managed',
      'managed-inside',
      'slot',
      'slot-inside',
      'summary',
      'answer',
      'inline',
      'item',
      'stray',
      'missing',
    ]) {
      expect(canGroupComponent(root, id, richText), id).toBe(false)
      expect(getGroupCandidates(root, id, richText), id).toBeNull()
    }
    expect(getGroupCandidates(root, 'whole', richText)?.siblings.map((n) => n.id)).toEqual([
      'whole',
      'details',
      'p',
      'list',
    ])
    const engine = setup(root, 'whole')
    const id = groupComponents(engine, 'whole', 'whole', { layout: 'column', richText })!
    expect(findNode(engine.getTree(), id)?.style).toEqual({
      display: 'flex',
      'flex-direction': 'column',
    })
    expect(findNode(engine.getTree(), 'whole')).toBe(protectedSection)
  })

  it('遵守宿主自訂標籤，以及以名稱、型別或最終子項目接管新容器的 resolver', () => {
    const registry = createTypeRegistry({
      section: { tagName: 'table' },
      area: { tagName: 'div' },
      row: { tagName: 'tr' },
    })
    const root: ComponentNode = {
      ...section('page', [
        section('strict', [text('cant')]),
        { ...section('area', [text('allowed'), text('blocked', { type: 'row' })]), type: 'area' },
      ]),
      tagName: 'main',
    }
    expect(canGroupComponent(root, 'cant', undefined, registry)).toBe(false)
    expect(
      getGroupCandidates(root, 'allowed', undefined, registry)?.siblings.map((n) => n.id),
    ).toEqual(['allowed'])
    const engine = setup(root, 'allowed')
    for (const supports of [
      (n: ComponentNode) => n.name === '接管',
      (n: ComponentNode) => n.tagName === 'div' && n.children?.[0]?.id === 'allowed',
      (n: ComponentNode) => n.type === 'section' && n.tagName === 'div',
    ]) {
      expect(
        groupComponents(engine, 'allowed', 'allowed', {
          name: '接管',
          richText: { supports },
          registry,
        }),
      ).toBeNull()
      expect(engine.getTree()).toBe(root)
    }
  })

  it('送出時比較原父層和預覽 IDs，不會偷偷包含新增或已改順序的相鄰元件', () => {
    const original = section('page', [
      section('parent', [text('a'), text('b'), text('c')]),
      section('target'),
    ])
    const engine = setup(original, 'a')
    const options = { expectedParentId: 'parent', expectedIds: ['a', 'b', 'c'] }
    engine.insert('parent', text('new'), 1)
    const afterInsert = engine.getTree()
    expect(groupComponents(engine, 'a', 'c', options)).toBeNull()
    expect(engine.getTree()).toBe(afterInsert)
    engine.undo()
    engine.move('b', 'parent', 2)
    expect(groupComponents(engine, 'a', 'c', options)).toBeNull()
    engine.undo()
    for (const id of options.expectedIds) engine.move(id, 'target')
    expect(groupComponents(engine, 'a', 'c', options)).toBeNull()
    engine.select('b')
    expect(groupComponents(engine, 'a', 'c')).toBeNull()
  })

  it('選取中的兄弟被鎖定時拒絕提交；宿主在驗證期間更動文件也不覆寫', () => {
    const root = section('page', [text('a'), text('b')])
    const engine = setup(root, 'a')
    engine.update('b', { locked: true })
    const locked = engine.getTree()
    expect(groupComponents(engine, 'a', 'b')).toBeNull()
    expect(engine.getTree()).toBe(locked)
    engine.undo()
    const supports = vi.fn((node: ComponentNode) => {
      if (node.id === 'b') engine.update('a', { name: '外部重新命名' })
      return false
    })
    expect(groupComponents(engine, 'a', 'b', { richText: { supports } })).toBeNull()
    expect(findNode(engine.getTree(), 'a')?.name).toBe('外部重新命名')
    expect(engine.getTree().children?.map((n) => n.id)).toEqual(['a', 'b'])
  })

  it.each(['undo', 'select'])(
    '宿主在歷程事件同步執行 %s，停止選取已撤回的容器或接管焦點',
    (change) => {
      const root = section('page', [text('a'), text('b')])
      const engine = setup(root, 'a')
      let reacted = false
      engine.subscribe((event) => {
        if (reacted || event.type !== 'history') return
        reacted = true
        if (change === 'undo') engine.undo()
        else engine.select('b')
      })
      expect(groupComponents(engine, 'a', 'b')).toBeNull()
      if (change === 'undo') expect(engine.getTree()).toBe(root)
      else expect(engine.getSelection()).toBe('b')
    },
  )

  it('名稱可留空，拒絕控制字元或超過宿主上限的 UTF-8 位元組數，維持名稱原意', () => {
    expect(isValidGroupName('')).toBe(true)
    expect(isValidGroupName('界'.repeat(166) + 'OK')).toBe(true)
    expect(isValidGroupName('界'.repeat(167))).toBe(false)
    const root = section('page', [text('a')])
    const engine = setup(root, 'a')
    expect(groupComponents(engine, 'a', 'a', { name: 'A\u0000B' })).toBeNull()
    expect(groupComponents(engine, 'a', 'a', { name: '界'.repeat(167) })).toBeNull()
    expect(engine.getTree()).toBe(root)
    expect(engine.canUndo()).toBe(false)
  })
})
