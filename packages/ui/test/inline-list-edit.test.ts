import { afterEach, describe, expect, it } from 'vitest'
import { createTypeRegistry, type ComponentNode } from '@cluion/sigil-core'
import {
  canJoinPreviousListItem,
  planInlineListEdit,
  planInlineListJoin,
  readInlineListItem,
  readInlineListSelection,
  setInlineListCaret,
} from '../src/inline-list-edit.js'

const item: ComponentNode = {
  id: 'item',
  type: 'text',
  tagName: 'LI',
  name: '講師',
  content: '原始文字',
  className: 'agenda',
  hiddenOn: ['tablet'],
  style: { color: 'red' },
  responsiveStyles: { mobile: { 'font-size': '16px' } },
  attributes: {
    id: 'anchor',
    Class: 'author',
    lang: 'zh-Hant',
    dir: 'rtl',
    value: '3',
    'aria-label': '講師',
    'data-record': 'same',
    style: 'font-weight:bold',
  },
}
const previous: ComponentNode = { id: 'previous', type: 'section', tagName: 'li', locked: true }
const next: ComponentNode = {
  id: 'next',
  type: 'section',
  tagName: 'li',
  children: [{ id: 'rich', type: 'rich-text' }],
}
const list: ComponentNode = {
  id: 'list',
  type: 'section',
  tagName: 'ol',
  children: [previous, item, next],
}
const root: ComponentNode = { id: 'root', type: 'section', children: [list] }
describe('inline list planning', () => {
  it('uses the live draft and selection, keeps original identity and only copies presentation to subsequent items', () => {
    const result = planInlineListEdit(
      root,
      item.id,
      { text: '前選中後', start: 1, end: 3 },
      'a\r\n\r\n  b  \rc',
    )!
    expect(result.list).toBe(list)
    expect(result.item).toBe(item)
    const [a, first, empty, space, last, z] = result.children
    expect(a).toBe(previous)
    expect(z).toBe(next)
    expect(first).toEqual({ ...item, content: '前a' })
    expect([empty?.content, space?.content, last?.content]).toEqual(['', '  b  ', 'c後'])
    for (const entry of [empty, space, last]) {
      expect(entry).toMatchObject({
        type: 'text',
        tagName: 'li',
        className: 'agenda',
        hiddenOn: ['tablet'],
        style: item.style,
        responsiveStyles: item.responsiveStyles,
      })
      expect(entry!.attributes).toEqual({
        Class: 'author',
        lang: 'zh-Hant',
        dir: 'rtl',
        style: 'font-weight:bold',
      })
      expect(entry!.name).toBeUndefined()
    }
    expect(new Set(result.children.map((n) => n.id)).size).toBe(result.children.length)
    expect(result.focusId).toBe(last!.id)
    expect(result.caret).toBe(1)
    expect(item.content).toBe('原始文字')
  })
  it('splits at the beginning or end, allows empty items and counts emoji in DOM offsets', () => {
    const end = planInlineListEdit(root, item.id, { text: '原始文字', start: 4, end: 4 }, '\n')!
    expect(end.children[1]).toBe(item)
    expect(end.children[2]?.content).toBe('')
    const start = planInlineListEdit(root, item.id, { text: '中文', start: 0, end: 0 }, '\n')!
    expect(start.children[1]?.content).toBe('')
    expect(start.children[2]?.content).toBe('中文')
    expect(start.caret).toBe(0)
    const pasted = planInlineListEdit(
      root,
      item.id,
      { text: '🧁餅乾', start: 2, end: 2 },
      '雪\n🍪',
    )!
    expect(pasted.children[1]?.content).toBe('🧁雪')
    expect(pasted.children[2]?.content).toBe('🍪餅乾')
    expect(pasted.caret).toBe(2)
    const single = planInlineListEdit(root, item.id, { text: 'ab', start: 1, end: 1 }, '  ')!
    expect(single.children[1]?.content).toBe('a  b')
    expect(single.focusId).toBe(item.id)
    expect(single.caret).toBe(3)
  })
  it('recognizes registered flow hosts and rejects protected, malformed or managed structures', () => {
    const custom = { ...root, type: 'custom-container' }
    expect(readInlineListItem(custom, item.id)).toBeUndefined()
    expect(
      readInlineListItem(
        custom,
        item.id,
        undefined,
        createTypeRegistry({ 'custom-container': { tagName: 'article' } }),
      )?.item,
    ).toBe(item)
    const protectedAttributes: Record<string, string>[] = [
      { readOnly: '' },
      { 'ARIA-READONLY': 'TRUE' },
      { contenteditable: 'false' },
      { inert: '' },
      { hidden: '' },
    ]
    for (const attributes of protectedAttributes) {
      expect(readInlineListItem({ ...root, attributes }, item.id)).toBeUndefined()
    }
    for (const changed of [
      { locked: true },
      { hidden: true },
      { type: 'widget' },
      { tagName: 'span' },
      { children: [next] },
      { attributes: { 'ARIA-HIDDEN': 'true' } },
    ]) {
      expect(
        readInlineListItem({ ...list, children: [{ ...item, ...changed }] }, item.id),
      ).toBeUndefined()
    }
    expect(
      readInlineListItem({ ...list, children: [item, { ...next, tagName: 'section' }] }, item.id),
    ).toBeUndefined()
    expect(readInlineListItem(root, item.id, { supports: (n) => n === list })).toBeUndefined()
    for (const supports of [
      (n: ComponentNode) => n.content === '後',
      (n: ComponentNode) => n.id === 'list' && n.children!.length > 3,
      (n: ComponentNode) => n.id === 'root' && n.children![0]!.children!.length > 3,
    ])
      expect(
        planInlineListEdit(root, item.id, { text: '前後', start: 1, end: 1 }, '\n', { supports }),
      ).toBeUndefined()
    expect(
      planInlineListEdit(root, item.id, { text: 'a', start: -1, end: 0 }, '\n'),
    ).toBeUndefined()
    expect(planInlineListEdit(root, item.id, { text: 'a', start: 1, end: 0 }, '\n')).toBeUndefined()
  })
})

