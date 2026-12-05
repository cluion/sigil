import { afterEach, expect, it, vi } from 'vitest'
import { createEngine, createI18n, type ComponentNode } from '@cluion/sigil-core'
import { createLayersPanel } from '../src/layers.js'

const cleanups: Array<() => void> = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
})

function mount() {
  const leaves: ComponentNode[] = Array.from({ length: 67 }, (_, i) => ({
    type: 'text',
    id: 'heading-' + i,
    tagName: 'h2',
    content: '場次 ' + i,
  }))
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        type: 'section',
        id: 'page',
        children: [
          { id: 'catalog', type: 'section', children: leaves },
          {
            id: 'details',
            type: 'section',
            children: [
              {
                id: 'card',
                type: 'section',
                children: [
                  { id: 'book', type: 'button', name: '報名', hidden: true, locked: true },
                  { id: 'map', type: 'text', content: '路線' },
                ],
              },
            ],
          },
        ],
      },
    },
  })
  const box = document.body.appendChild(document.createElement('div'))
  const i18n = createI18n({ zh: {}, en: { 'layers.back_to_results': 'Back to search results' } })
  const activate = vi.fn()
  const panel = createLayersPanel(engine, box, {
    searchable: true,
    headingOutline: true,
    preserveSearchOnActivate: () => true,
    onActivate: activate,
    i18n,
  })
  const el = <T extends HTMLElement = HTMLElement>(css: string) => box.querySelector<T>(css)!
  cleanups.push(() => {
    panel.destroy()
    engine.destroy()
    box.remove()
  })
  return {
    engine,
    panel,
    box,
    i18n,
    el,
    activate,
    row: (id: string) => el('[role=treeitem][data-layer-id="' + id + '"]'),
    search: el<HTMLInputElement>('.sigil-layer-search-input'),
    back: el<HTMLButtonElement>('.sigil-layer-reveal-back'),
  }
}

