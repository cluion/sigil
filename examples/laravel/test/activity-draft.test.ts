import type { SigilDoc } from '@cluion/sigil-core'
import { describe, expect, it } from 'vitest'
import { createActivityDraftStore } from '../resources/js/activity-draft'

const doc: SigilDoc = {
  version: 1,
  root: {
    id: 'root',
    type: 'section',
    children: [{ id: 'word', type: 'text', content: '尚未儲存' }],
  },
  meta: { title: '場次', seoTitle: '讀者標題' },
}

function memory() {
  const data = new Map<string, string>()
  let writable = true
  const storage: Storage = {
    get length() {
      return data.size
    },
    key: (index) => [...data.keys()][index] ?? null,
    getItem: (item) => data.get(item) ?? null,
    setItem(item, value) {
      if (!writable) throw new Error('Quota reached')
      data.set(item, value)
    },
    removeItem: (item) => void data.delete(item),
    clear: () => data.clear(),
  }
  function draft(session = 'a', pageKey = 'workshop', maxDocumentBytes = 1048576) {
    return createActivityDraftStore({
      getStorage: () => storage,
      session,
      pageKey,
      maxDocumentBytes,
    })
  }
  return {
    draft,
    storage,
    blockWrites() {
      writable = false
    },
  }
}

describe('drafts in the current tab', () => {
  it('reopens the saved draft for this page and scopes cleanup to the signed-in session', () => {
    const { draft } = memory()
    expect(draft().write(2, doc)).toBe(true)
    expect(draft('a', 'other').write(3, doc)).toBe(true)
    expect(draft('b').read()).toBeUndefined()
    expect(draft('b').write(4, doc)).toBe(true)
    expect(draft().read()).toMatchObject({ baseRevision: 2, doc })
    expect(draft().hasSessionDrafts()).toBe(true)
    draft().clearSession()
    expect(draft().hasSessionDrafts()).toBe(false)
    expect(draft('a', 'other').read()).toBeUndefined()
    expect(draft('b').read()).toMatchObject({ baseRevision: 4, doc })
  })

  it('keeps the last usable draft when validation or storage rejects a newer snapshot', () => {
    const { draft, blockWrites } = memory()
    expect(draft().write(1, doc)).toBe(true)
    expect(draft().write(0, doc)).toBe(false)
    expect(draft('a', 'workshop', 90).write(1, doc)).toBe(false)
    expect(draft().write(1, { ...doc, root: { ...doc.root, tagName: 'script' } })).toBe(false)
    blockWrites()
    expect(draft().write(2, { ...doc, meta: { title: '更新' } })).toBe(false)
    expect(draft().read()).toMatchObject({ baseRevision: 1, doc })
  })

  it('rejects a tampered revision or corrupted snapshot before it can be opened', () => {
    const { draft, storage } = memory()
    const key = 'sigil:activity-draft:v1:a:workshop'
    storage.setItem(key, '{"incomplete":true}')
    expect(draft().read()).toBeUndefined()
    storage.setItem(key, JSON.stringify({ baseRevision: 1.2, capturedAt: 100, doc }))
    expect(draft().read()).toBeUndefined()
    storage.setItem(key, JSON.stringify({ baseRevision: 1, capturedAt: 1e16, doc }))
    expect(draft().read()).toBeUndefined()
  })
})
