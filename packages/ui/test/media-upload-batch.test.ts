import { createI18n, type AssetItem, type AssetStore } from '@cluion/sigil-core'
import { afterEach, expect, it, vi } from 'vitest'
import { createMediaUploadBatch } from '../src/media-upload-batch.js'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}
const cleanups: (() => void)[] = []
afterEach(() => cleanups.splice(0).forEach((dispose) => dispose()))
function setup(
  upload: NonNullable<AssetStore['upload']>,
  describeUploadError?: AssetStore['describeUploadError'],
) {
  const onPreview = vi.fn(),
    onUploaded = vi.fn(),
    onWaitingChange = vi.fn(),
    onBusyChange = vi.fn()
  const i18n = createI18n({ zh: {}, en: {} })
  const batch = createMediaUploadBatch({
    doc: document,
    assets: { list: () => [], upload, describeUploadError },
    i18n,
    onPreview,
    onUploaded,
    onWaitingChange,
    onBusyChange,
  })
  document.body.append(batch.el)
  cleanups.push(batch.destroy)
  const row = (index: number) => batch.el.querySelectorAll<HTMLLIElement>('li')[index]!
  const state = () => Array.from(batch.el.querySelectorAll('li'), (li) => li.dataset.uploadState)
  const done = () => vi.waitFor(() => expect(batch.busy()).toBe(false))
  return { batch, row, state, done, onPreview, onUploaded, onBusyChange, onWaitingChange, i18n }
}
const file = (name: string) => new File(['photo'], name, { type: 'image/jpeg' })
const item = (id: string, url = `/${id}.jpg`): AssetItem => ({ id, url })

it('同名檔案依選取順序各上傳一次，可追加檔案及查看成功列', async () => {
  const jobs = [deferred<AssetItem>(), deferred<AssetItem>(), deferred<AssetItem>()]
  let calls = 0
  const upload = vi.fn(() => jobs[calls++]!.promise)
  const { batch, row, state, done, onPreview, onUploaded, onBusyChange, i18n } = setup(upload)
  const files = [file('print.jpg'), file('print.jpg'), file('another.jpg')]
  batch.add(files.slice(0, 2))
  batch.add(files.slice(2))
  expect(state()).toEqual(['uploading', 'queued', 'queued'])
  expect(upload.mock.calls.flat()).toEqual(files.slice(0, 1))
  const photos = [item('1'), item('2'), item('3')]
  jobs[0]!.resolve(photos[0]!)
  await Promise.resolve()
  expect(state()).toEqual(['done', 'uploading', 'queued'])
  expect(onPreview).not.toHaveBeenCalled()
  expect(onUploaded).toHaveBeenCalledExactlyOnceWith(photos[0])
  const inspect = row(0).querySelector('button')!
  inspect.focus()
  i18n.setLocale('en')
  batch.refreshLocale()
  expect(document.activeElement).toBe(inspect)
  expect(inspect.getAttribute('aria-label')).toBe('View full image print.jpg')
  inspect.click()
  expect(onPreview).toHaveBeenCalledExactlyOnceWith(photos[0], inspect)
  jobs[1]!.resolve(photos[1]!)
  await Promise.resolve()
  jobs[2]!.resolve(photos[2]!)
  await done()
  expect(batch.previewEntries()).toEqual(
    photos.map((item, i) => ({ item, trigger: row(i).querySelector('button') })),
  )
  expect(batch.focusPreview({ ...photos[1]! })).toBe(true)
  expect(document.activeElement).toBe(row(1).querySelector('button'))
  expect(upload.mock.calls.flat()).toEqual(files)
  expect(onBusyChange.mock.calls.flat()).toEqual([true, false])
  expect(batch.el.querySelector('img')).toBeNull()
})

it('保留各檔錯誤並只重送可重試的檔案，成功清單仍依最初選取順序', async () => {
  const transient = new Error('internal secret detail')
  const permanent = new Error('server detail')
  const requests = vi
    .fn<NonNullable<AssetStore['upload']>>()
    .mockRejectedValueOnce(transient)
    .mockRejectedValueOnce(permanent)
    .mockResolvedValueOnce(item('three'))
    .mockResolvedValueOnce(item('one'))
  const { batch, row, state, done, onPreview } = setup(requests, (reason) =>
    reason === permanent ? { message: '圖片太大', retryable: false } : undefined,
  )
  const files = ['a.jpg', 'b.jpg', 'c.jpg'].map(file)
  batch.add(files)
  await done()
  expect(state()).toEqual(['failed', 'failed', 'done'])
  expect(row(0).textContent).toContain('上傳失敗')
  expect(row(1).textContent).toContain('圖片太大')
  expect(batch.el.textContent).not.toContain('detail')
  expect(row(1).querySelector('[data-batch-action=retry]')).toBeNull()
  const retry = row(0).querySelector<HTMLButtonElement>('[data-batch-action=retry]')!
  retry.focus()
  retry.click()
  retry.click()
  expect(document.activeElement).toBe(row(0))
  await done()
  expect(state()).toEqual(['done', 'failed', 'done'])
  expect(requests.mock.calls.flat()).toEqual([...files, files[0]])
  expect(batch.previewEntries().map((entry) => entry.item)).toEqual([item('one'), item('three')])
  expect(onPreview).not.toHaveBeenCalled()
})

