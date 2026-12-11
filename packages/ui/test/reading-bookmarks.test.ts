import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createReadingBookmarks,
  findReadingTextAnchor,
  MAX_BOOKMARK_NAME_LENGTH,
  readingTextAnchor,
} from '../src/reading-bookmarks.js'

const cleanups: Array<() => void> = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
  window.localStorage.clear()
})

function bookmarks(persistent = true) {
  const result = createReadingBookmarks(window, persistent && 'agenda', 'workshop', vi.fn())
  cleanups.push(result.destroy)
  return result
}

describe('閱讀書籤名稱', () => {
  it('保留舊書籤的定位與排序，名稱可跨編輯器重新開啟', () => {
    const position = { componentId: 'sessions', percent: 30 }
    const key = JSON.stringify([position.componentId, position.percent])
    const saved = 'sigil:reading-bookmark:["agenda","workshop"]:' + key
    localStorage.setItem(saved, '100')
    localStorage.setItem(
      'sigil:reading-bookmark-name:["agenda","workshop"]:' + JSON.stringify([key, 100]),
      JSON.stringify({ pinnedAt: 100, name: '舊名稱' }),
    )
    const first = bookmarks()
    const previous = first.list()[0]!
    expect(previous).toEqual({ ...position, key, pinnedAt: 100, name: '舊名稱' })
    first.toggle({ componentId: null, percent: 50 })
    const order = first.list().map((entry) => entry.key)
    expect(
      first.updateDetails(key, previous, { name: '  下午場   準備  ', note: '', completed: false }),
    ).toBe('saved')
    expect(first.list().map((entry) => entry.key)).toEqual(order)
    expect(localStorage.getItem(saved)).toBe('100')

    const reopened = bookmarks()
    expect(reopened.list().find((entry) => entry.key === key)).toEqual({
      ...position,
      key,
      pinnedAt: 100,
      name: '下午場 準備',
    })
    localStorage.setItem(saved, '200')
    expect(reopened.list().find((entry) => entry.key === key)?.name).toBeUndefined()
  })

  it('書籤可在工作階段更名及校稿，重新標記後不沿用舊資料', () => {
    const store = bookmarks(false)
    const point = { componentId: null, percent: 32 }
    store.toggle(point)
    const previous = store.list()[0]!
    const key = previous.key
    const draft = { name: '開始讀備註', note: '核對報名資訊', completed: true }
    expect(store.updateDetails(key, previous, draft)).toBe('session')
    expect(
      store.updateDetails(key, previous, {
        ...draft,
        name: '長'.repeat(MAX_BOOKMARK_NAME_LENGTH + 1),
      }),
    ).toBe('invalid')
    const saved = store.list()[0]!
    expect(saved).toMatchObject(draft)
    expect(store.updateDetails(key, saved, { ...draft, name: ' ' })).toBe('session')
    expect(store.list()[0]?.name).toBeUndefined()
    store.remove(key)
    store.toggle(point)
    expect(store.updateDetails(key, saved, draft)).toBe('unavailable')
    expect(store.list()[0]?.name).toBeUndefined()
    expect(store.list()[0]?.note).toBeUndefined()
    expect(store.list()[0]?.completed).toBeUndefined()
  })

  it('保留其他分頁已儲存的備註與校稿狀態，只套用有調整的欄位', () => {
    const first = bookmarks()
    first.toggle({ componentId: 'session', percent: 40 })
    const original = first.list()[0]!
    const other = bookmarks()
    expect(
      other.updateDetails(original.key, other.list()[0]!, {
        name: '',
        note: '檢查頁面\r\n確認焦點',
        completed: true,
      }),
    ).toBe('saved')
    expect(
      first.updateDetails(original.key, original, {
        name: '下午場',
        note: '',
        completed: false,
      }),
    ).toBe('saved')
    const entry = bookmarks().list()[0]!
    expect(entry).toMatchObject({ name: '下午場', note: '檢查頁面\n確認焦點', completed: true })
    expect(
      first.updateDetails(entry.key, entry, { name: entry.name!, note: '', completed: false }),
    ).toBe('saved')
    expect(other.list()[0]).toMatchObject({ name: '下午場' })
    expect(other.list()[0]?.note).toBeUndefined()
    expect(other.list()[0]?.completed).toBeUndefined()
  })

  it('書籤定位無法持久化時，校稿備註也只留在目前的工作階段', () => {
    const storage = window.localStorage
    const mocked = vi.spyOn(window, 'localStorage', 'get').mockReturnValue({
      getItem: (key) => storage.getItem(key),
      setItem(key, value) {
        if (key.startsWith('sigil:reading-bookmark:')) throw new Error('Storage full')
        storage.setItem(key, value)
      },
      removeItem: (key) => storage.removeItem(key),
      key: (index) => storage.key(index),
      clear: () => storage.clear(),
      get length() {
        return storage.length
      },
    })
    try {
      const store = bookmarks()
      store.toggle({ componentId: null, percent: 65 })
      const entry = store.list()[0]!
      expect(
        store.updateDetails(entry.key, entry, {
          name: '',
          note: '核對頁尾',
          completed: true,
        }),
      ).toBe('session')
      expect(store.list()[0]).toMatchObject({ note: '核對頁尾', completed: true })
      expect(storage.length).toBe(0)
    } finally {
      mocked.mockRestore()
    }
  })
})

