import { afterEach, expect, it, vi } from 'vitest'
import { createI18n } from '@cluion/sigil-core'
import { createMediaPreview } from '../src/media-preview.js'
import { collectPageImages } from '../src/page-images.js'

const first = {
  item: { id: 'west', name: '會場', url: 'blob:west', thumbUrl: '/same-small.png' },
  index: 0,
  total: 3,
  filename: '入口.webp',
  uses: 2,
}
const second = {
  item: { id: 'east', name: '會場', url: '/east.webp', thumbUrl: '/same-small.png' },
  index: 1,
  total: 3,
}
const original = {
  item: { id: 'original', name: '現用', url: '/original.webp' },
  index: 2,
  total: 3,
}
const cleanup: (() => void)[] = []
afterEach(() => {
  for (const dispose of cleanup.splice(0)) dispose()
})
function setup() {
  const onPick = vi.fn(),
    onBack = vi.fn(),
    onStep = vi.fn()
  const i18n = createI18n({ zh: {}, en: {} })
  const preview = createMediaPreview({
    doc: document,
    currentUrl: original.item.url,
    i18n,
    onPick,
    onBack,
    onStep,
  })
  document.body.append(preview.el)
  const button = (action: string) =>
    preview.el.querySelector<HTMLButtonElement>('[data-media-preview-action="' + action + '"]')!
  const figure = (kind = 'candidate') =>
    preview.el.querySelector<HTMLElement>('[data-media-preview-photo="' + kind + '"]')!
  const image = (kind?: string) => figure(kind).querySelector('img')!
  function loaded(img: HTMLImageElement, width: number, height: number) {
    Object.defineProperties(img, {
      naturalWidth: { value: width },
      naturalHeight: { value: height },
    })
    img.dispatchEvent(new Event('load'))
  }
  cleanup.push(() => {
    preview.destroy()
    preview.el.remove()
  })
  return { preview, button, figure, image, loaded, onPick, onBack, onStep, i18n }
}

it('明確開啟才讀原圖，失敗可重試，已離開的原圖不能回寫新選擇', () => {
  const { preview, button, image, figure, loaded, onPick } = setup()
  expect(preview.el.querySelector('img')).toBeNull()
  preview.show(first)
  const old = image()
  expect(old.getAttribute('src')).toBe(first.item.url)
  expect(image('current')).toBeNull()
  expect(preview.el.textContent).toContain('入口.webp')
  expect(preview.el.textContent).toContain('本頁使用 2 次')
  expect(button('pick').disabled).toBe(true)
  preview.show(second)
  loaded(old, 55, 44)
  expect(button('pick').disabled).toBe(true)
  image().dispatchEvent(new Event('error'))
  expect(figure().textContent).toContain('無法載入原圖')
  expect(image()).toBeNull()
  figure().querySelector('button')!.click()
  expect(image().getAttribute('src')).toBe(second.item.url)
  loaded(image(), 1200, 800)
  expect(figure().querySelector('figcaption')?.textContent).toContain('1200 × 800 px')
  expect(onPick).not.toHaveBeenCalled()
  button('pick').click()
  expect(onPick).toHaveBeenCalledExactlyOnceWith(second.item)
  preview.hide()
  button('pick').click()
  expect(onPick).toHaveBeenCalledTimes(1)
  expect(preview.el.querySelector('img')).toBeNull()
})

it('比較沿用同一張現用圖，個別失敗不影響候選；切換到現用圖時只顯示一張', () => {
  const { preview, button, image, figure, loaded, onPick, i18n } = setup()
  preview.show(first)
  loaded(image(), 960, 800)
  button('compare').click()
  const current = image('current')
  expect(current.getAttribute('src')).toBe(original.item.url)
  expect(button('zoom').hidden).toBe(true)
  preview.show(second)
  expect(image('current')).toBe(current)
  current.dispatchEvent(new Event('error'))
  expect(figure('current').querySelector('button')!.hidden).toBe(false)
  expect(button('pick').disabled).toBe(true)
  loaded(image(), 1200, 600)
  expect(button('pick').disabled).toBe(false)
  preview.show(original)
  expect(button('compare').hidden).toBe(true)
  expect(image('current')).toBeNull()
  preview.show(first)
  expect(image('current').getAttribute('src')).toBe(original.item.url)
  i18n.setLocale('en')
  preview.refreshLocale()
  expect(button('compare').textContent).toBe('Compare with current image')
  expect(onPick).not.toHaveBeenCalled()
  preview.destroy()
  preview.show(first)
  expect(preview.el.querySelector('img')).toBeNull()
})

