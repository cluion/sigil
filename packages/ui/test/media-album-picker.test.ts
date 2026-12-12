import { afterEach, expect, it, vi } from 'vitest'
import { createI18n } from '@cluion/sigil-core'
import { openMediaPicker, type MediaPickerOptions } from '../src/media-picker.js'

const cleanups: Array<() => void> = []
afterEach(() => cleanups.splice(0).forEach((close) => close()))
const old = { id: 'cover', name: 'Cover', url: '/cover.jpg' }

function open(options: Partial<MediaPickerOptions> = {}) {
  const onInsertGallery = vi.fn<NonNullable<MediaPickerOptions['onInsertGallery']>>()
  const onPick = vi.fn()
  const onInsertUrl = vi.fn()
  cleanups.push(
    openMediaPicker({
      assets: { list: () => [old] },
      onInsertGallery,
      onPick,
      onInsertUrl,
      onClose() {},
      ...options,
    }),
  )
  const dialog = document.querySelector<HTMLElement>('.sigil-media-backdrop')!
  const button = (selector: string) => dialog.querySelector<HTMLButtonElement>(selector)!
  const field = (selector: string) => dialog.querySelector<HTMLInputElement>(selector)!
  const rows = () => [...dialog.querySelectorAll('[data-album-row]')]
  function choose(...files: string[]) {
    const input = field('input[type=file]')
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: files.map((name) => new File(['art'], name)),
    })
    input.dispatchEvent(new Event('change'))
  }
  return { dialog, button, field, choose, onPick, onInsertUrl, onInsertGallery, rows }
}

it('直接選圖補入既有相簿，審閱、預覽與切換語言時保留相對位置及草稿', async () => {
  const i18n = createI18n({ zh: {}, en: {} })
  const assets = { list: () => [old] }
  const { button, dialog, field, onPick, onInsertGallery } = open({
    assets,
    i18n,
    galleryDestination: { albumName: '春季 {photo} 展', photoLabel: '試印 $& <一>' },
  })
  const note = dialog.querySelector<HTMLElement>('[data-media-album-destination]')!
  expect(dialog.getAttribute('aria-describedby')).toBe(note.id)
  expect(note.textContent).toBe('在「春季 {photo} 展」的「試印 $& <一>」之後加入')
  expect(dialog.querySelector('[data-media-album-start]')).toBeNull()
  expect(button('[data-media-album-open]').disabled).toBe(true)
  await vi.waitFor(() => expect(button('[data-media-index="0"]')).toBeTruthy())
  const photo = button('[data-media-index="0"]')
  expect(photo.getAttribute('aria-pressed')).toBe('false')
  button('[data-media-preview-index="0"]').click()
  expect(note.closest('[hidden]')).toBeNull()
  const preview = dialog.querySelector('[data-media-preview-photo=candidate] img')!
  Object.defineProperties(preview, { naturalWidth: { value: 640 }, naturalHeight: { value: 360 } })
  preview.dispatchEvent(new Event('load'))
  expect(button('[data-media-preview-action=pick]').textContent).toBe('選取這張照片')
  button('[data-media-preview-action=pick]').click()
  expect(button('[data-media-preview-action=pick]').textContent).toBe('取消選取')
  button('[data-media-preview-action=back]').click()
  expect(photo.getAttribute('aria-pressed')).toBe('true')
  const review = button('[data-media-album-open]')
  expect(review.textContent).toBe('檢查照片（1）')
  review.click()
  expect(note.closest('[data-media-album-review]')).toBeTruthy()
  i18n.setLocale('en')
  expect(note.textContent).toBe('In 春季 {photo} 展, after “試印 $& <一>”')
  expect(dialog.querySelector('[data-media-album-review] h3')?.textContent).toBe(
    'Review new photos',
  )
  const caption = field('[data-album-field=caption]')
  caption.value = 'First proof'
  caption.dispatchEvent(new Event('input', { bubbles: true }))
  button('[data-album-action=back]').click()
  expect(document.activeElement).toBe(review)
  expect(note.closest('[hidden]')).toBeNull()
  review.click()
  const submit = button('[data-album-action=submit]')
  expect(submit.textContent).toBe('Add photos')
  onInsertGallery.mockReturnValueOnce(false)
  submit.click()
  expect(onInsertGallery).toHaveBeenCalledOnce()
  expect(dialog.querySelector('[data-media-album-review] [role=alert]')?.textContent).toContain(
    'Could not add the photos',
  )
  expect(caption.value).toBe('First proof')
  expect(onPick).not.toHaveBeenCalled()
  button('[data-album-action=back]').click()
  expect(button('.sigil-media-recent-filter').hidden).toBe(true)
  review.click()
  submit.click()
  expect(onInsertGallery.mock.lastCall?.[0]).toEqual([
    { item: old, alt: '', caption: 'First proof' },
  ])
  expect(dialog.isConnected).toBe(false)
  const reopened = open({ assets, i18n })
  await vi.waitFor(() => expect(reopened.button('.sigil-media-recent-filter').hidden).toBe(false))
  expect(reopened.button('.sigil-media-recent-filter').textContent).toBe('Recent picks (1)')
})

