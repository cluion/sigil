import { createI18n, type AssetItem } from '@cluion/sigil-core'
import { afterEach, expect, it, vi } from 'vitest'
import { createMediaAlbum, type MediaAlbumPhoto } from '../src/media-album.js'

const files = ['press', 'proof', 'stamp'].map((id): AssetItem => ({
  id,
  name: '木刻試印',
  url: '/' + id + '.webp',
  thumbUrl: '/small-' + id + '.webp',
}))
const cleanup: Array<() => void> = []
afterEach(() => cleanup.splice(0).forEach((fn) => fn()))

function setup(options: Partial<Parameters<typeof createMediaAlbum>[0]> = {}) {
  const onSubmit = vi.fn<(_: readonly MediaAlbumPhoto[]) => boolean | string | void>()
  const i18n = createI18n({ en: {}, zh: {} })
  const album = createMediaAlbum({
    doc: document,
    onBack: vi.fn(),
    onChange: vi.fn(),
    onSubmit,
    i18n,
    ...options,
  })
  document.body.append(album.el)
  cleanup.push(album.destroy)
  const rows = () => [...album.el.querySelectorAll<HTMLElement>('[data-album-row]')]
  const action = (key: string, parent: ParentNode = album.el) =>
    parent.querySelector<HTMLButtonElement>('[data-album-action="' + key + '"]')!
  const field = (index: number, key: string) =>
    rows()[index]!.querySelector<HTMLInputElement>('[data-album-field="' + key + '"]')!
  const type = (index: number, key: string, value: string) => {
    const input = field(index, key)
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  return { album, i18n, action, rows, field, type, onSubmit }
}

it('跨來源依網址去重，確定選取再保存編排、原圖與兩種文字', () => {
  const { album, rows, field, type, action, onSubmit, i18n } = setup()
  album.toggle(files[0]!, '原來的替代文字')
  const alias = { id: 'another-source', url: files[0]!.url }
  expect(album.has(alias)).toBe(true)
  album.toggle(alias)
  expect(album.size()).toBe(0)
  files.forEach((photo) => album.toggle(photo))
  expect(album.el.querySelector('img')).toBeNull()
  album.show()
  expect(document.activeElement).toBe(action('back'))
  expect(rows()[0]!.querySelector('img')?.getAttribute('src')).toBe(files[0]!.thumbUrl)
  type(1, 'alt', '參與者拿起試印')
  type(1, 'caption', '最後一次試印 <&>')
  const proof = rows()[1]!
  action('up', proof).click()
  expect(rows()[0]).toBe(proof)
  expect(document.activeElement).toBe(action('down', proof))
  field(0, 'caption').focus()
  i18n.setLocale('en')
  album.refreshLocale()
  expect(document.activeElement).toBe(field(0, 'caption'))
  expect(field(0, 'caption').value).toBe('最後一次試印 <&>')
  expect(field(0, 'caption').getAttribute('aria-label')).toContain('Caption')
  album.hide()
  action('submit').click()
  expect(onSubmit).not.toHaveBeenCalled()
  album.show()
  action('submit').click()
  expect(onSubmit).toHaveBeenCalledExactlyOnceWith([
    { item: files[1], alt: '參與者拿起試印', caption: '最後一次試印 <&>' },
    { item: files[0], alt: '', caption: '' },
    { item: files[2], alt: '', caption: '' },
  ])
})

it('宿主拒絕圖說、替代文字或已更新的圖片時保留草稿並定位；移除最後一張可繼續選圖', () => {
  let available = true
  const { album, type, field, action, rows, onSubmit } = setup({
    acceptsImageAttribute: (name, value) => name !== 'alt' || value !== 'invalid',
    acceptsCaption: (value) => value !== 'invalid',
    isAvailable: () => available,
  })
  album.toggle(files[0]!, 'invalid')
  album.show()
  type(0, 'caption', 'invalid')
  action('preview').click()
  expect(action('preview').getAttribute('aria-expanded')).toBe('true')
  action('submit').click()
  expect(action('preview').getAttribute('aria-expanded')).toBe('false')
  expect(document.activeElement).toBe(field(0, 'alt'))
  expect(field(0, 'alt').getAttribute('aria-invalid')).toBe('true')
  type(0, 'alt', 'correct')
  action('submit').click()
  expect(document.activeElement).toBe(field(0, 'caption'))
  type(0, 'caption', 'allowed <&>')
  onSubmit.mockReturnValueOnce(false)
  action('submit').click()
  expect(album.el.querySelector('[role=alert]')?.textContent).toContain('無法插入相簿')
  expect(field(0, 'caption').value).toBe('allowed <&>')
  available = false
  action('submit').click()
  expect(album.el.querySelector('[role=alert]')?.textContent).toContain('素材已更新')
  expect(document.activeElement).toBe(action('remove', rows()[0]))
  expect(onSubmit).toHaveBeenCalledTimes(1)
  action('remove', rows()[0]).click()
  expect(action('submit').disabled).toBe(true)
  expect(document.activeElement).toBe(action('back'))
})

it('預覽編輯的圖說會更新編排草稿，宿主拒絕時保留並定位', () => {
  const { album, action, field, onSubmit } = setup({ acceptsCaption: (text) => text !== 'invalid' })
  album.add(files)
  album.show()
  action('preview').click()
  action('edit-captions').click()
  const panel = album.el.querySelector(
    `[id="${action('edit-captions').getAttribute('aria-controls')}"]`,
  )!
  const select = panel.querySelector('select')!
  const caption = panel.querySelector<HTMLInputElement>('input[type=text]')!
  select.value = '1'
  select.dispatchEvent(new Event('change'))
  caption.value = 'invalid'
  caption.dispatchEvent(new Event('input'))
  expect(album.el.querySelectorAll('figure')[1]?.querySelector('figcaption')?.textContent).toBe(
    'invalid',
  )
  expect(onSubmit).not.toHaveBeenCalled()
  action('submit').click()
  expect(onSubmit).not.toHaveBeenCalled()
  expect(document.activeElement).toBe(field(1, 'caption'))
  expect(field(1, 'caption').value).toBe('invalid')
  expect(field(1, 'caption').getAttribute('aria-invalid')).toBe('true')

  action('preview').click()
  expect(select.value).toBe('1')
  expect(caption.value).toBe('invalid')
  caption.value = 'Corrected proof'
  caption.dispatchEvent(new Event('input'))
  expect(field(1, 'caption').hasAttribute('aria-invalid')).toBe(false)
  action('submit').click()
  expect(onSubmit.mock.lastCall?.[0][1]?.caption).toBe('Corrected proof')
})

it('宿主驗圖時同步改選或關閉，舊確認不能送出過期照片', () => {
  const { album, action, onSubmit } = setup({
    acceptsImageAttribute: () => {
      album.toggle(files[0]!)
      return true
    },
  })
  files.forEach((photo) => album.toggle(photo))
  album.show()
  action('submit').click()
  expect(album.size()).toBe(2)
  expect(onSubmit).not.toHaveBeenCalled()
  const stale = action('submit')
  album.destroy()
  stale.click()
  expect(onSubmit).not.toHaveBeenCalled()
})

it('一次追加所有成功的上傳，保留原有圖說、排序並只通知一次', () => {
  const onChange = vi.fn()
  const { album, type, action, onSubmit } = setup({ onChange })
  album.toggle(files[1]!, '紙張')
  album.show()
  type(0, 'caption', '打樣校稿')
  album.hide()
  onChange.mockClear()
  album.add([files[0]!, files[1]!, files[0]!, files[2]!])
  album.add(files)
  expect(onChange).toHaveBeenCalledTimes(1)
  album.show()
  action('submit').click()
  expect(
    onSubmit.mock.calls[0]![0].map(({ item, alt, caption }) => [item.id, alt, caption]),
  ).toEqual([
    ['proof', '紙張', '打樣校稿'],
    ['press', '', ''],
    ['stamp', '', ''],
  ])
})

it('直接顯示宿主的數量限制訊息，翻譯保留原文，清除圖說後可以重送', () => {
  const { album, i18n, action, type, field, onSubmit } = setup()
  const message = '上限 5,000 <元件>，可減少照片或清除圖說。'
  onSubmit.mockReturnValueOnce(message).mockReturnValueOnce('').mockReturnValueOnce(true)
  album.toggle(files[0]!)
  album.show()
  type(0, 'caption', '原圖說')
  action('submit').click()
  const alert = album.el.querySelector('[role=alert]')!
  expect(alert.textContent).toBe(message)
  expect(alert.childElementCount).toBe(0)
  expect(document.activeElement).toBe(action('submit'))
  i18n.setLocale('en')
  album.refreshLocale()
  expect(alert.textContent).toBe(message)
  action('submit').click()
  expect(alert.textContent).toContain('Could not insert')
  expect(field(0, 'caption').value).toBe('原圖說')
  type(0, 'caption', '')
  expect(alert.textContent).toBe('')
  action('submit').click()
  expect(onSubmit.mock.calls[2]![0][0]!.caption).toBe('')
})
