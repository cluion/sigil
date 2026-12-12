import { expect, it } from 'vitest'
import { createEngine, findNode, type ComponentNode, type EngineEvent } from '../src/index.js'

it('applies reviewed sources atomically and restores their attributes in one history step', () => {
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        id: 'page',
        type: 'section',
        children: [
          { id: 'cover', type: 'image', attributes: { SRC: '/old.webp', alt: '封面' } },
          {
            id: 'picture',
            type: 'section',
            tagName: 'picture',
            children: [
              {
                id: 'phone',
                type: 'section',
                tagName: 'source',
                attributes: {
                  'data-mobile-image': 'v1',
                  media: '(max-width: 480px)',
                  srcset: '/old.webp',
                },
              },
              { id: 'fallback', type: 'image', attributes: { src: '/wide.webp', alt: '版畫' } },
            ],
          },
          {
            id: 'locked',
            type: 'section',
            locked: true,
            children: [{ id: 'locked-img', type: 'image', attributes: { src: '/old.webp' } }],
          },
        ],
      },
    },
  })
  const root = engine.getTree()
  const selection = new Map([
    ['cover', 'SRC'],
    ['phone', 'srcset'],
  ])
  expect(
    engine.replaceImageSources!(
      root,
      '/old.webp',
      '/new.webp',
      new Map([...selection, ['locked-img', 'src']]),
    ),
  ).toBe(false)
  expect(engine.replaceImageSources!(root, '/old.webp', 'javascript:alert(1)', selection)).toBe(
    false,
  )
  expect(
    engine.replaceImageSources!(
      root,
      '/old.webp',
      '/new.webp',
      new Map([...selection, ['missing', 'src']]),
    ),
  ).toBe(false)
  expect(engine.getTree()).toBe(root)
  expect(engine.canUndo()).toBe(false)
  expect(engine.replaceImageSources!(root, '/old.webp', '/new.webp', selection)).toBe(true)
  expect(findNode(engine.getTree(), 'cover')?.attributes).toEqual({ SRC: '/new.webp', alt: '封面' })
  expect(findNode(engine.getTree(), 'phone')?.attributes?.srcset).toBe('/new.webp')
  expect(findNode(engine.getTree(), 'fallback')).toBe(findNode(root, 'fallback'))
  expect(engine.replaceImageSources!(root, '/old.webp', '/later.webp', selection)).toBe(false)
  const updated = engine.getTree()
  engine.undo()
  expect(engine.getTree()).toBe(root)
  expect(engine.canUndo()).toBe(false)
  engine.redo()
  expect(engine.getTree()).toBe(updated)
})

it('swaps a default and mobile source with optional focus on the two images in one history step', () => {
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        id: 'page',
        type: 'section',
        children: [
          {
            id: 'hero',
            type: 'image',
            attributes: { SRC: '/hero.webp', alt: 'Press on display' },
            style: { 'object-position': '25% 50%' },
          },
          {
            id: 'picture',
            type: 'section',
            tagName: 'picture',
            children: [
              {
                id: 'phone',
                type: 'section',
                tagName: 'source',
                attributes: {
                  'data-mobile-image': 'v1',
                  media: '(max-width: 480px)',
                  srcset: '/detail.webp',
                },
              },
              {
                id: 'detail',
                type: 'image',
                attributes: { src: '/wide.webp', alt: 'Ink detail' },
              },
            ],
          },
          {
            id: 'locked',
            type: 'section',
            locked: true,
            children: [{ id: 'fixed', type: 'image', attributes: { src: '/fixed.webp' } }],
          },
        ],
      },
    },
  })
  const before = engine.getTree()
  const hero = ['hero', 'SRC', '/hero.webp'] as const
  const phone = ['phone', 'srcset', '/detail.webp'] as const
  expect(engine.swapImageSources!(before, hero, ['fixed', 'src', '/fixed.webp'])).toBe(false)
  expect(engine.swapImageSources!(before, hero, ['phone', 'srcset', '/stale.webp'])).toBe(false)
  expect(engine.swapImageSources!(before, hero, ['hero', 'alt', 'Press on display'])).toBe(false)
  expect(engine.getTree()).toBe(before)
  expect(engine.canUndo()).toBe(false)

  expect(engine.swapImageSources!(before, hero, phone)).toBe(true)
  const after = engine.getTree()
  expect(findNode(after, 'hero')?.attributes).toEqual({
    SRC: '/detail.webp',
    alt: 'Press on display',
  })
  expect(findNode(after, 'hero')?.style).toBe(findNode(before, 'hero')?.style)
  expect(findNode(after, 'phone')?.attributes?.srcset).toBe('/hero.webp')
  expect(findNode(after, 'detail')).toBe(findNode(before, 'detail'))
  expect(engine.swapImageSources!(before, hero, phone)).toBe(false)
  engine.undo()
  expect(engine.getTree()).toBe(before)
  expect(engine.canUndo()).toBe(false)
  engine.redo()
  expect(engine.getTree()).toBe(after)

  engine.undo()
  const swap = engine.swapImageSourcesWithFocus!
  for (const [id, x] of [
    ['phone', 70],
    ['fixed', 70],
    ['detail', 101],
  ] as const) {
    expect(
      swap(before, hero, phone, {
        device: 'mobile',
        positions: new Map([
          ['hero', { x: 80, y: 50 }],
          [id, { x, y: 35 }],
        ]),
      }),
    ).toBe(false)
    expect(engine.getTree()).toBe(before)
    expect(engine.canUndo()).toBe(false)
  }
  const positions = new Map([
    ['hero', { x: 80, y: 50 }],
    ['detail', { x: 15, y: 35 }],
  ])
  expect(swap(before, hero, phone, { device: 'mobile', positions })).toBe(true)
  const withFocus = engine.getTree()
  expect(findNode(withFocus, 'hero')).toMatchObject({
    attributes: { SRC: '/detail.webp', alt: 'Press on display' },
    style: { 'object-position': '25% 50%' },
    responsiveStyles: { mobile: { 'object-position': '80% 50%' } },
  })
  expect(findNode(withFocus, 'detail')).toMatchObject({
    attributes: { src: '/wide.webp', alt: 'Ink detail' },
    responsiveStyles: { mobile: { 'object-position': '15% 35%' } },
  })
  expect(findNode(withFocus, 'phone')?.attributes?.srcset).toBe('/hero.webp')
  expect(findNode(withFocus, 'phone')?.responsiveStyles).toBeUndefined()
  engine.undo()
  expect(engine.getTree()).toBe(before)
  expect(engine.canUndo()).toBe(false)
  engine.redo()
  expect(engine.getTree()).toBe(withFocus)
})

