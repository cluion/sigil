import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEngine, createI18n, type ComponentNode } from '@cluion/sigil-core'
import { openPageTextDialog, type ReturnToPageTextResults } from '../src/index.js'

const cleanups: (() => void)[] = []
afterEach(() => {
  while (cleanups.length) cleanups.pop()?.()
})

const children: ComponentNode[] = [
  { id: 'lead', type: 'text', name: '題名', content: '春天・春天' },
  {
    id: 'mixed',
    type: 'text',
    name: '週末班',
    content: '春天 < 窗邊',
    children: [{ id: 'inner', type: 'text', name: '報名', content: '春天' }],
  },
  { id: 'locked', type: 'text', name: '引言', content: '春天', locked: true },
]
function fixture(
  nodes = children,
  options: Partial<Omit<Parameters<typeof openPageTextDialog>[0], 'engine'>> & {
    engine?: ReturnType<typeof createEngine>
  } = {},
) {
  const engine =
    options.engine ??
    createEngine({
      doc: { version: 1, root: { id: 'root', type: 'section', children: nodes } },
    })
  const mount = document.createElement('div')
  const trigger = document.createElement('button')
  mount.append(trigger)
  document.body.append(mount)
  trigger.focus()
  const handle = openPageTextDialog({ mount, engine, initialQuery: '春天', trigger, ...options })
  cleanups.push(() => {
    handle.close()
    if (!options.engine) engine.destroy()
    mount.remove()
  })
  const dialog = mount.querySelector('dialog')!
  const list = dialog.querySelector<HTMLElement>('[role=listbox]')!
  const status = dialog.querySelector<HTMLElement>('[role=status]')!
  const query = dialog.querySelector<HTMLInputElement>('[type=search]')!
  const replacement = dialog.querySelector<HTMLInputElement>('[type=text]')!
  const matchCase = dialog.querySelector<HTMLInputElement>('[type=checkbox]')!
  const button = (action: string) =>
    dialog.querySelector<HTMLButtonElement>(`[data-find-action="${action}"]`)!
  const rows = () => Array.from(list.querySelectorAll<HTMLElement>('[role=option]'))
  const selected = () => list.querySelector<HTMLElement>('[aria-selected=true]')
  function input(field: HTMLInputElement, value: string) {
    field.value = value
    field.dispatchEvent(new Event('input', { bubbles: true }))
  }
  function key(field: HTMLElement, key: string, args: KeyboardEventInit = {}) {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...args })
    field.dispatchEvent(event)
    return event.defaultPrevented
  }
  return {
    engine,
    trigger,
    dialog,
    handle,
    list,
    status,
    query,
    replacement,
    matchCase,
    button,
    rows,
    selected,
    input,
    key,
  }
}

function reviewSession(nodes: ComponentNode[], initialQuery = '春天', initialMatchCase = false) {
  let returnToResults: ((nodeId?: string) => void) | undefined
  let resumed: ReturnType<typeof fixture>
  const ui = fixture(nodes, {
    initialQuery,
    initialMatchCase,
    onEditMatch(_match, back) {
      returnToResults = back
      return true
    },
    onResume(point) {
      resumed = fixture([], { engine: ui.engine, resume: point })
    },
  })
  return {
    ui,
    resume(editedNodeId?: string) {
      expect(returnToResults).toBeTypeOf('function')
      returnToResults!(editedNodeId)
      return resumed
    },
  }
}

