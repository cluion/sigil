import { createEngine, type AssetItem, type AssetStore } from '@cluion/sigil-core'
import { afterEach, expect, it, vi } from 'vitest'
import { createImageReplacement } from '../src/image-fields.js'
import { openMediaPicker } from '../src/media-picker.js'

const cleanup: Array<() => void> = []
afterEach(() => {
  for (const done of cleanup.splice(0).reverse()) done()
})

const archive = [
  { id: 'east', name: 'Harbour', url: '/east.jpg', thumbUrl: '/small-east.jpg' },
  { id: 'west', name: 'Harbour', url: '/west.jpg', thumbUrl: '/small-west.jpg' },
]
const activeDialog = () => document.querySelector<HTMLElement>('.sigil-media-backdrop')!
const control = (action: string) =>
  activeDialog().querySelector<HTMLButtonElement>('[data-media-preview-action="' + action + '"]')!
const inspect = (index: number) =>
  activeDialog().querySelector<HTMLButtonElement>('[data-media-preview-index="' + index + '"]')!

function loaded() {
  const img = activeDialog().querySelector<HTMLImageElement>(
    '[data-media-preview-photo=candidate] img',
  )!
  Object.defineProperties(img, { naturalWidth: { value: 640 }, naturalHeight: { value: 360 } })
  img.dispatchEvent(new Event('load'))
}

it('關閉後同一素材庫仍可篩選釘選圖片，同名的另一個素材庫維持自己的清單', async () => {
  const assets: AssetStore = { list: () => archive }
  const onPick = vi.fn()
  function open(store: AssetStore) {
    const close = openMediaPicker({ assets: store, onPick, onClose: vi.fn() })
    cleanup.push(close)
    return close
  }
  const pinFilter = () =>
    activeDialog().querySelector<HTMLButtonElement>('.sigil-media-pinned-filter')!
  const close = open(assets)
  await vi.waitFor(() => expect(inspect(1)).toBeTruthy())
  inspect(1).click()
  control('pin').click()
  expect(control('pin').getAttribute('aria-pressed')).toBe('true')
  close()

  const closeAgain = open(assets)
  await vi.waitFor(() => expect(pinFilter().hidden).toBe(false))
  pinFilter().click()
  expect(activeDialog().querySelector('.sigil-media-grid img')?.getAttribute('src')).toBe(
    archive[1]!.thumbUrl,
  )
  expect(activeDialog().querySelectorAll('.sigil-media-card')).toHaveLength(1)
  closeAgain()

  open({ list: () => archive })
  await vi.waitFor(() => expect(inspect(1)).toBeTruthy())
  expect(pinFilter().hidden).toBe(true)
  expect(onPick).not.toHaveBeenCalled()
})

it('只記錄已選用的素材，換圖同步關閉後仍依順序保留在原素材庫', async () => {
  const third = { id: 'north', name: 'Harbour', url: '/north.jpg' }
  const photos = [...archive, third]
  const assets: AssetStore = { list: () => photos }
  let dismiss: (() => void) | undefined
  const onPick = vi.fn(() => {
    if (!dismiss) throw new Error('Expected an open media picker')
    dismiss()
  })
  async function open(store: AssetStore) {
    const close = openMediaPicker({ assets: store, onPick, onClose: vi.fn() })
    dismiss = close
    cleanup.push(close)
    await vi.waitFor(() => expect(inspect(2)).toBeTruthy())
    return close
  }
  const recent = () =>
    activeDialog().querySelector<HTMLButtonElement>('.sigil-media-recent-filter')!
  const choose = (index: number) =>
    activeDialog().querySelector<HTMLButtonElement>(`[data-media-index="${index}"]`)!.click()
  await open(assets)
  inspect(2).click()
  loaded()
  control('back').click()
  expect(recent().hidden).toBe(true)
  choose(0)
  await open(assets)
  choose(1)
  const close = await open(assets)
  expect(recent().textContent).toBe('最近選用 (2)')
  recent().click()
  expect(
    [...activeDialog().querySelectorAll('.sigil-media-grid img')].map((item) =>
      item.getAttribute('src'),
    ),
  ).toEqual([archive[1]!.thumbUrl, archive[0]!.thumbUrl])
  expect(onPick.mock.calls).toHaveLength(2)
  close()

  await open({ list: () => photos })
  expect(recent().hidden).toBe(true)
})

