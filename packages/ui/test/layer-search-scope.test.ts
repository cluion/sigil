import { afterEach, expect, it, vi } from 'vitest'
import { createEngine, createI18n, type ComponentNode } from '@cluion/sigil-core'
import { createLayersPanel } from '../src/layers.js'
import { createLayerSearch } from '../src/layer-search.js'

const cleanups: (() => void)[] = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
})

function card(id: string, count = 1): ComponentNode {
  return {
    id,
    type: 'section',
    name: '活動卡',
    children: Array.from({ length: count }, (_, i) => ({
      id: id + i,
      type: 'button',
      name: '預約',
      content: '報名',
    })),
  }
}

function mount(children: ComponentNode[]) {
  const engine = createEngine({
    doc: { version: 1, root: { id: 'page', type: 'section', name: '活動頁', children } },
  })
  const box = document.createElement('div')
  document.body.append(box)
  const i18n = createI18n({
    zh: {},
    en: { 'layers.search_scope': 'Within {name}', 'layers.search_page': 'Search entire page' },
  })
  const onActivate = vi.fn()
  const panel = createLayersPanel(engine, box, {
    searchable: true,
    headingOutline: true,
    i18n,
    onActivate,
  })
  cleanups.push(() => {
    panel.destroy()
    box.remove()
    engine.destroy()
  })
  const input = box.querySelector<HTMLInputElement>('.sigil-layer-search-input')!
  const filter = box.querySelector<HTMLSelectElement>('.sigil-layer-search-kind-filter')!
  const within = box.querySelector<HTMLButtonElement>('.sigil-layer-search-within')!
  const name = box.querySelector<HTMLElement>('.sigil-layer-search-scope-name')!
  const exit = box.querySelector<HTMLButtonElement>('.sigil-layer-search-page')!
  const status = box.querySelector<HTMLElement>('.sigil-layer-search-status')!
  const results = () => [...box.querySelectorAll<HTMLButtonElement>('[data-layer-result]')]
  const ids = () => results().map((b) => b.dataset.layerResult)
  function query(value: string) {
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  function choose(value: string) {
    filter.value = value
    filter.dispatchEvent(new Event('change', { bubbles: true }))
  }
  function key(key: string, extra?: KeyboardEventInit) {
    input.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key, ...extra }),
    )
  }
  return {
    engine,
    box,
    i18n,
    panel,
    input,
    filter,
    within,
    name,
    exit,
    status,
    results,
    ids,
    query,
    choose,
    key,
    onActivate,
  }
}

it('由葉節點進入最近的容器，保留文件路徑和容器外標題，固定後可連續選取', () => {
  const {
    engine,
    panel,
    input,
    within,
    name,
    exit,
    ids,
    results,
    query,
    key,
    choose,
    filter,
    onActivate,
  } = mount([
    { id: 'heading', type: 'text', tagName: 'h2', content: '下午工作坊' },
    { id: 'section', type: 'section', name: '室內場次', children: [card('a'), card('b', 2)] },
  ])
  engine.select('b0')
  expect(panel.canSearchWithin('page')).toBe(false)
  expect(panel.canSearchWithin('heading')).toBe(false)
  expect(panel.canSearchWithin('b0')).toBe(true)
  expect(within.hidden).toBe(false)
  within.click()
  expect(document.activeElement).toBe(input)
  expect(name.title).toBe('活動頁 › 室內場次 › 活動卡 (2/2)')
  expect(ids()).toEqual(['b0', 'b1'])
  query('報名 下午工作坊')
  choose('button')
  expect(results()[0]?.querySelector('.sigil-layer-search-section')?.textContent).toContain(
    '下午工作坊',
  )
  expect(results()[1]?.querySelector('.sigil-layer-search-path')?.textContent).toBe(
    '活動頁 › 室內場次 › 活動卡',
  )
  results()[1]!.click()
  expect(engine.getSelection()).toBe('b1')
  expect(onActivate).toHaveBeenCalledExactlyOnceWith('b1')
  expect(ids()).toEqual(['b0', 'b1'])
  expect(input.value).toBe('報名 下午工作坊')
  expect(engine.canUndo()).toBe(false)
  expect(panel.searchWithin('absent')).toBe(false)
  expect(panel.searchWithin('heading')).toBe(false)
  expect(ids()).toEqual(['b0', 'b1'])
  exit.click()
  expect(input.value).toBe('報名 下午工作坊')
  expect(filter.value).toBe('button')
  expect(ids()).toEqual(['a0', 'b0', 'b1'])
  key('Escape')
  expect(ids()).toEqual([])
})