it('既有相簿僅有網址來源也可選照片，取消審閱及關閉會回到原入口', () => {
  const trigger = document.createElement('button')
  document.body.append(trigger)
  trigger.focus()
  const onInsertGallery = vi.fn()
  cleanups.push(
    openMediaPicker({
      galleryDestination: { albumName: 'Workshop', photoLabel: 'Title page' },
      onInsertGallery,
      onClose() {},
    }),
  )
  const dialog = document.querySelector<HTMLElement>('.sigil-media-backdrop')!
  const form = dialog.querySelector('form')!
  const url = form.querySelector<HTMLInputElement>('[data-image-url]')!
  const alt = form.querySelector<HTMLInputElement>('[data-image-alt]')!
  url.value = '/last.jpg'
  form.querySelector<HTMLButtonElement>('.sigil-image-url-preview')!.click()
  const img = form.querySelector('img')!
  Object.defineProperty(img, 'naturalWidth', { value: 400 })
  img.dispatchEvent(new Event('load'))
  alt.value = 'Last print'
  form.dispatchEvent(new Event('submit', { cancelable: true }))
  dialog.querySelector<HTMLButtonElement>('[data-media-album-open]')!.click()
  expect(dialog.querySelector<HTMLInputElement>('[data-album-field=alt]')?.value).toBe('Last print')
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  expect(dialog.isConnected).toBe(true)
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  expect(dialog.isConnected).toBe(false)
  expect(document.activeElement).toBe(trigger)
  expect(onInsertGallery).not.toHaveBeenCalled()
  trigger.remove()
})

it('位置改變可明確核對再送出；會保留草稿和選取、不接受已脫離原相簿的目標', async () => {
  let changed = false
  const confirmChange = vi.fn(() => ({ albumName: '版畫課', photoLabel: '新的試印' }))
  const { dialog, button, field, onInsertGallery } = open({
    galleryDestination: {
      albumName: '版畫課',
      photoLabel: '舊的試印',
      hasChanged: () => changed,
      confirmChange,
    },
  })
  await vi.waitFor(() => expect(button('[data-media-index="0"]')).toBeTruthy())
  button('[data-media-index="0"]').click()
  button('[data-media-album-open]').click()
  const caption = field('[data-album-field=caption]')
  caption.value = '保留校稿文字'
  caption.dispatchEvent(new Event('input', { bubbles: true }))
  const review = button('[data-album-action=review-position]')
  const submit = button('[data-album-action=submit]')
  onInsertGallery.mockReturnValue(false)
  submit.click()
  expect(review.hidden).toBe(true)
  changed = true
  submit.click()
  expect(review.hidden).toBe(false)
  changed = false
  review.click()
  expect(confirmChange).not.toHaveBeenCalled()
  expect(review.hidden).toBe(true)
  changed = true
  submit.click()
  review.click()
  expect(confirmChange).toHaveBeenCalledTimes(1)
  expect(onInsertGallery).toHaveBeenCalledTimes(3)
  expect(review.hidden).toBe(true)
  expect(document.activeElement).toBe(submit)
  expect(dialog.querySelector('[data-media-album-destination]')?.textContent).toBe(
    '在「版畫課」的「新的試印」之後加入',
  )
  expect(dialog.querySelector('[data-media-album-review] [role=status]')?.textContent).toContain(
    '已更新插入位置',
  )
  button('[data-album-action=back]').click()
  expect(button('[data-media-index="0"]').getAttribute('aria-pressed')).toBe('true')
  expect(dialog.querySelector('[data-media-album-destination]')?.textContent).toContain('新的試印')
  button('[data-media-album-open]').click()
  expect(caption.value).toBe('保留校稿文字')
  onInsertGallery.mockReturnValue(true)
  submit.click()
  expect(onInsertGallery).toHaveBeenCalledTimes(4)
  expect(dialog.isConnected).toBe(false)
})