function key(el: HTMLElement, key: string, init: KeyboardEventInit = {}) {
  return el.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
  )
}
function query(el: HTMLInputElement, value: string) {
  el.value = value
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

it('只在可見面板揭露選取，展開收合祖先、移動鍵盤焦點且維持原文件', () => {
  const { engine, panel, row, back, box, activate } = mount()
  expect(panel.revealSelection()).toBe(false)
  engine.select('book')
  row('details').focus()
  key(row('details'), 'ArrowLeft')
  expect(row('book')).toBeNull()
  panel.setSearchVisible(false)
  expect(panel.canRevealSelection()).toBe(true)
  expect(panel.revealSelection()).toBe(false)
  panel.setSearchVisible(true)
  box.setAttribute('inert', '')
  expect(panel.revealSelection()).toBe(false)
  box.removeAttribute('inert')
  const tree = engine.getTree()
  const history = engine.getHistory()
  expect(panel.revealSelection()).toBe(true)
  expect(document.activeElement).toBe(row('book'))
  expect(row('book').tabIndex).toBe(0)
  expect(row('book').hasAttribute('data-layer-revealed')).toBe(true)
  expect(row('details').tabIndex).toBe(-1)
  expect(row('book').getAttribute('aria-selected')).toBe('true')
  expect(row('card').getAttribute('aria-expanded')).toBe('true')
  expect(back.hidden).toBe(true)
  key(row('book'), 'ArrowDown')
  expect(document.activeElement).toBe(row('map'))
  expect(engine.getSelection()).toBe('book')
  expect(engine.getTree()).toBe(tree)
  expect(engine.getHistory()).toEqual(history)
  expect(activate).not.toHaveBeenCalled()
  panel.destroy()
  expect(panel.canRevealSelection()).toBe(false)
  expect(panel.revealSelection()).toBe(false)
})

it('從固定範圍的第二頁結果前往另一張卡，重複揭露後可回到原查詢、焦點與捲動', () => {
  const { engine, panel, box, row, back, search, el, i18n } = mount()
  engine.select('catalog')
  expect(panel.searchWithin('catalog')).toBe(true)
  query(search, '場次')
  const filter = el<HTMLSelectElement>('.sigil-layer-search-kind-filter')
  filter.value = 'heading'
  filter.dispatchEvent(new Event('change', { bubbles: true }))
  el('.sigil-layer-search-more').click()
  const result = '[data-layer-result="heading-42"]'
  el(result).focus()
  el(result).click()
  engine.select('book')
  const list = el('.sigil-layer-search-results')
  list.scrollTop = 120
  box.scrollTop = 31
  expect(panel.revealSelection()).toBe(true)
  expect(document.activeElement).toBe(row('book'))
  expect(back.hidden).toBe(false)
  i18n.setLocale('en')
  expect(back.textContent).toBe('Back to search results')
  key(row('book'), 'ArrowDown')
  key(row('map'), 'Enter')
  expect(engine.getSelection()).toBe('map')
  expect(row('book').hasAttribute('data-layer-revealed')).toBe(false)
  expect(panel.revealSelection()).toBe(true)
  expect(row('map').hasAttribute('data-layer-revealed')).toBe(true)
  expect(key(row('map'), 'Escape', { isComposing: true })).toBe(true)
  expect(back.hidden).toBe(false)
  expect(key(row('map'), 'Escape')).toBe(false)
  expect(back.hidden).toBe(true)
  expect(row('map').hasAttribute('data-layer-revealed')).toBe(false)
  expect(search.value).toBe('場次')
  expect(filter.value).toBe('heading')
  expect(box.querySelectorAll('[data-layer-result]')).toHaveLength(60)
  expect(document.activeElement).toBe(el(result))
  expect(list.scrollTop).toBe(120)
  expect(box.scrollTop).toBe(31)
  expect(engine.getSelection()).toBe('map')
  expect(engine.canUndo()).toBe(false)
})

it('暫回樹時能改名及取消，定位與返回不會覆寫尚未提交的名稱', () => {
  const { engine, panel, row, back, search, el } = mount()
  engine.select('map')
  query(search, '場次')
  el('[data-layer-result="heading-3"]').focus()
  expect(panel.revealSelection()).toBe(true)
  key(row('map'), 'F2')
  const input = el<HTMLInputElement>('.sigil-layer-rename-form input')
  input.value = '草稿'
  input.dispatchEvent(new Event('input', { bubbles: true }))
  expect(panel.canRevealSelection()).toBe(false)
  expect(panel.revealSelection()).toBe(false)
  expect(document.activeElement).toBe(input)
  expect(back.disabled).toBe(true)
  back.click()
  expect(input.value).toBe('草稿')
  key(input, 'Escape')
  expect(back.disabled).toBe(false)
  expect(document.activeElement).toBe(row('map'))
  expect(back.hidden).toBe(false)
  back.click()
  expect(document.activeElement).toBe(el('[data-layer-result="heading-3"]'))
  expect(engine.canUndo()).toBe(false)
})

it('保留另頁標題大綱與原有圖層查詢，暫離期間刪除的搜尋結果返回搜尋欄', () => {
  const { engine, panel, row, back, el, search, box } = mount()
  query(search, '場次')
  el('[data-layer-view="outline"]').click()
  const outlineSearch = el<HTMLInputElement>('.sigil-heading-outline-search')
  query(outlineSearch, '場次')
  el('.sigil-heading-outline-more').click()
  const heading = el('[data-heading-id="heading-55"]')
  heading.focus()
  engine.select('book')
  expect(panel.revealSelection()).toBe(true)
  expect(document.activeElement).toBe(row('book'))
  expect(back.textContent).toBe('返回標題大綱')
  back.click()
  expect(document.activeElement).toBe(heading)
  expect(outlineSearch.value).toBe('場次')
  expect(box.querySelectorAll('[data-heading-id]')).toHaveLength(67)
  el('[data-layer-view="tree"]').click()
  expect(search.value).toBe('場次')
  el('[data-layer-result="heading-2"]').focus()
  expect(panel.revealSelection()).toBe(true)
  engine.remove('heading-2')
  back.click()
  expect(document.activeElement).toBe(search)
})