it('宿主錯誤說明本身失敗時仍可重試該張，且繼續上傳下一張', async () => {
  const upload = vi
    .fn<NonNullable<AssetStore['upload']>>()
    .mockRejectedValueOnce(new Error('host failed'))
    .mockResolvedValueOnce(item('second'))
    .mockResolvedValueOnce(item('first'))
  const { batch, state, done, row } = setup(upload, () => {
    throw new Error('internal formatter failure')
  })
  const files = [file('first.jpg'), file('second.jpg')]
  batch.add(files)
  await done()
  expect(state()).toEqual(['failed', 'done'])
  expect(row(0).textContent).toContain('上傳失敗')
  expect(row(0).textContent).not.toContain('formatter')
  row(0).querySelector<HTMLButtonElement>('[data-batch-action=retry]')!.click()
  await done()
  expect(upload.mock.calls.flat()).toEqual([...files, files[0]])
  expect(state()).toEqual(['done', 'done'])
})

it('僅停止還在等待的項目，之後追加的照片會在進行中的請求完成後上傳', async () => {
  const first = deferred<AssetItem>()
  const upload = vi
    .fn<NonNullable<AssetStore['upload']>>()
    .mockReturnValueOnce(first.promise)
    .mockResolvedValueOnce(item('late'))
  const { batch, state, done, onUploaded, onWaitingChange } = setup(upload)
  const files = ['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg'].map(file)
  batch.add(files.slice(0, 3))
  const notice = batch.el.querySelector<HTMLElement>('.sigil-media-batch-notice')!
  expect(batch.hasWaiting()).toBe(true)
  expect(notice.hidden).toBe(false)
  const stop = batch.el.querySelector<HTMLButtonElement>('[data-batch-action=stop]')!
  stop.focus()
  stop.click()
  expect(state()).toEqual(['uploading', 'stopped', 'stopped'])
  expect(batch.hasWaiting()).toBe(false)
  expect(notice.hidden).toBe(true)
  expect(document.activeElement).toBe(batch.el.querySelector('[role=status]'))
  batch.add(files.slice(3))
  first.resolve(item('first'))
  await done()
  expect(upload.mock.calls.flat()).toEqual([files[0], files[3]])
  expect(state()).toEqual(['done', 'stopped', 'stopped', 'done'])
  expect(onUploaded.mock.calls.flat()).toEqual([item('first'), item('late')])
  expect(onWaitingChange.mock.calls.flat()).toEqual([true, false, true, false])
})

it.each(['resolve', 'reject'] as const)('關閉會釋出選取結果且忽略稍後的 %s', async (outcome) => {
  const pending = deferred<AssetItem>()
  const upload = vi
    .fn<NonNullable<AssetStore['upload']>>()
    .mockResolvedValueOnce(item('a'))
    .mockReturnValueOnce(pending.promise)
  const { batch, row, onUploaded, onPreview, onBusyChange } = setup(upload)
  batch.add(['a', 'b', 'c'].map(file))
  await Promise.resolve()
  const old = row(0).querySelector('button')!
  batch.destroy()
  pending[outcome](item('b'))
  await Promise.resolve()
  old.click()
  expect(batch.previewEntries()).toEqual([])
  expect(batch.busy()).toBe(false)
  expect(upload).toHaveBeenCalledTimes(2)
  expect(onUploaded).toHaveBeenCalledOnce()
  expect(onPreview).not.toHaveBeenCalled()
  expect(onBusyChange.mock.calls.flat()).toEqual([true])
})

it('待送狀態通知期間宿主同步關閉，會在送出最後一檔之前停止', async () => {
  const first = deferred<AssetItem>()
  const upload = vi.fn<NonNullable<AssetStore['upload']>>().mockReturnValue(first.promise)
  const { batch, onWaitingChange, onUploaded } = setup(upload)
  onWaitingChange.mockImplementation((waiting: boolean) => {
    if (!waiting) batch.destroy()
  })
  batch.add([file('first.jpg'), file('last.jpg')])
  first.resolve(item('first'))
  await Promise.resolve()
  expect(upload).toHaveBeenCalledTimes(1)
  expect(onUploaded).toHaveBeenCalledExactlyOnceWith(item('first'))
  expect(batch.busy()).toBe(false)
})

it('宿主以相同素材 ID 更新網址時舊列不能再查看，保留相同網址的重複檔案', async () => {
  const oldItem = item('host', '/first.jpg'),
    newItem = item('host', '/revised.jpg')
  const upload = vi
    .fn<NonNullable<AssetStore['upload']>>()
    .mockResolvedValueOnce(oldItem)
    .mockResolvedValueOnce(oldItem)
    .mockResolvedValueOnce(newItem)
  const { batch, row, state, done, onPreview } = setup(upload)
  batch.add([file('front.jpg'), file('easel.jpg')])
  await done()
  const first = row(0).querySelector('button')!,
    second = row(1).querySelector('button')!
  second.click()
  expect(batch.focusPreview(oldItem)).toBe(true)
  expect(document.activeElement).toBe(second)
  expect(batch.previewEntries()).toEqual([
    { item: oldItem, trigger: first },
    { item: oldItem, trigger: second },
  ])
  batch.add([file('new.jpg')])
  await done()
  expect(state()).toEqual(['replaced', 'replaced', 'done'])
  expect(document.activeElement).toBe(row(1))
  first.click()
  second.click()
  expect(onPreview).toHaveBeenCalledTimes(1)
  expect(batch.focusPreview(oldItem)).toBe(false)
  expect(batch.focusPreview(newItem)).toBe(true)
  expect(batch.previewEntries()).toEqual([
    { item: newItem, trigger: row(2).querySelector('button') },
  ])
})
