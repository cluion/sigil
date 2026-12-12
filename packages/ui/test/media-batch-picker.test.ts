import { afterEach, expect, it, vi } from 'vitest'
import type { AssetItem, AssetStore } from '@cluion/sigil-core'
import { openMediaPicker } from '../src/media-picker.js'

const cleanups: Array<() => void> = []
afterEach(() => cleanups.splice(0).forEach((close) => close()))

const cover = { id: 'cover', name: 'Cover', url: '/cover.jpg' }
const poster = { id: 'poster', name: 'Poster', url: '/poster.jpg' }
const imported = (name: string) => ({ id: name, name, url: '/' + name })

function mount(assets: AssetStore) {
  const onPick = vi.fn()
  cleanups.push(openMediaPicker({ assets, onPick, onClose: vi.fn(), onSelectUrl: vi.fn() }))
  const dialog = document.querySelector<HTMLElement>('.sigil-media-backdrop')!
  const button = (selector: string) => dialog.querySelector<HTMLButtonElement>(selector)!
  function choose(...names: string[]) {
    const input = dialog.querySelector<HTMLInputElement>('input[type=file]')!
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: names.map((name) => new File(['image'], name)),
    })
    input.dispatchEvent(new Event('change'))
  }
  function loadCandidate() {
    const image = dialog.querySelector('[data-media-preview-photo="candidate"] img')!
    Object.defineProperties(image, { naturalWidth: { value: 800 }, naturalHeight: { value: 600 } })
    image.dispatchEvent(new Event('load'))
  }
  return { dialog, button, choose, onPick, loadCandidate }
}

it('保留原格線的鍵盤焦點與搜尋，即使上傳完成時新素材插入在最前面', async () => {
  let finish!: (item: AssetItem) => void
  const { dialog, button, choose, onPick } = mount({
    list: () => [cover, poster],
    upload: (file) =>
      file.name === 'a.jpg'
        ? imported('a.jpg')
        : new Promise((resolve) => {
            finish = resolve
          }),
  })
  await vi.waitFor(() => expect(button('[data-media-index="1"]')).toBeTruthy())
  const search = dialog.querySelector<HTMLInputElement>('[type=search]')!
  search.value = 'o'
  search.dispatchEvent(new Event('input'))
  choose('a.jpg', 'other.jpg')
  const focused = button('[data-media-index="1"]')
  focused.focus()
  await vi.waitFor(() => expect(finish).toBeTypeOf('function'))
  expect(document.activeElement).toBe(focused)
  finish(imported('other.jpg'))
  await vi.waitFor(() => expect(document.activeElement).toBe(button('[data-media-index="2"]')))
  expect(document.activeElement?.textContent).toContain('Poster')
  expect(search.value).toBe('o')
  expect(onPick).not.toHaveBeenCalled()
})

it('單張快速上傳也能在宿主無法描述錯誤時重試並選用', async () => {
  const upload = vi
    .fn<NonNullable<AssetStore['upload']>>()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(poster)
  const { dialog, button, choose, onPick } = mount({
    list: () => [],
    upload,
    describeUploadError() {
      throw new Error('unknown format')
    },
  })
  choose('poster.jpg')
  await vi.waitFor(() => expect(button('.sigil-media-upload-retry').hidden).toBe(false))
  expect(dialog.querySelector('.sigil-media-upload-status')?.textContent).toBe('圖片上傳失敗')
  button('.sigil-media-upload-retry').click()
  await vi.waitFor(() => expect(onPick).toHaveBeenCalledExactlyOnceWith(poster))
  expect(upload.mock.calls[0]![0]).toBe(upload.mock.calls[1]![0])
})

it('一次重試可恢復的檔案，排在待傳列後並保留成功與需要換檔的結果', async () => {
  let finish!: (item: AssetItem) => void
  const attempted = new WeakSet<File>()
  const unsupported = new Error('unsupported')
  const upload = vi.fn<NonNullable<AssetStore['upload']>>((file) => {
    if (file.name === 'unsupported.jpg') throw unsupported
    if (file.name.startsWith('retry-') && !attempted.has(file)) {
      attempted.add(file)
      throw new Error('offline')
    }
    if (file.name === 'active.jpg')
      return new Promise((resolve) => {
        finish = resolve
      })
    return imported(file.name)
  })
  const { dialog, button, choose, onPick } = mount({
    list: () => [],
    upload,
    describeUploadError(error) {
      if (error === unsupported) return { retryable: false, message: '請使用支援的圖片格式' }
    },
  })
  const names = [
    'retry-a.jpg',
    'ready.jpg',
    'retry-b.jpg',
    'unsupported.jpg',
    'active.jpg',
    'waiting.jpg',
  ]
  choose(...names)
  await vi.waitFor(() => expect(finish).toBeTypeOf('function'))
  const batch = dialog.querySelector('.sigil-media-batch')!
  const summary = batch.querySelector<HTMLElement>('[role=status]')!
  const retry = button('.sigil-media-batch-retry-failed')
  expect(retry.textContent).toBe('重試 2 個失敗檔案')
  expect(retry.hidden).toBe(false)
  const requestNames = () => upload.mock.calls.map(([file]) => file.name)
  expect(requestNames()).toEqual(names.slice(0, 5))
  retry.focus()
  retry.click()
  expect(retry.hidden).toBe(true)
  expect(document.activeElement).toBe(summary)
  retry.click()
  expect(batch.querySelectorAll('[data-upload-state=queued]')).toHaveLength(3)
  expect(requestNames()).toEqual(names.slice(0, 5))
  finish(imported('active.jpg'))
  await vi.waitFor(() => expect(summary.textContent).toBe('已上傳 5 / 6 · 1 個失敗'))
  expect(requestNames()).toEqual([...names, 'retry-a.jpg', 'retry-b.jpg'])
  expect(upload.mock.calls[6]![0]).toBe(upload.mock.calls[0]![0])
  expect(upload.mock.calls[7]![0]).toBe(upload.mock.calls[2]![0])
  expect(
    [...batch.querySelectorAll('.sigil-media-batch-name')].map((el) => el.textContent),
  ).toEqual(names)
  expect(batch.querySelector('[data-upload-state=failed]')?.textContent).toContain(
    '請使用支援的圖片格式',
  )
  expect(batch.querySelectorAll('[data-batch-action=retry]')).toHaveLength(0)
  expect(onPick).not.toHaveBeenCalled()
})

