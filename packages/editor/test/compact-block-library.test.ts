import { createI18n } from '@cluion/sigil-core'
import { afterEach, expect, it } from 'vitest'
import { createCompactBlockLibrary } from '../src/compact-block-library.js'

afterEach(() => document.body.replaceChildren())

function setup() {
  const panels = document.createElement('main')
  const blocksBox = document.createElement('aside')
  const search = document.createElement('input')
  search.type = 'search'
  const item = document.createElement('button')
  blocksBox.append(search, item)
  panels.append(blocksBox)
  document.body.append(panels)
  const i18n = createI18n({
    zh: { 'blocks.expand_library': '展開區塊庫', 'blocks.collapse_library': '收合區塊庫' },
    en: {
      'blocks.expand_library': 'Expand block library',
      'blocks.collapse_library': 'Collapse block library',
    },
  })
  const handle = createCompactBlockLibrary({ panels, blocksBox, i18n })
  const toggle = handle.button
  return { panels, blocksBox, search, item, i18n, handle, toggle }
}

function escape(el: HTMLElement, options: KeyboardEventInit = {}) {
  return el.dispatchEvent(
    new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Escape', ...options }),
  )
}

it('expands only in compact mode, keeps the current controls and restores the split when leaving', () => {
  const { panels, blocksBox, search, item, i18n, handle, toggle } = setup()
  expect(toggle.hidden).toBe(true)
  expect(document.getElementById(toggle.getAttribute('aria-controls')!)).toBe(blocksBox)
  toggle.click()
  expect(panels.hasAttribute('data-block-library-expanded')).toBe(false)
  handle.setCompact(true)
  search.value = '下午卡片'
  toggle.click()
  expect(toggle.hidden).toBe(false)
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  expect(panels.hasAttribute('data-block-library-expanded')).toBe(true)
  i18n.setLocale('en')
  expect(toggle.textContent).toBe('Collapse block library')
  item.focus()
  handle.collapse()
  expect(document.activeElement).toBe(item)
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  expect(search.value).toBe('下午卡片')
  toggle.click()
  handle.setCompact(false)
  expect(toggle.hidden).toBe(true)
  expect(panels.hasAttribute('data-block-library-expanded')).toBe(false)
  handle.setCompact(true)
  expect(toggle.textContent).toBe('Expand block library')
  handle.destroy()
  expect(toggle.isConnected).toBe(false)
  expect(blocksBox.hasAttribute('id')).toBe(false)
})

it('only covers the canvas for an expanded, visible visual library', () => {
  const { blocksBox, handle, toggle } = setup()
  const list = document.createElement('div')
  list.className = 'sigil-blocks-list'
  blocksBox.append(list)
  handle.setCompact(true)
  toggle.click()
  expect(handle.coversCanvas()).toBe(false)
  list.toggleAttribute('data-illustrated', true)
  expect(handle.coversCanvas()).toBe(true)
  blocksBox.hidden = true
  expect(handle.coversCanvas()).toBe(false)
  blocksBox.hidden = false
  list.toggleAttribute('data-illustrated', false)
  list.toggleAttribute('data-gallery', true)
  expect(handle.coversCanvas()).toBe(true)
  toggle.click()
  expect(handle.coversCanvas()).toBe(false)
  handle.destroy()
})

it('lets search text, IME, placement and menus consume Escape before collapsing from a block', () => {
  const { panels, blocksBox, search, item, handle, toggle } = setup()
  handle.setCompact(true)
  toggle.click()
  search.value = 'Evening'
  expect(escape(search)).toBe(true)
  search.value = ''
  search.dispatchEvent(new Event('compositionstart', { bubbles: true }))
  expect(escape(search)).toBe(true)
  search.dispatchEvent(new Event('compositionend', { bubbles: true }))
  const placement = document.createElement('div')
  placement.className = 'sigil-blocks-placement'
  blocksBox.append(placement)
  expect(escape(item)).toBe(true)
  placement.remove()
  item.setAttribute('aria-haspopup', 'menu')
  item.setAttribute('aria-expanded', 'true')
  expect(escape(item)).toBe(true)
  item.setAttribute('aria-expanded', 'false')
  expect(escape(item, { shiftKey: true })).toBe(true)
  expect(escape(item, { isComposing: true })).toBe(true)
  expect(panels.hasAttribute('data-block-library-expanded')).toBe(true)
  item.focus()
  expect(escape(item)).toBe(false)
  expect(panels.hasAttribute('data-block-library-expanded')).toBe(false)
  expect(document.activeElement).toBe(toggle)
  handle.destroy()
})
