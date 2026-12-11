import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEngine, createI18n, type ComponentNode, type I18n } from '@cluion/sigil-core'
import { openReorderDialog } from '../src/reorder-dialog.js'
import { canReorderChildren } from '../src/reorder-children.js'

const cleanups: (() => void)[] = []
afterEach(() => {
  for (const close of cleanups.splice(0)) close()
})
const child = (id: string, name = id): ComponentNode => ({ type: 'text', id, content: name })
const defaultChildren = [
  child('hours', '開放時間'),
  child('date', '日期'),
  child('place', '地點'),
  child('signup', '報名'),
]

it('rejects a layer selection that crosses a protected sibling', () => {
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        type: 'section',
        id: 'page',
        children: [
          child('first'),
          child('second'),
          { ...child('locked'), locked: true },
          child('fourth'),
        ],
      },
    },
  })
  engine.select('second')
  const onClose = vi.fn()
  const close = openReorderDialog({
    engine,
    id: 'page',
    batch: { parentId: 'page', anchorId: 'second', ids: ['second', 'fourth'] },
    onClose,
  })
  cleanups.push(() => {
    close()
    engine.destroy()
  })
  expect(document.querySelector('.sigil-reorder-dialog')).toBeNull()
  expect(engine.getSelection()).toBe('second')
  expect(onClose).toHaveBeenCalledOnce()
})

it('checks frame risk against the full child order when reordering a chapter', () => {
  const root: ComponentNode = {
    id: 'page',
    type: 'root',
    children: [
      { ...child('title'), tagName: 'h1' },
      { ...child('first'), tagName: 'h2' },
      { ...child('first-note'), tagName: 'p' },
      { ...child('second'), tagName: 'h2' },
      { ...child('second-note'), tagName: 'p' },
      { ...child('after'), tagName: 'h1' },
    ],
  }
  const engine = createEngine({ doc: { version: 1, root } })
  engine.select('second-note')
  const mayReloadFrames = vi.fn(() => true)
  const close = openReorderDialog({
    engine,
    id: 'page',
    section: { headingId: 'second', selectionId: 'second-note' },
    mayReloadFrames,
  })
  cleanups.push(() => {
    close()
    engine.destroy()
  })
  const dialog = document.querySelector('.sigil-reorder-dialog')!
  dialog.querySelector<HTMLButtonElement>('button[data-caption="earlier"]')!.click()
  expect(mayReloadFrames).toHaveBeenLastCalledWith([
    'title',
    'second',
    'second-note',
    'first',
    'first-note',
    'after',
  ])
  expect(dialog.querySelector('.sigil-reorder-frame-notice')?.textContent).toContain(
    '內嵌頁面重新載入',
  )
  expect(engine.getTree()).toEqual(root)
})

