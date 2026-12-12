import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEngine, createI18n, type ComponentNode } from '@cluion/sigil-core'
import { createLayersPanel } from '../src/layers.js'
import { createLayerSearch } from '../src/layer-search.js'

const cleanups: Array<() => void> = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup()
})

function mount(children: ComponentNode[], collapsibleFilters = false) {
  const engine = createEngine({
    doc: { version: 1, root: { id: 'root', name: '活動頁', type: 'section', children } },
  })
  const getTree = vi.spyOn(engine, 'getTree')
  const i18n = createI18n({
    zh: {},
    en: {
      'layers.search': 'Search layers',
      'layers.search_section': 'Section',
      'layers.search_count': 'Matches: {count}',
      'layers.search_none': 'No layers',
      'layers.kind_all': 'All types',
      'layers.kind_link': 'Link',
      'layers.kind_heading_level': 'Heading H{level}',
      'layers.preview_unavailable': 'Currently hidden. Press Enter to select this layer.',
    },
  })
  const tree = document.createElement('div')
  const row = document.createElement('button')
  tree.append(row)
  const onActivate = vi.fn((id: string) => {
    expect(tree.hidden).toBe(false)
    engine.select(id)
    row.focus()
  })
  const onPreviewLayer = vi.fn()
  const handle = createLayerSearch(engine, {
    tree,
    collapsibleFilters,
    i18n,
    labelForNode: (node) => node.name ?? node.type,
    onActivate,
    onPreviewLayer,
  })
  document.body.append(handle.el, tree)
  cleanups.push(() => {
    handle.destroy()
    tree.remove()
    engine.destroy()
  })
  const input = handle.el.querySelector('input')!
  const filter = handle.el.querySelector('select')!
  function choose(kind: string) {
    filter.value = kind
    filter.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const status = handle.el.querySelector('.sigil-layer-search-status[role="status"]')!
  const clear = handle.el.querySelector<HTMLButtonElement>('.sigil-layer-search-clear')!
  const more = handle.el.querySelector<HTMLButtonElement>('.sigil-layer-search-more')!
  const results = () => [...handle.el.querySelectorAll<HTMLButtonElement>('[data-layer-result]')]
  function query(value: string) {
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  function key(target: HTMLElement, value: string, init: KeyboardEventInit = {}) {
    return target.dispatchEvent(
      new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true, ...init }),
    )
  }
  return {
    engine,
    getTree,
    i18n,
    tree,
    row,
    handle,
    onActivate,
    onPreviewLayer,
    input,
    filter,
    choose,
    results,
    query,
    key,
    status,
    clear,
    more,
  }
}

