import { describe, expect, it } from 'vitest'
import {
  createEngine,
  createTypeRegistry,
  findNode,
  type ComponentNode,
  toHTML,
} from '@cluion/sigil-core'
import {
  applyInlineTextLink,
  canLinkInlineText,
  captureInlineTextLink,
  collectInlineLinkSections,
} from '../src/inline-text-link.js'

const emphasis: ComponentNode = { id: 'strong', type: 'text', tagName: 'strong', content: '已加粗' }
const oldLink: ComponentNode = {
  id: 'existing',
  type: 'text',
  tagName: 'a',
  attributes: { href: '/old' },
  content: '舊連結',
}
const paragraph: ComponentNode = {
  id: 'p',
  type: 'text',
  tagName: 'p',
  name: '活動簡介',
  className: 'intro',
  style: { color: 'green' },
  responsiveStyles: { mobile: { 'font-size': '14px' } },
  attributes: { lang: 'zh-Hant', id: 'introduction' },
  content: '請先閱讀報名說明。',
  children: [emphasis, oldLink],
}
const root: ComponentNode = { id: 'root', type: 'section', children: [paragraph] }

function setup(tree = root) {
  const engine = createEngine({ doc: { version: 1, root: tree } })
  engine.select(paragraph.id)
  return engine
}

const range = { text: paragraph.content!, start: 4, end: 8 }