it('瀏覽原圖時上傳完成會保留正在看的照片，返回後焦點跟著檔案的新位置', async () => {
  let upload!: (item: AssetItem) => void
  const assets: AssetStore = {
    list: () => archive,
    upload: () =>
      new Promise((resolve) => {
        upload = resolve
      }),
  }
  const onPick = vi.fn()
  cleanup.push(openMediaPicker({ assets, onPick, onClose: vi.fn() }))
  await vi.waitFor(() => expect(inspect(1)).toBeTruthy())
  const file = activeDialog().querySelector<HTMLInputElement>('input[type=file]')!
  Object.defineProperty(file, 'files', { value: [new File(['x'], 'new.jpg')] })
  file.dispatchEvent(new Event('change'))
  inspect(1).click()
  const candidate = activeDialog().querySelector('[data-media-preview-photo=candidate] img')
  upload({ id: 'new', name: 'Harbour', url: '/new.jpg' })
  await Promise.resolve()
  expect(onPick).not.toHaveBeenCalled()
  expect(activeDialog().querySelector('[data-media-preview-photo=candidate] img')).toBe(candidate)
  control('back').click()
  expect(document.activeElement).toBe(inspect(2))
  expect(activeDialog().querySelectorAll('.sigil-media-card')).toHaveLength(3)
  inspect(2).click()
  loaded()
  control('pick').click()
  expect(onPick).toHaveBeenCalledExactlyOnceWith(archive[1])
})

it('上傳結果若更換同一素材的原圖，會要求重新選擇並使舊確認失效', async () => {
  let complete!: (item: AssetItem) => void
  const onPick = vi.fn()
  cleanup.push(
    openMediaPicker({
      assets: {
        list: () => archive,
        upload: () =>
          new Promise((resolve) => {
            complete = resolve
          }),
      },
      onPick,
      onClose: vi.fn(),
    }),
  )
  await vi.waitFor(() => expect(inspect(0)).toBeTruthy())
  const file = activeDialog().querySelector<HTMLInputElement>('input[type=file]')!
  Object.defineProperty(file, 'files', { value: [new File(['x'], 'east.jpg')] })
  file.dispatchEvent(new Event('change'))
  inspect(0).click()
  loaded()
  const old = control('pick')
  const updated = { ...archive[0]!, url: '/revised.jpg' }
  complete(updated)
  await Promise.resolve()
  expect(old.isConnected).toBe(false)
  old.click()
  expect(onPick).not.toHaveBeenCalled()
  expect(activeDialog().querySelector('.sigil-media-status')?.textContent).toContain('素材已更新')
  expect(document.activeElement).toBe(inspect(0))
  inspect(0).click()
  expect(
    activeDialog().querySelector('[data-media-preview-photo=candidate] img')?.getAttribute('src'),
  ).toBe(updated.url)
  loaded()
  control('pick').click()
  expect(onPick).toHaveBeenCalledExactlyOnceWith(updated)
})

it('宿主拒絕選中的完整圖時保留預覽，可繼續檢視其他相符圖片', async () => {
  const onPick = vi.fn()
  cleanup.push(
    openMediaPicker({
      assets: { list: () => archive },
      onSelectUrl: vi.fn(),
      onPick,
      onClose: vi.fn(),
      acceptsImageAttribute: (_name, url) => url === archive[1]!.url,
    }),
  )
  await vi.waitFor(() => expect(inspect(0)).toBeTruthy())
  inspect(0).click()
  loaded()
  control('pick').click()
  expect(control('pick').disabled).toBe(true)
  expect(activeDialog().querySelector('[data-media-preview] [role=alert]')?.textContent).toContain(
    '無法儲存',
  )
  expect(onPick).not.toHaveBeenCalled()
  control('next').click()
  loaded()
  control('pick').click()
  expect(onPick).toHaveBeenCalledExactlyOnceWith(archive[1])
})