it('saves alternative text and focus on the edited image with its mobile source in one undo step', () => {
  const root: ComponentNode = {
    id: 'picture',
    type: 'section',
    tagName: 'picture',
    children: [
      {
        id: 'phone',
        type: 'section',
        tagName: 'source',
        attributes: {
          'data-mobile-image': 'v1',
          media: '(max-width: 480px)',
          srcset: '/old.webp',
        },
      },
      {
        id: 'photo',
        type: 'image',
        attributes: { src: '/wide.webp' },
        style: { 'object-position': '25% 50%' },
        responsiveStyles: { mobile: { width: '100%' } },
      },
    ],
  }
  const engine = createEngine({ doc: { version: 1, root } })
  const targets = new Map([['phone', 'srcset']])
  for (const [id, x] of [
    ['phone', 50],
    ['photo', -1],
    ['photo', NaN],
  ] as const) {
    expect(
      engine.replaceImageSources!(root, '/old.webp', '/new.webp', targets, {
        device: 'mobile',
        positions: new Map([[id, { x, y: 80 }]]),
      }),
    ).toBe(false)
    expect(engine.getTree()).toBe(root)
    expect(engine.canUndo()).toBe(false)
  }
  for (const alt of [
    { imageId: 'phone', value: 'An unrelated description' },
    { imageId: 'photo', value: '   ' },
  ]) {
    expect(
      engine.replaceImageSourceWithAlt!(root, '/old.webp', '/new.webp', ['phone', 'srcset'], alt),
    ).toBe(false)
    expect(engine.getTree()).toBe(root)
    expect(engine.canUndo()).toBe(false)
  }

  const events: EngineEvent[] = []
  engine.subscribe((event) => events.push(event))
  expect(
    engine.replaceImageSourceWithAlt!(
      root,
      '/old.webp',
      '/new.webp',
      ['phone', 'srcset'],
      { imageId: 'photo', value: 'A tabletop printmaking press' },
      { device: 'mobile', positions: new Map([['photo', { x: 25, y: 80 }]]) },
    ),
  ).toBe(true)
  const edited = engine.getTree()
  const updated = findNode(edited, 'photo')!
  expect(updated.attributes).toEqual({
    src: '/wide.webp',
    alt: 'A tabletop printmaking press',
  })
  expect(updated.style).toBe(root.children![1]!.style)
  expect(updated.responsiveStyles?.mobile).toEqual({ width: '100%', 'object-position': '25% 80%' })
  expect(findNode(edited, 'phone')?.attributes?.srcset).toBe('/new.webp')
  expect(events.filter((event) => event.type === 'tree')).toEqual([
    expect.objectContaining({
      tree: edited,
      attributeChanges: expect.objectContaining({
        from: root,
        patches: [
          { type: 'update', id: 'phone', attrs: { srcset: '/new.webp' } },
          { type: 'update', id: 'photo', attrs: { alt: 'A tabletop printmaking press' } },
          expect.objectContaining({ id: 'photo', responsiveStyles: updated.responsiveStyles }),
        ],
      }),
    }),
  ])
  engine.undo()
  expect(engine.getTree()).toBe(root)
  expect(engine.canUndo()).toBe(false)
  engine.redo()
  expect(engine.getTree()).toBe(edited)
  expect(
    engine.replaceImageSourceWithAlt!(
      edited,
      '/new.webp',
      '/decorative.webp',
      ['phone', 'srcset'],
      {
        imageId: 'photo',
        value: '',
      },
    ),
  ).toBe(true)
  expect(findNode(engine.getTree(), 'photo')?.attributes?.alt).toBe('')
  engine.undo()
  expect(engine.getTree()).toBe(edited)
})
