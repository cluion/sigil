import {
  createEngine,
  createTypeRegistry,
  findNode,
  toHTML,
  type ComponentNode,
} from '@cluion/sigil-core'
import { describe, expect, it } from 'vitest'
import { applyInlineTextMark, inlineTextMarkStates } from '../src/inline-text-mark.js'

const title: ComponentNode = {
  id: 'title',
  type: 'text',
  tagName: 'h2',
  content: '請先閱讀報名說明。',
  name: '工作坊標題',
  attributes: { id: 'signup' },
  className: 'lead',
  responsiveStyles: { mobile: { 'font-size': '16px' } },
}
const other: ComponentNode = { id: 'other', type: 'section' }
function setup(node = title) {
  const root = { id: 'page', type: 'section', children: [node, other] }
  const engine = createEngine({ doc: { version: 1, root } })
  engine.select(node.id)
  return engine
}
const pick = (text: string, start = 0, end = text.length) => ({ text, start, end })
const range = pick(title.content!, 4, 8)
const marked: ComponentNode = { id: 'mark', type: 'text', tagName: 'strong', content: '甲乙丙丁' }

describe('native inline text emphasis', () => {
  it('reuses existing formatting components across thirty complete bold and italic cycles', () => {
    const engine = setup()
    let id = title.id
    let selection = range
    let maxDepth = 0
    let maxNodes = 0
    let established: string[] | undefined
    let ids: string[] = []
    function inspect(node: ComponentNode, depth: number): number {
      ids.push(node.id)
      maxDepth = Math.max(maxDepth, depth)
      return 1 + (node.children ?? []).reduce((sum, child) => sum + inspect(child, depth + 1), 0)
    }
    for (let cycle = 0; cycle < 30; cycle++) {
      for (const mark of ['strong', 'em', 'strong', 'em'] as const) {
        engine.select(id)
        const result = applyInlineTextMark(engine, id, selection, mark)!
        id = result.id
        selection = result.selection
        ids = []
        maxNodes = Math.max(maxNodes, inspect(result.after, 1))
        if (established) expect(ids).toEqual(established)
        else if (mark === 'em') established = ids
      }
    }
    expect({ maxNodes, maxDepth }).toEqual({ maxNodes: 6, maxDepth: 4 })
  })

  it('reuses an authored neutral wrapper while preserving its fragment, class, and responsive styles', () => {
    const inner = { ...marked, content: '整段格式文字' }
    const wrapper = { ...title, tagName: 'span', content: '', children: [inner] }
    const engine = setup(wrapper)
    engine.select(inner.id)
    const result = applyInlineTextMark(engine, inner.id, pick(inner.content), 'em')!
    expect(result.id).toBe(inner.id)
    expect(result.changedId).toBe(wrapper.id)
    const next = findNode(result.after, wrapper.id)!
    expect(next).toEqual({ ...wrapper, tagName: 'em' })
    expect(next.children).toBe(wrapper.children)
    expect(next.attributes).toBe(wrapper.attributes)
    engine.undo()
    expect(findNode(engine.getTree(), wrapper.id)).toBe(wrapper)
  })

  it('checks the reusable wrapper at its real position before committing a draft or retagging it', () => {
    const inner = { ...marked, content: '原文' }
    const wrapper = { ...title, tagName: 'span', content: '', children: [inner] }
    const engine = setup(wrapper)
    engine.select(inner.id)
    const before = engine.getTree()
    const richText = {
      supports(node: ComponentNode) {
        const child = node.children?.[0]
        return node.id === 'page' && child?.id === wrapper.id && child.tagName === 'em'
      },
    }
    expect(
      applyInlineTextMark(engine, inner.id, pick('新文字'), 'em', { richText }),
    ).toBeUndefined()
    expect(engine.getTree()).toBe(before)
    expect(engine.canUndo()).toBe(false)
  })
  it.each(['strong', 'em', 'u', 's', 'mark', 'sup', 'sub'] as const)(
    'formats a selected part of a draft with <%s> and keeps the authored element and undo point',
    (mark) => {
      const tail: ComponentNode = {
        id: 'link',
        type: 'text',
        tagName: 'a',
        content: '場次',
        attributes: { href: '#times' },
      }
      const engine = setup({ ...title, children: [tail] })
      const text = '請先閱讀報名與費用，再來選場次。'
      const selection = pick(text, 4, 9)
      const beforeTyping = engine.getTree()
      expect(inlineTextMarkStates(beforeTyping, title.id, selection)).toEqual({
        strong: 'off',
        em: 'off',
        u: 'off',
        s: 'off',
        mark: 'off',
        sup: 'off',
        sub: 'off',
      })
      const result = applyInlineTextMark(engine, title.id, selection, mark)!
      expect(result.changedId).toBe(title.id)
      expect(result.before).not.toBe(beforeTyping)
      expect(result.after).toBe(engine.getTree())
      expect(result.selection).toEqual(pick('報名與費用'))
      const next = findNode(result.after, title.id)!
      expect(next).toEqual({
        ...title,
        content: '請先閱讀',
        children: [
          { id: result.id, type: 'text', tagName: mark, content: '報名與費用' },
          { id: expect.any(String), type: 'text', tagName: 'span', content: '，再來選場次。' },
          tail,
        ],
      })
      expect(next.children![2]).toBe(tail)
      expect(result.after.children![1]).toBe(other)
      expect(toHTML(engine.toJSON())).toContain('<' + mark + '>報名與費用</' + mark + '>')
      expect(
        findNode(
          createEngine({ doc: JSON.parse(JSON.stringify(engine.toJSON())) }).getTree(),
          result.id,
        ),
      ).toEqual(next.children![0])
      engine.undo()
      expect(engine.getTree()).toBe(result.before)
      expect(engine.getTree().children![0]).toEqual({ ...title, content: text, children: [tail] })
      engine.redo()
      expect(engine.getTree()).toBe(result.after)
    },
  )

  it('toggles either mark in a nested selection without changing an enclosing link or the other mark', () => {
    const anchor = {
      ...title,
      tagName: 'a',
      attributes: { id: 'signup', href: '#details', target: '_blank', rel: 'noopener' },
    }
    const engine = setup(anchor)
    const bold = applyInlineTextMark(engine, title.id, range, 'strong')!
    engine.select(bold.id)
    const italic = applyInlineTextMark(engine, bold.id, bold.selection, 'em')!
    engine.select(italic.id)
    expect(inlineTextMarkStates(engine.getTree(), italic.id, italic.selection)).toEqual({
      strong: 'on',
      em: 'on',
      u: 'off',
      s: 'off',
      mark: 'off',
      sup: 'off',
      sub: 'off',
    })
    const cleared = applyInlineTextMark(engine, italic.id, italic.selection, 'strong')!
    expect(cleared.changedId).toBe(bold.id)
    expect(cleared.id).toBe(italic.id)
    expect(inlineTextMarkStates(engine.getTree(), cleared.id, cleared.selection)).toEqual({
      strong: 'off',
      em: 'on',
      u: 'off',
      s: 'off',
      mark: 'off',
      sup: 'off',
      sub: 'off',
    })
    expect(findNode(engine.getTree(), title.id)!.attributes).toEqual(anchor.attributes)
    expect(toHTML(engine.toJSON())).toContain(
      '請先閱讀<span><em>報名說明</em></span><span>。</span>',
    )
    const one = applyInlineTextMark(engine, cleared.id, cleared.selection, 'em')!
    expect(one.id).toBe(cleared.id)
    expect(inlineTextMarkStates(engine.getTree(), one.id, one.selection)).toEqual({
      strong: 'off',
      em: 'off',
      u: 'off',
      s: 'off',
      mark: 'off',
      sup: 'off',
      sub: 'off',
    })
    engine.undo()
    expect(toHTML(engine.toJSON())).toContain('<em>報名說明</em>')
  })

  it('switches the position of an inherited script only for the selected text', () => {
    const raised: ComponentNode = { id: 'raised', type: 'text', tagName: 'sup', children: [marked] }
    const link: ComponentNode = {
      id: 'link',
      type: 'text',
      tagName: 'a',
      attributes: { href: '#formula', id: 'reference' },
      children: [raised],
    }
    const engine = setup(link)
    engine.select(marked.id)
    const before = engine.getTree()
    const lowered = applyInlineTextMark(engine, marked.id, pick(marked.content!, 1, 3), 'sub')!
    expect(lowered.selection).toEqual(pick('乙丙'))
    expect(inlineTextMarkStates(lowered.after, lowered.id, lowered.selection)).toMatchObject({
      strong: 'on',
      sup: 'off',
      sub: 'on',
    })
    expect(findNode(lowered.after, link.id)?.attributes).toBe(link.attributes)
    expect(toHTML(engine.toJSON())).toContain('<sup>甲</sup><sub>乙丙</sub><sup>丁</sup>')
    engine.select(lowered.id)
    const switched = applyInlineTextMark(engine, lowered.id, lowered.selection, 'sup')!
    expect(switched.id).toBe(lowered.id)
    expect(findNode(switched.after, switched.id)?.tagName).toBe('sup')
    engine.select(switched.id)
    const cleared = applyInlineTextMark(engine, switched.id, switched.selection, 'clear')!
    expect(inlineTextMarkStates(cleared.after, cleared.id, cleared.selection)).toMatchObject({
      strong: 'off',
      sup: 'off',
      sub: 'off',
    })
    engine.undo()
    expect(engine.getTree()).toBe(switched.after)
    engine.undo()
    expect(engine.getTree()).toBe(lowered.after)
    engine.undo()
    expect(engine.getTree()).toBe(before)
  })

  it('clears only selected letters inside an inherited mark and preserves authored formatting, anchors, and neighboring branches', () => {
    const sibling = { id: 'last', type: 'text', tagName: 'u', content: '完' }
    const inner = {
      id: 'inside',
      type: 'text',
      tagName: 'a',
      content: '甲乙丙丁',
      attributes: { href: '#x', id: 'existing' },
      children: [sibling],
    }
    const owner = {
      ...marked,
      content: '請看',
      className: 'accent',
      attributes: { id: 'anchor' },
      children: [inner],
    }
    const engine = setup(owner)
    engine.select(inner.id)
    const original = engine.getTree()
    const result = applyInlineTextMark(engine, inner.id, pick(inner.content, 1, 3), 'strong')!
    expect(result.selection).toEqual(pick('乙丙'))
    expect(findNode(result.after, result.id)).toMatchObject({ tagName: 'span', content: '乙丙' })
    expect(findNode(result.after, inner.id)!.attributes).toBe(inner.attributes)
    expect(findNode(result.after, sibling.id)).toBe(sibling)
    expect(findNode(result.after, owner.id)).toMatchObject({
      tagName: 'span',
      className: 'accent',
      attributes: { id: 'anchor' },
    })
    expect(toHTML(engine.toJSON())).toContain(
      '<strong>請看</strong><a href="#x" id="existing"><strong>甲</strong><span>乙丙</span><strong>丁<u>完</u></strong></a>',
    )
    expect(inlineTextMarkStates(result.after, result.id, result.selection).strong).toBe('off')
    engine.undo()
    expect(engine.getTree()).toBe(original)
    engine.redo()
    expect(engine.getTree()).toBe(result.after)
  })

  it('clears all supported marks from the selected letters in one undoable write', () => {
    const source = { ...marked, tagName: 'mark', attributes: { id: 'highlight' } }
    const link: ComponentNode = {
      id: 'register',
      type: 'text',
      tagName: 'a',
      attributes: { href: '#signup', target: '_blank', rel: 'noopener' },
      children: [
        {
          id: 'underline',
          type: 'text',
          tagName: 'u',
          children: [{ id: 'strike', type: 'text', tagName: 's', children: [source] }],
        },
      ],
    }
    const owner: ComponentNode = {
      ...title,
      tagName: 'b',
      content: '請看',
      children: [{ id: 'italic', type: 'text', tagName: 'i', children: [link] }],
    }
    const engine = setup(owner)
    engine.select(source.id)
    const before = engine.getTree()
    const cleared = applyInlineTextMark(engine, source.id, pick(source.content!, 1, 3), 'clear')!
    expect(cleared.selection).toEqual(pick('乙丙'))
    expect(inlineTextMarkStates(cleared.after, cleared.id, cleared.selection)).toEqual({
      strong: 'off',
      em: 'off',
      u: 'off',
      s: 'off',
      mark: 'off',
      sup: 'off',
      sub: 'off',
    })
    expect(findNode(cleared.after, owner.id)).toMatchObject({ tagName: 'span', className: 'lead' })
    expect(findNode(cleared.after, source.id)?.attributes).toBe(source.attributes)
    expect(findNode(cleared.after, link.id)?.attributes).toBe(link.attributes)
    expect(toHTML(engine.toJSON())).toContain(
      '<b><i><u><s><mark>甲</mark></s></u></i></b><span>乙丙</span><b><i><u><s><mark>丁</mark></s></u></i></b>',
    )
    engine.select(cleared.id)
    expect(applyInlineTextMark(engine, cleared.id, cleared.selection, 'clear')).toBeUndefined()
    expect(engine.getTree()).toBe(cleared.after)
    engine.undo()
    expect(engine.getTree()).toBe(before)
    expect(engine.canUndo()).toBe(false)
    engine.redo()
    expect(engine.getTree()).toBe(cleared.after)
  })

  it('preserves the native button and recognizes semantic tags from the component registry', () => {
    const button = { id: 'b', type: 'button', content: '前往報名' }
    const engine = setup(button)
    const result = applyInlineTextMark(engine, 'b', pick(button.content, 2, 4), 'em')!
    expect(findNode(result.after, 'b')?.type).toBe('button')
    expect(findNode(result.after, result.id)!.tagName).toBe('em')
    const alias = setup({ ...marked, tagName: undefined })
    const options = { registry: createTypeRegistry({ text: { tagName: 'STRONG' } }) }
    expect(
      inlineTextMarkStates(alias.getTree(), 'mark', pick(marked.content!), options).strong,
    ).toBe('on')
    const clear = applyInlineTextMark(alias, 'mark', pick(marked.content!), 'strong', options)!
    expect(findNode(clear.after, 'mark')!.tagName).toBe('span')
  })

  it('rejects invalid character ranges and leaves protected or host-owned branches untouched', () => {
    for (const range of [
      pick('🌷', 0, 1),
      pick('🌷', 1, 2),
      pick(' ', 0, 1),
      pick('abc', 1, 1),
      pick('a', 0, 2),
    ]) {
      const engine = setup()
      expect(applyInlineTextMark(engine, title.id, range, 'strong')).toBeUndefined()
      expect(engine.canUndo()).toBe(false)
    }
    for (const node of [
      { ...title, locked: true },
      { ...title, attributes: { 'aria-readonly': 'true' } },
      { ...title, tagName: 'textarea' },
    ]) {
      const engine = setup(node)
      expect(inlineTextMarkStates(engine.getTree(), title.id, range)).toEqual({
        strong: undefined,
        em: undefined,
        u: undefined,
        s: undefined,
        mark: undefined,
        sup: undefined,
        sub: undefined,
      })
      expect(applyInlineTextMark(engine, title.id, range, 'em')).toBeUndefined()
    }
    for (const supports of [
      (node: ComponentNode) => node.id === 'page',
      (node: ComponentNode) => node.tagName === 'strong',
      (node: ComponentNode) => node.children?.[0]?.children?.[0]?.tagName === 'strong',
    ]) {
      const engine = setup()
      expect(
        applyInlineTextMark(engine, title.id, pick('新草稿', 1, 3), 'strong', {
          richText: { supports: (n) => !!supports(n) },
        }),
      ).toBeUndefined()
      expect(engine.canUndo()).toBe(false)
    }
    const widget: ComponentNode = {
      id: 'widget',
      type: 'shortcode',
      shortcode: { name: 'button', props: {} },
    }
    const engine = setup({ ...marked, children: [widget] })
    expect(
      inlineTextMarkStates(engine.getTree(), marked.id, pick(marked.content!)).strong,
    ).toBeUndefined()
    expect(applyInlineTextMark(engine, marked.id, pick(marked.content!), 'strong')).toBeUndefined()
    expect(applyInlineTextMark(engine, marked.id, pick(marked.content!), 'clear')).toBeUndefined()
    expect(engine.canUndo()).toBe(false)
  })

  it('abandons a structural write when a host changes the document during the typing checkpoint', () => {
    const engine = setup()
    const unsub = engine.subscribe((event) => {
      if (event.type === 'patch') {
        unsub()
        engine.update(other.id, { name: 'from host' })
      }
    })
    expect(applyInlineTextMark(engine, title.id, pick('草稿', 0, 1), 'em')).toBeUndefined()
    expect(findNode(engine.getTree(), other.id)?.name).toBe('from host')
    expect(findNode(engine.getTree(), title.id)!.children).toBeUndefined()
  })
})