it('原尺寸圖片區的方向鍵保留給平移，Esc 退回縮放，拒絕套用時仍可返回', () => {
  const { preview, button, image, loaded, onPick, onStep, onBack } = setup()
  preview.show(second)
  loaded(image(), 1200, 800)
  button('zoom').click()
  const stage = image().parentElement!
  expect(document.activeElement).toBe(stage)
  expect(stage.hasAttribute('data-actual-size')).toBe(true)
  stage.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
  expect(onStep).not.toHaveBeenCalled()
  const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
  stage.dispatchEvent(esc)
  expect(esc.defaultPrevented).toBe(true)
  expect(document.activeElement).toBe(button('zoom'))
  button('zoom').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
  expect(onStep).toHaveBeenCalledExactlyOnceWith(1)
  expect(onBack).not.toHaveBeenCalled()
  button('pick').focus()
  preview.reject()
  expect(document.activeElement).toBe(button('back'))
  expect(preview.el.textContent).toContain('無法儲存這個圖片網址')
  button('pick').click()
  expect(onPick).not.toHaveBeenCalled()
  button('back').click()
  expect(onBack).toHaveBeenCalledOnce()
})

it('5000 個節點可找到最後一處圖片，並限制使用位置清單的掛載數', () => {
  const { preview, button, onStep, i18n } = setup()
  const [image] = collectPageImages({
    id: 'page',
    type: 'section',
    children: Array.from({ length: 4999 }, (_, index) => ({
      id: 'photo-' + index,
      type: 'image',
      name: '場次 ' + (index + 1),
      attributes: { src: '/one-photo.webp', alt: '作品 ' + (index + 1) },
    })),
  })
  preview.show({ item: image!, uses: image!.uses, locations: image!.locations, index: 0, total: 2 })
  expect(button('usage').textContent).toBe('查看 4999 個使用位置')
  button('usage').click()
  const list = preview.el.querySelector<HTMLOListElement>('ol')!
  const filter = preview.el.querySelector<HTMLInputElement>('input[type=search]')!
  expect(list.children).toHaveLength(12)
  filter.value = '作品 ４９９９ 預設圖'
  filter.dispatchEvent(new Event('input', { bubbles: true }))
  expect(list.children).toHaveLength(1)
  expect(list.firstElementChild?.textContent).toContain('場次 4999')
  filter.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
  expect(onStep).not.toHaveBeenCalled()
  i18n.setLocale('en')
  preview.refreshLocale()
  expect(list.children).toHaveLength(0)
  filter.value = '4999 default image'
  filter.dispatchEvent(new Event('input', { bubbles: true }))
  expect(list.firstElementChild?.textContent).toContain('Default image')
  preview.show(second)
  expect(button('usage').hidden).toBe(true)
  expect(list.children).toHaveLength(0)
})

it('切換圖片時，載入中或隱藏的操作將焦點留在可用的預覽控制項', () => {
  const { preview, button, image, loaded } = setup()
  preview.show(first)
  loaded(image(), 1200, 800)
  button('pick').focus()
  preview.show(second)
  expect(document.activeElement).toBe(button('next'))
  loaded(image(), 1200, 600)
  button('zoom').focus()
  preview.show(first)
  expect(document.activeElement).toBe(button('back'))
  button('compare').click()
  button('compare').focus()
  preview.show(original)
  expect(button('compare').hidden).toBe(true)
  expect(document.activeElement).toBe(button('back'))
})