describe('inline list joins', () => {
  const left: ComponentNode = {
    id: 'left',
    type: 'text',
    tagName: 'li',
    content: '🍋 ',
    name: '前項',
  }
  const right: ComponentNode = {
    id: 'right',
    type: 'text',
    tagName: 'li',
    content: ' 茶',
    name: '次項',
  }
  const source: ComponentNode = { ...list, children: [previous, left, right, next] }
  it('joins in either direction using the active draft, and places the caret at the original join', () => {
    const backwards = planInlineListJoin(
      source,
      right.id,
      { text: ' 新稿', start: 0, end: 0 },
      'backward',
    )!
    expect(backwards.item).toBe(right)
    expect(backwards.neighbor).toBe(left)
    expect(backwards.focusId).toBe(left.id)
    expect(backwards.caret).toBe(3)
    expect(backwards.children).toEqual([previous, { ...left, content: '🍋  新稿' }, next])
    expect(backwards.children[0]).toBe(previous)
    expect(backwards.children[2]).toBe(next)
    const forwards = planInlineListJoin(
      source,
      left.id,
      { text: '前段 ', start: 3, end: 3 },
      'forward',
    )!
    expect(forwards.item).toBe(left)
    expect(forwards.neighbor).toBe(right)
    expect(forwards.focusId).toBe(left.id)
    expect(forwards.caret).toBe(3)
    expect(forwards.children[1]).toEqual({ ...left, content: '前段  茶' })
    expect(source.children).toEqual([previous, left, right, next])
  })
  it('rejoins an authored split after serialization, preserving all attributes and formatting of the first item', () => {
    const split = planInlineListEdit(root, item.id, { text: '原始文字', start: 2, end: 2 }, '\n')!
    const reloaded: ComponentNode = structuredClone({ ...list, children: split.children })
    expect(canJoinPreviousListItem(reloaded, split.focusId)).toBe(true)
    const join = planInlineListJoin(
      reloaded,
      split.focusId,
      { text: '文字', start: 0, end: 0 },
      'backward',
    )!
    expect(join.children).toEqual(list.children)
    expect(join.children[1]!.attributes).toBe(reloaded.children![1]!.attributes)
    expect(join.focusId).toBe(item.id)
    expect(join.caret).toBe(2)
  })
  it('requires a collapsed selection on the relevant edge and never crosses the ends of a list', () => {
    for (const [id, dir, start, end] of [
      ['left', 'backward', 0, 0],
      ['right', 'forward', 2, 2],
      ['right', 'backward', 1, 1],
      ['left', 'forward', 0, 0],
      ['right', 'backward', 0, 1],
      ['left', 'forward', 1, 2],
      ['left', 'forward', 3, 3],
    ] as const)
      expect(planInlineListJoin(source, id, { text: '甲乙', start, end }, dir)).toBeUndefined()
    expect(canJoinPreviousListItem(source, 'left')).toBe(false)
    expect(canJoinPreviousListItem(source, 'right')).toBe(true)
    const empty = planInlineListJoin(source, 'right', { text: '', start: 0, end: 0 }, 'backward')!
    expect(empty.children[1]).toBe(left)
    expect(empty.caret).toBe(3)
  })
  it('protects right-hand anchors, semantics, language, classes and authored CSS at each breakpoint', () => {
    const styles = { margin: '4px', 'margin-left': '10px' }
    const decorated = {
      ...left,
      attributes: { lang: 'en', dir: 'ltr', class: 'english', style: 'color:navy' },
      className: 'step',
      style: styles,
      responsiveStyles: { tablet: { color: 'red' }, mobile: { padding: '8px' } },
    }
    const peer = { ...decorated, id: 'right', content: 'right' }
    const pairs = (a: ComponentNode, b: ComponentNode) => ({ ...list, children: [a, b] })
    expect(canJoinPreviousListItem(pairs(decorated, structuredClone(peer)), peer.id)).toBe(true)
    expect(
      canJoinPreviousListItem(pairs(decorated, { ...peer, hiddenOn: ['mobile'] }), peer.id),
    ).toBe(false)
    expect(
      canJoinPreviousListItem(
        pairs(
          { ...decorated, hiddenOn: ['mobile', 'tablet'] },
          { ...peer, hiddenOn: ['tablet', 'mobile'] },
        ),
        peer.id,
      ),
    ).toBe(true)
    const specificAttributes: Record<string, string>[] = [
      { ID: 'anchor' },
      { 'aria-label': 'title' },
      { VALUE: '4' },
      { role: 'note' },
      { 'data-linked': 'host' },
      { name: 'anchor' },
      { title: 'hint' },
      { lang: 'fr' },
      { dir: 'rtl' },
      { class: 'alternate' },
      { style: 'color:blue' },
      { LANG: 'fr' },
    ]
    for (const attrs of specificAttributes) {
      const changed = { ...peer, attributes: { ...peer.attributes, ...attrs } }
      expect(canJoinPreviousListItem(pairs(decorated, changed), peer.id)).toBe(false)
      expect(
        planInlineListJoin(
          pairs(decorated, changed),
          left.id,
          { text: '', start: 0, end: 0 },
          'forward',
        ),
      ).toBeUndefined()
    }
    expect(
      canJoinPreviousListItem(
        pairs({ ...decorated, attributes: { ...decorated.attributes, LANG: 'fr' } }, peer),
        peer.id,
      ),
    ).toBe(false)
    for (const overrides of [
      { className: 'other' },
      { style: { margin: '4px', 'margin-left': '2px' } },
      { style: { 'margin-left': '10px', margin: '4px' } },
      { responsiveStyles: { ...peer.responsiveStyles, tablet: { color: 'green' } } },
      { responsiveStyles: { ...peer.responsiveStyles, mobile: { padding: '0' } } },
    ])
      expect(canJoinPreviousListItem(pairs(decorated, { ...peer, ...overrides }), peer.id)).toBe(
        false,
      )
  })
  it('respects structural, read-only and adapter boundaries on either item and the proposed ancestry', () => {
    const custom = { ...root, type: 'custom-host', children: [source] }
    const registry = createTypeRegistry({ 'custom-host': { tagName: 'article' } })
    expect(canJoinPreviousListItem(custom, right.id, undefined, registry)).toBe(true)
    expect(
      canJoinPreviousListItem({ ...custom, locked: true }, right.id, undefined, registry),
    ).toBe(false)
    for (const change of [
      { locked: true },
      { hidden: true },
      { type: 'rich-text' },
      { type: 'widget' },
      { children: [next] },
      { attributes: { readOnly: '' } },
    ]) {
      expect(
        canJoinPreviousListItem({ ...source, children: [{ ...left, ...change }, right] }, right.id),
      ).toBe(false)
      expect(
        canJoinPreviousListItem({ ...source, children: [left, { ...right, ...change }] }, right.id),
      ).toBe(false)
    }
    const tree = { ...root, children: [source] }
    for (const supports of [
      (n: ComponentNode) => n === left,
      (n: ComponentNode) => n === right,
      (n: ComponentNode) => n === source,
      (n: ComponentNode) => n.content === '🍋  茶',
      (n: ComponentNode) => n.id === source.id && n.children?.length === 3,
      (n: ComponentNode) => n.id === tree.id && n.children![0]!.children!.length === 3,
    ])
      expect(
        planInlineListJoin(tree, right.id, { text: right.content!, start: 0, end: 0 }, 'backward', {
          supports,
        }),
      ).toBeUndefined()
    expect(
      canJoinPreviousListItem(tree, right.id, {
        supports(n) {
          if (n.id === source.id) expect(n).toBe(source)
          return false
        },
      }),
    ).toBe(true)
  })
})

