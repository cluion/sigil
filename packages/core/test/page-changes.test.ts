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

  it('tracks one component inside an inserted or removed branch and locates its surviving container', () => {
    const original = doc(group('stage', [text('other', 'Same label')]))
    const section = group('stage', [group('slot', [text('chosen', 'Same label')]), text('other')])
    const inserted = doc(section)
    const scope = { componentId: 'chosen' }
    expect(comparePageDocuments(original, inserted, scope)).toMatchObject([
      {
        id: 'chosen',
        kinds: ['added'],
        revealId: 'chosen',
        after: { parent: { node: { id: 'slot' } } },
      },
    ])
    expect(comparePageDocuments(inserted, original, scope)).toMatchObject([
      { id: 'chosen', kinds: ['removed'], revealId: 'stage' },
    ])
  })

  it('ignores unrelated edits and index shifts while reporting the selected component crossing a sibling', () => {
    const a = text('a', 'Same label')
    const b = text('b', 'Same label')
    const scope = { componentId: 'a' }
    const initial = doc(a, b, text('drop'))
    const changed = doc(text('new'), a, { ...b, content: 'Edit to the other label' })
    expect(comparePageDocuments(initial, changed, scope)).toEqual([])
    expect(
      comparePageDocuments(changed, doc(text('new'), b, { ...a, name: 'Renamed' }), scope),
    ).toMatchObject([
      { id: 'a', kinds: ['moved', 'edited'], fields: [{ field: 'name', after: 'Renamed' }] },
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

  it('compares authored style values and cascade order without unrelated fields', () => {
    const previous = text('heading', 'Old text', {
      className: 'compact',
      style: { padding: '2px', 'padding-inline-start': '4px' },
      responsiveStyles: { mobile: { 'font-size': '16px' } },
    })
    const updated = {
      ...previous,
      content: 'New text',
      className: 'spacious',
      style: { 'padding-inline-start': '4px', padding: '2px' },
      responsiveStyles: { tablet: { 'font-size': '20px' } },
    }
    const retained = group('unchanged', [text('retained', 'Same')])
    const before = { ...doc(previous, retained), stylesheets: [{ id: 'layout', rules: '' }] }
    const after = { ...doc(updated, retained), stylesheets: [{ id: 'layout', rules: '.card {}' }] }
    const changes = comparePageDocuments(before, after, { stylesOnly: true })
    expect(changes).toMatchObject([
      { fields: [{ field: 'stylesheets', key: 'layout', before: '', after: '.card {}' }] },
      {
        id: 'heading',
        fields: [
          { field: 'className', before: 'compact', after: 'spacious' },
          {
            field: 'style-order',
            before: 'padding · padding-inline-start',
            after: 'padding-inline-start · padding',
          },
          { field: 'tablet', key: 'font-size', before: undefined, after: '20px' },
          { field: 'mobile', key: 'font-size', before: '16px', after: undefined },
        ],
      },
    ])
    expect(changes[1]?.before?.node).toBe(previous)
    expect(changes[1]?.after?.node).toBe(updated)
  })

  it('compares the styles of a component edited while moving between containers', () => {
    const previous = text('heading', 'Old text', { style: { color: 'navy' } })
    const updated = { ...previous, content: 'New text', style: { color: 'tomato' } }
    const before = doc(group('left', [previous]), group('right', []))
    const after = doc(group('left', []), group('right', [updated]))
    expect(comparePageDocuments(before, after, { stylesOnly: true })).toMatchObject([
      {
        id: 'heading',
        kinds: ['edited'],
        before: { parent: { node: { id: 'left' } } },
        after: { parent: { node: { id: 'right' } } },
        fields: [{ field: 'style', key: 'color', before: 'navy', after: 'tomato' }],
      },
    ])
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
    expect(
      engine.restoreComponentChanges!(tree, 'notice', {
        styleLayers: { mobile: { reference: { color: 'navy' }, properties: ['color'] } },
      }),
    ).toBe(false)
    expect(engine.restoreComponentFields!(tree, 'contents', { content: 'Old label' })).toBe(false)
    expect(engine.getTree()).toBe(tree)
    expect(engine.canUndo()).toBe(false)
  })

  it('restores text and chosen style declarations in one step across devices', () => {
    const notice = text('notice', 'Original', {
      style: { padding: '12px', 'padding-left': '24px', color: 'navy' },
      responsiveStyles: { tablet: { 'font-size': '20px' }, mobile: { 'font-size': '16px' } },
    })
    const engine = createEngine({ doc: doc(notice) })
    engine.update('notice', {
      content: 'Draft',
      style: { padding: '', 'padding-left': '40px', color: 'red', 'background-color': 'white' },
      responsiveStyles: {
        tablet: { 'font-size': '25px' },
        mobile: { 'font-size': '18px', 'letter-spacing': '1px' },
      },
    })
    const draft = engine.getTree()
    expect(
      engine.restoreComponentChanges!(draft, 'notice', {
        content: notice.content,
        styleLayers: {
          desktop: { reference: notice.style, properties: ['padding'] },
          mobile: {
            reference: notice.responsiveStyles?.mobile,
            properties: ['font-size', 'letter-spacing'],
          },
        },
      }),
    ).toBe(true)
    const restored = engine.getTree()
    const node = restored.children![0]!
    expect(node.content).toBe('Original')
    expect(Object.entries(node.style!)).toEqual([
      ['padding', '12px'],
      ['padding-left', '40px'],
      ['color', 'red'],
      ['background-color', 'white'],
    ])
    expect(node.responsiveStyles).toEqual({
      tablet: { 'font-size': '25px' },
      mobile: { 'font-size': '16px' },
    })
    expect(
      engine.restoreComponentChanges!(draft, 'notice', {
        styleLayers: { desktop: { reference: notice.style, properties: ['color'] } },
      }),
    ).toBe(false)
    engine.undo()
    expect(engine.getTree()).toBe(draft)
    engine.redo()
    expect(engine.getTree()).toBe(restored)
  })

  it('restores declaration order while preserving draft values and slots for draft-only styles', () => {
    const notice = text('notice', 'Original', {
      style: { padding: '12px', 'padding-left': '24px', color: 'navy' },
    })
    const engine = createEngine({ doc: doc(notice) })
    engine.update('notice', {
      style: { color: 'red', 'background-color': 'white', 'padding-left': '40px', padding: '15px' },
      appendStyleDeclarations: true,
    })
    const draft = engine.getTree()
    expect(
      engine.restoreComponentChanges!(draft, 'notice', {
        styleLayers: { desktop: { reference: notice.style, properties: [], restoreOrder: true } },
      }),
    ).toBe(true)
    const restored = engine.getTree()
    expect(Object.entries(restored.children![0]!.style!)).toEqual([
      ['padding', '15px'],
      ['background-color', 'white'],
      ['padding-left', '40px'],
      ['color', 'red'],
    ])
    engine.undo()
    expect(engine.getTree()).toBe(draft)
    engine.redo()
    expect(engine.getTree()).toBe(restored)
  })

  it('restores nested component fields and page metadata as one published history step', () => {
    const engine = createEngine({
      doc: {
        ...doc(group('section', [text('inside', 'Draft', { style: { color: 'red' } })])),
        meta: { seoTitle: 'Draft page', direction: 'rtl' },
      },
    })
    engine.select('inside')
    const draft = engine.toJSON()
    const event = vi.fn()
    engine.subscribe(event)
    const edits = {
      components: new Map([
        ['section', { name: 'Welcome' }],
        ['inside', { content: 'Original' }],
      ]),
      metadata: { seoTitle: undefined },
    }
    const history = engine.getHistory()
    const projection = engine.previewPageFields!(draft, edits)
    expect(engine.toJSON()).toEqual(draft)
    expect(engine.getHistory()).toEqual(history)
    expect(event).not.toHaveBeenCalled()
    expect(engine.restorePageFields!(draft, edits)).toBe(true)
    const restored = engine.toJSON()
    expect(projection).toEqual(restored)
    expect(restored.meta).toEqual({ direction: 'rtl' })
    expect(restored.root.children![0]).toMatchObject({
      name: 'Welcome',
      children: [{ content: 'Original', style: { color: 'red' } }],
    })
    expect(engine.getSelection()).toBe('inside')
    expect(event.mock.calls.map(([entry]) => entry.type)).toEqual(['history', 'tree', 'metadata'])
    expect(engine.getHistory().entries).toHaveLength(2)
    engine.undo()
    expect(engine.getTree()).toBe(draft.root)
    expect(engine.toJSON().meta).toBe(draft.meta)
    engine.redo()
    expect(engine.getTree()).toBe(restored.root)
    expect(engine.toJSON().meta).toBe(restored.meta)
  })

  it('projects and applies class edits together while preserving legacy attributes on undo', () => {
    const engine = createEngine({
      doc: doc(
        group('left', [text('plain', 'First', { className: 'old keep' })]),
        group('right', [text('legacy', 'Second', { attributes: { CLASS: 'old', title: 'Keep' } })]),
        { ...group('locked', [text('protected', 'Third', { className: 'old' })]), locked: true },
      ),
    })
    const expected = engine.toJSON()
    const components = new Map([
      ['plain', { className: 'keep new' }],
      ['legacy', { className: '' }],
      ['protected', { className: 'new' }],
    ])
    expect(engine.restorePageFields!(expected, { components })).toBe(false)
    expect(engine.getTree()).toBe(expected.root)
    expect(engine.canUndo()).toBe(false)
    components.delete('protected')
    const draft = engine.previewPageFields!(expected, { components })
    expect(engine.getTree()).toBe(expected.root)
    expect(draft?.root.children?.[1]?.children?.[0]).toEqual(
      text('legacy', 'Second', { className: '', attributes: { title: 'Keep' } }),
    )
    expect(engine.restorePageFields!(expected, { components })).toBe(true)
    expect(engine.toJSON()).toEqual(draft)
    expect(engine.getHistory().entries).toHaveLength(2)
    expect(engine.restorePageFields!(expected, { components })).toBe(false)
    engine.undo()
    expect(engine.getTree()).toBe(expected.root)
    engine.redo()
    expect(engine.toJSON()).toEqual(draft)
  })

  it('projects, records, and restores class edits and stylesheet rules as one change', () => {
    const sheets = [{ id: 'main', rules: '.old { color: red }' }]
    const engine = createEngine({
      doc: { ...doc(text('notice', 'Notice', { className: 'old' })), stylesheets: sheets },
    })
    const before = engine.toJSON()
    const nextStylesheets = [{ id: 'main', rules: '.new { color: red }' }]
    const edits = {
      components: new Map([['notice', { className: 'new' }]]),
      stylesheets: nextStylesheets,
    }
    const projection = engine.previewPageFields!(before, edits)
    expect(projection?.root.children?.[0]?.className).toBe('new')
    expect(projection?.stylesheets).toEqual(nextStylesheets)
    expect(engine.toJSON()).toEqual(before)
    expect(engine.canUndo()).toBe(false)

    const event = vi.fn()
    engine.subscribe(event)
    expect(engine.restorePageFields!(before, edits)).toBe(true)
    expect(engine.toJSON()).toEqual(projection)
    expect(event).toHaveBeenCalledWith({ type: 'stylesheets' })
    expect(engine.getHistory().entries).toHaveLength(2)
    engine.undo()
    expect(engine.toJSON()).toEqual(before)
    engine.redo()
    expect(engine.toJSON()).toEqual(projection)

    engine.undo()
    engine.updateStylesheets!(before.stylesheets, [{ id: 'main', rules: '.old { color: blue }' }])
    const changed = engine.toJSON()
    expect(engine.previewPageFields!(before, edits)).toBeUndefined()
    expect(engine.restorePageFields!(before, edits)).toBe(false)
    expect(engine.toJSON()).toEqual(changed)
  })

  it('leaves the entire draft intact when a batch target is locked or the metadata is stale', () => {
    const engine = createEngine({
      doc: doc(text('open', 'Draft'), { ...group('locked', [text('inside')]), locked: true }),
    })
    const stale = engine.toJSON()
    engine.updatePageMetadata!(stale.meta, { language: 'en' })
    const draft = engine.toJSON()
    const history = engine.getHistory()
    const event = vi.fn()
    engine.subscribe(event)
    const components = new Map([
      ['open', { content: 'First change' }],
      ['inside', { content: 'Blocked change' }],
    ])
    expect(engine.previewPageFields!(draft, { components })).toBeUndefined()
    expect(engine.restorePageFields!(draft, { components, metadata: { language: 'zh-TW' } })).toBe(
      false,
    )
    components.delete('inside')
    expect(engine.previewPageFields!(stale, { components })).toBeUndefined()
    expect(engine.restorePageFields!(stale, { components })).toBe(false)
    expect(engine.getTree()).toBe(draft.root)
    expect(engine.toJSON().meta).toBe(draft.meta)
    expect(engine.getHistory()).toEqual(history)
    expect(event).not.toHaveBeenCalled()
  })

  it('projects and commits moves, removals, insertions and fields as one change', () => {
    const engine = createEngine({
      doc: doc(
        group('entry', [text('title', 'Draft'), text('contact'), text('retired')]),
        group('footer', [text('support')]),
        {
          ...group('locked', []),
          locked: true,
        },
      ),
    })
    engine.select('title')
    const before = engine.toJSON()
    const edits = {
      components: new Map([['title', { content: 'Published title' }]]),
      moves: [
        { sourceId: 'entry', id: 'title', parentId: 'footer', index: 0 },
        { sourceId: 'footer', id: 'support', parentId: 'entry', index: 2 },
      ],
      removals: [{ parentId: 'entry', id: 'retired' }],
      insertions: [
        { parentId: 'entry', index: 1, node: text('instructions') },
        { parentId: 'footer', index: 1, node: text('help') },
      ],
    }
    const blocked = {
      ...edits,
      insertions: [edits.insertions[0]!, { ...edits.insertions[1]!, parentId: 'locked' }],
    }
    const listener = vi.fn()
    engine.subscribe(listener)
    for (const invalid of [
      blocked,
      { ...edits, moves: [edits.moves[0]!, { ...edits.moves[1]!, parentId: 'locked' }] },
      { ...edits, removals: [...edits.removals, { parentId: 'page', id: 'locked' }] },
    ]) {
      expect(engine.previewPageEdits!(before, invalid)).toBeUndefined()
      expect(engine.applyPageEdits!(before, invalid)).toBe(false)
    }
    expect(engine.getTree()).toBe(before.root)
    expect(listener).not.toHaveBeenCalled()

    const preview = engine.previewPageEdits!(before, edits)
    expect(preview?.root.children?.slice(0, 2)).toEqual([
      group('entry', [text('contact'), text('instructions'), text('support')]),
      group('footer', [text('title', 'Published title'), text('help')]),
    ])
    expect(engine.getTree()).toBe(before.root)
    expect(engine.canUndo()).toBe(false)
    expect(engine.applyPageEdits!(before, edits)).toBe(true)
    expect(engine.toJSON()).toEqual(preview)
    expect(engine.getSelection()).toBe('title')
    expect(engine.getHistory().entries).toHaveLength(2)
    expect(engine.applyPageEdits!(before, edits)).toBe(false)
    engine.undo()
    expect(engine.getTree()).toBe(before.root)
    engine.redo()
    expect(engine.toJSON()).toEqual(preview)
  })
})