function setup(
  children = defaultChildren,
  i18n?: I18n,
  mayReloadFrames?: (ids: readonly string[]) => boolean,
  tagName?: string,
  albumPhoto?: { imageId: string; figureId: string },
) {
  const container: ComponentNode = {
    id: 'info',
    type: 'section',
    tagName,
    name: '活動資訊',
    children,
  }
  const engine = createEngine({
    doc: { version: 1, root: { type: 'root', id: 'page', children: [container] } },
  })
  engine.select(albumPhoto?.imageId ?? 'info')
  const trigger = document.createElement('button')
  document.body.append(trigger)
  trigger.focus()
  const onClose = vi.fn()
  const close = openReorderDialog({
    engine,
    id: 'info',
    trigger,
    i18n,
    mayReloadFrames,
    onClose,
    albumPhoto,
  })
  cleanups.push(() => {
    close()
    trigger.remove()
    engine.destroy()
  })
  const dialog = document.querySelector<HTMLDialogElement>('.sigil-reorder-dialog')!
  const list = dialog.querySelector<HTMLElement>('[role=listbox]')!
  const button = (key: string) =>
    dialog.querySelector<HTMLButtonElement>('button[data-caption="' + key + '"]')!
  const rows = () =>
    [...list.querySelectorAll<HTMLElement>('[role=option]')].map((el) => el.dataset.childId!)
  const active = () =>
    document.getElementById(list.getAttribute('aria-activedescendant')!)?.dataset.childId
  const key = (key: string, altKey = false) =>
    list.dispatchEvent(
      new KeyboardEvent('keydown', { key, altKey, bubbles: true, cancelable: true }),
    )
  const select = (id: string) =>
    list.querySelector<HTMLElement>('[data-child-id="' + id + '"]')!.click()
  const persisted = () => engine.getTree().children![0]!.children!.map((n) => n.id)
  const find = (query: string) => {
    const input = dialog.querySelector<HTMLInputElement>('input')!
    input.value = query
    input.dispatchEvent(new Event('input', { bubbles: true }))
    return input
  }
  return {
    engine,
    trigger,
    onClose,
    dialog,
    list,
    button,
    rows,
    active,
    key,
    select,
    persisted,
    find,
  }
}
describe('排列子元件', () => {
  it('依自然名稱排序目前未鎖定區段，同名項目維持位置順序', () => {
    const ui = setup([
      child('before', '場次 20'),
      { ...child('left'), locked: true },
      child('ten', '場次 10'),
      child('second-a', '場次 2'),
      child('second-b', '場次 2'),
      { ...child('right'), locked: true },
      child('after', '場次 1'),
    ])
    const initial = ui.rows()
    const sorting = ui.dialog.querySelector<HTMLDetailsElement>('.sigil-reorder-sort')!
    ui.select('before')
    expect(sorting.hidden).toBe(true)
    ui.select('ten')
    expect(sorting.hidden).toBe(false)
    sorting.open = true
    expect(sorting.textContent).toContain('排序目前未鎖定區段的 3 項')
    ui.button('sort_ascending').click()
    const ascending = ['before', 'left', 'second-a', 'second-b', 'ten', 'right', 'after']
    expect(ui.rows()).toEqual(ascending)
    expect(ui.persisted()).toEqual(initial)
    expect(ui.active()).toBe('ten')
    ui.button('sort_ascending').click()
    expect(ui.dialog.querySelector('[role=status]')?.textContent).toBe('目前順序已符合。')
    ui.button('undo').click()
    expect(ui.rows()).toEqual(initial)
    expect(ui.button('undo').disabled).toBe(true)
    ui.button('redo').click()
    ui.button('sort_descending').click()
    expect(ui.rows()).toEqual(initial)
    ui.button('undo').click()
    ui.button('apply').click()
    expect(ui.persisted()).toEqual(ascending)
    ui.engine.undo()
    expect(ui.persisted()).toEqual(initial)
  })

  function figure(id: string, alt: string, caption = ''): ComponentNode {
    return {
      id,
      type: 'section',
      tagName: 'figure',
      name: '工作坊紀錄',
      children: [
        {
          id: id + '-img',
          type: 'image',
          attributes: { src: '/media/' + id + '.webp?token=private-query', alt },
        },
        ...(caption
          ? [{ id: id + '-caption', type: 'text', tagName: 'figcaption', content: caption }]
          : []),
      ],
    }
  }

  it('從照片開啟時對準該圖，短相簿可用圖說、替代文字、檔名與原圖層名稱搜尋', () => {
    const caption = '字'.repeat(100) + '紙張對位'
    const ui = setup(
      [
        figure('table', '木刻工作台'),
        figure('proof', '學員壓住紙角', caption),
        figure('ink', '試調油墨'),
      ],
      undefined,
      undefined,
      undefined,
      { figureId: 'proof', imageId: 'proof-img' },
    )
    expect(ui.dialog.querySelector('h2')?.textContent).toBe('排列相簿照片')
    expect(ui.active()).toBe('proof')
    expect(ui.engine.getSelection()).toBe('proof-img')
    const search = ui.find('紙張對位')
    expect(search.parentElement!.hidden).toBe(false)
    expect(ui.rows()).toEqual(['proof'])
    expect(ui.list.querySelector('mark')?.textContent).toBe('紙張對位')
    for (const term of ['學員壓住', 'PrOoF.webp']) {
      ui.find(term)
      expect(ui.rows()).toEqual(['proof'])
      expect(ui.list.querySelector('mark')?.textContent?.toLowerCase()).toBe(term.toLowerCase())
    }
    ui.find('private-query')
    expect(ui.rows()).toEqual([])
    ui.find('工作坊紀錄')
    expect(ui.rows()).toEqual(['table', 'proof', 'ink'])
    ui.select('proof')
    const original = ui.engine.getTree().children![0]!.children![1]
    ui.button('first').click()
    ui.button('apply').click()
    expect(ui.engine.getTree().children![0]!.children![0]).toBe(original)
    expect(ui.engine.getSelection()).toBe('proof-img')
    ui.engine.undo()
    expect(ui.persisted()).toEqual(['table', 'proof', 'ink'])
    expect(ui.engine.getSelection()).toBe('proof-img')
  })
  it('搜尋包含格式化子元件的完整圖說，但不會使用隱藏與宿主擁有的文字', () => {
    const photo = figure('woodblock', '工作台', '壓印。')
    const caption = photo.children![1]!
    caption.children = [
      { id: 'steps', type: 'element', tagName: 'strong', content: '長'.repeat(140) + '乾燥' },
      { id: 'proof', type: 'text', tagName: 'span', content: '校對' },
      { id: 'private', type: 'element', tagName: 'p', hidden: true, content: '備課文字' },
      { id: 'opaque', type: 'rich-text', tagName: 'div', content: '內部資料' },
    ]
    const ui = setup([photo, figure('ink', '墨輥')])
    ui.find('乾燥校對')
    expect(ui.rows()).toEqual(['woodblock'])
    expect(ui.list.querySelector('mark')?.textContent).toBe('乾燥校對')
    for (const hidden of ['備課文字', '內部資料']) {
      ui.find(hidden)
      expect(ui.rows()).toEqual([])
    }
  })
  it('保持原順序與圖片選取但來源圖改歸另一個 figure 時，草稿不能套用', () => {
    const first = figure('one', '第一張')
    const second = figure('two', '第二張')
    const ui = setup([first, second], undefined, undefined, undefined, {
      figureId: 'two',
      imageId: 'two-img',
    })
    ui.button('first').click()
    ui.engine.update('info', {
      children: [
        { ...first, children: second.children },
        { ...second, children: first.children },
      ],
    })
    const tree = ui.engine.getTree()
    ui.button('apply').click()
    expect(ui.engine.getTree()).toBe(tree)
    expect(ui.dialog.querySelector('[role=alert]')?.textContent).toContain('重新確認')
  })
  it('distinguishes list items that share a template layer name by their actual content', () => {
    const entries = ['報名', '領取材料'].map((content, index) => ({
      id: String(index),
      type: 'text',
      tagName: 'li',
      name: '步驟',
      content,
    }))
    const ui = setup(entries, undefined, undefined, 'ol')
    ui.find('領取材料')
    expect(ui.rows()).toEqual(['1'])
    expect(ui.list.querySelector('[role=option]')!.textContent).toContain('領取材料')
  })

  it('整理多個元件的草稿後一次套用，保留選取容器，一步復原及重做', () => {
    const ui = setup()
    const before = ui.engine.getTree()
    expect(document.activeElement).toBe(ui.list)
    expect(ui.button('apply').disabled).toBe(true)
    ui.key('End')
    ui.key('ArrowUp', true)
    ui.key('Home', true)
    expect(ui.active()).toBe('signup')
    expect(ui.dialog.querySelector('[role=status]')?.textContent).toContain('第 1 項，共 4 項')
    ui.select('date')
    ui.button('earlier').click()
    expect(ui.rows()).toEqual(['signup', 'date', 'hours', 'place'])
    expect(ui.engine.getTree()).toBe(before)
    expect(ui.persisted()).toEqual(['hours', 'date', 'place', 'signup'])
    ui.button('apply').click()
    expect(ui.persisted()).toEqual(['signup', 'date', 'hours', 'place'])
    expect(ui.engine.getSelection()).toBe('info')
    expect(ui.onClose).toHaveBeenCalledExactlyOnceWith('info')
    expect(document.activeElement).toBe(ui.trigger)
    ui.engine.undo()
    expect(ui.engine.getTree()).toEqual(before)
    expect(ui.engine.canUndo()).toBe(false)
    ui.engine.redo()
    expect(ui.persisted()).toEqual(['signup', 'date', 'hours', 'place'])
  })
  it('取消不建立歷程；回到原順序時無法套用，鎖定兩側能獨立調整', () => {
    const lock = { ...child('lock'), locked: true }
    const ui = setup([child('a'), child('b'), lock, child('c'), child('d')])
    ui.key('End', true)
    expect(ui.active()).toBe('a')
    expect(ui.rows()).toEqual(['b', 'a', 'lock', 'c', 'd'])
    expect(ui.button('later').disabled).toBe(true)
    ui.key('Home', true)
    expect(ui.button('apply').disabled).toBe(true)
    ui.select('lock')
    expect(ui.button('last').disabled).toBe(true)
    expect(ui.list.querySelector('[aria-selected=true]')?.textContent).toContain('已鎖定')
    ui.select('d')
    ui.key('Home', true)
    expect(ui.rows()).toEqual(['a', 'b', 'lock', 'd', 'c'])
    ui.key('Escape')
    expect(ui.engine.canUndo()).toBe(false)
    expect(ui.onClose).toHaveBeenCalledExactlyOnceWith(undefined)
    expect(document.activeElement).toBe(ui.trigger)
  })
  it('逐步復原試排會更新套用狀態與內嵌頁面提醒，重新移動會捨棄重做', () => {
    const ui = setup(defaultChildren, undefined, (ids) => ids.at(0) === 'signup')
    const original = ui.persisted()
    const notice = ui.dialog.querySelector<HTMLElement>('.sigil-reorder-frame-notice')!
    const undo = ui.button('undo')
    const redo = ui.button('redo')
    expect(undo.disabled).toBe(true)
    expect(redo.disabled).toBe(true)
    ui.select('signup')
    ui.button('first').click()
    expect(notice.hidden).toBe(false)
    undo.click()
    expect(ui.rows()).toEqual(original)
    expect(ui.button('apply').disabled).toBe(true)
    expect(notice.hidden).toBe(true)
    redo.click()
    expect(ui.rows()).toEqual(['signup', 'hours', 'date', 'place'])
    expect(notice.hidden).toBe(false)
    undo.click()
    ui.button('earlier').click()
    expect(redo.disabled).toBe(true)
    expect(ui.rows()).toEqual(['hours', 'date', 'signup', 'place'])
    expect(ui.persisted()).toEqual(original)
    expect(ui.engine.canUndo()).toBe(false)
  })
  it.each(['insert', 'lock', 'order'] as const)(
    '同一回合宿主變更 %s 時，舊草稿不能覆蓋更新',
    (change) => {
      const ui = setup()
      ui.key('End', true)
      if (change === 'insert') ui.engine.insert('info', child('new'), 1)
      if (change === 'lock') ui.engine.update('place', { locked: true })
      if (change === 'order') ui.engine.move('date', 'info', 0)
      const current = ui.engine.getTree()
      ui.button('apply').click()
      expect(ui.engine.getTree()).toBe(current)
      expect(ui.dialog.querySelector('[role=alert]')?.textContent).toContain('重新確認')
      expect(ui.button('apply').disabled).toBe(true)
      ui.key('Home', true)
      expect(ui.engine.getTree()).toBe(current)
      ui.button('cancel').click()
      expect(ui.dialog.isConnected).toBe(false)
    },
  )
  it('宿主在套用中選取其他元件時，保留新的選取', () => {
    const ui = setup()
    ui.key('End', true)
    let reacting = false
    ui.engine.subscribe((event) => {
      if (event.type === 'tree' && !reacting) {
        reacting = true
        ui.engine.select('signup')
      }
    })
    ui.button('apply').click()
    expect(ui.engine.getSelection()).toBe('signup')
    expect(ui.persisted().at(-1)).toBe('hours')
    expect(ui.onClose).toHaveBeenCalledExactlyOnceWith(undefined)
  })
  it('來源所在的祖先變成不可編輯或觸發器失效時，舊草稿無法送出', async () => {
    const ui = setup()
    ui.key('End', true)
    ui.engine.update('page', { locked: true })
    await Promise.resolve()
    expect(ui.button('apply').disabled).toBe(true)
    expect(ui.engine.getTree().children![0]!.children![0]!.id).toBe('hours')
    ui.button('cancel').click()
    const another = setup()
    another.key('End', true)
    another.trigger.setAttribute('inert', '')
    another.button('apply').click()
    expect(another.dialog.isConnected).toBe(false)
    expect(another.engine.canUndo()).toBe(false)
  })
  it('名稱更新可繼續草稿，選取變更關閉對話框', async () => {
    const ui = setup()
    ui.key('End', true)
    ui.engine.update('hours', { name: '營業時間' })
    await Promise.resolve()
    expect(ui.list.querySelector('[aria-selected=true]')?.textContent).toContain('營業時間')
    expect(ui.rows().at(-1)).toBe('hours')
    expect(ui.button('apply').disabled).toBe(false)
    ui.engine.select('place')
    expect(ui.dialog.isConnected).toBe(false)
    expect(ui.persisted()[0]).toBe('hours')
  })
  it('大量子元件分頁、搜尋、鍵盤及切換語系都保留實際位置', () => {
    const i18n = createI18n({ en: { 'reorder.title': 'Arrange content' }, zh: {} }, 'en')
    const nodes = Array.from({ length: 5000 }, (_, i) => child('id-' + i, '列 ' + i))
    const ui = setup(nodes, i18n)
    expect(ui.dialog.querySelector('h2')?.textContent).toBe('Arrange content')
    expect(ui.rows()).toHaveLength(40)
    ui.button('next').click()
    expect(ui.active()).toBe('id-40')
    expect(ui.rows()[0]).toBe('id-40')
    ui.key('End')
    expect(ui.active()).toBe('id-4999')
    ui.find('ＩＤ-４９９８')
    expect(ui.rows()).toEqual(['id-4998'])
    expect(ui.active()).toBe('id-4998')
    expect(ui.list.querySelector('[role=option]')?.getAttribute('aria-posinset')).toBe('4999')
    expect(ui.list.querySelector('[role=option]')?.getAttribute('aria-setsize')).toBe('5000')
    ui.key('Home', true)
    expect(ui.rows()).toHaveLength(40)
    expect(ui.rows()[0]).toBe('id-4998')
    i18n.setLocale('zh')
    expect(ui.dialog.querySelector('h2')?.textContent).toBe('排列子元件')
    expect(ui.active()).toBe('id-4998')
    ui.button('apply').click()
    expect(ui.persisted().slice(0, 3)).toEqual(['id-4998', 'id-0', 'id-1'])
  })
  it('大量元件可直接輸入草稿位置，維持同一側的鎖定邊界並核對相鄰列', () => {
    const ui = setup(
      Array.from({ length: 100 }, (_, i) => ({ ...child('n' + i), locked: i === 49 })),
    )
    const input = ui.dialog.querySelector<HTMLInputElement>('[type=number]')!
    const enter = (value: string) => {
      input.value = value
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
    ui.find('n99')
    expect(ui.active()).toBe('n99')
    expect(input.min).toBe('51')
    expect(input.max).toBe('100')
    expect(input.placeholder).toBe('100')
    expect(document.getElementById(input.getAttribute('aria-describedby')!)?.textContent).toContain(
      '51 到 100',
    )
    for (const bad of ['49', '65.5', '101']) {
      enter(bad)
      expect(input.getAttribute('aria-invalid')).toBe('true')
      expect(
        document.getElementById(input.getAttribute('aria-describedby')!)?.textContent,
      ).toContain('51 到 100')
      expect(ui.button('go').disabled).toBe(true)
    }
    enter('66')
    expect(ui.button('go').disabled).toBe(false)
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    )
    const index = ui.rows().indexOf('n99')
    expect(ui.rows().slice(index - 1, index + 2)).toEqual(['n64', 'n99', 'n65'])
    expect(ui.active()).toBe('n99')
    expect(ui.persisted()[99]).toBe('n99')
    ui.button('apply').click()
    expect(ui.persisted()[65]).toBe('n99')
    ui.engine.undo()
    expect(ui.persisted()[99]).toBe('n99')
  })
  it('列的按鈕到達邊界後將焦點還給清單，可接著用鍵盤排列', () => {
    const ui = setup()
    ui.key('ArrowDown')
    const earlier = ui.button('earlier')
    earlier.focus()
    earlier.click()
    expect(earlier.disabled).toBe(true)
    expect(document.activeElement).toBe(ui.list)
    expect(ui.active()).toBe('date')
    ui.key('ArrowDown', true)
    expect(ui.rows()).toEqual(['hours', 'date', 'place', 'signup'])
  })
  it('以游標、空白鍵、Shift 範圍分別控制勾選，搜尋與跨頁保留其他選取', () => {
    const nodes = Array.from({ length: 90 }, (_, i) => child('n' + i, i % 2 ? '早場' : '午場'))
    const ui = setup(nodes)
    const checked = () =>
      [...ui.list.querySelectorAll<HTMLElement>('[aria-selected=true]')].map(
        (el) => el.dataset.childId,
      )
    const shift = (key: string) =>
      ui.list.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey: true, bubbles: true }))
    const shiftClick = (id: string) =>
      ui.list
        .querySelector<HTMLElement>('[data-child-id="' + id + '"]')!
        .dispatchEvent(new MouseEvent('click', { shiftKey: true, bubbles: true }))
    ui.button('multiple').click()
    expect(ui.list.getAttribute('aria-multiselectable')).toBe('true')
    expect(checked()).toEqual(['n0'])
    ui.key('ArrowDown')
    expect(ui.active()).toBe('n1')
    expect(checked()).toEqual(['n0'])
    ui.key(' ')
    shift('ArrowDown')
    shift('ArrowDown')
    expect(checked()).toEqual(['n0', 'n1', 'n2', 'n3'])
    shift('ArrowUp')
    expect(checked()).toEqual(['n0', 'n1', 'n2'])
    ui.find('午場')
    shiftClick('n8')
    expect(checked()).toEqual(['n0', 'n2', 'n4', 'n6', 'n8'])
    ui.button('next').click()
    ui.select('n84')
    expect(ui.dialog.textContent).toContain('已選 7 項')
    ui.find('n89')
    expect(ui.list.querySelector('[aria-selected=true]')).toBeNull()
    expect(ui.button('last').disabled).toBe(false)
    ui.button('last').click()
    expect(ui.rows().slice(-7)).toEqual(['n0', 'n1', 'n2', 'n4', 'n6', 'n8', 'n84'])
    expect(ui.engine.canUndo()).toBe(false)
    ui.button('apply').click()
    expect(ui.persisted().slice(-7)).toEqual(['n0', 'n1', 'n2', 'n4', 'n6', 'n8', 'n84'])
    ui.engine.undo()
    expect(ui.persisted()).toEqual(nodes.map((n) => n.id))
    expect(ui.engine.canUndo()).toBe(false)
  })
  it('跨頁選取相符項目以同側鎖定範圍為界，清除後可改選另一側', () => {
    const nodes = Array.from({ length: 120 }, (_, i) => ({
      ...child('n' + i, i % 2 ? '場內自由參觀' : '專場'),
      locked: i === 93,
    }))
    const ui = setup(nodes)
    ui.button('multiple').click()
    const search = ui.find('專場')
    expect(ui.rows()).toHaveLength(40)
    expect(ui.button('select_matches').hidden).toBe(false)
    ui.button('select_matches').click()
    expect(ui.dialog.textContent).toContain('已選 47 項')
    expect(ui.button('select_matches').disabled).toBe(true)
    ui.button('next').click()
    expect(ui.list.querySelector('[data-child-id=n92]')!.getAttribute('aria-selected')).toBe('true')
    expect(ui.list.querySelector('[data-child-id=n94]')!.getAttribute('aria-disabled')).toBe('true')
    ui.select('n94')
    expect(ui.dialog.textContent).toContain('已選 47 項')
    ui.button('clear').click()
    const ctrlA = () =>
      new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true, cancelable: true })
    expect(search.dispatchEvent(ctrlA())).toBe(true)
    expect(ui.dialog.textContent).toContain('已選 0 項')
    expect(ui.list.dispatchEvent(ctrlA())).toBe(false)
    expect(ui.dialog.textContent).toContain('已選 13 項')
    ui.button('first').click()
    const expected = [
      ...nodes.slice(0, 94),
      ...nodes.slice(94).filter((_, i) => i % 2 === 0),
      ...nodes.slice(94).filter((_, i) => i % 2),
    ]
    ui.button('apply').click()
    expect(ui.persisted()).toEqual(expected.map((n) => n.id))
    ui.engine.undo()
    expect(ui.persisted()).toEqual(nodes.map((n) => n.id))
  })
  it('觸控連選可跨頁指定終點、取消或換搜尋，Shift 點選也會保留翻頁前的錨點', () => {
    const nodes = Array.from({ length: 120 }, (_, i) => ({ ...child('n' + i), locked: i === 100 }))
    const ui = setup(nodes)
    ui.button('multiple').click()
    ui.select('n2')
    ui.button('range_from').click()
    expect(ui.button('range_from').textContent).toBe('取消連選')
    expect(ui.list.querySelector('[data-range-start]')?.getAttribute('data-child-id')).toBe('n2')
    ui.button('next').click()
    expect(ui.active()).toBe('n40')
    ui.select('n44')
    expect(ui.dialog.textContent).toContain('已選 44 項')
    expect(ui.button('range_from').textContent).toBe('從此項連選')
    ui.button('range_from').click()
    ui.button('next').click()
    ui.select('n105')
    expect(ui.button('range_from').textContent).toBe('取消連選')
    expect(ui.dialog.textContent).toContain('已選 44 項')
    ui.key('Escape')
    expect(ui.dialog.open).toBe(true)
    expect(ui.button('range_from').textContent).toBe('從此項連選')
    ui.button('clear').click()
    ui.button('previous').click()
    ui.select('n42')
    ui.button('next').click()
    ui.list
      .querySelector('[data-child-id=n85]')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }))
    expect(ui.dialog.textContent).toContain('已選 44 項')
    expect(ui.active()).toBe('n85')
    ui.button('range_from').click()
    ui.find('n45')
    expect(ui.button('range_from').textContent).toBe('從此項連選')
    expect(ui.dialog.textContent).toContain('已選 44 項')
    ui.button('cancel').click()
    expect(ui.engine.canUndo()).toBe(false)
  })

  it('搜尋或宿主改名使游標換列時可看到目前項目，未換列的刷新保留原捲動位置', async () => {
    const nodes = Array.from({ length: 130 }, (_, i) =>
      child('n' + i, i % 2 ? 'Friday' : 'Saturday'),
    )
    const ui = setup(nodes)
    const original = HTMLElement.prototype.getBoundingClientRect
    const geometry = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        if (this === ui.list) return new DOMRect(0, 310, 300, 154)
        if (this.parentElement === ui.list) {
          const index = Array.from(ui.list.children).indexOf(this)
          return new DOMRect(0, 310 + index * 44 - ui.list.scrollTop, 300, 44)
        }
        return original.call(this)
      })
    try {
      ui.button('multiple').click()
      ui.button('next').click()
      ui.select('n71')
      ui.list.scrollTop = 1277
      const input = ui.find('Saturday')
      input.focus()
      const visible = () => {
        const row = document.getElementById(ui.list.getAttribute('aria-activedescendant')!)!
        const box = row.getBoundingClientRect()
        const view = ui.list.getBoundingClientRect()
        return box.top >= view.top && box.bottom <= view.bottom
      }
      expect(ui.active()).toBe('n0')
      expect(visible()).toBe(true)
      expect(ui.dialog.textContent).toContain('已選 2 項')
      ui.list.scrollTop = 850
      ui.engine.update('n77', { name: 'Friday changed' })
      await Promise.resolve()
      expect(ui.list.scrollTop).toBe(850)
      ui.engine.update('n0', { name: 'Sunday' })
      await Promise.resolve()
      expect(ui.active()).toBe('n2')
      expect(visible()).toBe(true)
      expect(document.activeElement).toBe(input)
    } finally {
      geometry.mockRestore()
    }
  })
  it('多選位置可將不連續項目聚攏至原首項，保留鎖定邊界、stale 與取消', () => {
    const lock = { ...child('lock'), locked: true }
    const ui = setup([child('a'), child('b'), child('c'), child('d'), lock, child('x'), child('y')])
    ui.select('lock')
    ui.button('multiple').click()
    expect(ui.dialog.textContent).toContain('已選 0 項')
    ui.select('b')
    ui.select('d')
    const pos = ui.dialog.querySelector<HTMLInputElement>('input[type=number]')!
    expect(pos.labels![0]!.textContent).toBe('首項移至第幾項')
    expect([pos.min, pos.max]).toEqual(['1', '3'])
    pos.value = '2'
    pos.dispatchEvent(new Event('input'))
    expect(ui.button('go').disabled).toBe(false)
    ui.button('go').click()
    expect(ui.rows()).toEqual(['a', 'b', 'd', 'c', 'lock', 'x', 'y'])
    expect(ui.active()).toBe('d')
    expect(ui.engine.canUndo()).toBe(false)
    ui.engine.update('b', { locked: true })
    ui.button('apply').click()
    expect(ui.dialog.querySelector('[role=alert]')?.textContent).toContain('重新確認')
    expect(ui.button('first').disabled).toBe(true)
    expect(ui.button('clear').disabled).toBe(true)
    ui.button('cancel').click()
    expect(ui.persisted()).toEqual(['a', 'b', 'c', 'd', 'lock', 'x', 'y'])
  })
  it('可能重新載入已掛載頁面的草稿才提示，恢復原序時會移除，提示過的順序可直接套用', () => {
    const mayReloadFrames = vi.fn((ids: readonly string[]) => ids[0] === 'date')
    const ui = setup(defaultChildren, undefined, mayReloadFrames)
    const apply = ui.button('apply')
    expect(apply.hasAttribute('aria-describedby')).toBe(false)
    ui.key('End', true)
    const linkedNotice = () => document.getElementById(apply.getAttribute('aria-describedby')!)
    expect(linkedNotice()?.textContent).toContain('先儲存')
    expect(linkedNotice()?.hidden).toBe(false)
    ui.key('Home', true)
    expect(apply.hasAttribute('aria-describedby')).toBe(false)
    ui.key('End', true)
    apply.click()
    expect(ui.onClose).toHaveBeenCalledExactlyOnceWith('info')
    expect(ui.persisted().at(-1)).toBe('hours')
  })
  it('第一次套用才發現頁面可能重載時先顯示提示，第二次套用才改動文件', () => {
    let risk = false
    const ui = setup(defaultChildren, undefined, () => risk)
    ui.key('ArrowDown', true)
    const before = ui.engine.getTree()
    const apply = ui.button('apply')
    risk = true
    apply.click()
    expect(ui.engine.getTree()).toBe(before)
    expect(ui.dialog.open).toBe(true)
    expect(document.getElementById(apply.getAttribute('aria-describedby')!)?.textContent).toContain(
      '內嵌頁面重新載入',
    )
    apply.click()
    expect(ui.persisted().slice(0, 2)).toEqual(['date', 'hours'])
    expect(ui.onClose).toHaveBeenCalledExactlyOnceWith('info')
  })
  it('預覽後才出現的重載風險須重新核對，預覽顯示提示後可依原草稿套用', () => {
    let risk = false
    const ui = setup(defaultChildren, undefined, () => risk)
    ui.key('ArrowDown', true)
    const before = ui.engine.getTree()
    const previewApply = () =>
      document.querySelector<HTMLButtonElement>('.sigil-reorder-preview-apply')!
    ui.button('preview').click()
    expect(previewApply().disabled).toBe(false)
    expect(previewApply().hasAttribute('aria-describedby')).toBe(false)
    risk = true
    previewApply().click()
    expect(ui.engine.getTree()).toBe(before)
    expect(ui.dialog.open).toBe(true)
    expect(ui.button('apply')).toBe(document.activeElement)
    expect(previewApply()).toBeNull()
    ui.button('preview').click()
    const warning = document.getElementById(previewApply().getAttribute('aria-describedby')!)
    expect(warning?.textContent).toContain('內嵌頁面重新載入')
    previewApply().click()
    expect(ui.persisted().slice(0, 2)).toEqual(['date', 'hours'])
    expect(ui.onClose).toHaveBeenCalledExactlyOnceWith('info')
  })
  it('拒絕受保護容器或沒有相鄰可調整項目的容器', () => {
    const container = { type: 'section', id: 's', children: defaultChildren }
    expect(canReorderChildren(container, 's')).toBe(true)
    expect(canReorderChildren(container, 's', { supports: () => true })).toBe(false)
    for (const parent of [
      { locked: true },
      { hidden: true },
      { attributes: { inert: '' } },
      { shortcode: { name: 'card', props: {} } },
      { tagName: 'select' },
    ]) {
      const root = { type: 'section', id: 'p', ...parent, children: [container] }
      expect(canReorderChildren(root, 's')).toBe(false)
    }
    expect(
      canReorderChildren(
        { ...container, children: [child('a'), { ...child('lock'), locked: true }, child('b')] },
        's',
      ),
    ).toBe(false)
  })
  it('寫入前的短暫錯誤可重試；訂閱者在寫入後失敗不可重複套用', () => {
    const ui = setup()
    ui.key('End', true)
    const original = ui.engine.reorderChildren!
    ui.engine.reorderChildren = () => {
      throw new Error('private host detail')
    }
    ui.button('apply').click()
    expect(ui.dialog.textContent).not.toContain('private host detail')
    expect(ui.dialog.querySelector('[role=alert]')?.textContent).toContain('再試一次')
    expect(ui.button('apply').disabled).toBe(false)
    ui.engine.reorderChildren = original
    ui.engine.subscribe((event) => {
      if (event.type === 'tree') throw new Error('private host detail')
    })
    ui.button('apply').click()
    expect(ui.persisted().at(-1)).toBe('hours')
    expect(ui.button('apply').disabled).toBe(true)
    expect(ui.dialog.querySelector('[role=alert]')?.textContent).toContain('重新確認')
  })
})