describe('圖層搜尋', () => {
  it('依完整的 CSS 類別查找元件，也能搭配路徑及多個類別', () => {
    const { results, query, handle, choose, input, engine } = mount([
      {
        id: 'footer',
        type: 'section',
        name: '頁尾',
        children: [
          { id: 'footer-main', type: 'text', name: '主卡片', className: 'card md:hover:raised' },
          { id: 'footer-alt', type: 'text', name: '其他卡片', className: 'card-large' },
        ],
      },
      { id: 'header', type: 'text', name: '說明', attributes: { CLASS: 'card\nwide' } },
      { id: 'uppercase', type: 'text', name: '示範', className: 'Card' },
      {
        id: 'both',
        type: 'text',
        name: '舊資料',
        className: 'other',
        attributes: { class: 'card' },
      },
      { id: 'text', type: 'text', name: '示範字串', content: 'class:card' },
    ])
    const ids = () => results().map((row) => row.dataset.layerResult)
    query('class:card')
    expect(ids()).toEqual(['footer-main', 'header'])
    expect(results()[0]?.querySelector('code')?.textContent).toBe('card')
    query('頁尾 class:card')
    expect(ids()).toEqual(['footer-main'])
    query('class:card class:md:hover:raised')
    expect(ids()).toEqual(['footer-main'])
    handle.el.querySelector<HTMLButtonElement>('[data-class-filter="md:hover:raised"]')!.click()
    expect(input.value).toBe('class:card')
    expect(ids()).toEqual(['footer-main', 'header'])
    expect(document.activeElement).toBe(input)
    query('class:Card')
    expect(ids()).toEqual(['uppercase'])
    query('class:unknown')
    expect(ids()).toEqual([])

    engine.select('footer-main')
    expect(handle.searchWithin('footer')).toBe(true)
    choose('link')
    expect(handle.searchClass('card')).toBe(true)
    expect(engine.getSelection()).toBe('footer-main')
    expect(input.value).toBe('class:card')
    expect(document.activeElement).toBe(input)
    expect(ids()).toEqual(['footer-main', 'header'])
  })

  it('依圖層本身的 CSS 宣告篩選，涵蓋各裝置並保留自訂屬性的大小寫', () => {
    const { engine, handle, input, query, results } = mount([
      {
        id: 'footer',
        type: 'section',
        name: '頁尾',
        style: { 'padding-inline': '24px' },
        children: [
          {
            id: 'styled',
            type: 'text',
            className: 'card',
            style: { 'Padding-Inline': '16px' },
            responsiveStyles: {
              tablet: { 'max-width': '720px' },
              mobile: { 'padding-inline': '8px', '--CardGap': '12px' },
            },
          },
          { id: 'plain', type: 'text', className: 'card', style: { padding: '16px' } },
        ],
      },
      {
        id: 'elsewhere',
        type: 'text',
        className: 'card',
        style: { 'padding-inline': '12px', 'max-width': '960px', '--cardgap': '8px' },
      },
      { id: 'empty', type: 'text', style: { 'padding-inline': '' } },
    ])
    const ids = () => results().map((row) => row.dataset.layerResult)
    query('STYLE:Padding-Inline')
    expect(ids()).toEqual(['footer', 'styled', 'elsewhere'])
    expect(results()[1]?.getAttribute('aria-label')).toContain('桌面 · padding-inline: 16px')
    expect(results()[1]?.getAttribute('aria-label')).toContain('手機 · padding-inline: 8px')
    query('頁尾 class:card style:padding-inline style:max-width')
    expect(ids()).toEqual(['styled'])
    expect(results()[0]?.getAttribute('aria-label')).toContain('平板 · max-width: 720px')

    handle.el.querySelector<HTMLButtonElement>('[data-style-filter="max-width"]')!.click()
    expect(input.value).toBe('頁尾 class:card style:padding-inline')
    expect(document.activeElement).toBe(input)
    expect(ids()).toEqual(['styled'])
    expect(handle.searchWithin('footer')).toBe(true)
    query('style:--CardGap')
    expect(ids()).toEqual(['styled'])
    query('style:--cardgap')
    expect(ids()).toEqual([])

    query('style:padding-inline')
    engine.update('styled', {
      style: { 'Padding-Inline': '' },
      responsiveStyles: { mobile: { 'padding-inline': '' } },
    })
    handle.refreshTree()
    expect(ids()).toEqual([])
  })

  it('比對完整 CSS 宣告值，移除一個條件時保留其他引號內的值', () => {
    const areas = '"a b"\n"c d"'
    const { handle, input, query, results } = mount([
      {
        id: 'two-sizes',
        type: 'text',
        className: 'card',
        style: {
          padding: ' 12px 24px ',
          'font-family': '"Open Sans", serif',
          'grid-template-areas': areas,
        },
        responsiveStyles: { mobile: { padding: '8px' } },
      },
      {
        id: 'other-size',
        type: 'text',
        className: 'card',
        style: { padding: '12px  24px', 'font-family': '"Open Sans", serif' },
      },
      { id: 'text', type: 'text', name: '24px', content: 'style:padding=12px' },
    ])
    const ids = () => results().map((row) => row.dataset.layerResult)
    query('style:padding=12px')
    expect(ids()).toEqual([])
    query('STYLE:Padding="12px 24px" style:padding=8px')
    expect(ids()).toEqual(['two-sizes'])
    query('style:padding=8px')
    expect(results()[0]?.getAttribute('aria-label')).toContain('手機 · padding: 8px')
    expect(results()[0]?.getAttribute('aria-label')).not.toContain('桌面 · padding: 12px')
    const font = String.raw`style:font-family="\"Open Sans\", serif"`
    query('class:card style:padding="12px 24px" ' + font)
    expect(ids()).toEqual(['two-sizes'])
    handle.el.querySelector<HTMLButtonElement>('[data-style-filter^="padding="]')!.click()
    expect(input.value).toBe('class:card ' + font)
    expect(document.activeElement).toBe(input)
    expect(ids()).toEqual(['two-sizes', 'other-size'])
    query(font.replace('Open Sans', 'open sans'))
    expect(ids()).toEqual([])
    query('style:grid-template-areas=' + JSON.stringify(areas))
    expect(ids()).toEqual(['two-sizes'])
  })

  it('原元件已移除時，仍能還原容器搜尋範圍與篩選', () => {
    const { engine, handle, input, filter, choose, query, results } = mount([
      {
        id: 'container',
        type: 'section',
        children: [
          { id: 'origin', type: 'text', name: '原元件', className: 'card' },
          {
            id: 'inside',
            type: 'text',
            tagName: 'a',
            name: '報名連結',
            attributes: { href: '#book' },
          },
          { id: 'copy', type: 'text', name: '報名說明' },
        ],
      },
      {
        id: 'outside',
        type: 'text',
        tagName: 'a',
        name: '報名連結',
        attributes: { href: '#book' },
      },
    ])
    query('報名')
    expect(handle.searchWithin('container')).toBe(true)
    choose('link')
    const onlyInside = () => results().map((button) => button.dataset.layerResult)
    expect(onlyInside()).toEqual(['inside'])
    const open = vi.fn(() => false)
    expect(handle.searchClass('card', { componentId: 'origin', open })).toBe(true)
    expect(onlyInside()).toEqual(['origin'])
    const back = handle.el.querySelector<HTMLButtonElement>('.sigil-layer-class-return')!
    back.click()
    expect(open).toHaveBeenCalledOnce()
    expect(back.hidden).toBe(false)
    expect(input.value).toBe('class:card')
    expect(handle.el.textContent).toContain('目前無法回到原元件。')
    engine.remove('origin')
    back.click()
    expect(open).toHaveBeenCalledOnce()
    expect(back.hidden).toBe(true)
    expect(input.value).toBe('報名')
    expect(filter.value).toBe('link')
    expect(onlyInside()).toEqual(['inside'])
    expect(document.activeElement).toBe(input)
    expect(handle.el.textContent).toContain('原元件已移除，已還原搜尋。')
  })

  it('快速切換類型沿用容器、關鍵字與鎖定狀態，窄版保留焦點和各自的展開設定', () => {
    const link: ComponentNode = {
      id: 'link',
      type: 'text',
      tagName: 'a',
      attributes: { href: '#booking' },
      content: '報名',
      locked: true,
    }
    const { handle, filter, input, i18n, query, results } = mount(
      [
        {
          id: 'card',
          type: 'section',
          children: [
            link,
            { ...link, id: 'editable', locked: false },
            { ...link, id: 'other', content: '交通' },
            { id: 'note', type: 'text', tagName: 'p', content: '報名', locked: true },
          ],
        },
        { ...link, id: 'outside' },
      ],
      true,
    )
    const toggle = handle.el.querySelector<HTMLButtonElement>('.sigil-layer-search-disclosure')!
    const group = handle.el.querySelector<HTMLElement>('.sigil-layer-quick-kinds')!
    const shortcut = group.querySelector<HTMLButtonElement>('[aria-label="篩選「連結」圖層"]')!
    const state = handle.el.querySelector<HTMLSelectElement>('.sigil-layer-search-state-filter')!
    const ids = () => results().map((item) => item.dataset.layerResult)
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(handle.searchWithin('card')).toBe(true)
    query('報名')
    toggle.click()
    state.value = 'locked'
    state.dispatchEvent(new Event('change', { bubbles: true }))
    expect(ids()).toEqual(['link', 'note'])
    shortcut.click()
    expect(ids()).toEqual(['link'])
    i18n.setLocale('en')
    handle.refreshLocale()
    expect(shortcut.title).toBe('Filter by type “Link” (1)')
    shortcut.focus()
    handle.setCompact(true)
    expect(document.activeElement).toBe(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(group.hidden).toBe(true)
    handle.setCompact(false)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(group.hidden).toBe(false)
    expect(shortcut.getAttribute('aria-pressed')).toBe('true')
    shortcut.click()
    expect(filter.value).toBe('all')
    expect(state.value).toBe('locked')
    expect(input.value).toBe('報名')
    expect(ids()).toEqual(['link', 'note'])
  })

  it('窄版收合搜尋選項時保留篩選和結果，切回寬版後把焦點交還搜尋欄', () => {
    const { handle, input, query, choose, results, key, clear } = mount([
      {
        id: 'link',
        type: 'text',
        tagName: 'a',
        content: '預約名額',
        attributes: { href: '#book' },
      },
      { id: 'copy', type: 'text', tagName: 'p', content: '預約名額' },
    ])
    const toggle = handle.el.querySelector<HTMLButtonElement>('.sigil-layer-search-disclosure')!
    const options = document.getElementById(toggle.getAttribute('aria-controls')!)!
    expect(toggle.hidden).toBe(true)
    expect(options.hidden).toBe(false)

    handle.setCompact(true)
    expect(options.hidden).toBe(true)
    toggle.focus()
    toggle.click()
    expect(options.hidden).toBe(false)
    query('預約')
    choose('link')
    expect(toggle.textContent).toBe('篩選 (1)')
    expect(toggle.getAttribute('aria-description')).toBe('連結')
    key(toggle, 'Escape')
    expect(options.hidden).toBe(true)
    expect(results().map((item) => item.dataset.layerResult)).toEqual(['link'])
    expect(document.activeElement).toBe(toggle)

    handle.setCompact(false)
    expect(toggle.hidden).toBe(true)
    expect(options.hidden).toBe(false)
    expect(document.activeElement).toBe(input)
    handle.setCompact(true)
    clear.click()
    expect(toggle.textContent).toBe('篩選 (1)')
    expect(toggle.getAttribute('aria-description')).toBe('連結')
    expect(input.value).toBe('')
    expect(results().map((item) => item.dataset.layerResult)).toEqual(['link'])
  })

  it('可分別清除關鍵字與篩選，並保留容器範圍', () => {
    const { engine, handle, input, filter, choose, results, query, clear } = mount([
      {
        id: 'workshop',
        type: 'section',
        name: '工作坊',
        children: [
          {
            id: 'signup',
            type: 'text',
            tagName: 'a',
            content: '活動報名',
            locked: true,
            attributes: { href: '#book' },
          },
          {
            id: 'location',
            type: 'text',
            tagName: 'a',
            content: '交通資訊',
            locked: true,
            attributes: { href: '#map' },
          },
          { id: 'label', type: 'text', tagName: 'p', content: '活動報名' },
        ],
      },
      { id: 'outside', type: 'text', content: '活動報名' },
    ])
    const ids = () => results().map(({ dataset }) => dataset.layerResult)
    const state = handle.el.querySelector<HTMLSelectElement>('.sigil-layer-search-state-filter')!
    const reset = handle.el.querySelector<HTMLButtonElement>('.sigil-layer-search-reset-filters')!
    expect(reset.hidden).toBe(true)
    expect(handle.searchWithin('workshop')).toBe(true)
    expect(input.getAttribute('aria-describedby')).toBeTruthy()
    const before = engine.getTree()
    choose('link')
    state.value = 'locked'
    state.dispatchEvent(new Event('change', { bubbles: true }))
    query('活動報名')
    expect(ids()).toEqual(['signup'])
    clear.click()
    expect(input.value).toBe('')
    expect(clear.hidden).toBe(true)
    expect(filter.value).toBe('link')
    expect(state.value).toBe('locked')
    expect(ids()).toEqual(['signup', 'location'])
    expect(document.activeElement).toBe(input)

    query('活動報名')
    reset.click()
    expect(input.value).toBe('活動報名')
    expect(filter.value).toBe('all')
    expect(state.value).toBe('all')
    expect(ids()).toEqual(['signup', 'label'])
    expect(reset.hidden).toBe(true)
    expect(document.activeElement).toBe(filter)
    expect(engine.getTree()).toBe(before)
    expect(engine.canUndo()).toBe(false)
  })

  it('可將直接設定的圖層狀態與搜尋詞及元件類型一起使用', () => {
    const { handle, i18n, query, choose, results, key, input, tree } = mount([
      {
        id: 'hidden-group',
        type: 'section',
        name: '報名資料',
        hidden: true,
        children: [{ id: 'inherited', type: 'text', tagName: 'button', content: '報名' }],
      },
      {
        id: 'hidden-button',
        type: 'text',
        tagName: 'button',
        name: '報名按鈕',
        hidden: true,
        locked: true,
      },
      { id: 'mobile', type: 'text', name: '手機報名說明', hiddenOn: ['mobile'] },
    ])
    const state = handle.el.querySelector<HTMLSelectElement>('.sigil-layer-search-state-filter')!
    const ids = () => results().map((button) => button.dataset.layerResult)
    function select(value: string) {
      state.value = value
      state.dispatchEvent(new Event('change', { bubbles: true }))
    }
    select('hidden')
    expect(ids()).toEqual(['hidden-group', 'hidden-button'])
    choose('button')
    query('報名')
    expect(ids()).toEqual(['hidden-button'])
    expect(results()[0]?.getAttribute('aria-label')).toContain('已隱藏 · 已鎖定')
    select('locked')
    expect(ids()).toEqual(['hidden-button'])
    select('device')
    expect(ids()).toEqual([])
    choose('all')
    expect(ids()).toEqual(['mobile'])
    i18n.setLocale('en')
    handle.refreshLocale()
    expect(state.selectedOptions[0]?.textContent).toBe('Hidden by device')
    key(input, 'Escape')
    expect(state.value).toBe('all')
    expect(input.value).toBe('')
    expect(tree.hidden).toBe(false)
  })

  it('批次勾選依圖層身分保留，略過上層鎖定和新結果，失去連選起點時只切換當前列', () => {
    const item = (id: string): ComponentNode => ({ id, type: 'text', content: '場次' })
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'root',
          type: 'section',
          children: [
            item('first'),
            { id: 'parent', type: 'section', children: [item('second')] },
            item('third'),
            item('last'),
          ],
        },
      },
    })
    const box = document.createElement('div')
    document.body.append(box)
    const layers = createLayersPanel(engine, box, {
      searchable: true,
      headingOutline: true,
      collapsibleFilters: true,
    })
    cleanups.push(() => {
      layers.destroy()
      box.remove()
      engine.destroy()
    })
    const input = box.querySelector<HTMLInputElement>('.sigil-layer-search-input')!
    input.value = '場次'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    const toggle = box.querySelector<HTMLButtonElement>('[data-result-tool=choose]')!
    const batch = box.querySelector<HTMLButtonElement>('[data-result-tool=batch]')!
    const row = (id: string) => box.querySelector<HTMLButtonElement>(`[data-layer-result="${id}"]`)!
    const checked = () =>
      [...box.querySelectorAll<HTMLElement>('[data-layer-result][aria-checked=true]')].map(
        (el) => el.dataset.layerResult,
      )
    const extend = (id: string) =>
      row(id).dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }))
    toggle.click()
    const stable = row('third')
    row('second').click()
    expect(row('third')).toBe(stable)
    expect(checked()).toEqual(['first', 'third', 'last'])
    engine.insert('root', item('new'), 0)
    engine.update('parent', { locked: true })
    expect(row('second').getAttribute('aria-disabled')).toBe('true')
    row('second').click()
    expect(checked()).toEqual(['first', 'third', 'last'])
    extend('last')
    expect(checked()).toEqual(['first', 'third'])
    row('third').click()
    extend('first')
    expect(checked()).toEqual([])
    expect(batch.disabled).toBe(true)
    expect(engine.getSelection()).toBeNull()
    layers.setCompactSearch(true)
    expect(toggle.closest('[hidden]')).toBeNull()
    expect(checked()).toEqual([])
    layers.setCompactSearch(false)
    row('new').click()
    expect(checked()).toEqual(['new'])
    expect(batch.disabled).toBe(false)
    toggle.click()
    expect(row('third').hasAttribute('data-layer-match-excluded')).toBe(true)
    expect(row('new').hasAttribute('data-layer-match-excluded')).toBe(false)
  })

  it('可選取尚未展開的同層相符結果，並依現在的鎖定界線重新計算', () => {
    const candidates: ComponentNode[] = Array.from({ length: 35 }, (_, i) => ({
      id: `match-${i}`,
      type: 'text',
      content: `工作坊 ${i + 1}`,
    }))
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'root',
          type: 'section',
          children: [
            {
              id: 'booking',
              type: 'section',
              name: '報名資料',
              children: [
                { id: 'note', type: 'text', content: '閱讀說明' },
                ...candidates,
                { id: 'other', type: 'text', locked: true, content: '工作坊分類' },
                { id: 'out-of-range', type: 'text', content: '工作坊桌牌' },
              ],
            },
            { id: 'out-of-container', type: 'text', content: '工作坊通知' },
          ],
        },
      },
    })
    const box = document.createElement('div')
    document.body.append(box)
    const i18n = createI18n({ zh: {}, en: {} }, 'zh')
    const layers = createLayersPanel(engine, box, { searchable: true, headingOutline: true, i18n })
    const changed = vi.fn()
    const unsubscribe = layers.canvasSelection!.subscribe(changed)
    cleanups.push(() => {
      unsubscribe()
      layers.destroy()
      box.remove()
      engine.destroy()
    })
    engine.select('note')
    const input = box.querySelector<HTMLInputElement>('.sigil-layer-search-input')!
    input.value = '工作坊'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    const action = box.querySelector<HTMLButtonElement>('.sigil-layer-search-batch button')!
    expect(box.querySelectorAll('[data-layer-result]')).toHaveLength(30)
    expect(action.textContent).toBe('選取同層相符（35）')
    engine.update('match-34', { locked: true })
    expect(action.textContent).toBe('選取同層相符（34）')
    engine.select('out-of-container')
    expect(action.parentElement?.hidden).toBe(false)
    expect(box.querySelector('.sigil-layer-search-group')?.hasAttribute('hidden')).toBe(true)
    i18n.setLocale('en')
    expect(action.textContent).toBe('Select matching siblings (34)')
    const before = engine.getTree()
    input.focus()
    action.click()

    expect(changed.mock.lastCall![0].ids).toEqual(
      new Set(candidates.slice(0, 34).map(({ id }) => id)),
    )
    expect(engine.getSelection()).toBe('match-0')
    expect(box.querySelector('[role="tree"]')!.hasAttribute('hidden')).toBe(false)
    expect(engine.getTree()).toBe(before)
    box.querySelector<HTMLButtonElement>('.sigil-layer-reveal-back')!.click()
    expect(input.value).toBe('工作坊')
    expect(document.activeElement).toBe(action)
  })

  it('同名小節會顯示上層梯次，可用章節詞縮小範圍，單查章節只命中標題', () => {
    const sessions = ['上午梯次', '下午梯次'].flatMap((title, i) => [
      { id: 'session-' + i, type: 'text', tagName: 'h2', content: title },
      { id: 'detail-' + i, type: 'text', tagName: 'h3', content: '材料領取' },
      { id: 'cta-' + i, type: 'button', name: '預約名額', content: '預約名額' },
    ])
    const { query, results, choose, status, i18n, handle } = mount(sessions)
    query('預約名額')
    expect(
      results().map((row) => row.querySelector('.sigil-layer-search-section')?.textContent),
    ).toEqual(['章節 上午梯次 › 材料領取', '章節 下午梯次 › 材料領取'])
    query('下午梯次 預約名額')
    choose('button')
    expect(results()).toHaveLength(1)
    expect(results()[0]?.dataset.layerResult).toBe('cta-1')
    expect(results()[0]?.querySelector('.sigil-layer-search-section mark')?.textContent).toBe(
      '下午梯次',
    )
    i18n.setLocale('en')
    handle.refreshLocale()
    expect(results()[0]?.getAttribute('aria-label')).toContain('Section 下午梯次')
    query('材料領取')
    expect(results()).toHaveLength(0)
    choose('all')
    expect(status.textContent).toBe('Matches: 2')
    expect(results().map((row) => row.dataset.layerResult)).toEqual(['detail-0', 'detail-1'])
  })

  it('有自訂圖層名稱的行內組合標題可用完整章節文字直接找到', () => {
    const { query, results } = mount([
      {
        id: 'h',
        type: 'text',
        tagName: 'h2',
        name: '時段小標',
        children: [
          { id: 'a', type: 'text', content: '冬季' },
          { id: 'b', type: 'text', content: '木刻課' },
        ],
      },
      { id: 'reserve', type: 'button', name: '預約名額' },
    ])
    query('冬季木刻課')
    expect(results().map((row) => row.dataset.layerResult)).toEqual(['h'])
    expect(results()[0]?.querySelector('.sigil-layer-search-excerpt mark')?.textContent).toBe(
      '冬季木刻課',
    )
    query('冬季木刻課 預約名額')
    expect(results().map((row) => row.dataset.layerResult)).toEqual(['reserve'])
    expect(results()[0]?.querySelector('.sigil-layer-search-section')?.textContent).toBe(
      '章節 冬季木刻課',
    )
  })

  it('同名結果跨頁時首筆就有場次，唯一具名結果沿用原本的路徑', () => {
    const { choose, results, more } = mount([
      { id: 'start', type: 'text', tagName: 'h2', content: '第一梯次' },
      { id: 'first', type: 'button', name: '預約' },
      ...Array.from({ length: 30 }, (_, i) => ({
        id: 'tool-' + i,
        type: 'button',
        name: '工具 ' + i,
      })),
      { id: 'end', type: 'text', tagName: 'h2', content: '第二梯次' },
      { id: 'last', type: 'button', name: '預約' },
    ])
    choose('button')
    expect(results()).toHaveLength(30)
    expect(results()[0]!.getAttribute('aria-label')).toContain('章節 第一梯次')
    expect(results()[1]!.querySelector('.sigil-layer-search-section')).toBeNull()
    more.click()
    expect(results().at(-1)?.getAttribute('aria-label')).toContain('章節 第二梯次')
  })

  it('焦點直接切換定位，更新或重譯相同結果保留位置，移除與取消時清除', async () => {
    const { engine, handle, i18n, input, query, key, results, onPreviewLayer } = mount(
      ['one', 'two', 'three'].map((id) => ({ id, type: 'text', content: '報名' })),
    )
    engine.select('root')
    input.focus()
    query('報名')
    results()[0]!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    expect(onPreviewLayer).not.toHaveBeenCalled()
    key(input, 'ArrowDown')
    key(results()[0]!, 'ArrowDown')
    handle.refresh()
    i18n.setLocale('en')
    handle.refreshLocale()
    await Promise.resolve()
    expect(onPreviewLayer.mock.calls).toEqual([['one'], ['two']])
    expect(engine.getSelection()).toBe('root')
    expect(engine.canUndo()).toBe(false)
    engine.remove('two')
    handle.refresh()
    await Promise.resolve()
    expect(document.activeElement).toBe(results()[1])
    expect(onPreviewLayer.mock.calls).toEqual([['one'], ['two'], ['three']])
    key(results()[1]!, 'Escape')
    expect(onPreviewLayer.mock.calls.at(-1)).toEqual([null])
    expect(document.activeElement).toBe(input)
    expect(engine.getSelection()).toBe('root')
  })

  it('離開結果或隱藏面板取消定位，確認選取時保留位置，銷毀後不再通知', async () => {
    const { handle, engine, input, filter, query, key, results, onActivate, onPreviewLayer } =
      mount([{ id: 'cta', type: 'text', content: '報名' }])
    query('報名')
    results()[0]!.focus()
    filter.focus()
    expect(onPreviewLayer.mock.calls).toEqual([['cta'], [null]])
    results()[0]!.focus()
    handle.setVisible(false)
    expect(onPreviewLayer.mock.calls.at(-1)).toEqual([null])
    handle.setVisible(true)
    expect(onPreviewLayer.mock.calls.at(-1)).toEqual(['cta'])
    key(results()[0]!, 'Enter')
    await Promise.resolve()
    expect(onPreviewLayer.mock.calls.at(-1)).toEqual([null, { keepScroll: true }])
    expect(onActivate).toHaveBeenCalledExactlyOnceWith('cta')
    expect(engine.getSelection()).toBe('cta')
    expect(engine.canUndo()).toBe(false)
    input.focus()
    query('報名')
    results()[0]!.focus()
    handle.destroy()
    await Promise.resolve()
    expect(onPreviewLayer.mock.calls.slice(-2)).toEqual([['cta'], [null]])
  })

  it('定位不可見時在焦點列顯示說明，更新可見性或換列後清除，仍可按 Enter 選取', () => {
    const { engine, handle, query, key, input, status, i18n, results, onPreviewLayer } = mount(
      ['offscreen', 'onscreen'].map((id) => ({ id, type: 'text', content: '入場說明' })),
    )
    let hidden = true
    onPreviewLayer.mockImplementation((id) => id !== 'offscreen' || !hidden)
    query('入場')
    key(input, 'ArrowDown')
    const note = results()[0]!.querySelector('.sigil-layer-location-note')!
    expect(note.textContent).toBe('此元件目前無法在畫布上顯示。按 Enter 可選取圖層。')
    expect(results()[0]!.getAttribute('aria-describedby')).toBe(note.id)
    expect(status.textContent).toBe('找到 2 個圖層')
    i18n.setLocale('en')
    handle.refreshLocale()
    expect(note.textContent).toBe('Currently hidden. Press Enter to select this layer.')
    expect(note.parentElement).toBe(results()[0])
    hidden = false
    handle.refresh(true)
    expect(results()[0]!.hasAttribute('aria-describedby')).toBe(false)
    expect(note.isConnected).toBe(false)
    hidden = true
    handle.refresh(true)
    key(results()[0]!, 'ArrowDown')
    expect(note.isConnected).toBe(false)
    key(results()[1]!, 'ArrowUp')
    expect(note.parentElement).toBe(results()[0])
    key(results()[0]!, 'Enter')
    expect(engine.getSelection()).toBe('offscreen')
    expect(note.isConnected).toBe(false)
  })

  it('同名結果讀出類型和連結目的地，可依網址、標題層級與類型查找', () => {
    const named = { type: 'text', name: '報名', content: '報名' }
    const { query, results, choose, filter, handle, i18n } = mount([
      { ...named, id: 'one', tagName: 'h2' },
      { ...named, id: 'two', tagName: 'a', attributes: { href: '/signup' } },
      { ...named, id: 'three', tagName: 'a', attributes: { href: '#evening' } },
      { ...named, id: 'four', tagName: 'button' },
    ])
    query('報名')
    expect(results().map((button) => button.getAttribute('aria-label'))).toEqual([
      '報名 · 標題 H2 · 活動頁',
      '報名 · 連結 · 活動頁 · /signup',
      '報名 · 連結 · 活動頁 · #evening',
      '報名 · 按鈕 · 活動頁',
    ])
    const links = filter.querySelector('option[value="link"]')!
    choose('link')
    expect(links.textContent).toBe('連結 (2)')
    expect(filter.querySelector('option[value="all"]')?.textContent).toBe('全部類型 (4)')
    query('ＥＶＥＮＩＮＧ')
    expect(results()).toHaveLength(1)
    expect(results()[0]!.querySelector('.sigil-layer-search-excerpt mark')?.textContent).toBe(
      'evening',
    )
    i18n.setLocale('en')
    handle.refreshLocale()
    expect(filter.querySelector('option[value="link"]')).toBe(links)
    expect(links.textContent).toBe('Link (1)')
    expect(results()[0]!.getAttribute('aria-label')).toContain('Link')
    choose('all')
    query('heading h2')
    expect(results().map((result) => result.dataset.layerResult)).toEqual(['one'])
  })

  it('只選類型可翻頁，文件改變會重新分類，清除後回到樹狀圖', () => {
    const {
      engine,
      handle,
      choose,
      filter,
      status,
      results,
      more,
      query,
      key,
      input,
      tree,
      clear,
    } = mount(
      Array.from({ length: 31 }, (_, i) => ({
        id: 'signup-' + i,
        type: 'text',
        tagName: 'a',
        attributes: { href: '#form-' + i },
      })),
    )
    choose('link')
    expect(input.value).toBe('')
    expect(results()).toHaveLength(30)
    expect(status.textContent).toBe('找到 31 個圖層')
    expect(clear.hidden).toBe(true)
    more.click()
    expect(document.activeElement).toBe(results()[30])
    engine.update('signup-30', { removeAttributes: ['href'] })
    handle.refresh()
    expect(results()).toHaveLength(30)
    expect(document.activeElement).toBe(results()[29])
    expect(filter.querySelector('option[value="text"]')?.textContent).toBe('文字 (1)')
    choose('image')
    expect(status.textContent).toBe('找不到符合的圖層')
    expect(tree.hidden).toBe(true)
    query('form')
    query('')
    expect(filter.value).toBe('image')
    expect(key(filter, 'Escape')).toBe(true)
    expect(filter.value).toBe('image')
    key(input, 'Escape')
    expect(tree.hidden).toBe(false)
    expect(filter.value).toBe('all')
    expect(filter.querySelector('option[value="link"]')?.textContent).toBe('連結')
    expect(engine.getSelection()).toBeNull()
  })

  it('同名連結以內文命中時仍可讀出各自的完整網址', () => {
    const base = '/registration/' + 'workshop/'.repeat(10)
    const links = ['morning', 'evening'].map((slot) => ({
      id: slot,
      name: '主要行動',
      type: 'text',
      tagName: 'a',
      content: '填寫報名表',
      attributes: { href: base + slot },
    }))
    const { query, results } = mount(links)
    query('報名表')
    expect(results()).toHaveLength(2)
    for (const [index, row] of results().entries()) {
      const href = links[index]!.attributes.href
      expect(row.getAttribute('aria-label')).toBe('主要行動 · 連結 · 活動頁 · 填寫報名表 · ' + href)
      expect(row.querySelector('mark')?.textContent).toBe('報名表')
      expect(row.lastElementChild?.getAttribute('title')).toBe(href)
      expect(row.lastElementChild?.textContent).toContain('…')
      expect(row.lastElementChild?.textContent?.endsWith(links[index]!.id)).toBe(true)
    }
  })

  it('搜尋暫時隱藏時延後重算，重新顯示才更新目前頁數內的結果', () => {
    const { engine, getTree, handle, query, more, results, input, status } = mount(
      Array.from({ length: 35 }, (_, index) => ({
        id: 'item-' + index,
        type: 'text',
        content: '入場',
      })),
    )
    query('入場')
    more.click()
    expect(results()).toHaveLength(35)
    handle.setVisible(false)
    getTree.mockClear()
    engine.update('item-34', { content: '散場' })
    handle.refresh()
    handle.refreshLocale()
    expect(getTree).not.toHaveBeenCalled()
    expect(results()).toHaveLength(35)
    handle.setVisible(true)
    expect(getTree).toHaveBeenCalledTimes(1)
    expect(input.value).toBe('入場')
    expect(results()).toHaveLength(34)
    expect(status.textContent).toContain('34')
    handle.setVisible(true)
    expect(getTree).toHaveBeenCalledTimes(1)
  })

  it('不輸入關鍵字時不走訪文件，瀏覽匹配與清除不會變更選取及歷史', () => {
    const { engine, getTree, handle, input, results, query, clear, tree, onActivate } = mount([
      { id: 'label', type: 'text', content: '未公開的場次', hidden: true, locked: true },
    ])
    handle.refresh()
    handle.refreshLocale()
    query('   ')
    expect(getTree).not.toHaveBeenCalled()
    engine.select('root')
    query('未公開')
    expect(tree.hidden).toBe(true)
    expect(results().map((el) => el.dataset.layerResult)).toEqual(['label'])
    expect(engine.getSelection()).toBe('root')
    clear.click()
    expect(onActivate).not.toHaveBeenCalled()
    expect(engine.canUndo()).toBe(false)
    expect(tree.hidden).toBe(false)
    expect(document.activeElement).toBe(input)
    expect(results()).toHaveLength(0)
    getTree.mockClear()
    handle.refresh()
    expect(getTree).not.toHaveBeenCalled()
  })

  it('以多個詞查找巢狀同名元件、標籤、短碼、內部 id、HTML id 與圖片替代文字', () => {
    const suffix = '購票後會收到 <em>VIP</em> 通知'
    const chapters: ComponentNode[] = ['入場', '散場'].map((name, index) => ({
      id: 's-' + index,
      type: 'section',
      name,
      children: [
        {
          id: 'label-' + index,
          name: '時間',
          type: 'text',
          tagName: 'h3',
          content: '開放說明。'.repeat(28) + suffix,
        },
      ],
    }))
    const { query, results, tree } = mount([
      ...chapters,
      {
        id: 'photo-5',
        name: '場地',
        type: 'image',
        attributes: { alt: 'Sunset 照片', id: 'Studio-Entry' },
      },
      {
        id: 'ticket',
        name: '購票表單',
        type: 'shortcode',
        shortcode: { name: 'EventTickets', props: {} },
      },
    ])
    query('vIp   H３')
    expect(results()).toHaveLength(2)
    expect(results()[0]?.textContent).toContain('活動頁 › 入場')
    expect(results()[1]?.textContent).toContain('活動頁 › 散場')
    expect(results()[1]?.querySelector('em')).toBeNull()
    expect(results()[1]?.querySelector('.sigil-layer-search-excerpt')?.textContent).toContain(
      '<em>VIP</em> 通知',
    )
    for (const phrase of ['#studio-entry', 'Ｓｕｎｓｅｔ image', 'PHOTO-5', '場地']) {
      query(phrase)
      expect(results().map((item) => item.dataset.layerResult)).toEqual(['photo-5'])
    }
    query('eventtickets')
    expect(results().map((item) => item.dataset.layerResult)).toEqual(['ticket'])
    expect(tree.hidden).toBe(true)
  })

  it('使用父層名稱縮小收合分支內的同名結果，單查分支仍只列出分支本身', () => {
    const children = ['頁首', '頁尾'].map((name, index) => ({
      id: 'section-' + index,
      type: 'section',
      name,
      children: [{ id: 'title-' + index, type: 'text', name: '標題' }],
    }))
    const engine = createEngine({
      doc: { version: 1, root: { id: 'page', name: '活動頁', type: 'section', children } },
    })
    const box = document.createElement('div')
    document.body.append(box)
    const layers = createLayersPanel(engine, box, { searchable: true })
    cleanups.push(() => {
      layers.destroy()
      engine.destroy()
      box.remove()
    })
    const row = (id: string) =>
      box.querySelector<HTMLElement>('[role="treeitem"][data-layer-id="' + id + '"]')
    row('section-1')!.querySelector<HTMLButtonElement>('[data-layer-action="toggle"]')!.click()
    expect(row('title-1')).toBeNull()
    const input = box.querySelector('input')!
    const search = (value: string) => {
      input.value = value
      input.dispatchEvent(new Event('input', { bubbles: true }))
      return [...box.querySelectorAll<HTMLButtonElement>('[data-layer-result]')].map(
        (el) => el.dataset.layerResult,
      )
    }
    expect(search('標題')).toEqual(['title-0', 'title-1'])
    expect(search('頁尾')).toEqual(['section-1'])
    expect(search('頁尾 標題')).toEqual(['title-1'])
    const button = box.querySelector<HTMLButtonElement>('[data-layer-result]')!
    expect(button.querySelector('.sigil-layer-search-path mark')?.textContent).toBe('頁尾')
    expect(row('title-1')).toBeNull()
    button.click()
    expect(row('title-1')?.getAttribute('aria-selected')).toBe('true')
  })

  it('在名稱、祖先路徑和摘要標出原始字元，多組或重疊詞不會改寫可讀文字', () => {
    const content = 'VIP 與 ｖｉｐ，請到 Cafe\u0301 以 ﬃ 取票。'
    const { query, results } = mount([
      {
        id: 'box',
        name: 'Studio 場地',
        type: 'section',
        children: [{ id: 'ticket', type: 'text', name: 'ＶＩＰ Studio', content }],
      },
    ])
    query('vip studio café ffi 取票')
    expect(results()).toHaveLength(1)
    const button = results()[0]!
    const marks = (section: string) =>
      [...button.querySelectorAll('.sigil-layer-search-' + section + ' mark')].map(
        (mark) => mark.textContent,
      )
    expect(marks('name')).toEqual(['ＶＩＰ', 'Studio'])
    expect(marks('path')).toEqual(['Studio'])
    expect(marks('excerpt')).toEqual(['VIP', 'ｖｉｐ', 'Cafe\u0301', 'ﬃ', '取票'])
    expect(button.querySelector('.sigil-layer-search-excerpt')!.textContent).toBe(content)
    expect(button.getAttribute('aria-label')).toBe(
      'ＶＩＰ Studio · 文字 · 活動頁 › Studio 場地 · ' + content,
    )
    query('stu tud')
    const overlapping = results().find((result) => result.dataset.layerResult === 'ticket')!
    expect(overlapping.querySelector('.sigil-layer-search-name mark')!.textContent).toBe('Stud')
    expect(overlapping.querySelector('.sigil-layer-search-name')!.textContent).toBe('ＶＩＰ Studio')
  })

  it('窄欄摘要在首行附近顯示尾端命中字，也涵蓋未達摘要截斷長度的文字', () => {
    const { query, results } = mount(
      ['WorkshopPrintmaking'.repeat(3), 'WorkshopPrintmaking'.repeat(10), 'ﬃ'.repeat(40)].map(
        (prefix, index) => ({
          id: 'equipment-' + index,
          type: 'text',
          name: '工具說明',
          content: prefix + '，現場提供油墨滾筒。',
        }),
      ),
    )
    query('油墨滾筒')
    expect(results()).toHaveLength(3)
    for (const result of results()) {
      const preview = result.querySelector('.sigil-layer-search-excerpt')!.textContent!
      expect(preview.split('油墨滾筒')[0]!.length).toBeLessThanOrEqual(7)
      expect(preview).toContain('油墨滾筒。')
    }
  })

  it('一次顯示三十項，載入更多後可用鍵盤選取；組字和 Escape 不觸發選取', () => {
    const { input, results, query, status, more, key, row, tree, onActivate } = mount(
      Array.from({ length: 68 }, (_, i) => ({
        id: 'id-' + i,
        type: 'text',
        name: '場次',
        content: '第' + i + '場',
      })),
    )
    input.focus()
    input.dispatchEvent(new Event('compositionstart'))
    query('場')
    expect(key(input, 'Enter')).toBe(true)
    expect(results()).toHaveLength(0)
    input.dispatchEvent(new Event('compositionend'))
    expect(results()).toHaveLength(30)
    expect(status.textContent).toBe('找到 68 個圖層')
    expect(key(input, 'Escape', { isComposing: true })).toBe(true)
    expect(input.value).toBe('場')
    key(input, 'ArrowDown')
    expect(document.activeElement).toBe(results()[0])
    key(results()[0]!, 'ArrowDown')
    expect(document.activeElement).toBe(results()[1])
    key(results()[1]!, 'Escape')
    expect(onActivate).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(input)
    expect(input.value).toBe('')
    query('場')
    key(results()[29]!, 'ArrowDown')
    expect(document.activeElement).toBe(more)
    key(more, 'ArrowUp')
    expect(document.activeElement).toBe(results()[29])
    more.click()
    expect(results()).toHaveLength(60)
    expect(document.activeElement).toBe(results()[30])
    more.click()
    expect(results()).toHaveLength(68)
    expect(more.hidden).toBe(true)
    expect(document.activeElement).toBe(results()[60])
    key(results()[60]!, 'Enter')
    expect(onActivate).toHaveBeenCalledExactlyOnceWith('id-60')
    expect(document.activeElement).toBe(row)
    expect(tree.hidden).toBe(false)
    expect(input.value).toBe('')
  })

  it('文件及語系變更後焦點保留於相同結果，當結果被移除時可繼續搜尋', () => {
    const { engine, handle, i18n, input, results, query, key, status, onActivate } = mount([
      { id: 'one', type: 'text', content: '公告日程' },
      { id: 'two', type: 'text', content: '活動日程' },
    ])
    query('日程')
    results()[1]!.focus()
    engine.remove('one')
    handle.refresh()
    expect(document.activeElement?.getAttribute('data-layer-result')).toBe('two')
    i18n.setLocale('en')
    handle.refreshLocale()
    expect(status.textContent).toBe('Matches: 1')
    const old = results()[0]!
    engine.remove('two')
    old.click()
    expect(onActivate).not.toHaveBeenCalled()
    expect(input.getAttribute('aria-label')).toBe('Search layers')
    expect(document.activeElement).toBe(input)
    expect(status.textContent).toBe('No layers')
    expect(key(input, 'Enter')).toBe(false)
    expect(onActivate).not.toHaveBeenCalled()
    handle.destroy()
    query('日程')
    key(input, 'Enter')
    old.click()
    expect(onActivate).not.toHaveBeenCalled()
  })
})
