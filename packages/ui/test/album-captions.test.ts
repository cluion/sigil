import { createEngine, findNode, type ComponentNode, type SigilDoc } from '@cluion/sigil-core'
import { expect, it, vi } from 'vitest'
import { applyAlbumCaptions, readAlbumCaptions } from '../src/album-captions.js'
import { planAlbumCaptionSheet, writeAlbumCaptionSheet } from '../src/album-caption-sheet.js'
import { readSpreadsheetRows } from '../src/data-table-dialog-paste.js'
import { writeTsvRows } from '../src/spreadsheet-tsv.js'

function album() {
  const photos = Array.from({ length: 4 }, (_, index): ComponentNode => ({
    id: `figure-${index}`,
    type: 'section',
    tagName: 'figure',
    locked: index === 3,
    children: [
      { id: `photo-${index}`, type: 'image', attributes: { src: `/print-${index}.jpg` } },
      ...(index !== 1
        ? [
            {
              id: `caption-${index}`,
              type: 'text',
              tagName: 'figcaption',
              content: 'Original',
              style: { color: 'navy' },
            },
          ]
        : []),
    ],
  }))
  const engine = createEngine({
    doc: { version: 1, root: { id: 'album', type: 'section', children: photos } },
  })
  engine.select('photo-0')
  const batch = readAlbumCaptions(engine.getTree(), 'photo-0', {})!
  const edits = ['Updated', 'Added', ''].map((text, index) => ({
    state: batch.photos[index]!.state!,
    text,
  }))
  return { engine, ...batch, edits }
}

it('round-trips an album worksheet by photo ID and distinguishes a removal from a blank edit', () => {
  const { engine, photos } = album()
  try {
    const entries = photos.map(({ image, state }) => ({ id: image.id, name: 'Printmaking', state }))
    const byId = new Map(entries.map((entry) => [entry.id, entry]))
    const source = writeAlbumCaptionSheet(entries, 0)
    expect(source).not.toContain('/print-0.jpg')
    const parsed = readSpreadsheetRows(source)
    if (!parsed.ok) throw new Error('The exported worksheet did not parse')
    const [header, first, second, third] = parsed.rows.map(({ cells }) => cells)
    expect(parsed.rows).toHaveLength(4)
    const withEdit = (row: string[], caption: string, removal = '') => [
      row[0]!,
      caption,
      removal,
      ...row.slice(3),
    ]
    const paste = writeTsvRows([
      header!,
      withEdit(third!, '', '移除'),
      withEdit(second!, 'Paper\n"Ink"'),
      first!,
    ])
    expect(planAlbumCaptionSheet(paste, byId, new Map())).toEqual({
      changes: [
        { id: 'photo-2', name: 'Printmaking', line: 2, before: 'Original', text: '' },
        { id: 'photo-1', name: 'Printmaking', line: 3, before: '', text: 'Paper\n"Ink"' },
      ],
      issues: [],
    })
    const conflict = writeTsvRows([
      header!,
      withEdit(first!, 'Partial change', 'remove'),
      withEdit(second!, 'Protect the old draft'),
      [...withEdit(third!, 'Old photo note').slice(0, 5), '[]'],
    ])
    expect(planAlbumCaptionSheet(conflict, byId, new Map([['photo-1', 'Draft']]))).toMatchObject({
      changes: [],
      issues: [{ reason: 'action' }, { reason: 'draft' }, { reason: 'changed' }],
    })
    expect(planAlbumCaptionSheet(`${source}\n"`, byId, new Map())).toEqual({
      error: 'quotes',
      line: 5,
    })
  } finally {
    engine.destroy()
  }
})

it('validates the whole batch before applying edits, additions and removals in one undo step', () => {
  const { engine, target, photos, edits } = album()
  const before = engine.getTree()
  expect(photos[3]!.state).toBeNull()
  const reject = vi.fn<(doc: SigilDoc, operation: string) => string>(
    () => 'Caption policy rejected this album.',
  )
  expect(applyAlbumCaptions(engine, target, edits, { validateGalleryDocument: reject })).toEqual({
    status: 'rejected',
    message: 'Caption policy rejected this album.',
  })
  expect(engine.getTree()).toBe(before)
  expect(engine.canUndo()).toBe(false)
  expect(reject).toHaveBeenCalledTimes(1)
  const [doc, operation] = reject.mock.calls[0]!
  expect(operation).toBe('edit-caption')
  expect(findNode(doc.root, 'caption-0')).toMatchObject({
    content: 'Updated',
    style: { color: 'navy' },
  })
  expect(findNode(doc.root, 'figure-1')?.children?.at(-1)).toMatchObject({
    tagName: 'figcaption',
    content: 'Added',
  })
  expect(findNode(doc.root, 'caption-2')).toBeNull()
  expect(applyAlbumCaptions(engine, target, edits, {})).toEqual({ status: 'applied' })
  expect(engine.getSelection()).toBe('photo-0')
  expect(findNode(engine.getTree(), 'photo-0')).toBe(findNode(before, 'photo-0'))
  expect(findNode(engine.getTree(), 'figure-3')).toBe(findNode(before, 'figure-3'))
  engine.undo()
  expect(engine.getTree()).toBe(before)
  expect(engine.canUndo()).toBe(false)
})

it('rejects stale photos and host updates during validation without committing any captions', () => {
  const { engine, target, edits } = album()
  engine.update('photo-1', { attributes: { src: '/new.jpg' } })
  const changed = engine.getTree()
  expect(applyAlbumCaptions(engine, target, edits, {})).toEqual({
    status: 'stale',
    imageId: 'photo-1',
  })
  expect(engine.getTree()).toBe(changed)
  engine.undo()
  expect(
    applyAlbumCaptions(engine, target, edits, {
      validateGalleryDocument() {
        engine.update('photo-2', { attributes: { src: '/another.jpg' } })
        return undefined
      },
    }),
  ).toEqual({ status: 'stale' })
  expect(findNode(engine.getTree(), 'caption-0')?.content).toBe('Original')
  expect(findNode(engine.getTree(), 'figure-1')?.children).toHaveLength(1)
  expect(findNode(engine.getTree(), 'caption-2')?.content).toBe('Original')
})
