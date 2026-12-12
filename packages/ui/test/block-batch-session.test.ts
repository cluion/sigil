import { afterEach, expect, it } from 'vitest'
import { createBlockBatchSession, type BatchSessionDraft } from '../src/block-batch-session.js'

afterEach(() => sessionStorage.clear())

it('keeps the original checkpoint and changes each new batch independently', () => {
  const draft = (id: string): BatchSessionDraft => ({
    items: [{ kind: 'block', id, label: id }],
    query: id,
    device: 'desktop',
    pageMode: 'sample',
    selectInserted: false,
  })
  const writer = createBlockBatchSession(window, 'workspace')
  const reader = createBlockBatchSession(window, 'workspace')
  const legacyKey = 'sigil:block-batch-session:["workspace","page"]'
  sessionStorage.setItem(legacyKey, JSON.stringify({ ...draft('legacy block'), version: 1 }))
  sessionStorage.setItem(legacyKey + ':broken', '{')
  writer.write('page', 'next', {
    id: 'next',
    draft: draft('new block'),
    updatedAt: 100,
    target: 'Evening',
  })
  reader.write('page', 'another', { id: 'another', draft: draft('another block'), updatedAt: 200 })
  writer.write('other page', 'next', { id: 'next', draft: draft('separate block'), updatedAt: 300 })

  const entries = reader.read('page')
  expect(entries.map(({ id }) => id)).toEqual(['another', 'next', 'legacy'])
  expect(entries[1]?.target).toBe('Evening')
  writer.rename('page', 'next', 'Evening blocks')
  expect(reader.read('page').map(({ id }) => id)).toEqual(['another', 'next', 'legacy'])
  expect(reader.read('page')[1]).toMatchObject({
    name: 'Evening blocks',
    updatedAt: 100,
    target: 'Evening',
    draft: draft('new block'),
  })
  writer.rename('page', 'legacy', 'Original draft')
  expect(reader.read('page')[2]?.name).toBe('Original draft')
  writer.rename('page', 'legacy')
  expect(reader.read('page')[2]?.name).toBeUndefined()
  writer.write('page', 'next')
  expect(reader.read('page').map(({ id }) => id)).toEqual(['another', 'legacy'])
  expect(reader.read('other page')[0]?.draft.items[0]?.label).toBe('separate block')
  expect(createBlockBatchSession(window, 'other workspace').read('page')).toEqual([])
})

it('restores Markdown tables and rejects damaged table checkpoints', () => {
  const draft: BatchSessionDraft = {
    query: '',
    device: 'desktop',
    pageMode: 'sample',
    selectInserted: false,
    items: [
      {
        kind: 'text',
        label: 'Time / Place',
        category: 'Table',
        markdown: true,
        block: {
          table: 'Time | Place\n---: | ---\n09:00 | Hall',
          headers: ['Time', 'Place'],
          rows: [['09:00', 'Hall']],
          alignments: ['right', 'start'],
        },
      },
    ],
  }
  const session = createBlockBatchSession(window, 'workspace')
  session.write('page', 'table', { id: 'table', draft, updatedAt: 100 })
  const key = 'sigil:block-batch-session:["workspace","page"]:table'
  const serialized = sessionStorage.getItem(key)!
  expect(session.read('page')[0]?.draft).toMatchObject(draft)
  sessionStorage.setItem(key, serialized.replace('["09:00","Hall"]', '["09:00"]'))
  expect(session.read('page')).toEqual([])
})