describe('段落內的閱讀書籤', () => {
  it('重新開啟後保留書籤尺寸與摘錄，無效尺寸仍可用原位置定位', () => {
    const store = bookmarks()
    const chapter = { componentId: 'agenda', percent: 20 }
    const paragraph = {
      componentId: 'schedule',
      percent: 60,
      text: { offset: 20, quote: '晚場時間確認', cursor: 3 },
    }
    store.toggle(chapter, { device: 'desktop', width: 318, height: null })
    store.toggle(paragraph, { device: 'mobile', width: 412, height: 640 })
    const invalid = JSON.stringify([null, 45, ['tablet', 768, -1]])
    localStorage.setItem('sigil:reading-bookmark:["agenda","workshop"]:' + invalid, '100')

    const reopened = bookmarks()
    expect(reopened.list()).toMatchObject([
      { ...paragraph, viewport: { device: 'mobile', width: 412, height: 640 } },
      { ...chapter, viewport: { device: 'desktop', width: 318, height: null } },
      { componentId: null, percent: 45, key: invalid },
    ])
    expect(reopened.list()[2]?.viewport).toBeUndefined()
    reopened.toggle(paragraph, { device: 'tablet', width: 768, height: null })
    expect(reopened.list().map(({ componentId }) => componentId)).toEqual(['agenda', null])
  })

  it('保留同段落的不同摘錄和舊格式書籤，移除時只更新指定位置', () => {
    const paragraph = { componentId: 'schedule', percent: 40 }
    const first = { ...paragraph, text: { offset: 20, quote: '早場地點確認', cursor: 2 } }
    const second = { ...paragraph, text: { offset: 180, quote: '晚場時間確認', cursor: 3 } }
    const store = bookmarks()
    store.toggle(paragraph)
    store.toggle(first)
    store.toggle(second)
    const reopened = bookmarks()
    expect(reopened.list().map(({ text }) => text)).toEqual([second.text, first.text, undefined])
    reopened.toggle({ ...first, percent: 50 })
    expect(reopened.list().map(({ text }) => text)).toEqual([second.text, undefined])
  })

  it('文字移動後以唯一摘錄定位，缺字或有多個候選位置時保留原段落', () => {
    const text = '第一段\n早場地點確認，請在報到前核對入場方式。\n第三段'
    const anchor = readingTextAnchor(text, text.indexOf('請在報到'))!
    expect(anchor).toEqual({
      offset: text.indexOf('早場地點確認'),
      quote: '早場地點確認，請在報到前核對入場方式。',
      cursor: '早場地點確認，'.length,
    })
    const edited = '補充室內場地安排\n' + text
    expect(findReadingTextAnchor(edited, anchor)).toBe(edited.indexOf('請在報到'))
    expect(findReadingTextAnchor(edited + '\n' + anchor.quote, anchor)).toBeUndefined()
    expect(findReadingTextAnchor(edited.replace('入場方式', '座位'), anchor)).toBeUndefined()
  })
})