it('宿主在載入素材清單時同步更換圖源，會立即關閉過期的選圖視窗', () => {
  const engine = createEngine({
    doc: { version: 1, root: { type: 'image', id: 'cover', attributes: { src: '/before.jpg' } } },
  })
  const trigger = document.createElement('button')
  document.body.append(trigger)
  const replace = createImageReplacement(engine, {
    assets: {
      list() {
        engine.update('cover', { attributes: { src: '/from-host.jpg' } })
        return archive
      },
    },
  })
  cleanup.push(() => {
    replace.destroy()
    engine.destroy()
    trigger.remove()
  })
  engine.select('cover')
  expect(replace.replaceImage('cover', trigger)).toBeUndefined()
  expect(activeDialog()).toBeNull()
  expect(document.activeElement).toBe(trigger)
  expect(engine.getTree().attributes?.src).toBe('/from-host.jpg')
})

it.each(['source', 'lock'] as const)(
  '宿主變更 %s 會結束比較，舊確認不能覆寫新照片',
  async (change) => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          type: 'section',
          id: 'page',
          children: [
            { type: 'image', id: 'cover', attributes: { src: '/current.jpg', alt: 'Arrival' } },
          ],
        },
      },
    })
    const trigger = document.createElement('button')
    document.body.append(trigger)
    const replace = createImageReplacement(engine, { assets: { list: () => archive } })
    cleanup.push(() => {
      replace.destroy()
      engine.destroy()
      trigger.remove()
    })
    engine.select('cover')
    replace.replaceImage('cover', trigger)
    await vi.waitFor(() => expect(inspect(0)).toBeTruthy())
    inspect(0).click()
    loaded()
    control('compare').click()
    const old = control('pick')
    engine.update('cover', { attributes: { alt: 'Updated description' } })
    expect(old.isConnected).toBe(true)
    if (change === 'source') engine.update('cover', { attributes: { src: '/host.jpg' } })
    else engine.update('page', { locked: true })
    expect(old.isConnected).toBe(false)
    const doc = engine.getTree()
    old.click()
    expect(engine.getTree()).toBe(doc)
    expect(doc.children?.[0]?.attributes).toEqual({
      src: change === 'source' ? '/host.jpg' : '/current.jpg',
      alt: 'Updated description',
    })
  },
)

it('可從網址更換預設圖，並保留已設定的替代文字', () => {
  const engine = createEngine({
    doc: {
      version: 1,
      root: { id: 'cover', type: 'image', attributes: { src: '/before.jpg', alt: 'Arrival' } },
    },
  })
  const trigger = document.createElement('button')
  document.body.append(trigger)
  const replace = createImageReplacement(engine, {
    acceptsImageAttribute: (_, url) => url !== '/rejected.jpg',
  })
  cleanup.push(() => {
    replace.destroy()
    engine.destroy()
    trigger.remove()
  })
  engine.select('cover')
  replace.replaceImage('cover', trigger)
  const picker = activeDialog()
  picker.querySelector<HTMLButtonElement>('[data-media-source=url]')!.click()
  const form = picker.querySelector<HTMLFormElement>('.sigil-image-url-form')!
  const input = form.querySelector<HTMLInputElement>('[data-image-url]')!
  const preview = form.querySelector<HTMLButtonElement>('.sigil-image-url-preview')!
  expect(form.querySelector('[data-image-alt]')).toBeNull()
  input.value = '/rejected.jpg'
  preview.click()
  expect(form.querySelector('img')).toBeNull()
  input.value = '/after.jpg'
  preview.click()
  const image = form.querySelector('img')!
  Object.defineProperty(image, 'naturalWidth', { value: 200 })
  image.dispatchEvent(new Event('load'))
  expect(engine.getTree().attributes?.src).toBe('/before.jpg')
  form.requestSubmit()
  expect(activeDialog()).toBeNull()
  expect(engine.getTree().attributes).toEqual({ src: '/after.jpg', alt: 'Arrival' })
})