it('已固定的容器可清除條件、翻頁、移動、改名、清空與回到整頁', () => {
  const { engine, box, panel, i18n, input, filter, name, status, exit, ids, choose, query, key } =
    mount([card('a', 32), card('b')])
  expect(panel.searchWithin('a')).toBe(true)
  expect(ids()).toHaveLength(30)
  box.querySelector<HTMLButtonElement>('.sigil-layer-search-more')!.click()
  expect(ids()).toHaveLength(32)
  query('不存在')
  choose('image')
  expect(ids()).toEqual([])
  key('Escape', { isComposing: true })
  expect(input.value).toBe('不存在')
  key('Escape')
  expect(input.value).toBe('')
  expect(filter.value).toBe('all')
  expect(ids()).toHaveLength(30)
  engine.move('a', 'b', 0)
  engine.update('a', { name: '$&場次' })
  expect(name.title).toBe('活動頁 › 活動卡 › $&場次')
  i18n.setLocale('en')
  expect(name.textContent).toBe('Within $&場次')
  expect(exit.textContent).toBe('Search entire page')
  for (let i = 0; i < 32; i++) engine.remove('a' + i)
  expect(ids()).toEqual([])
  expect(status.textContent).toBe('此容器還沒有子圖層')
  engine.insert('a', { id: 'fresh', type: 'text', content: '新場次' })
  expect(ids()).toEqual(['fresh'])
  key('Escape')
  expect(exit.hidden).toBe(true)
  expect(box.querySelector<HTMLElement>('.sigil-layer-tree')!.hidden).toBe(false)
})

it('可選擇任一上層容器，搜尋條件與選取不變，移動後依新路徑重新提供選項', () => {
  const cards = ['a', 'b'].map((id) => ({
    ...card(id),
    children: [{ ...card(id + '-sub'), name: '備註區' }],
  }))
  const outer = {
    id: 'outer',
    type: 'section',
    name: '排程',
    children: [
      ...cards,
      { id: 'extra', type: 'button', name: '額外項目', content: '報名', locked: true },
    ],
  }
  const { engine, panel, box, input, ids, query, choose, filter } = mount([
    outer,
    { ...card('c'), name: '隔壁容器' },
  ])
  const state = box.querySelector<HTMLSelectElement>('.sigil-layer-search-state-filter')!
  const parents = box.querySelector<HTMLButtonElement>(
    '.sigil-layer-search-scope button[aria-haspopup=menu]',
  )!
  const menu = () => document.querySelector<HTMLElement>('[role=menu][aria-label="搜尋上層"]')
  const items = () => [...(menu()?.querySelectorAll<HTMLButtonElement>('[role=menuitem]') ?? [])]
  engine.select('extra')
  expect(panel.searchWithin('b-sub')).toBe(true)
  query('報名')
  choose('button')
  expect(ids()).toEqual(['b-sub0'])
  expect(parents.hidden).toBe(false)
  const before = engine.getTree()
  parents.focus()
  parents.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
  expect(items().map((item) => item.textContent)).toEqual([
    '活動頁 › 排程 › 活動卡 (2/2)',
    '活動頁 › 排程',
  ])
  expect(document.activeElement).toBe(items()[0])
  items()[1]!.click()
  expect(ids()).toEqual(['a-sub0', 'b-sub0', 'extra'])
  expect(input.value).toBe('報名')
  expect(filter.value).toBe('button')
  expect(state.value).toBe('all')
  expect(parents.hidden).toBe(true)
  expect(document.activeElement).toBe(input)
  expect(engine.getSelection()).toBe('extra')
  expect(engine.getTree()).toBe(before)

  expect(panel.searchWithin('b-sub')).toBe(true)
  parents.click()
  expect(menu()).not.toBeNull()
  engine.move('b-sub', 'c', 0)
  expect(menu()).toBeNull()
  expect(document.activeElement).toBe(parents)
  parents.click()
  expect(items().map((item) => item.textContent)).toEqual(['活動頁 › 隔壁容器'])
  items()[0]!.click()
  expect(ids()).toEqual(['b-sub0', 'c0'])
})

it('直接搜尋結果所在容器，更新後保留按鈕焦點並拒絕已移除的控制項', () => {
  const { engine, box, input, filter, ids, query, choose, name, status, exit, onActivate } = mount([
    card('a'),
    card('b'),
    { id: 'top', type: 'button', name: '報名' },
  ])
  const actionFor = (id: string) =>
    box.querySelector<HTMLButtonElement>(`[data-layer-container-for="${id}"]`)
  engine.select('top')
  query('報名')
  choose('button')
  expect(actionFor('top')).toBeNull()
  const original = actionFor('b0')!
  original.focus()
  engine.update('b', { name: '晚間場' })
  expect(actionFor('b0')).not.toBe(original)
  expect(document.activeElement).toBe(actionFor('b0'))
  expect(actionFor('b0')?.getAttribute('aria-label')).toContain('晚間場')
  original.click()
  expect(ids()).toEqual(['a0', 'b0', 'top'])

  const before = engine.getTree()
  actionFor('b0')!.click()
  expect(ids()).toEqual(['b0'])
  expect(name.textContent).toBe('搜尋範圍：晚間場')
  expect(input.value).toBe('報名')
  expect(filter.value).toBe('button')
  expect(document.activeElement).toBe(input)
  expect(actionFor('b0')).toBeNull()
  expect(engine.getSelection()).toBe('top')
  expect(engine.getTree()).toBe(before)
  expect(onActivate).not.toHaveBeenCalled()
  expect(status.textContent).toContain('1')
  exit.click()
  expect(ids()).toEqual(['a0', 'b0', 'top'])
  expect(actionFor('b0')).not.toBeNull()
})

