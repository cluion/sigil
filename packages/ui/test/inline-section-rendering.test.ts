import { describe, expect, it } from 'vitest'
import {
  createEngine,
  findNode,
  updateNode,
  type ComponentNode,
  type ComponentUpdate,
} from '@cluion/sigil-core'
import { applyInlineTextLink, captureInlineTextLink } from '../src/inline-text-link.js'
import { inlineSectionChange } from '../src/inline-section-rendering.js'

function example(nested = false, emptyId = false) {
  const source: ComponentNode = { id: 'source', type: 'text', tagName: 'p', content: '請看須知。' }
  const target: ComponentNode = {
    id: 'target',
    type: 'section',
    name: '須知',
    attributes: emptyId ? { ID: '', lang: 'zh' } : { lang: 'zh' },
  }
  const sibling: ComponentNode = {
    id: 'poster',
    type: 'image',
    tagName: 'img',
    attributes: { src: '/poster.png' },
  }
  if (nested) target.children = [source]
  const before: ComponentNode = {
    id: 'root',
    type: 'section',
    children: nested ? [target, sibling] : [source, target, sibling],
  }
  const engine = createEngine({ doc: { version: 1, root: before } })
  engine.select(source.id)
  const capture = captureInlineTextLink(before, source.id, {
    text: source.content!,
    start: 2,
    end: 4,
  })!
  const link = applyInlineTextLink(engine, capture, '', false, target.id)!
  const after = engine.getTree()
  const anchor = findNode(after, link)!.attributes!.href!.slice(1)
  return { source, target, before, after, anchor, link }
}

describe('incremental native section-link rendering', () => {
  it.each([
    [false, false],
    [false, true],
    [true, false],
    [true, true],
  ])(
    'recognizes the same source and anchor in both directions (nested %s, empty %s)',
    (nested, empty) => {
      const { source, target, before, after, anchor } = example(nested, empty)
      const key = empty ? 'ID' : 'id'
      const forward = inlineSectionChange(before, after)
      expect(forward?.source).toBe(findNode(after, 'source'))
      expect(forward?.target).toBe(findNode(after, 'target'))
      expect(forward?.anchorPatch).toEqual({
        type: 'update',
        id: 'target',
        attrs: { [key]: anchor },
      })
      const backward = inlineSectionChange(after, before)
      expect(backward?.source).toBe(source)
      expect(backward?.target).toBe(target)
      expect(backward?.anchorPatch).toEqual(
        empty
          ? { type: 'update', id: 'target', attrs: { ID: '' } }
          : { type: 'update', id: 'target', removeAttributes: ['id'] },
      )
    },
  )

  it('declines simultaneous edits, unrelated fragments, ID renames and managed paths', () => {
    const { before, after, link, source } = example()
    const changes: [string, ComponentUpdate][] = [
      ['root', { style: { color: 'red' } }],
      ['poster', { hidden: true }],
      ['source', { name: 'other' }],
      ['source', { content: '原文已更新' }],
      ['target', { attributes: { lang: 'en' } }],
      [link, { attributes: { href: '#other' } }],
      ['root', { children: [...after.children!].reverse() }],
    ]
    for (const [id, patch] of changes) {
      const changed = updateNode(after, id, patch)
      expect(inlineSectionChange(before, changed)).toBeUndefined()
      expect(inlineSectionChange(changed, before)).toBeUndefined()
    }
    expect(
      inlineSectionChange(
        before,
        updateNode(after, 'source', { children: [], content: source.content }),
      ),
    ).toBeUndefined()
    expect(
      inlineSectionChange(updateNode(before, 'target', { attributes: { id: 'other' } }), after),
    ).toBeUndefined()
    for (const id of ['source', 'target', 'root', link]) {
      expect(inlineSectionChange(before, after, { supports: (n) => n.id === id })).toBeUndefined()
    }
  })

  it('skips unrelated stable branches when a host has a rich-text resolver', () => {
    const { before, after } = example()
    const checked = new Set<string>()
    expect(
      inlineSectionChange(before, after, {
        supports(n) {
          checked.add(n.id)
          return false
        },
      }),
    ).toBeDefined()
    expect(checked.has('poster')).toBe(false)
  })
})