it('一般換圖視窗與單張插入保留原操作；相簿僅在宿主提供回呼時顯示', async () => {
  const { button, onPick, dialog } = open({ onInsertGallery: undefined })
  expect(dialog.querySelector('[data-media-album-start]')).toBeNull()
  await vi.waitFor(() => expect(button('[data-media-index="0"]')).toBeTruthy())
  const first = button('[data-media-index="0"]')
  expect(first.hasAttribute('aria-pressed')).toBe(false)
  first.click()
  expect(onPick).toHaveBeenCalledExactlyOnceWith(old)
})

it('依排序全選跨批次的相符照片，取消此範圍後可取回圖說草稿', async () => {
  const photos = Array.from({ length: 42 }, (_, index) => ({
    id: 'catalog-' + (42 - index),
    name: 'Catalog ' + (42 - index),
    url: '/catalog-' + (42 - index) + '.jpg',
  }))
  const duplicate = { ...photos[0]!, id: 'duplicate', name: 'Catalog duplicate' }
  const { dialog, button, field, rows, onPick, onInsertGallery } = open({
    assets: { list: () => [old, ...photos, duplicate] },
  })
  await vi.waitFor(() => expect(button('[data-media-index="0"]')).toBeTruthy())
  const select = button('[data-media-album-select-results]')
  const clear = button('[data-media-album-clear-results]')
  const review = button('[data-media-album-open]')
  const search = field('input[type=search]')
  const order = dialog.querySelector<HTMLSelectElement>('.sigil-media-order select')!
  const input = (control: HTMLInputElement, value: string) => {
    control.value = value
    control.dispatchEvent(new Event('input', { bubbles: true }))
  }
  expect(select.parentElement?.hidden).toBe(true)
  button('[data-media-album-start]').click()
  button('[data-media-index="0"]').click()
  order.value = 'name'
  order.dispatchEvent(new Event('change'))
  input(search, 'Catalog')
  expect(dialog.querySelectorAll('[data-media-index]')).toHaveLength(36)
  expect(select.textContent).toBe('全選目前結果（42）')
  select.click()
  expect(review.textContent).toBe('編排相簿（43）')
  review.click()
  expect(rows().map((row) => row.querySelector('strong')!.textContent)).toEqual([
    '1. Cover',
    ...Array.from({ length: 42 }, (_, index) => `${index + 2}. Catalog ${index + 1}`),
  ])
  const last = () => rows().at(-1)!
  input(last().querySelector('[data-album-field=alt]')!, 'Blue print')
  input(last().querySelector('[data-album-field=caption]')!, 'Ink study')
  button('[data-album-action=back]').click()
  input(search, 'Catalog 42')
  expect(clear.textContent).toBe('取消選取目前結果（1）')
  clear.click()
  expect(review.textContent).toBe('編排相簿（42）')
  expect(button('[data-media-index="0"]').getAttribute('aria-pressed')).toBe('false')
  select.click()
  review.click()
  expect(rows()).toHaveLength(43)
  expect(last().querySelector<HTMLInputElement>('[data-album-field=alt]')?.value).toBe('Blue print')
  expect(last().querySelector<HTMLInputElement>('[data-album-field=caption]')?.value).toBe(
    'Ink study',
  )
  expect(onPick).not.toHaveBeenCalled()
  expect(onInsertGallery).not.toHaveBeenCalled()
})

it('從網址加入相簿會保留替代文字，同樣圖源只加入一次，送出文字錯誤後仍可修稿', async () => {
  const { button, field, onInsertUrl, onInsertGallery, rows, dialog } = open()
  await vi.waitFor(() => expect(button('[data-media-index="0"]')).toBeTruthy())
  button('[data-media-album-start]').click()
  button('[data-media-source=url]').click()
  const url = field('[data-image-url]')
  url.value = old.url
  button('.sigil-image-url-preview').click()
  const img = dialog.querySelector('.sigil-image-url-photo img')!
  Object.defineProperty(img, 'naturalWidth', { value: 400 })
  img.dispatchEvent(new Event('load'))
  field('[data-image-alt]').value = '木刻工作台'
  dialog.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
  expect(document.activeElement).toBe(url)
  expect(url.value).toBe('')
  expect(onInsertUrl).not.toHaveBeenCalled()
  button('[data-media-source=library]').click()
  expect(button('[data-media-index="0"]').getAttribute('aria-pressed')).toBe('true')
  button('[data-media-album-open]').click()
  expect(rows()).toHaveLength(1)
  expect(field('[data-album-field=alt]').value).toBe('木刻工作台')
  onInsertGallery.mockReturnValueOnce('請再縮短圖說')
  button('[data-album-action=submit]').click()
  expect(dialog.querySelector('[data-media-album-review] [role=alert]')?.textContent).toBe(
    '請再縮短圖說',
  )
  const caption = field('[data-album-field=caption]')
  caption.value = '第一張試印'
  caption.dispatchEvent(new Event('input', { bubbles: true }))
  button('[data-album-action=submit]').click()
  expect(onInsertGallery.mock.lastCall?.[0]).toMatchObject([
    { item: { url: old.url }, alt: '木刻工作台', caption: '第一張試印' },
  ])
  expect(dialog.isConnected).toBe(false)
})

