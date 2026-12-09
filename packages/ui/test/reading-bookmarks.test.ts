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
    const first = bookmarks()
    expect(first.list()).toEqual([{ ...position, key }])
    first.toggle({ componentId: null, percent: 50 })
    const order = first.list().map((entry) => entry.key)
    expect(first.rename(key, '  下午場   準備  ')).toBe(true)
    expect(first.list().map((entry) => entry.key)).toEqual(order)
    expect(localStorage.getItem(saved)).toBe('100')

    const reopened = bookmarks()
    expect(reopened.list().find((entry) => entry.key === key)).toEqual({
      ...position,
      key,
      name: '下午場 準備',
    })
    localStorage.setItem(saved, '200')
    expect(reopened.list().find((entry) => entry.key === key)?.name).toBeUndefined()
  })

  it('目前工作區可清除名稱，移除後重新標記時使用原名稱', () => {
    const store = bookmarks(false)
    const point = { componentId: null, percent: 32 }
    store.toggle(point)
    const key = store.list()[0]!.key
    expect(store.rename(key, '開始讀備註')).toBe(true)
    expect(store.rename(key, '長'.repeat(MAX_BOOKMARK_NAME_LENGTH + 1))).toBe(false)
    expect(store.list()[0]?.name).toBe('開始讀備註')
    expect(store.rename(key, ' ')).toBe(true)
    expect(store.list()[0]?.name).toBeUndefined()
    store.rename(key, '此名稱將隨書籤移除')
    store.remove(key)
    expect(store.rename(key, '已移除')).toBe(false)
    store.toggle(point)
    expect(store.list()[0]?.name).toBeUndefined()
  })
})

describe('段落內的閱讀書籤', () => {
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