it('同名容器依同層順序標示，可識別同名上層，重排或改名後保留搜尋游標', () => {
  const cards = ['a', 'b'].map((id) => ({
    ...card(id),
    children: [{ ...card(id + 'group'), name: '報名區' }],
  }))
  const { engine, panel, name, query, input, key, results, i18n } = mount(cards)
  panel.searchWithin('bgroup')
  expect(name.textContent).toBe('搜尋範圍：活動卡 (2/2) › 報名區')
  expect(name.title).toBe('活動頁 › 活動卡 (2/2) › 報名區')
  const rank = name.querySelector('.sigil-layer-search-scope-ordinal')
  query('報名')
  expect(name.querySelector('.sigil-layer-search-scope-ordinal')).toBe(rank)
  input.focus()
  key('ArrowDown')
  const checkFocus = () => expect(document.activeElement).toBe(results()[0])
  checkFocus()
  engine.move('b', 'page', 0)
  expect(name.textContent).toBe('搜尋範圍：活動卡 (1/2) › 報名區')
  checkFocus()
  engine.update('a', { name: '另一場' })
  expect(name.textContent).toBe('搜尋範圍：報名區')
  expect(name.title).toBe('活動頁 › 活動卡 › 報名區')
  checkFocus()
  i18n.setLocale('en')
  expect(name.textContent).toBe('Within 報名區')
  checkFocus()
})

it.each(['hidden', 'composition'])(
  '容器在 %s 時移除又被同名同 ID 取代，直到作者重新固定才可操作',
  (mode) => {
    const { engine, panel, input, within, status, exit, ids, query, key, onActivate } = mount([
      card('a'),
      card('b'),
    ])
    panel.searchWithin('a')
    query('報名')
    if (mode === 'hidden') panel.setSearchVisible(false)
    else input.dispatchEvent(new Event('compositionstart'))
    engine.remove('a')
    engine.insert('page', card('a', 2))
    engine.select('a')
    if (mode === 'hidden') panel.setSearchVisible(true)
    else input.dispatchEvent(new Event('compositionend'))
    expect(ids()).toEqual([])
    expect(status.textContent).toContain('搜尋的容器已不存在')
    key('Enter')
    expect(onActivate).not.toHaveBeenCalled()
    expect(exit.hidden).toBe(false)
    expect(within.hidden).toBe(false)
    within.click()
    expect(ids()).toEqual(['a0', 'a1'])
  },
)

it('宿主以相同圖層 ID 更換文件根時，原範圍與畫面上尚未更新的結果失效', () => {
  let documentRoot: ComponentNode = { id: 'first-page', type: 'section', children: [card('a')] }
  const engine = createEngine({ doc: { version: 1, root: documentRoot } })
  const tree = document.createElement('div')
  const onActivate = vi.fn()
  const search = createLayerSearch(
    { ...engine, getTree: () => documentRoot },
    {
      tree,
      onActivate,
      labelForNode: (node) => node.name ?? node.type,
    },
  )
  cleanups.push(() => {
    search.destroy()
    engine.destroy()
  })
  search.searchWithin('a')
  const row = search.el.querySelector<HTMLButtonElement>('[data-layer-result]')!
  documentRoot = { id: 'second-page', type: 'section', children: [card('a')] }
  row.click()
  expect(onActivate).not.toHaveBeenCalled()
  expect(search.el.querySelector('.sigil-layer-search-status')?.textContent).toContain(
    '搜尋的容器已不存在',
  )
  expect(search.el.querySelector('[data-layer-result]')).toBeNull()
  expect(search.searchWithin('a')).toBe(true)
  expect(search.el.querySelector('[data-layer-result]')).not.toBeNull()
})

it('從容器搜尋改名後回到原查詢，搜尋入口可從標題大綱回到容器，銷毀後不可再啟動', () => {
  const { engine, panel, box, query, input, ids } = mount([card('a'), card('b')])
  engine.select('a0')
  panel.searchWithin('a')
  query('報名')
  expect(panel.startRenaming('a0')).toBe(true)
  const rename = box.querySelector<HTMLInputElement>('.sigil-layer-rename-form input')!
  expect(document.activeElement).toBe(rename)
  rename.value = '本場預約'
  rename.closest('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
  expect(engine.getTree().children?.[0]?.children?.[0]?.name).toBe('本場預約')
  expect(document.activeElement).toBe(input)
  expect(input.value).toBe('報名')
  expect(ids()).toEqual(['a0'])
  box.querySelector<HTMLButtonElement>('[data-layer-view="outline"]')!.click()
  expect(panel.searchWithin('b0')).toBe(true)
  expect(ids()).toEqual(['b0'])
  expect(document.activeElement).toBe(input)
  panel.destroy()
  expect(panel.searchWithin('a')).toBe(false)
  expect(panel.canSearchWithin('a')).toBe(false)
})