describe('尋找與取代對話框', () => {
  it('返回原搜尋時，保留當時關閉的全半形比對', () => {
    let back: ReturnToPageTextResults | undefined
    let resumed: ReturnType<typeof fixture> | undefined
    const ui = fixture([{ id: 'codes', type: 'text', content: 'Ａ０３ A03' }], {
      initialQuery: 'A03',
      onEditMatch(_match, returnToResults) {
        back = returnToResults
        return true
      },
      onResume(point) {
        resumed = fixture([], { engine: ui.engine, resume: point, initialFoldWidth: true })
      },
    })
    ui.button('edit').click()
    back!()
    expect(resumed?.rows()).toHaveLength(1)
    expect(resumed?.rows()[0]?.querySelector('mark')?.textContent).toBe('A03')
  })

  it('直接校稿只在原容器內前進，略過鎖定與無法編輯的命中', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'root',
          type: 'section',
          children: [
            {
              id: 'scope',
              type: 'section',
              children: [
                { id: 'first', type: 'text', content: '春天・春天' },
                { id: 'locked', type: 'text', content: '春天', locked: true },
                { id: 'unavailable', type: 'text', content: '春天' },
                { id: 'last', type: 'text', content: '春天' },
              ],
            },
            { id: 'outside', type: 'text', content: '春天' },
          ],
        },
      },
    })
    cleanups.push(() => engine.destroy())
    engine.select('first')
    const resumed = vi.fn()
    const visited: Array<[string, number]> = []
    let continuation: ReturnToPageTextResults | undefined
    const ui = fixture([], {
      engine,
      canEditMatch: (match) => match.nodeId !== 'unavailable',
      onEditMatch(match, back) {
        visited.push([match.nodeId, match.start])
        engine.select(match.nodeId)
        continuation = back
        return true
      },
      onResume: resumed,
    })
    const scope = ui.dialog.querySelector('select')!
    scope.value = 'scope'
    scope.dispatchEvent(new Event('change', { bubbles: true }))
    ui.input(ui.replacement, '夏天')
    ui.button('edit').click()
    engine.update('first', { content: '晚春天・春天' })
    continuation!.next!('first', 3)
    expect(visited).toEqual([
      ['first', 0],
      ['first', 4],
    ])
    continuation!.next!('first', 6)
    expect(visited.at(-1)).toEqual(['last', 0])
    continuation!.next!('last', 2)
    expect(resumed).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        scope: { rootId: 'root', sourceId: 'first', containerId: 'scope' },
        replacement: '夏天',
        reachedEnd: true,
      }),
    )
    expect(visited).toHaveLength(3)
    continuation!.previous!('last', 0)
    expect(visited.at(-1)).toEqual(['first', 4])
    engine.update('first', { content: '晚春天・夏天' })
    continuation!.previous!('first', 4)
    expect(visited.at(-1)).toEqual(['first', 1])
    continuation!.previous!('first', 1)
    expect(resumed).toHaveBeenLastCalledWith(
      expect.objectContaining({ editedNodeId: 'first', reachedStart: true }),
    )
    expect(visited).toHaveLength(5)
  })

  it('容器被移除時解除取代確認，範圍相同 ID 重現仍須手動選擇範圍', async () => {
    const active: ComponentNode = {
      id: 'active',
      name: '工作坊',
      type: 'section',
      children: [{ id: 'paragraph', type: 'text', content: '春天' }],
    }
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'root',
          type: 'section',
          children: [{ id: 'other', type: 'text', content: '春天' }, active],
        },
      },
    })
    cleanups.push(() => engine.destroy())
    engine.select('paragraph')
    const ui = fixture([], { engine })
    const scope = ui.dialog.querySelector('select')!
    const changeScope = (id: string) => {
      scope.value = id
      scope.dispatchEvent(new Event('change', { bubbles: true }))
    }
    changeScope('active')
    expect(ui.rows()).toHaveLength(1)
    ui.input(ui.replacement, '秋天')
    ui.button('replace_all').click()
    expect(ui.button('confirm').hidden).toBe(false)
    engine.remove('active')
    await Promise.resolve()
    expect(ui.status.textContent).toContain('原搜尋範圍已失效')
    expect(ui.button('confirm').hidden).toBe(true)
    expect(ui.button('replace_all').disabled).toBe(true)
    engine.undo()
    await Promise.resolve()
    expect(scope.value).toBe('active')
    expect(ui.rows()).toHaveLength(0)
    changeScope('')
    expect(ui.rows()).toHaveLength(2)
    expect(ui.replacement.value).toBe('秋天')
    expect(ui.button('replace_all').disabled).toBe(false)
    expect(engine.getTree().children?.[0]?.content).toBe('春天')
  })

  it('可從結果按 F2 在畫布編輯同元件的指定命中，焦點交給宿主', () => {
    const closed = vi.fn()
    const target = document.createElement('button')
    const edit = vi.fn(() => {
      expect(ui.dialog.open).toBe(false)
      target.focus()
      return true
    })
    const ui = fixture([{ id: 'title', type: 'text', content: '🌷春天的春天' }], {
      onEditMatch: edit,
      onClose: closed,
    })
    ui.dialog.before(target)
    expect(ui.button('edit').getAttribute('aria-keyshortcuts')).toBe('F2')
    ui.key(ui.query, 'ArrowDown')
    ui.key(ui.list, 'ArrowDown')
    expect(ui.key(ui.list, 'F2', { shiftKey: true })).toBe(false)
    expect(ui.key(ui.list, 'F2', { repeat: true })).toBe(true)
    expect(edit).not.toHaveBeenCalled()
    expect(ui.dialog.open).toBe(true)
    expect(ui.key(ui.list, 'F2')).toBe(true)
    expect(edit).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ nodeId: 'title', content: '🌷春天的春天', start: 5, end: 7 }),
    )
    expect(ui.dialog.isConnected).toBe(false)
    expect(document.activeElement).toBe(target)
    expect(ui.engine.canUndo()).toBe(false)
    expect(closed).toHaveBeenCalledOnce()
  })

  it('改完後返回後頁，保留大小寫、取代草稿，選取同段下一處並聚焦結果', () => {
    const nodes = Array.from({ length: 34 }, (_, i) => ({
      id: 'p' + i,
      type: 'text',
      content: 'Tea',
    }))
    nodes.push({ id: 'last', type: 'text', content: 'tea, Tea A, Tea B, Tea C' })
    const { ui, resume } = reviewSession(nodes, 'Tea', true)
    ui.input(ui.replacement, '綠茶')
    ui.key(ui.query, 'ArrowDown')
    ui.key(ui.list, 'End')
    ui.key(ui.list, 'ArrowUp')
    expect(ui.selected()?.getAttribute('aria-posinset')).toBe('36')
    ui.key(ui.list, 'F2')
    ui.engine.update('last', { content: 'tea, Tea A, 綠茶飲品 B, Tea C' })
    const returned = resume()
    expect(returned.query.value).toBe('Tea')
    expect(returned.matchCase.checked).toBe(true)
    expect(returned.replacement.value).toBe('綠茶')
    expect(returned.rows()).toHaveLength(30)
    expect(returned.selected()?.getAttribute('aria-posinset')).toBe('36')
    expect(returned.selected()?.getAttribute('aria-setsize')).toBe('36')
    expect(returned.selected()?.querySelector('mark')?.nextSibling?.textContent).toBe(' C')
    expect(returned.list.getAttribute('aria-activedescendant')).toBe(returned.selected()?.id)
    expect(document.activeElement).toBe(returned.list)
  })

  it('結果前新增其他命中、段首文字縮短時，能回到原本仍符合的那一處', () => {
    const { ui, resume } = reviewSession([
      { id: 'intro', type: 'text', content: '序' },
      { id: 'body', type: 'text', content: '前言加長五個字，春天 A，春天 B，春天 C' },
    ])
    ui.rows()[1]!.click()
    ui.button('edit').click()
    ui.engine.update('intro', { content: '春天・春天' })
    ui.engine.update('body', { content: '春天 A，春天 B，春天 C' })
    const returned = resume()
    expect(returned.selected()?.getAttribute('aria-posinset')).toBe('4')
    expect(returned.selected()?.querySelector('mark')?.nextSibling?.textContent).toBe(' B，春天 C')
  })

  it.each(['春天', '夏天'])('格式拆成多個文字元件後，接續畫布實際編輯的範圍（%s）', (edited) => {
    const { ui, resume } = reviewSession([
      { id: 'mark', type: 'text', tagName: 'strong', content: '春天，春天，春天' },
    ])
    ui.rows()[1]!.click()
    ui.button('edit').click()
    ui.engine.update('mark', {
      tagName: 'span',
      content: '',
      children: [
        { id: 'before', type: 'text', tagName: 'strong', content: '春天，' },
        { id: 'edited', type: 'text', content: edited },
        { id: 'after', type: 'text', tagName: 'strong', content: '，春天' },
      ],
    })
    const returned = resume('edited')
    expect(returned.selected()?.getAttribute('aria-posinset')).toBe('2')
    expect(returned.selected()?.querySelector('.sigil-page-text-name')?.textContent).toBe(
      edited === '春天' ? '春天' : '，春天',
    )
  })

  it.each([false, true])('元件失去命中或被移除時，依文件順序接續（移除 %s）', (remove) => {
    const { ui, resume } = reviewSession([
      { id: 'before', type: 'text', content: '前言' },
      { id: 'edited', type: 'text', content: '春天・春天' },
      { id: 'new', type: 'text', content: '空' },
      { id: 'after', type: 'text', content: '春天・尾' },
    ])
    ui.rows()[1]!.click()
    ui.button('edit').click()
    ui.engine.update('before', { content: '春天・春天・春天' })
    if (remove) ui.engine.remove('edited')
    else {
      ui.engine.update('edited', { content: '夏日' })
      ui.engine.update('new', { content: '春天・新' })
    }
    const returned = resume()
    expect(returned.selected()?.getAttribute('aria-posinset')).toBe('4')
    expect(returned.selected()?.querySelector('mark')?.nextSibling?.textContent).toBe(
      remove ? '・尾' : '・新',
    )
  })

  it.each([false, true])('最後一筆失去命中時回到末筆，清空時聚焦搜尋（只剩一筆 %s）', (only) => {
    const { ui, resume } = reviewSession([
      { id: 'before', type: 'text', content: only ? '夏天' : '春天' },
      { id: 'last', type: 'text', content: '春天' },
    ])
    ui.rows().at(-1)!.click()
    ui.button('edit').click()
    ui.engine.update('last', { content: '秋天' })
    const returned = resume()
    expect(document.activeElement).toBe(only ? returned.query : returned.list)
    expect(returned.status.textContent).toBe(only ? '找不到相符文字' : '找到 1 處')
    expect(returned.selected()?.getAttribute('aria-posinset')).toBe(only ? undefined : '1')
  })

  it('無編輯回呼時保留原來的操作，鎖定、宿主唯讀、組字和批次確認期間禁止直接編輯', () => {
    const legacy = fixture()
    expect(legacy.button('edit')).toBeNull()
    legacy.handle.close()
    const edit = vi.fn(() => true)
    const ui = fixture(children, {
      onEditMatch: edit,
      canEditMatch: (match) => match.nodeId !== 'mixed',
    })
    ui.rows()[2]!.click()
    expect(ui.button('edit').disabled).toBe(true)
    expect(ui.button('reveal').disabled).toBe(false)
    ui.rows().at(-1)!.click()
    expect(ui.button('edit').disabled).toBe(true)
    expect(ui.key(ui.list, 'F2')).toBe(false)
    ui.rows()[0]!.click()
    ui.query.dispatchEvent(new Event('compositionstart'))
    ui.button('edit').click()
    expect(ui.key(ui.list, 'F2')).toBe(false)
    ui.query.dispatchEvent(new Event('compositionend'))
    ui.button('replace_all').click()
    expect(ui.button('edit').hidden).toBe(true)
    expect(ui.key(ui.list, 'F2')).toBe(false)
    expect(edit).not.toHaveBeenCalled()
  })

  it('畫布開啟失敗可在原搜尋繼續，保留命中、取代文字與鍵盤焦點', async () => {
    const closed = vi.fn()
    const edit = vi.fn(() => false)
    const ui = fixture(children, { onEditMatch: edit, onClose: closed })
    ui.input(ui.replacement, '冬天')
    ui.rows()[1]!.click()
    ui.button('edit').click()
    // Native close events may arrive after the dialog has reopened.
    ui.dialog.dispatchEvent(new Event('close'))
    expect(ui.dialog.open).toBe(true)
    expect(ui.selected()?.getAttribute('aria-posinset')).toBe('2')
    expect(ui.query.value).toBe('春天')
    expect(ui.replacement.value).toBe('冬天')
    expect(ui.status.textContent).toContain('無法在畫布編輯這一處')
    expect(document.activeElement).toBe(ui.list)
    expect(closed).not.toHaveBeenCalled()
    ui.engine.update('lead', { locked: true })
    ui.button('edit').click()
    await Promise.resolve()
    expect(edit).toHaveBeenCalledTimes(1)
    expect(ui.button('edit').disabled).toBe(true)
    expect(ui.dialog.open).toBe(true)
    ui.key(ui.list, 'ArrowDown')
    expect(ui.status.textContent).not.toContain('無法在畫布編輯這一處')
    ui.key(ui.list, 'Escape')
    expect(document.activeElement).toBe(ui.trigger)
    expect(closed).toHaveBeenCalledOnce()
  })

  it('為每次命中標出實際內文，可單獨取代同元件的第二處並繼續到下一處', () => {
    const ui = fixture()
    expect(document.activeElement).toBe(ui.query)
    expect(ui.rows()).toHaveLength(5)
    expect(ui.rows().map((row) => row.querySelector('mark')?.textContent)).toEqual(
      Array(5).fill('春天'),
    )
    expect(ui.rows()[2]?.textContent).toContain('春天 < 窗邊')
    expect(ui.rows()[2]?.querySelector('mark')?.childElementCount).toBe(0)
    expect(ui.status.textContent).toContain('已鎖定 1 處')
    ui.rows()[1]!.click()
    ui.input(ui.replacement, '夏')
    ui.key(ui.replacement, 'Enter')
    expect(ui.engine.getTree().children?.[0]?.content).toBe('春天・夏')
    expect(ui.selected()?.textContent).toContain('週末班')
    expect(ui.status.textContent).toContain('已取代 1 處')
    ui.rows().at(-1)!.click()
    expect(ui.button('replace_one').disabled).toBe(true)
    expect(ui.button('reveal').disabled).toBe(false)
  })

  it('元件批次勾選略過相同取代值，修改草稿後會重算可取代與已勾選數量', () => {
    const ui = fixture([{ id: 'title', type: 'text', content: 'Tea tea TEA' }], {
      initialQuery: 'Tea',
    })
    const group = ui.dialog.querySelector('.sigil-page-text-pick-group')!
    ui.input(ui.replacement, 'tea')
    ui.button('pick').click()
    ui.button('pick-component').click()
    expect(group.textContent).toContain('此元件已勾選 2 / 2 處')
    expect(ui.rows().map((row) => row.getAttribute('aria-selected'))).toEqual([
      'true',
      'false',
      'true',
    ])
    expect(ui.rows()[1]?.getAttribute('aria-disabled')).toBe('true')
    ui.input(ui.replacement, 'Tea')
    expect(group.textContent).toContain('此元件已勾選 1 / 2 處')
    expect(ui.button('pick-component').disabled).toBe(false)
    ui.button('clear-component').click()
    expect(group.textContent).toContain('此元件已勾選 0 / 2 處')
    expect(ui.engine.canUndo()).toBe(false)
  })

  it('確認顯示可寫筆數，空取代可刪除全部命中並一次復原，外層與鎖定內容保留', async () => {
    const ui = fixture()
    const tree = ui.engine.getTree()
    const originalHistory = ui.engine.getHistory().entries.length
    ui.button('replace_all').click()
    expect(ui.button('confirm').textContent).toBe('確認刪除 4 處')
    const review = ui.dialog.querySelector('[aria-label="取代預覽"]')!
    expect(review.children).toHaveLength(4)
    expect(review.querySelectorAll('del')).toHaveLength(4)
    expect(review.querySelectorAll('ins')).toHaveLength(0)
    expect(
      review.children[0]?.querySelector('.sigil-page-text-after .sigil-page-text-context')
        ?.textContent,
    ).toBe('・')
    expect(
      review.children[3]?.querySelector('.sigil-page-text-after .sigil-page-text-context')
        ?.textContent,
    ).toBe('空白')
    expect(document.activeElement).toBe(ui.button('back'))
    expect(ui.engine.getTree()).toBe(tree)
    ui.button('back').click()
    expect(document.activeElement).toBe(ui.button('replace_all'))
    ui.button('replace_all').click()
    ui.button('confirm').focus()
    ui.button('confirm').click()
    expect(ui.dialog.open).toBe(true)
    expect(ui.rows()).toHaveLength(1)
    expect(ui.status.textContent).toContain('已刪除 4 處')
    expect(ui.rows()[0]!.textContent).toContain('引言')
    expect(ui.engine.getTree().children?.[1]?.children?.[0]?.id).toBe('inner')
    expect(ui.engine.getHistory().entries.length).toBe(originalHistory + 1)
    expect(document.activeElement).toBe(ui.replacement)
    ui.engine.undo()
    await Promise.resolve()
    expect(ui.rows()).toHaveLength(5)
    expect(ui.engine.getTree()).toEqual(tree)
    ui.engine.redo()
    await Promise.resolve()
    expect(ui.rows()).toHaveLength(1)
    expect(ui.button('replace_all').disabled).toBe(true)
  })

  it('外部文件或未送出的輸入改變時重新確認，不會把新結果納入舊的批次授權', async () => {
    const ui = fixture()
    ui.input(ui.replacement, '春天')
    expect(ui.button('replace_all').disabled).toBe(true)
    ui.input(ui.replacement, '夏天')
    ui.button('replace_all').click()
    expect(ui.button('confirm').textContent).toBe('確認取代 4 處')
    ui.key(ui.replacement, 'Enter')
    expect(ui.engine.getTree().children?.[0]?.content).toBe('春天・春天')
    ui.engine.update('locked', { locked: false })
    ui.button('confirm').click()
    expect(ui.engine.getTree().children?.[0]?.content).toBe('春天・春天')
    await Promise.resolve()
    expect(ui.button('confirm').hidden).toBe(true)
    ui.button('replace_all').click()
    expect(ui.button('confirm').textContent).toBe('確認取代 5 處')
    ui.input(ui.replacement, '')
    expect(ui.button('confirm').hidden).toBe(true)
    ui.input(ui.query, '潮汐')
    expect(ui.status.textContent).toBe('找不到相符文字')
    ui.engine.update('inner', { content: '潮汐' })
    await Promise.resolve()
    expect(ui.selected()?.textContent).toContain('潮汐')
  })

  it('預覽依實際修改分批，返回後保留搜尋清單的位置', () => {
    const nodes = Array.from({ length: 34 }, (_, i) => ({
      id: 'p' + i,
      type: 'text',
      content: i === 1 ? 'TEA' : 'Tea ' + i,
      locked: i === 0,
    }))
    const ui = fixture(nodes, { initialQuery: 'tea' })
    ui.input(ui.replacement, 'TEA')
    ui.key(ui.list, 'End')
    const last = ui.list.getAttribute('aria-activedescendant')
    ui.button('replace_all').click()
    const review = ui.dialog.querySelector<HTMLOListElement>('[aria-label="取代預覽"]')!
    expect(ui.list.hidden).toBe(true)
    expect(review.children).toHaveLength(30)
    expect(review.firstElementChild?.querySelector('.sigil-page-text-name')).toHaveProperty(
      'textContent',
      'Tea 2',
    )
    expect(review.firstElementChild?.querySelector('.sigil-page-text-comparison')).toHaveProperty(
      'textContent',
      '原文Tea 2取代後TEA 2',
    )
    expect(ui.button('confirm').textContent).toBe('確認取代 32 處')
    ui.button('next').click()
    expect(document.activeElement).toBe(review)
    expect(review.children).toHaveLength(2)
    expect(review.lastElementChild?.getAttribute('aria-posinset')).toBe('32')
    expect(ui.button('next').disabled).toBe(true)
    ui.button('previous').click()
    expect(review.children).toHaveLength(30)
    ui.button('back').click()
    expect(review.hidden).toBe(true)
    expect(ui.list.getAttribute('aria-activedescendant')).toBe(last)
    expect(ui.engine.getTree().children?.[33]?.content).toBe('Tea 33')
  })

  it('所選項目的預覽可全部略過，重新勾選後只套用那一處', () => {
    const ui = fixture([children[0]!])
    ui.input(ui.replacement, '夏令營')
    ui.button('pick').click()
    ui.key(ui.list, ' ', { code: 'Space' })
    ui.key(ui.list, 'ArrowDown')
    ui.key(ui.list, ' ', { code: 'Space' })
    ui.button('replace_picked').click()
    const [first, second] = ui.dialog.querySelectorAll<HTMLInputElement>('[data-review-index]')
    first!.click()
    second!.click()
    expect(ui.button('confirm').disabled).toBe(true)
    expect(ui.status.textContent).toContain('將套用 0 處')
    expect(ui.engine.getTree().children?.[0]?.content).toBe('春天・春天')
    second!.click()
    expect(ui.button('confirm').textContent).toBe('確認取代所選 1 處')
    ui.button('confirm').click()
    expect(ui.engine.getTree().children?.[0]?.content).toBe('春天・夏令營')
    expect(ui.rows()).toHaveLength(1)
  })

  it('組字時不查詢、關閉或取代，完成時只通知一次並保留大小寫與語系切換中的輸入', () => {
    const changed = vi.fn()
    const i18n = createI18n({ zh: {}, en: { 'page_text.query': 'Find phrase' } }, 'en')
    const ui = fixture([{ id: 'lead', type: 'text', content: 'Tea tea 茶' }], {
      initialQuery: 'Tea',
      initialMatchCase: true,
      onQueryChange: changed,
      i18n,
    })
    expect(ui.rows()).toHaveLength(1)
    expect(ui.query.labels?.[0]?.textContent).toBe('Find phrase')
    ui.query.dispatchEvent(new Event('compositionstart'))
    ui.input(ui.query, '茶')
    expect(changed).not.toHaveBeenCalled()
    ui.key(ui.query, 'Escape')
    expect(ui.dialog.open).toBe(true)
    expect(ui.rows()[0]?.querySelector('mark')?.textContent).toBe('Tea')
    ui.query.dispatchEvent(new Event('compositionend'))
    ui.input(ui.query, '茶')
    expect(changed).toHaveBeenCalledExactlyOnceWith('茶', true)
    expect(ui.rows()[0]?.querySelector('mark')?.textContent).toBe('茶')
    ui.matchCase.click()
    expect(changed).toHaveBeenLastCalledWith('茶', false)
    ui.replacement.dispatchEvent(new Event('compositionstart'))
    ui.input(ui.replacement, '花')
    ui.key(ui.replacement, 'Enter')
    expect(ui.engine.getTree().children?.[0]?.content).toBe('Tea tea 茶')
    ui.replacement.dispatchEvent(new Event('compositionend'))
    ui.replacement.focus()
    i18n.setLocale('zh')
    expect(ui.query.labels?.[0]?.textContent).toBe('尋找文字')
    expect(document.activeElement).toBe(ui.replacement)
    expect(ui.replacement.value).toBe('花')
    ui.key(ui.replacement, 'Escape')
    expect(document.activeElement).toBe(ui.trigger)
    expect(ui.engine.getTree().children?.[0]?.content).toBe('Tea tea 茶')
  })

  it('大量結果分批且可用鍵盤定位最後一筆，切回上一批與焦點循環不改文件', () => {
    const nodes = Array.from({ length: 5000 }, (_, i) => ({
      id: 'p' + i,
      type: 'text',
      name: '名稱 ' + i,
      content: '春天',
    }))
    const closed = vi.fn()
    let focusAtReveal: Element | null = null
    const reveal = vi.fn(() => {
      focusAtReveal = document.activeElement
    })
    const ui = fixture(nodes, { onClose: closed, onReveal: reveal })
    expect(ui.rows()).toHaveLength(30)
    expect(ui.status.textContent).toBe('找到 5000 處')
    ui.key(ui.query, 'ArrowDown')
    expect(document.activeElement).toBe(ui.list)
    ui.key(ui.list, 'End')
    expect(ui.rows()).toHaveLength(30)
    expect(ui.selected()?.getAttribute('aria-posinset')).toBe('5000')
    ui.button('previous').click()
    expect(ui.selected()?.getAttribute('aria-posinset')).toBe('4970')
    ui.button('next').click()
    expect(ui.selected()?.getAttribute('aria-posinset')).toBe('4971')
    ui.button('replace_all').focus()
    ui.key(ui.button('replace_all'), 'Tab')
    expect(document.activeElement).toBe(ui.button('cancel'))
    ui.key(ui.button('cancel'), 'Tab', { shiftKey: true })
    expect(document.activeElement).toBe(ui.button('replace_all'))
    ui.key(ui.list, 'End')
    ui.key(ui.list, 'Enter')
    expect(reveal).toHaveBeenCalledExactlyOnceWith('p4999')
    expect(focusAtReveal).toBe(ui.trigger)
    expect(closed).toHaveBeenCalledOnce()
    expect(ui.engine.canUndo()).toBe(false)
  })
})