it('切回單張模式再繼續相簿，原來的選取與圖說仍在', async () => {
  const { dialog, button, field, onPick, onInsertGallery } = open()
  await vi.waitFor(() => expect(button('[data-media-index="0"]')).toBeTruthy())
  const mode = button('[data-media-album-start]')
  mode.click()
  button('[data-media-index="0"]').click()
  button('[data-media-album-open]').click()
  const caption = field('[data-album-field=caption]')
  caption.value = '保留的校稿文字'
  caption.dispatchEvent(new Event('input', { bubbles: true }))
  button('[data-album-action=back]').click()
  mode.click()
  expect(button('[data-media-index="0"]').hasAttribute('aria-pressed')).toBe(false)
  expect(mode.textContent).toBe('繼續編輯相簿')
  mode.click()
  expect(button('[data-media-index="0"]').getAttribute('aria-pressed')).toBe('true')
  button('[data-media-album-open]').click()
  expect(field('[data-album-field=caption]').value).toBe('保留的校稿文字')
  expect(onPick).not.toHaveBeenCalled()
  expect(onInsertGallery).not.toHaveBeenCalled()
  expect(dialog.isConnected).toBe(true)
})

it('本次上傳一次加入已成功的不同照片，之後的完成項目可另行追加，維持既有圖說和順序', async () => {
  let finish!: (item: typeof old) => void
  const { dialog, button, choose, field, onPick, onInsertGallery, rows } = open({
    assets: {
      list: () => [],
      upload: (file) =>
        file.name === 'last.jpg'
          ? new Promise((resolve) => {
              finish = resolve
            })
          : { ...old, id: file.name },
    },
  })
  choose('first.jpg', 'copy.jpg', 'last.jpg')
  await vi.waitFor(() => expect(finish).toBeTypeOf('function'))
  button('[data-media-album-add-uploads]').click()
  expect(rows()).toHaveLength(1)
  const caption = field('[data-album-field=caption]')
  caption.value = '試印'
  caption.dispatchEvent(new Event('input', { bubbles: true }))
  finish({ id: 'last', name: 'Press', url: '/press.jpg' })
  await vi.waitFor(() =>
    expect(dialog.querySelectorAll('[data-upload-state=done]')).toHaveLength(3),
  )
  button('[data-album-action=back]').click()
  button('[data-media-album-add-uploads]').click()
  expect(rows()).toHaveLength(2)
  button('[data-album-action=submit]').click()
  expect(onInsertGallery.mock.lastCall?.[0]).toMatchObject([
    { item: { url: old.url }, caption: '試印' },
    { item: { url: '/press.jpg' }, caption: '' },
  ])
  expect(onPick).not.toHaveBeenCalled()
})

it('單檔上傳在選相簿照片時不會換圖，同 ID 換網址時保留舊稿讓作者選新版', async () => {
  const updated = { ...old, url: '/new-cover.jpg' }
  const { button, choose, dialog, onPick, onInsertGallery } = open({
    assets: { list: () => [old], upload: () => updated },
  })
  await vi.waitFor(() => expect(button('[data-media-index="0"]')).toBeTruthy())
  button('[data-media-album-start]').click()
  button('[data-media-album-select-results]').click()
  choose('replacement.jpg')
  await vi.waitFor(() => expect(button('[data-batch-action=preview]')).toBeTruthy())
  expect(onPick).not.toHaveBeenCalled()
  button('[data-media-album-open]').click()
  button('[data-album-action=submit]').click()
  expect(dialog.querySelector('[data-media-album-review] [role=alert]')?.textContent).toContain(
    '素材已更新',
  )
  expect(document.activeElement).toBe(button('[data-album-action=remove]'))
  expect(onInsertGallery).not.toHaveBeenCalled()
  button('[data-album-action=remove]').click()
  button('[data-album-action=back]').click()
  button('[data-media-album-add-uploads]').click()
  button('[data-album-action=submit]').click()
  expect(onInsertGallery.mock.lastCall?.[0]).toMatchObject([{ item: updated }])
})