describe('inline list contenteditable ranges', () => {
  const hosts: HTMLElement[] = []
  afterEach(() => {
    for (const host of hosts.splice(0)) host.remove()
  })
  function surface() {
    const li = document.createElement('li')
    li.setAttribute('contenteditable', 'true')
    document.body.append(li)
    hosts.push(li)
    return li
  }
  function select(start: Node, a: number, end: Node, b: number) {
    const range = document.createRange()
    range.setStart(start, a)
    range.setEnd(end, b)
    const selection = document.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
  }
  it('reads DOM endpoints across inline text, line breaks and native empty lines', () => {
    const li = surface()
    const wrapped = document.createElement('span')
    wrapped.append('名稱')
    const blank = document.createElement('div')
    blank.append(document.createElement('br'))
    const last = document.createElement('div')
    last.append('  👋')
    li.append('中文', wrapped, blank, last)
    select(wrapped.firstChild!, 1, last.firstChild!, 2)
    expect(readInlineListSelection(li)).toEqual({ text: '中文名稱\n\n  👋', start: 3, end: 8 })
    li.replaceChildren('a', document.createElement('br'), 'b')
    select(li, 1, li, 2)
    expect(readInlineListSelection(li)).toEqual({ text: 'a\nb', start: 1, end: 2 })
  })
  it('restores the caret including blank list items and refuses ranges outside or across managed markup', () => {
    const li = surface()
    li.append(document.createTextNode('a'), document.createTextNode('🍋b'))
    expect(setInlineListCaret(li, 3)).toBe(true)
    expect(readInlineListSelection(li)).toEqual({ text: 'a🍋b', start: 3, end: 3 })
    expect(setInlineListCaret(li, 8)).toBe(false)
    const other = surface()
    other.append('外')
    select(other, 0, other, 1)
    expect(readInlineListSelection(li)).toBeUndefined()
    li.replaceChildren(document.createElement('br'))
    expect(setInlineListCaret(li, 0)).toBe(true)
    expect(readInlineListSelection(li)).toEqual({ text: '', start: 0, end: 0 })
    li.replaceChildren()
    expect(setInlineListCaret(li, 0)).toBe(true)
    expect(readInlineListSelection(li)).toEqual({ text: '', start: 0, end: 0 })
    const fragment = document.createElement('span')
    fragment.dataset.sigilId = 'owned'
    fragment.append('不可拆散')
    li.replaceChildren(fragment)
    select(fragment, 0, fragment, 1)
    expect(readInlineListSelection(li)).toBeUndefined()
    li.setAttribute('aria-readonly', 'true')
    expect(setInlineListCaret(li, 0)).toBe(false)
  })
})