describe('native links on an inline text selection', () => {
  it('links only the selection, retaining the authored parent and the order and identities of its children', () => {
    const engine = setup()
    const capture = captureInlineTextLink(root, paragraph.id, range)!
    const id = applyInlineTextLink(engine, capture, '/apply', true)
    expect(id).toBeTruthy()
    const next = engine.getTree().children![0]!
    expect(next).toEqual({
      ...paragraph,
      content: '請先閱讀',
      children: [
        {
          id,
          type: 'text',
          tagName: 'a',
          content: '報名說明',
          attributes: { href: '/apply', target: '_blank', rel: 'noopener' },
        },
        { id: expect.any(String), type: 'text', tagName: 'span', content: '。' },
        emphasis,
        oldLink,
      ],
    })
    expect(next.children![2]).toBe(emphasis)
    expect(next.children![3]).toBe(oldLink)
    expect(engine.getSelection()).toBe(paragraph.id)
    expect(toHTML(engine.toJSON())).toContain(
      '請先閱讀<a href="/apply" target="_blank" rel="noopener">報名說明</a><span>。</span><strong>已加粗</strong><a href="/old">舊連結</a>',
    )
    expect(createEngine({ doc: JSON.parse(JSON.stringify(engine.toJSON())) }).getTree()).toEqual(
      engine.getTree(),
    )
    engine.undo()
    expect(engine.getTree()).toBe(root)
    engine.redo()
    expect(engine.getTree().children![0]).toBe(next)
  })

  it.each([
    ['整段文字', 0, 4, '', '整段文字', undefined],
    ['📚前後', 0, 2, '', '📚', '前後'],
    ['最末兩字', 2, 4, '最末', '兩字', undefined],
    ['標籤 <活動>', 3, 7, '標籤 ', '<活動>', undefined],
  ] as const)(
    'checkpoints the live draft and safely splits %s at UTF-16 boundaries',
    (text, start, end, prefix, selected, suffix) => {
      const engine = setup()
      const capture = captureInlineTextLink(root, paragraph.id, { text, start, end })!
      expect(applyInlineTextLink(engine, capture, 'mailto:info@example.org')).toBeTruthy()
      const result = engine.getTree()
      const parent = result.children![0]!
      expect(parent.content).toBe(prefix)
      expect(parent.children?.[0]).toMatchObject({ tagName: 'a', content: selected })
      expect(parent.children?.[0]?.attributes).toEqual({ href: 'mailto:info@example.org' })
      if (suffix) expect(parent.children?.[1]?.content).toBe(suffix)
      expect(parent.children).toHaveLength(suffix ? 4 : 3)
      if (selected.includes('<')) expect(toHTML(engine.toJSON())).toContain('&lt;活動&gt;</a>')
      engine.undo()
      expect(engine.getTree().children?.[0]).toEqual({ ...paragraph, content: text })
      engine.undo()
      expect(engine.getTree()).toBe(root)
      engine.redo()
      engine.redo()
      expect(engine.getTree()).toBe(result)
    },
  )

  it.each([
    [
      'https://例子.測試/活動?區域=台北#報名',
      'https://xn--fsqu00a.xn--g6w251d/%E6%B4%BB%E5%8B%95?%E5%8D%80%E5%9F%9F=%E5%8F%B0%E5%8C%97#%E5%A0%B1%E5%90%8D',
      true,
    ],
    ['https://EXAMPLE.org:443', 'https://EXAMPLE.org:443', true],
    ['/繁體中文', '/繁體中文', true],
    ['MAILTO:host@example.org', 'mailto:host@example.org', false],
    ['tel:+886229991111', 'tel:+886229991111', false],
  ] as const)(
    'keeps %s portable through document and HTML round trips',
    (value, expected, blank) => {
      const engine = setup()
      const capture = captureInlineTextLink(root, paragraph.id, range)!
      expect(applyInlineTextLink(engine, capture, value, true)).toBeTruthy()
      const saved = createEngine({ doc: JSON.parse(JSON.stringify(engine.toJSON())) })
      const link = saved.getTree().children![0]!.children![0]!
      expect(link.attributes).toEqual(
        blank ? { href: expected, target: '_blank', rel: 'noopener' } : { href: expected },
      )
      const page = new DOMParser().parseFromString(toHTML(saved.toJSON()), 'text/html')
      expect(page.querySelector('a')?.getAttribute('href')).toBe(expected)
    },
  )

  it('rejects collapsed, whitespace-only, out-of-bounds and broken UTF-16 ranges', () => {
    for (const [start, end] of [
      [1, 1],
      [0, 1],
      [1, 3],
      [-1, 1],
      [1, 8],
      [3, 2],
      [0.5, 3],
      [4, 5],
    ] as const) {
      expect(
        captureInlineTextLink(root, paragraph.id, { text: '📚說明 ', start, end }),
      ).toBeUndefined()
    }
    const engine = setup()
    const capture = captureInlineTextLink(root, paragraph.id, range)!
    for (const invalid of ['', 'javascript:alert(1)', '//other.example/a']) {
      expect(applyInlineTextLink(engine, capture, invalid)).toBeUndefined()
      expect(engine.getTree()).toBe(root)
    }
  })

  it('resolves registered tag names and guards HTML content models and protected component paths', () => {
    for (const tagName of [
      'button',
      'a',
      'ul',
      'table',
      'select',
      'option',
      'textarea',
      'script',
      'svg',
      'math',
      'template',
      'label',
      'summary',
      'colgroup',
    ]) {
      expect(canLinkInlineText({ ...root, tagName }, paragraph.id), tagName).toBe(false)
      expect(canLinkInlineText({ ...paragraph, tagName }, paragraph.id), tagName).toBe(false)
    }
    const table: ComponentNode = {
      id: 'table',
      type: 'section',
      tagName: 'table',
      children: [
        { id: 'row', type: 'section', tagName: 'tr', children: [{ ...paragraph, tagName: 'td' }] },
      ],
    }
    expect(canLinkInlineText(table, paragraph.id)).toBe(true)
    for (const changes of [
      { type: 'shortcode' },
      { type: 'rich-text' },
      { type: 'button', tagName: 'div' },
      { shortcode: { name: 'event', props: {} } },
      { locked: true },
      { hidden: true },
      ...[
        { disabled: '' },
        { inert: '' },
        { readonly: '' },
        { hidden: 'until-found' },
        { 'ARIA-READONLY': 'TRUE' },
        { 'ARIA-DISABLED': 'true' },
        { 'aria-hidden': 'true' },
        { contenteditable: 'false' },
        { role: 'button' },
        { role: 'link' },
      ].map((attributes) => ({ attributes })),
    ] as Partial<ComponentNode>[]) {
      expect(canLinkInlineText({ ...root, ...changes }, paragraph.id)).toBe(false)
      expect(canLinkInlineText({ ...paragraph, ...changes }, paragraph.id)).toBe(false)
    }
    const registry = createTypeRegistry({ 'nav-control': { tagName: 'A' } })
    expect(canLinkInlineText({ ...root, type: 'nav-control' }, paragraph.id, { registry })).toBe(
      false,
    )
  })

  it('checks host ownership of source, staged typing, new children and projected ancestors before the first write', () => {
    const selection = { text: '新內容!', start: 1, end: 3 }
    for (const supports of [
      (node: ComponentNode) => node === paragraph,
      (node: ComponentNode) => node === root,
      (node: ComponentNode) => node.content === selection.text,
      (node: ComponentNode) => node.tagName === 'a' && node.attributes?.href === '#section',
      (node: ComponentNode) => node.tagName === 'span' && node.content === '!',
      (node: ComponentNode) => node.id === 'p' && node.children!.length > 2,
      (node: ComponentNode) => node.id === 'root' && node.children![0]!.children!.length > 2,
    ]) {
      const engine = setup()
      const capture = captureInlineTextLink(root, paragraph.id, selection, {
        richText: { supports },
      })
      if (capture) expect(applyInlineTextLink(engine, capture, '#section')).toBeUndefined()
      expect(engine.getTree()).toBe(root)
      expect(engine.canUndo()).toBe(false)
    }
  })

  it('invalidates an open range after outside edits or selection changes', () => {
    const capture = captureInlineTextLink(root, paragraph.id, range)!
    const engine = setup()
    engine.select(root.id)
    expect(applyInlineTextLink(engine, capture, '/apply')).toBeUndefined()
    engine.select(paragraph.id)
    engine.update(paragraph.id, { content: '外部版本' })
    expect(applyInlineTextLink(engine, capture, '/apply')).toBeUndefined()
    expect(engine.getTree().children![0]!.content).toBe('外部版本')
  })

  it('keeps a host change made during the draft checkpoint without applying stale link offsets', () => {
    const engine = setup()
    const selection = { text: '新內容!', start: 1, end: 3 }
    const capture = captureInlineTextLink(root, paragraph.id, selection)!
    const stop = engine.subscribe((event) => {
      if (
        event.type === 'patch' &&
        event.patch.type === 'update' &&
        event.patch.content === selection.text
      ) {
        stop()
        engine.update(paragraph.id, { content: '來自其他視窗' })
      }
    })
    expect(applyInlineTextLink(engine, capture, 'tel:+886234567890')).toBeUndefined()
    expect(engine.getTree().children![0]).toEqual({ ...paragraph, content: '來自其他視窗' })
  })
})

