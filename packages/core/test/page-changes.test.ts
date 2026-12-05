import { describe, expect, it, vi } from 'vitest'
import {
  comparePageDocuments,
  createEngine,
  type ComponentNode,
  type SigilDoc,
} from '../src/index.js'

const text = (id: string, content = id, extra: Partial<ComponentNode> = {}): ComponentNode => ({
  id,
  type: 'text',
  content,
  ...extra,
})
const group = (id: string, children: ComponentNode[]): ComponentNode => ({
  id,
  type: 'section',
  children,
})
const doc = (...children: ComponentNode[]): SigilDoc => ({
  version: 1,
  root: group('page', children),
})

describe('reviewing differences between document snapshots', () => {
  it('reports added and removed branch roots without labeling shifted siblings as moved', () => {
    const first = text('first')
    const last = text('last')
    const before = doc(first, group('old', [text('private-old-child')]), last)
    const after = doc(group('new', [text('private-new-child')]), first, last)
    const changes = comparePageDocuments(before, after)
    expect(changes.map(({ id, kinds }) => [id, kinds])).toEqual([
      ['new', ['added']],
      ['old', ['removed']],
    ])
    expect(changes[1]?.revealId).toBe('page')
    expect(changes[0]?.after?.node.children?.[0]?.id).toBe('private-new-child')
  })

  it('detects a real reorder among survivors and combines relocation with content editing', () => {
    const moved = text('moved', 'Before')
    const afterMove = text('moved', 'After')
    const a = text('a')
    const b = text('b')
    const c = text('c')
    const before = doc(group('left', [a, b, c, moved]), group('right', []))
    const after = doc(group('left', [b, a, c]), group('right', [afterMove]))
    const changes = comparePageDocuments(before, after)
    expect(changes.map(({ id, kinds }) => [id, kinds])).toEqual([
      ['b', ['moved']],
      ['moved', ['moved', 'edited']],
    ])
    expect(changes[1]?.before?.parent?.node.id).toBe('left')
    expect(changes[1]?.after?.parent?.node.id).toBe('right')
    expect(changes[1]?.fields).toMatchObject([
      { field: 'content', before: 'Before', after: 'After' },
    ])
  })

  it('reports draft metadata, attributes, style overrides and CSS cascade order', () => {
    const before = doc(
      text('node', 'Same', {
        attributes: { href: '/previous' },
        style: { padding: '2px', 'padding-inline-start': '4px' },
        responsiveStyles: { mobile: { color: 'navy' } },
      }),
    )
    before.meta = { direction: 'ltr', language: 'en', updatedAt: '2026-12-02T00:00:00Z' }
    before.stylesheets = [
      { id: '10', rules: 'p { color: green }' },
      { id: '2', rules: 'p { color: red }' },
    ]
    const after = doc(
      text('node', 'Same', {
        attributes: { href: '/current' },
        style: { 'padding-inline-start': '4px', padding: '2px' },
        responsiveStyles: { mobile: { color: 'red' } },
      }),
    )
    after.meta = { direction: 'rtl', language: 'ar', updatedAt: '2026-12-03T00:00:00Z' }
    after.stylesheets = before.stylesheets.slice().reverse()
    const [settings, node] = comparePageDocuments(before, after)
    expect(settings?.fields.map(({ field }) => field)).toEqual([
      'language',
      'direction',
      'stylesheets-order',
    ])
    expect(node?.fields.map(({ field, key }) => [field, key])).toEqual([
      ['attributes', 'href'],
      ['style-order', undefined],
      ['mobile', 'color'],
    ])
  })

  it('isolates the one changed component in equal-valued 5,000-node snapshots', () => {
    const before = doc(...Array.from({ length: 4999 }, (_, i) => text('row-' + i)))
    const after = structuredClone(before)
    after.root.children![4096]!.content = 'Reviewed'
    const changes = comparePageDocuments(before, after)
    expect(changes).toHaveLength(1)
    expect(changes[0]).toMatchObject({ id: 'row-4096', kinds: ['edited'], revealId: 'row-4096' })
  })

  it('restores selected fields exactly while preserving styles and creating a single undo step', () => {
    const reference = doc({ id: 'notice', type: 'text' })
    const engine = createEngine({ doc: reference })
    engine.update('notice', { content: 'Revised', name: 'Public notice', style: { color: 'red' } })
    const draft = engine.getTree()
    const event = vi.fn()
    engine.subscribe(event)
    expect(
      engine.restoreComponentFields!(draft, 'notice', { content: undefined, name: undefined }),
    ).toBe(true)
    expect(engine.getTree().children).toEqual([
      { id: 'notice', type: 'text', style: { color: 'red' } },
    ])
    expect(comparePageDocuments(reference, engine.toJSON())[0]?.fields).toMatchObject([
      { field: 'style', key: 'color' },
    ])
    expect(event).toHaveBeenCalledWith({
      type: 'patch',
      patch: { type: 'update', id: 'notice', content: '', name: '' },
    })
    expect(engine.restoreComponentFields!(draft, 'notice', { content: 'Stale' })).toBe(false)
    expect(engine.restoreComponentFields!(engine.getTree(), 'notice', { name: undefined })).toBe(
      false,
    )
    engine.undo()
    expect(engine.getTree()).toBe(draft)
  })

  it('refuses restoration beneath a locked container or for generated link text', () => {
    const engine = createEngine({
      doc: doc(
        { ...group('locked', [text('notice')]), locked: true },
        {
          ...text('contents', 'Schedule', { tagName: 'a' }),
          contentsSource: { headingId: 'notice', labels: { desktop: 'Schedule' } },
        },
      ),
    })
    const tree = engine.getTree()
    expect(engine.restoreComponentFields!(tree, 'notice', { content: 'Old text' })).toBe(false)
    expect(engine.restoreComponentFields!(tree, 'contents', { content: 'Old label' })).toBe(false)
    expect(engine.getTree()).toBe(tree)
    expect(engine.canUndo()).toBe(false)
  })
})
