import { afterEach, describe, expect, it, vi } from 'vitest'
import { createRecentBlocks } from '../src/recent-blocks.js'

const mounted: ReturnType<typeof createRecentBlocks>[] = []
function mount(key?: string | false, onChange = vi.fn(), view: Window | null = window) {
  const history = createRecentBlocks(view, key, onChange)
  mounted.push(history)
  return history
}

afterEach(() => {
  for (const history of mounted.splice(0)) history.destroy()
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('最近插入的區塊', () => {
  it('依最近順序保留八個不同 ID，重開仍可依 ID 找到範本', () => {
    const history = mount()
    for (const id of [
      'hero',
      'text',
      'image',
      'layout',
      'list',
      'card',
      'faq',
      'cta',
      'template:報名',
    ]) {
      history.record(id)
    }
    history.record('text')
    history.record('text')
    history.record('')
    const order = ['text', 'template:報名', 'cta', 'faq', 'card', 'list', 'layout', 'image']
    expect(history.ids()).toEqual(order)
    history.destroy()
    expect(mount().ids()).toEqual(order)
    expect(localStorage.length).toBe(8)
  })

  it('同頁同範圍立即通知其他面板，關閉的面板不會再寫入', () => {
    const callback = vi.fn()
    const first = mount('work":1', callback)
    const peer = mount('work":1', callback)
    const separate = mount('work')
    first.record('template:活動"')
    expect(peer.ids()).toEqual(['template:活動"'])
    expect(separate.ids()).toEqual([])
    expect(callback).toHaveBeenCalledOnce()
    peer.record('template:活動"')
    expect(callback).toHaveBeenCalledOnce()
    first.destroy()
    first.record('ignored')
    peer.record('card')
    expect(callback).toHaveBeenCalledOnce()
    expect(peer.ids()).toEqual(['card', 'template:活動"'])
  })

  it('私有與無視窗的面板各自保留，不存取瀏覽器儲存', () => {
    const getStorage = vi.spyOn(window, 'localStorage', 'get')
    const history = mount(false)
    history.record('image')
    expect(history.ids()).toEqual(['image'])
    expect(mount(false).ids()).toEqual([])
    expect(mount(undefined, vi.fn(), null).ids()).toEqual([])
    expect(getStorage).not.toHaveBeenCalled()
  })

  it('尚未收到 storage 事件仍可接續另一分頁的寫入，舊事件讀取目前值', () => {
    const changed = vi.fn()
    const local = mount(undefined, changed)
    const remoteWindow = document.createElement('iframe')
    document.body.append(remoteWindow)
    try {
      const other = remoteWindow.contentWindow!
      vi.spyOn(other, 'localStorage', 'get').mockReturnValue(localStorage)
      const remote = mount(undefined, vi.fn(), other)
      local.record('card')
      remote.record('image')
      expect(remote.ids()).toEqual(['image', 'card'])
      local.record('text')
      expect(local.ids()).toEqual(['text', 'image', 'card'])
      const removedKey = localStorage.key(0)!
      localStorage.removeItem(removedKey)
      window.dispatchEvent(
        new StorageEvent('storage', { key: removedKey, storageArea: sessionStorage }),
      )
      expect(local.ids()).toHaveLength(3)
      window.dispatchEvent(
        new StorageEvent('storage', { key: removedKey, newValue: '1', storageArea: localStorage }),
      )
      expect(local.ids()).toHaveLength(2)
      expect(changed).toHaveBeenCalledOnce()
      localStorage.clear()
      window.dispatchEvent(new StorageEvent('storage', { key: null, storageArea: localStorage }))
      expect(local.ids()).toEqual([])
    } finally {
      remoteWindow.remove()
    }
  })

  it('寫入失敗時保留最近項目，空間恢復後連同上次的一起保存', () => {
    const storage = localStorage
    const setItem = vi.spyOn(storage, 'setItem').mockImplementationOnce(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError')
    })
    const history = mount()
    history.record('draft-card')
    expect(mount().ids()).toEqual(['draft-card'])
    expect(storage.length).toBe(0)
    history.record('photo')
    expect(setItem).toHaveBeenCalledTimes(3)
    for (const item of mounted) item.destroy()
    expect(mount().ids()).toEqual(['photo', 'draft-card'])
  })

  it('兩個分頁讀到同一舊快照，同時新增的兩筆仍保留在八個最近項目中', () => {
    const local = mount()
    for (let i = 0; i < 7; i++) local.record('saved-' + i)
    const storage = localStorage
    const stale = new Map(Object.keys(storage).map((key) => [key, storage.getItem(key)]))
    const second = document.createElement('iframe')
    document.body.append(second)
    try {
      const other = second.contentWindow!
      vi.spyOn(other, 'localStorage', 'get').mockReturnValue({
        length: stale.size,
        key: (i) => [...stale.keys()][i] ?? null,
        getItem: (key) => stale.get(key) ?? null,
        setItem: (key, value) => storage.setItem(key, value),
        removeItem: (key) => storage.removeItem(key),
        clear: () => storage.clear(),
      })
      const remote = mount(undefined, vi.fn(), other)
      local.record('morning')
      remote.record('evening')
      window.dispatchEvent(
        new StorageEvent('storage', { key: storage.key(0), storageArea: storage }),
      )
      expect(local.ids().slice(0, 2).sort()).toEqual(['evening', 'morning'])
      expect(local.ids()).toHaveLength(8)
      expect(storage.length).toBe(8)
    } finally {
      second.remove()
    }
  })

  it('瀏覽器拒絕存取時，同一個工作區的面板仍可使用', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('Denied', 'SecurityError')
    })
    const history = mount()
    history.record('cta')
    expect(mount().ids()).toEqual(['cta'])
    expect(mount('private').ids()).toEqual([])
  })

  it('遇到舊資料或損壞標記仍可使用，不觸碰其他儲存項目', () => {
    const history = mount()
    history.record('initial')
    history.destroy()
    const key = localStorage.key(0)!
    localStorage.setItem(key, 'broken')
    localStorage.setItem('unrelated', 'keep')
    const reopened = mount()
    expect(reopened.ids()).toEqual([])
    reopened.record('image')
    expect(reopened.ids()).toEqual(['image'])
    expect(localStorage.getItem('unrelated')).toBe('keep')
  })
})