describe('linking selected text to page sections', () => {
  const heading: ComponentNode = { id: 'details', type: 'text', tagName: 'h2', content: '報名須知' }
  const wrap: ComponentNode = {
    id: 'wrapper',
    type: 'section',
    name: '活動規則',
    children: [paragraph],
  }
  const tree: ComponentNode = { ...root, children: [wrap, heading] }

  it('offers visible authored destinations in order and distinguishes repeated section titles', () => {
    const page = {
      ...root,
      children: [
        paragraph,
        heading,
        {
          id: 'first',
          type: 'section',
          name: '上午場',
          children: [{ id: 'am', type: 'text', tagName: 'h3', content: '材料' }],
        },
        {
          id: 'second',
          type: 'section',
          name: '下午場',
          children: [{ id: 'pm', type: 'text', tagName: 'h3', content: '材料' }],
        },
        { id: 'blank', type: 'text', tagName: 'h4' },
        { ...heading, id: 'locked', locked: true },
        { ...heading, id: 'findable', attributes: { id: 'schedule', hidden: 'UNTIL-FOUND' } },
        { ...heading, id: 'locked-anchor', locked: true, attributes: { id: 'fixed' } },
        { ...heading, id: 'inert', attributes: { inert: '' } },
        { ...heading, id: 'managed' },
        { ...heading, id: 'dark', style: { display: 'none' } },
        { ...heading, id: 'dup', attributes: { id: 'duplicate' } },
        { ...heading, id: 'dup-hidden', hidden: true, attributes: { id: 'duplicate' } },
      ],
    }
    const engine = setup(page)
    const capture = captureInlineTextLink(page, paragraph.id, range, {
      richText: { supports: (n) => n.id === 'managed' },
    })!
    const choices = collectInlineLinkSections(capture)
    expect(choices.map((item) => item.id)).toEqual([
      'details',
      'first',
      'am',
      'second',
      'pm',
      'findable',
      'locked-anchor',
    ])
    expect(choices.find((item) => item.id === 'am')?.label).toContain('上午場')
    expect(choices.find((item) => item.id === 'pm')?.label).toContain('下午場')
    expect(choices.at(-1)?.label).toContain('#fixed')
    for (const id of [
      'blank',
      'locked',
      'inert',
      'managed',
      'dark',
      'dup',
      'dup-hidden',
      paragraph.id,
    ]) {
      expect(applyInlineTextLink(engine, capture, '', false, id)).toBeUndefined()
    }
    expect(engine.getTree()).toBe(page)
    expect(engine.canUndo()).toBe(false)
  })

  it('reuses a unique existing Unicode anchor on a locked heading without modifying its branch', () => {
    const fixed = { ...heading, locked: true, attributes: { ID: '報名須知' } }
    const page = { ...tree, children: [wrap, fixed] }
    const engine = setup(page)
    const capture = captureInlineTextLink(page, paragraph.id, range)!
    const link = applyInlineTextLink(engine, capture, '', false, fixed.id)!
    expect(findNode(engine.getTree(), fixed.id)).toBe(fixed)
    expect(findNode(engine.getTree(), link)?.attributes?.href).toBe(
      '#' + encodeURIComponent('報名須知'),
    )
    engine.undo()
    expect(engine.getTree()).toBe(page)
  })

  it.each(['details', 'wrapper'])(
    'installs an unanchored destination and its link atomically for %s',
    (targetId) => {
      const engine = setup(tree)
      const text = '先看報名須知！'
      const capture = captureInlineTextLink(tree, paragraph.id, { text, start: 2, end: 6 })!
      const observed: boolean[][] = []
      const stop = engine.subscribe(() => {
        const target = findNode(engine.getTree(), targetId)!
        const p = findNode(engine.getTree(), paragraph.id)!
        observed.push([
          !!target.attributes?.id,
          !!p.children?.some((node) => node.content === '報名須知'),
        ])
      })
      const id = applyInlineTextLink(engine, capture, '', false, targetId)!
      stop()
      expect(id).toBeTruthy()
      expect(observed.every(([anchor, link]) => anchor === link)).toBe(true)
      const anchor = findNode(engine.getTree(), targetId)?.attributes?.id
      expect(anchor).toMatch(/^section-/)
      const built = engine.getTree()
      expect(findNode(built, id)?.attributes).toEqual({ href: '#' + anchor })
      const page = new DOMParser().parseFromString(toHTML(engine.toJSON()), 'text/html')
      expect(page.getElementById(anchor!)).not.toBeNull()
      expect(page.querySelector('a')?.textContent).toBe('報名須知')
      engine.undo()
      expect(findNode(engine.getTree(), targetId)?.attributes?.id).toBeUndefined()
      expect(findNode(engine.getTree(), paragraph.id)?.content).toBe(text)
      engine.redo()
      expect(engine.getTree()).toBe(built)
      engine.undo()
      engine.undo()
      expect(engine.getTree()).toBe(tree)
    },
  )

  it('keeps child components when linking the leading text of a container to its own descendant', () => {
    const source = { ...paragraph, tagName: 'div', children: [heading, oldLink] }
    const page = { ...root, children: [source] }
    const engine = setup(page)
    const capture = captureInlineTextLink(page, source.id, range)!
    const id = applyInlineTextLink(engine, capture, '', false, heading.id)!
    const saved = findNode(engine.getTree(), source.id)!
    const anchor = findNode(saved, heading.id)?.attributes?.id
    expect(anchor).toBeTruthy()
    expect(findNode(saved, id)?.attributes?.href).toBe('#' + anchor)
    expect(saved.content).toBe('請先閱讀')
    expect(saved.children?.slice(-2).map((n) => n.id)).toEqual([heading.id, oldLink.id])
    expect(saved.children?.at(-1)).toBe(oldLink)
    engine.undo()
    expect(engine.getTree()).toBe(page)
  })

  it('declines a destination claimed by a host only after both sides of the edit are present', () => {
    const engine = setup(tree)
    const capture = captureInlineTextLink(tree, paragraph.id, range, {
      richText: {
        supports: (n) =>
          n.id === root.id &&
          !!findNode(n, heading.id)?.attributes?.id &&
          findNode(n, paragraph.id)?.content === '請先閱讀',
      },
    })!
    expect(applyInlineTextLink(engine, capture, '', false, heading.id)).toBeUndefined()
    expect(engine.getTree()).toBe(tree)
    expect(engine.canUndo()).toBe(false)
  })

  it('preserves a concurrent destination edit during draft checkpoint without adding an orphan anchor', () => {
    const engine = setup(tree)
    const capture = captureInlineTextLink(tree, paragraph.id, {
      text: '新的草稿',
      start: 2,
      end: 4,
    })!
    const unsubscribe = engine.subscribe((event) => {
      if (event.type !== 'patch') return
      unsubscribe()
      engine.update(heading.id, { locked: true })
    })
    expect(applyInlineTextLink(engine, capture, '', false, heading.id)).toBeUndefined()
    expect(findNode(engine.getTree(), heading.id)).toEqual({ ...heading, locked: true })
    expect(findNode(engine.getTree(), paragraph.id)).toEqual({ ...paragraph, content: '新的草稿' })
  })
})
