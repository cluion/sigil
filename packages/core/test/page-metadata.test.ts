import { describe, expect, it } from 'vitest'
import {
  createEngine,
  isPageLanguageTag,
  isPageMetadataText,
  readPageMetadataUrl,
  type EngineEvent,
  type SigilDoc,
} from '../src/index.js'

const doc: SigilDoc = {
  version: 1,
  root: { id: 'heading', type: 'text', tagName: 'h1', content: 'Workshop' },
  meta: { title: 'Draft name', device: 'mobile', updatedAt: '2026-12-03T01:00:00Z' },
}

describe('page metadata history', () => {
  it('updates and restores publication metadata together, normalizing public URLs', () => {
    const engine = createEngine({ doc })
    const before = engine.toJSON().meta
    expect(
      engine.updatePageMetadata!(before, {
        canonicalUrl: ' HTTPS://Example.COM:443/報名 ',
        shareImageUrl: 'https://images.example.com/share.png',
        shareImageAlt: ' 工作坊海報 ',
      }),
    ).toBe(true)
    const shared = engine.toJSON().meta
    expect(shared).toMatchObject({
      canonicalUrl: 'https://example.com/%E5%A0%B1%E5%90%8D',
      shareImageUrl: 'https://images.example.com/share.png',
      shareImageAlt: '工作坊海報',
    })
    expect(engine.getTree()).toBe(doc.root)
    expect(
      engine.updatePageMetadata!(shared, {
        canonicalUrl: 'https://example.com/new',
        shareImageUrl: '/relative.png',
      }),
    ).toBe(false)
    expect(engine.toJSON().meta).toBe(shared)
    engine.undo()
    expect(engine.toJSON().meta).toBe(before)
    engine.redo()
    expect(engine.toJSON().meta).toBe(shared)
    expect(
      engine.updatePageMetadata!(shared, {
        canonicalUrl: '',
        shareImageUrl: undefined,
        shareImageAlt: '',
      }),
    ).toBe(true)
    expect(engine.toJSON().meta).toEqual(before)
  })

  it('accepts only complete, bounded HTTP(S) publication URLs without credentials or fragments', () => {
    expect(readPageMetadataUrl('https://example.com/path?a=1&b=$2')).toBe(
      'https://example.com/path?a=1&b=$2',
    )
    for (const input of [
      '//example.com',
      'https:///example.com',
      'https://@example.com',
      'https://test:password@example.com',
      'https://example.com/?p=%0a',
      'https://example.com/#',
      'data:image/png;base64,AA==',
      'https://example.com/' + '%20'.repeat(700),
    ]) {
      expect(readPageMetadataUrl(input)).toBeUndefined()
    }
  })

  it('keeps language and direction undoable independently of the content tree', () => {
    const engine = createEngine({ doc })
    const before = engine.toJSON().meta
    expect(engine.updatePageMetadata!(before, { direction: 'rtl', language: 'ar-EG ' })).toBe(true)
    const reading = engine.toJSON().meta
    expect(reading).toEqual({ ...before, direction: 'rtl', language: 'ar-EG' })
    expect(engine.getTree()).toBe(doc.root)
    expect(engine.updatePageMetadata!(reading, { direction: 'ltr', language: 'en_US' })).toBe(false)
    expect(engine.toJSON().meta).toBe(reading)
    expect(engine.updatePageMetadata!(reading, { direction: undefined, language: '' })).toBe(true)
    expect(engine.toJSON().meta).toEqual(before)
    engine.undo()
    expect(engine.toJSON().meta).toBe(reading)
    engine.undo()
    expect(engine.toJSON().meta).toBe(before)
    expect(engine.canUndo()).toBe(false)
  })
  it('applies a title and summary together without changing the tree or selection', () => {
    const engine = createEngine({ doc })
    const events: EngineEvent[] = []
    engine.select('heading')
    engine.subscribe((event) => events.push(event))
    expect(
      engine.updatePageMetadata!(doc.meta, {
        seoTitle: '  For readers  ',
        description: 'A preview',
      }),
    ).toBe(true)
    expect(engine.toJSON().meta).toEqual({
      ...doc.meta,
      seoTitle: 'For readers',
      description: 'A preview',
    })
    expect(engine.getHistory().entries.at(-1)?.kind).toBe('page-metadata')
    engine.undo()
    expect(engine.toJSON()).toEqual(doc)
    expect(engine.getSelection()).toBe('heading')
    expect(engine.canUndo()).toBe(false)
    engine.redo()
    expect(engine.toJSON().meta?.seoTitle).toBe('For readers')
    expect(engine.getTree()).toBe(doc.root)
    expect(events.map((event) => event.type)).toEqual([
      'history',
      'metadata',
      'metadata',
      'history',
      'metadata',
      'history',
    ])
  })

  it('rejects stale or invalid changes without a partial update', () => {
    const engine = createEngine({ doc })
    const before = engine.toJSON().meta
    expect(engine.updatePageMetadata!({ ...before }, { seoTitle: 'Stale' })).toBe(false)
    expect(
      engine.updatePageMetadata!(before, { seoTitle: 'Accepted', description: '📷'.repeat(321) }),
    ).toBe(false)
    expect(isPageMetadataText('seoTitle', '📷'.repeat(120))).toBe(true)
    expect(isPageMetadataText('seoTitle', '📷'.repeat(121))).toBe(false)
    expect(isPageMetadataText('description', 'invalid\u0000control')).toBe(false)
    expect(engine.toJSON().meta).toBe(before)
    expect(engine.canUndo()).toBe(false)
  })

  it('restores mixed edits and elides a batch that returns to the original metadata', () => {
    const engine = createEngine({ doc })
    engine.batch(() => {
      engine.updatePageMetadata!(engine.toJSON().meta, { seoTitle: 'Temporary' })
      engine.updatePageMetadata!(engine.toJSON().meta, { seoTitle: '' })
    })
    expect(engine.toJSON().meta).toBe(doc.meta)
    expect(engine.canUndo()).toBe(false)
    engine.batch(() => {
      engine.updatePageMetadata!(engine.toJSON().meta, { seoTitle: 'Title' })
      engine.update('heading', { content: 'Changed paragraph' })
    })
    const changed = engine.toJSON()
    expect(changed.meta?.seoTitle).toBe('Title')
    expect(changed.root.content).toBe('Changed paragraph')
    engine.undo()
    expect(engine.toJSON()).toEqual(doc)
    engine.redo()
    expect(engine.toJSON()).toEqual(changed)
  })
})

describe('language tag syntax', () => {
  it.each(['ar', 'zh-Hant-TW', 'es-419', 'i-klingon', 'x-sigil', 'de-CH-1996', 'en-u-ca-gregory'])(
    'accepts %s',
    (tag) => expect(isPageLanguageTag(tag)).toBe(true),
  )
  it.each([
    '',
    'ar_EG',
    'en-',
    'en-a',
    'en-a-demo-A-copy',
    'de-DE-1901-1901',
    'x',
    'fr\n',
    'x-' + 'abcdefgh-'.repeat(30) + 'end',
  ])('rejects %j', (tag) => expect(isPageLanguageTag(tag)).toBe(false))
})