it('有檔案仍在等候時，快速點選先開大圖，明確確認才套用並停止尚未送出的照片', async () => {
  let finish!: (item: AssetItem) => void
  const upload = vi.fn<NonNullable<AssetStore['upload']>>(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  const { dialog, button, choose, onPick, loadCandidate } = mount({ list: () => [cover], upload })
  await vi.waitFor(() => expect(button('[data-media-index="0"]')).toBeTruthy())
  choose('first.jpg', 'second.jpg')
  button('[data-media-index="0"]').click()
  expect(onPick).not.toHaveBeenCalled()
  loadCandidate()
  const pick = button('[data-media-preview-action=pick]')
  expect(pick.textContent).toBe('使用圖片並停止待傳檔案')
  pick.click()
  expect(onPick).toHaveBeenCalledExactlyOnceWith(cover)
  expect(dialog.isConnected).toBe(false)
  finish(imported('first.jpg'))
  await Promise.resolve()
  expect(upload).toHaveBeenCalledTimes(1)
})

it('改從網址選圖時會說明待傳檔案，最後一張送出後恢復平常的套用按鈕', async () => {
  let finish!: (item: AssetItem) => void
  const { button, choose } = mount({
    list: () => [cover],
    upload: () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  })
  choose('first.jpg', 'second.jpg')
  button('[data-media-source=url]').click()
  expect(button('.sigil-image-url-insert').textContent).toBe('使用圖片並停止待傳檔案')
  finish(imported('first.jpg'))
  await vi.waitFor(() => expect(button('.sigil-image-url-insert').textContent).toBe('使用這張圖片'))
  finish(imported('second.jpg'))
})

it('宿主對兩個檔案回傳同一張圖，預覽仍依作者點選的列開始並在返回時聚焦正確檔名', async () => {
  const { dialog, button, choose } = mount({ list: () => [], upload: () => poster })
  choose('poster-front.jpg', 'poster-copy.jpg')
  await vi.waitFor(() =>
    expect(dialog.querySelectorAll('[data-batch-action=preview]')).toHaveLength(2),
  )
  const [first, second] = dialog.querySelectorAll<HTMLButtonElement>('[data-batch-action=preview]')
  second!.click()
  expect(button('[data-media-preview-action=next]').disabled).toBe(true)
  button('[data-media-preview-action=previous]').click()
  button('[data-media-preview-action=back]').click()
  expect(document.activeElement).toBe(first)
  second!.click()
  button('[data-media-preview-action=back]').click()
  expect(document.activeElement).toBe(second)
})

it('宿主用相同素材 ID 取代正開著的上傳照片，舊確認失效並返回新版的成功列', async () => {
  let finish!: (item: AssetItem) => void
  const { dialog, button, choose, onPick, loadCandidate } = mount({
    list: () => [],
    upload: (file) =>
      file.name === 'old.jpg'
        ? poster
        : new Promise((resolve) => {
            finish = resolve
          }),
  })
  choose('old.jpg', 'new.jpg')
  await vi.waitFor(() => expect(finish).toBeTypeOf('function'))
  button('[data-batch-action=preview]').click()
  loadCandidate()
  const outdated = button('[data-media-preview-action=pick]')
  finish({ ...poster, url: '/new.jpg' })
  await vi.waitFor(() => expect(outdated.isConnected).toBe(false))
  outdated.click()
  expect(onPick).not.toHaveBeenCalled()
  expect(document.activeElement).toBe(
    button('[data-upload-state=done] [data-batch-action=preview]'),
  )
  expect(dialog.querySelector('.sigil-media-status')?.textContent).toContain('素材已更新')
})

it('檢視已完成的上傳，稍後到達的清單和新增素材不改變正在預覽的照片', async () => {
  let listed!: (items: AssetItem[]) => void
  let finish!: (item: AssetItem) => void
  const { dialog, button, choose, onPick } = mount({
    list: () =>
      new Promise((resolve) => {
        listed = resolve
      }),
    upload: (file) =>
      file.name === 'first.jpg'
        ? imported(file.name)
        : new Promise((resolve) => {
            finish = resolve
          }),
  })
  choose('first.jpg', 'second.jpg')
  await vi.waitFor(() => expect(button('[data-batch-action=preview]')).toBeTruthy())
  const action = button('[data-batch-action=preview]')
  action.click()
  const photo = dialog.querySelector('[data-media-preview-photo=candidate] img')!
  listed([cover, imported('first.jpg')])
  finish(imported('second.jpg'))
  await Promise.resolve()
  expect(dialog.querySelector('[data-media-preview-photo=candidate] img')).toBe(photo)
  expect(button('[data-media-preview-action=next]').disabled).toBe(true)
  button('[data-media-preview-action=back]').click()
  expect(document.activeElement).toBe(action)
  expect(dialog.querySelectorAll('.sigil-media-card')).toHaveLength(3)
  expect(onPick).not.toHaveBeenCalled()
})
