import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createEngine,
  createI18n,
  findNode,
  type ComponentNode,
  type I18n,
} from '@cluion/sigil-core'
import { canMoveComponent, openMoveDialog, type MoveDialogOptions } from '../src/move-dialog.js'
import { setImageLink } from '../src/image-link.js'
import { setMobileImageSource } from '../src/mobile-image-source.js'
import { rememberTransferDestination } from '../src/transfer-destination-history.js'

const cleanups: Array<() => void> = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup()
})

function container(id: string, children?: ComponentNode[]): ComponentNode {
  return { id, type: 'section', name: id, children }
}

function setup(
  children: ComponentNode[],
  id = 'source',
  i18n?: I18n,
  options: Pick<MoveDialogOptions, 'mode' | 'richText' | 'getCanvasDocument'> = {},
) {
  const root = container('頁面', children)
  const engine = createEngine({ doc: { version: 1, root } })
  engine.select(id)
  const trigger = document.createElement('button')
  document.body.append(trigger)
  trigger.focus()
  const onClose = vi.fn()
  const close = openMoveDialog({ engine, id, trigger, i18n, onClose, ...options })
  cleanups.push(() => {
    close()
    trigger.remove()
    engine.destroy()
  })
  const dialog = document.querySelector<HTMLDialogElement>('.sigil-move-dialog')!
  const search = dialog.querySelector<HTMLInputElement>('.sigil-move-search')!
  const destination = dialog.querySelector<HTMLSelectElement>('.sigil-move-destination')!
  const position = dialog.querySelector<HTMLSelectElement>('.sigil-move-position')!
  const before = dialog.querySelector<HTMLSelectElement>('.sigil-move-before')!
  const confirm = dialog.querySelector<HTMLButtonElement>('.sigil-move-confirm')!
  const preview = dialog.querySelector<HTMLElement>('.sigil-move-preview')!
  return {
    engine,
    dialog,
    search,
    destination,
    position,
    before,
    confirm,
    preview,
    trigger,
    close,
    onClose,
    move: dialog.querySelector<HTMLInputElement>('input[value=move]')!,
    copy: dialog.querySelector<HTMLInputElement>('input[value=copy]')!,
  }
}

function change(el: HTMLSelectElement, value: string) {
  el.value = value
  el.dispatchEvent(new Event('change'))
}

function query(el: HTMLInputElement, value: string) {
  el.value = value
  el.dispatchEvent(new Event('input'))
}

describe('上次目的地', () => {
  const recent = (dialog: HTMLDialogElement) =>
    dialog.querySelector<HTMLButtonElement>('.sigil-transfer-last-destination')!

  function reopen({ engine, trigger }: ReturnType<typeof setup>, id: string, mode?: 'copy') {
    engine.select(id)
    const close = openMoveDialog({ engine, id, trigger, mode })
    cleanups.push(close)
    const dialog = document.querySelector<HTMLDialogElement>('.sigil-move-dialog')!
    return {
      close,
      recent: recent(dialog),
      search: dialog.querySelector<HTMLInputElement>('.sigil-move-search')!,
      destination: dialog.querySelector<HTMLSelectElement>('.sigil-move-destination')!,
      position: dialog.querySelector<HTMLSelectElement>('.sigil-move-position')!,
      confirm: dialog.querySelector<HTMLButtonElement>('.sigil-move-confirm')!,
    }
  }

  it('重用最近成功的容器，清除搜尋並把焦點交給插入位置', () => {
    const session = setup([container('source'), container('next'), container('活動資訊')])
    expect(recent(session.dialog).hidden).toBe(true)
    change(session.destination, '活動資訊')
    session.confirm.click()
    const beforeCopy = session.engine.getTree()
    const second = reopen(session, 'next', 'copy')
    expect(second.recent.hidden).toBe(false)
    expect(second.recent.textContent).toBe('上次目的地 · 頁面 › 活動資訊')
    query(second.search, '找不到的容器')
    expect(second.destination.disabled).toBe(true)
    second.recent.click()
    expect(second.search.value).toBe('')
    expect(second.destination.value).toBe('活動資訊')
    expect(document.activeElement).toBe(second.position)
    expect(session.engine.getTree()).toBe(beforeCopy)
    change(second.position, 'first')
    second.confirm.click()
    const copied = findNode(session.engine.getTree(), '活動資訊')!.children!
    expect(copied.map((node) => node.id)).toEqual([session.engine.getSelection(), 'source'])
    const repeat = reopen(session, 'source', 'copy')
    const afterCopy = session.engine.getTree()
    expect(repeat.recent.textContent).toBe('上次放置位置 · 頁面 › 活動資訊 · 開頭')
    repeat.recent.click()
    expect(repeat.position.value).toBe('first')
    expect(session.engine.getTree()).toBe(afterCopy)
    repeat.close()
    session.engine.undo()
    expect(session.engine.getTree()).toBe(beforeCopy)
  })

  it('取消的選擇不會覆蓋紀錄，鎖定後立即收起無效目的地', () => {
    const session = setup([
      container('source'),
      container('next'),
      container('活動資訊'),
      container('其他內容'),
    ])
    change(session.destination, '活動資訊')
    session.confirm.click()
    const canceled = reopen(session, 'next')
    change(canceled.destination, '其他內容')
    canceled.close()

    const opened = reopen(session, 'next')
    expect(opened.recent.textContent).toContain('活動資訊')
    opened.recent.focus()
    session.engine.update('活動資訊', { locked: true })
    expect(opened.recent.hidden).toBe(true)
    expect(document.activeElement).toBe(opened.search)
    const locked = session.engine.getTree()
    opened.recent.click()
    expect(session.engine.getTree()).toBe(locked)
    expect(opened.destination.value).toBe('頁面')
    opened.close()

    const independent = setup([container('source'), container('活動資訊')])
    expect(recent(independent.dialog).hidden).toBe(true)
  })

  it('保留五個不重複的目的地，改名或鎖定時更新清單與焦點', () => {
    const ids = ['場地一', '場地二', '場地三', '場地四', '場地五', '場地六']
    const session = setup([container('source'), ...ids.map((id) => container(id))])
    session.close()
    for (const id of ids) rememberTransferDestination(session.engine, id)
    rememberTransferDestination(session.engine, '場地二')
    const reopened = reopen(session, 'source', 'copy')
    const details = document.querySelector<HTMLDetailsElement>(
      '.sigil-move-dialog .sigil-transfer-recent-destinations',
    )!
    const chooser = () => Array.from(details.querySelectorAll('button'))
    expect(reopened.recent.textContent).toBe('上次目的地 · 頁面 › 場地二')
    expect(chooser().map((button) => button.textContent)).toEqual([
      '頁面 › 場地六',
      '頁面 › 場地五',
      '頁面 › 場地四',
      '頁面 › 場地三',
    ])
    details.open = true
    chooser()[1]!.focus()
    session.engine.update('場地五', { name: '晚場會場' })
    expect(document.activeElement).toBe(chooser()[1])
    expect(document.activeElement?.textContent).toBe('頁面 › 晚場會場')
    session.engine.update('場地五', { locked: true })
    expect(chooser().some((button) => button.textContent?.includes('晚場會場'))).toBe(false)
    expect(document.activeElement).toBe(details.querySelector('summary'))
  })
})

describe('目的地搜尋的鍵盤操作', () => {
  const key = (target: HTMLElement, value: string, options: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', {
      key: value,
      bubbles: true,
      cancelable: true,
      ...options,
    })
    target.dispatchEvent(event)
    return event.defaultPrevented
  }

  it('從搜尋跳到結果或下一個欄位，保留多個參照供選擇', () => {
    const { engine, search, destination, position, dialog, before, confirm } = setup([
      container('source'),
      container(
        '展區',
        Array.from({ length: 8 }, (_, index) => container('展桌 ' + (index + 1))),
      ),
    ])
    const original = engine.getTree()
    expect(search.getAttribute('aria-keyshortcuts')).toBe('ArrowDown Enter')
    query(search, '沒有結果')
    expect(key(search, 'Enter')).toBe(true)
    expect(document.activeElement).toBe(search)
    query(search, '展區')
    expect(key(search, 'ArrowDown')).toBe(true)
    expect(document.activeElement).toBe(destination)
    search.focus()
    expect(key(search, 'Enter')).toBe(true)
    expect(document.activeElement).toBe(position)
    change(position, 'before')

    const anchorSearch = dialog.querySelector<HTMLInputElement>('.sigil-move-before-search')!
    anchorSearch.focus()
    query(anchorSearch, '展桌')
    expect(key(anchorSearch, 'Enter')).toBe(true)
    expect(document.activeElement).toBe(before)
    expect(before.value).toBe('')
    anchorSearch.focus()
    query(anchorSearch, '展桌 3')
    expect(key(anchorSearch, 'Enter')).toBe(true)
    expect(document.activeElement).toBe(confirm)
    expect(key(confirm, 'Enter', { repeat: true })).toBe(true)
    expect(engine.getTree()).toBe(original)
    confirm.click()
    expect(
      findNode(engine.getTree(), '展區')
        ?.children?.slice(0, 4)
        .map((child) => child.id),
    ).toEqual(['展桌 1', '展桌 2', 'source', '展桌 3'])
  })

  it('等輸入法確認完畢才接管搜尋快捷鍵', async () => {
    const { dialog, search, position } = setup([container('source'), container('展區')])
    search.dispatchEvent(new CompositionEvent('compositionstart'))
    query(search, '展區')
    expect(key(search, 'Enter')).toBe(false)
    expect(document.activeElement).toBe(search)

    search.dispatchEvent(new CompositionEvent('compositionend'))
    expect(key(search, 'Enter')).toBe(false)
    expect(document.activeElement).toBe(search)
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }))
    expect(dialog.isConnected).toBe(true)

    await new Promise<void>((resolve) => setTimeout(resolve, 0))
    expect(key(search, 'Enter')).toBe(true)
    expect(document.activeElement).toBe(position)
  })
})

describe('辨認目的地與放置位置', () => {
  function heading(id: string, content: string): ComponentNode {
    return { id, type: 'text', tagName: 'h3', content }
  }

  function card(id: string, title: string, name = '議程卡片'): ComponentNode {
    return {
      ...container(id, [heading(id + '-heading', title)]),
      tagName: 'article',
      name,
    }
  }

  function placement(dialog: HTMLDialogElement) {
    const panel = dialog.querySelector<HTMLElement>('.sigil-move-placement-preview')!
    const row = (part: 'previous' | 'incoming' | 'next') =>
      panel.querySelector<HTMLElement>(`[data-placement="${part}"]:not([hidden])`)?.textContent
    return {
      panel,
      row,
      filter: dialog.querySelector<HTMLInputElement>('.sigil-move-before-search')!,
    }
  }

  it('依區段內標題選出遠端目的地，祖先及同名容器不會搶到相符結果', () => {
    const halls = Array.from({ length: 60 }, (_, i) =>
      card('hall-' + i, i === 54 ? '陶藝 Ａ館' : '木工 ' + i, '講堂'),
    )
    const { engine, search, destination, confirm, dialog } = setup([
      container('source'),
      container('展區', halls),
    ])
    const original = engine.getTree()
    query(search, 'a館 陶藝')
    expect([...destination.options].map((option) => option.value)).toEqual(['hall-54'])
    expect(destination.selectedOptions[0]?.textContent).toContain('陶藝 Ａ館')
    expect(placement(dialog).panel.textContent).toContain('陶藝 Ａ館')
    expect(engine.getTree()).toBe(original)
    confirm.click()
    expect(findNode(engine.getTree(), 'hall-54')?.children?.map((node) => node.id)).toEqual([
      'hall-54-heading',
      'source',
    ])
    engine.undo()
    expect(engine.getTree()).toBe(original)
  })

  it('依內文找到未載入的參照卡片，在真實文件位置預覽鄰居並搬移一組元件', () => {
    const cards = Array.from({ length: 70 }, (_, i) => card('card-' + i, '木架展示 第' + i + '場'))
    const { engine, search, destination, position, dialog, confirm, before } = setup([
      container('準備區', [container('扉頁'), container('不搬移'), container('source')]),
      { ...container('target', [heading('central', '中央會場'), ...cards]), name: '展示區' },
    ])
    const original = engine.getTree()
    const picker = sourcePicker(dialog)
    picker.expand.click()
    picker.checkbox('扉頁').click()
    query(search, '中央會場')
    expect(destination.value).toBe('target')
    change(position, 'before')
    expect([...before.options].map((option) => option.value)).not.toContain('card-62')
    const placementUI = placement(dialog)
    query(placementUI.filter, '木架展示 第６２場')
    expect(before.value).toBe('card-62')
    expect(before.selectedOptions[0]?.textContent).toContain('木架展示 第62場')
    expect(placementUI.panel.hidden).toBe(false)
    expect(placementUI.row('previous')).toContain('木架展示 第61場')
    expect(placementUI.row('next')).toContain('木架展示 第62場')
    const incoming = placementUI.row('incoming')!
    expect(incoming.indexOf('扉頁')).toBeGreaterThanOrEqual(0)
    expect(incoming.indexOf('source')).toBeGreaterThan(incoming.indexOf('扉頁'))
    expect(engine.getTree()).toBe(original)
    confirm.click()
    const placed = findNode(engine.getTree(), 'target')!.children!
    expect(placed.slice(62, 66).map((node) => node.id)).toEqual([
      'card-61',
      '扉頁',
      'source',
      'card-62',
    ])
    expect(findNode(engine.getTree(), '準備區')?.children?.map((node) => node.id)).toEqual([
      '不搬移',
    ])
    engine.undo()
    expect(engine.getTree()).toBe(original)
    expect(engine.canUndo()).toBe(false)
  })

  it('參照搜尋以實際標題的片語優先，序號與內文同時符合時由使用者明選', () => {
    const cards = Array.from({ length: 65 }, (_, i) => card('card-' + i, '木架展示 ' + i))
    const { dialog, destination, position, before, confirm } = setup([
      container('source'),
      container('展場', cards),
    ])
    change(destination, '展場')
    change(position, 'before')
    const view = placement(dialog)
    query(view.filter, '木架展示 62')
    const choices = [...before.options].filter((option) => option.value !== '')
    expect(choices.map((option) => option.value)).toEqual(['card-62', 'card-61'])
    expect(choices[0]?.textContent).toContain('木架展示 62')
    expect(choices[1]?.textContent).toContain('木架展示 61')
    expect(before.value).toBe('')
    expect(confirm.disabled).toBe(true)
    expect(view.panel.hidden).toBe(true)
    change(before, 'card-62')
    expect(confirm.disabled).toBe(false)
    expect(view.row('next')).toContain('木架展示 62')
  })

  it('同名卡片可依內文辨認，切換前後仍保留同一張參照與命中的摘錄', () => {
    const cards = Array.from({ length: 52 }, (_, i) => {
      const entry = card('card-' + i, '版畫示範')
      entry.children!.push({
        id: 'details-' + i,
        type: 'text',
        tagName: 'p',
        content: i === 49 ? '午後拓印' : '活動說明 ' + i,
      })
      return entry
    })
    const { engine, dialog, destination, position, before, confirm } = setup([
      container('source'),
      container('展區', cards),
    ])
    const view = placement(dialog)
    change(destination, '展區')
    change(position, 'before')
    query(view.filter, '午後拓印')
    expect(before.value).toBe('card-49')
    expect(view.row('next')).toContain('午後拓印')
    change(position, 'after')
    expect(view.filter.value).toBe('午後拓印')
    expect(before.value).toBe('card-49')
    expect(view.row('previous')).toContain('午後拓印')
    expect(view.row('next')).not.toContain('午後拓印')
    change(position, 'before')
    expect(before.value).toBe('card-49')
    expect(view.row('next')).toContain('午後拓印')
    change(position, 'after')
    expect(engine.canUndo()).toBe(false)
    confirm.click()
    const ids = findNode(engine.getTree(), '展區')!.children!.map((node) => node.id)
    expect(ids.slice(49, 52)).toEqual(['card-49', 'source', 'card-50'])
  })

  it('同層多選移到參照之後，排除已選項目再計算插入位置', () => {
    const { engine, dialog, position, before, confirm } = setup([
      container('扉頁'),
      container('保留'),
      container('source'),
      container('示範'),
      container('收場'),
    ])
    const original = engine.getTree()
    const pick = sourcePicker(dialog)
    pick.expand.click()
    pick.checkbox('扉頁').click()
    change(position, 'after')
    change(before, '示範')
    const view = placement(dialog)
    expect(view.row('previous')).toContain('示範')
    expect(view.row('next')).toContain('收場')
    confirm.click()
    expect(engine.getTree().children!.map((node) => node.id)).toEqual([
      '保留',
      '示範',
      '扉頁',
      'source',
      '收場',
    ])
    expect(engine.getSelection()).toBe('source')
    engine.undo()
    expect(engine.getTree()).toBe(original)
    expect(engine.canUndo()).toBe(false)
  })

  it('已在參照之後的元件不能重複搬移，改選新的參照會跟隨它的最新位置', () => {
    const { engine, dialog, position, before, confirm } = setup([
      container('開場'),
      container('source'),
      container('版畫'),
      container('茶歇'),
      container('收場'),
    ])
    change(position, 'after')
    change(before, '開場')
    expect(confirm.disabled).toBe(true)
    confirm.click()
    expect(engine.canUndo()).toBe(false)
    change(before, '版畫')
    engine.move('版畫', '頁面', 3)
    const changed = engine.getTree()
    const view = placement(dialog)
    expect(view.row('previous')).toContain('版畫')
    expect(view.row('next')).toContain('收場')
    confirm.click()
    expect(engine.getTree().children!.map((node) => node.id)).toEqual([
      '開場',
      '茶歇',
      '版畫',
      'source',
      '收場',
    ])
    engine.undo()
    expect(engine.getTree()).toBe(changed)
  })

  it('複製時已移除的參照不會落在開頭，重新選擇最後一項可接在它之後', () => {
    const { engine, dialog, destination, position, before, confirm, copy, onClose } = setup([
      card('source', '工作坊海報'),
      container('展區', [container('開場'), container('參照'), container('收場')]),
    ])
    copy.click()
    change(destination, '展區')
    change(position, 'after')
    change(before, '參照')
    engine.remove('參照')
    const changed = engine.getTree()
    expect(before.value).toBe('')
    expect(confirm.disabled).toBe(true)
    confirm.click()
    expect(engine.getTree()).toBe(changed)
    expect(onClose).not.toHaveBeenCalled()
    change(before, '收場')
    const view = placement(dialog)
    expect(view.row('previous')).toContain('收場')
    expect(view.row('next')).toBeUndefined()
    confirm.click()
    const placed = findNode(engine.getTree(), '展區')!.children!
    const duplicate = placed[2]!
    expect(placed.map((node) => node.id)).toEqual(['開場', '收場', engine.getSelection()])
    expect(duplicate.id).not.toBe('source')
    expect(duplicate.children?.[0]?.content).toBe('工作坊海報')
    expect(engine.getTree().children![0]).toBe(changed.children![0])
    expect(onClose).toHaveBeenCalledExactlyOnceWith(true, duplicate.id)
    engine.undo()
    expect(engine.getTree()).toBe(changed)
  })

  it.each(['元件隱藏', '父層不顯示'] as const)(
    '%s時仍可用 class 搜尋目的地與參照，選項與相鄰預覽不會揭露隱藏內容',
    (visibility) => {
      const hidden = visibility === '元件隱藏'
      const target = {
        ...container('target', [
          { ...heading('line', '未公開講者'), hidden, className: 'schedule-line' },
          {
            id: 'photo',
            type: 'image',
            hidden,
            attributes: { class: 'speaker-photo', alt: '未公開肖像' },
          },
          ...Array.from({ length: 6 }, (_, i) => container('slot-' + i)),
        ]),
        className: 'backstage',
        attributes: { class: 'staff-area' },
        style: hidden ? undefined : { display: 'none' },
      }
      const { dialog, destination, search, position, before, confirm } = setup([
        container('source'),
        target,
      ])
      const view = placement(dialog)
      query(search, '未公開')
      expect(destination.disabled).toBe(true)
      query(search, 'backstage staff-area')
      expect(destination.value).toBe('target')
      change(position, 'before')
      expect(before.textContent).not.toContain('未公開')
      query(view.filter, '未公開')
      expect(before.disabled).toBe(true)
      expect(confirm.disabled).toBe(true)
      query(view.filter, 'schedule-line')
      expect(before.value).toBe('line')
      expect(before.selectedOptions[0]?.textContent).not.toContain('未公開')
      query(view.filter, 'speaker-photo')
      expect(before.value).toBe('photo')
      expect(before.selectedOptions[0]?.textContent).not.toContain('未公開')
      expect(view.panel.hidden).toBe(false)
      expect(view.row('previous')).toContain('line')
      expect(view.row('next')).toContain('photo')
      expect(view.panel.textContent).not.toContain('未公開')
    },
  )

  it('同層搬移的預覽會先扣除來源，複製的預覽會保留原件', () => {
    const { engine, position, dialog, before, confirm, move, copy } = setup([
      container('第一場'),
      card('source', '施釉體驗'),
      container('中場休息'),
      container('下一場'),
    ])
    const view = placement(dialog)
    change(position, 'before')
    change(before, '下一場')
    expect(view.row('previous')).toContain('中場休息')
    expect(view.row('next')).toContain('下一場')
    copy.click()
    change(before, '中場休息')
    expect(view.row('previous')).toContain('施釉體驗')
    expect(view.row('next')).toContain('中場休息')
    move.click()
    expect(confirm.disabled).toBe(true)
    expect(view.panel.hidden).toBe(true)
    expect(engine.canUndo()).toBe(false)
    change(position, 'first')
    expect(view.row('previous')).toBeUndefined()
    expect(view.row('next')).toContain('第一場')
    change(position, 'last')
    expect(view.row('previous')).toContain('下一場')
    expect(view.row('next')).toBeUndefined()
  })

  it('組字期間不會送出舊位置，切換語系或清空搜尋會保留已選取的穩定參照', () => {
    const i18n = createI18n({ zh: {}, en: {} })
    const { engine, dialog, destination, position, before, confirm } = setup(
      [
        container('source'),
        container('展區', [card('morning', '上午班'), card('night', '夜間班')]),
      ],
      'source',
      i18n,
    )
    change(destination, '展區')
    change(position, 'before')
    const view = placement(dialog)
    query(view.filter, '上午班')
    expect(before.value).toBe('morning')
    view.filter.focus()
    view.filter.dispatchEvent(new CompositionEvent('compositionstart'))
    query(view.filter, '夜間班')
    view.filter.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    confirm.click()
    expect(dialog.isConnected).toBe(true)
    expect(before.value).toBe('morning')
    expect(engine.canUndo()).toBe(false)
    view.filter.dispatchEvent(new CompositionEvent('compositionend'))
    expect(before.value).toBe('night')
    i18n.setLocale('en')
    expect(document.activeElement).toBe(view.filter)
    expect(view.filter.value).toBe('夜間班')
    expect(view.panel.getAttribute('aria-label')).toBe('Placement preview')
    query(view.filter, '')
    expect(before.value).toBe('night')
    expect(view.row('next')).toContain('夜間班')
    expect(engine.canUndo()).toBe(false)
  })

  it('參照不再相符時清空預覽，不會把宿主新編輯的另一場當成原本的插入點', () => {
    const { engine, dialog, destination, position, before, confirm } = setup([
      container('source'),
      container('上午', [
        card('first', '週一場'),
        card('second', '週一場'),
        card('third', '週末場'),
      ]),
      container('下午', [card('late', '週末夜'), card('evening', '週末晚')]),
    ])
    const view = placement(dialog)
    change(destination, '上午')
    change(position, 'before')
    query(view.filter, '週一場')
    expect(before.value).toBe('')
    change(before, 'second')
    expect(view.row('next')).toContain('週一場')
    engine.update('second-heading', { content: '改期至週三' })
    const changed = engine.getTree()
    expect([...before.options].map((o) => o.value)).toContain('first')
    expect(before.value).toBe('')
    expect(confirm.disabled).toBe(true)
    expect(view.panel.hidden).toBe(true)
    confirm.click()
    expect(engine.getTree()).toBe(changed)
    query(view.filter, '不存在的場次')
    expect(before.disabled).toBe(true)
    change(destination, '下午')
    expect(view.filter.value).toBe('')
    expect(before.value).toBe('')
    expect(confirm.disabled).toBe(true)
  })

  it('舊宿主沒有批次移動介面時仍可搜尋目的地與插入參照並只搬一件', () => {
    const { engine, dialog, search, destination, position, confirm } = setup([
      container('source'),
      card('dst', '影像教室', '教室'),
    ])
    engine.moveChildren = undefined
    engine.insertChildren = undefined
    engine.insert('dst', card('one', '講義'), 1)
    engine.insert('dst', card('two', '投影片'), 2)
    const original = engine.getTree()
    query(search, '影像教室')
    expect(destination.value).toBe('dst')
    change(position, 'before')
    query(placement(dialog).filter, '投影片')
    confirm.click()
    expect(findNode(engine.getTree(), 'dst')?.children?.map((node) => node.id)).toEqual([
      'dst-heading',
      'one',
      'source',
      'two',
    ])
    engine.undo()
    expect(engine.getTree()).toBe(original)
  })

  it('送出前重新比對宿主控制的摘錄，失去所選會場時不自動改到另一個相符會場', () => {
    let owned = false
    const richText = { supports: (node: ComponentNode) => owned && node.id === 'east-heading' }
    const { search, destination, confirm, engine, dialog } = setup(
      [
        container('source'),
        card('east', '展覽報到 東館', '會場'),
        card('west', '展覽報到 西館', '會場'),
      ],
      'source',
      undefined,
      { richText },
    )
    query(search, '展覽報到')
    change(destination, 'east')
    const original = engine.getTree()
    owned = true
    confirm.click()
    expect(engine.getTree()).toBe(original)
    expect(engine.canUndo()).toBe(false)
    expect(dialog.isConnected).toBe(true)
    expect(placement(dialog).panel.hidden).toBe(true)
    expect(destination.value).toBe('')
    expect([...destination.options].map((option) => option.value)).toEqual(['', 'west'])
    expect(confirm.disabled).toBe(true)
  })
})

describe('元件搬移', () => {
  it.each(['move', 'copy'] as const)('從圖片 %s 整組連結與圖源，完成後選取可編輯的圖片', (mode) => {
    const image: ComponentNode = {
      id: 'img',
      type: 'image',
      name: '工作坊海報',
      style: { display: 'block', width: '200px' },
      attributes: { src: '/desktop.jpg', alt: '版畫' },
    }
    const drafting = createEngine({ doc: { version: 1, root: container('root', [image]) } })
    expect(setImageLink(drafting, image.id, '/workshop')).toBe(true)
    expect(setMobileImageSource(drafting, image.id, '/mobile.jpg')).toBe(true)
    const link = drafting.getTree().children![0]!
    drafting.destroy()
    const { engine, destination, dialog, confirm, onClose } = setup(
      [container('主視覺', [link]), container('目的地')],
      image.id,
      undefined,
      { mode },
    )
    expect(dialog.querySelector('.sigil-move-source')?.textContent).toContain('主視覺 › 工作坊海報')
    expect([...destination.options].map((option) => option.value)).toEqual([
      '頁面',
      '主視覺',
      '目的地',
    ])
    expect(confirm.disabled).toBe(mode === 'move')
    const original = engine.getTree()
    change(destination, '目的地')
    confirm.click()
    const placed = findNode(engine.getTree(), '目的地')!.children![0]!
    expect(placed.attributes?.href).toBe('/workshop')
    const picture = placed.children![0]!
    const [source, photo] = picture.children!
    expect(picture.tagName).toBe('picture')
    expect(source?.attributes?.srcset).toBe('/mobile.jpg')
    expect(photo?.attributes).toEqual(image.attributes)
    expect(engine.getSelection()).toBe(photo!.id)
    if (mode === 'copy') {
      expect(photo!.id).not.toBe(image.id)
      expect(findNode(engine.getTree(), link.id)).toBe(link)
      expect(onClose).toHaveBeenCalledExactlyOnceWith(true, photo!.id)
    } else {
      expect(placed).toBe(link)
      expect(findNode(engine.getTree(), '主視覺')?.children).toEqual([])
      expect(onClose).toHaveBeenCalledExactlyOnceWith(true)
    }
    engine.undo()
    expect(engine.getTree()).toBe(original)
    expect(engine.canUndo()).toBe(false)
  })

  it('辨別可移動的完整元件與受保護的內容', () => {
    const body = container('body', [
      { id: 'source', type: 'text', content: '貓' },
      { ...container('locked', [container('nested', [container('grandchild')])]), locked: true },
      {
        ...container('details', [{ id: 'q', type: 'text', tagName: 'summary' }, container('a')]),
        tagName: 'details',
      },
      {
        ...container('slot', [container('slot-child')]),
        shortcode: { name: 'gallery', props: {} },
      },
      { ...container('rich', [container('rich-child')]), attributes: { 'data-rich': 'true' } },
      { ...container('list', [container('li')]), tagName: 'ul' },
    ])
    const richText = {
      supports: (node: ComponentNode) => node.attributes?.['data-rich'] === 'true',
    }
    for (const id of ['source', 'details', 'slot', 'rich', 'list'])
      expect(canMoveComponent(body, id, richText), id).toBe(true)
    for (const id of [
      'body',
      'q',
      'a',
      'slot-child',
      'rich-child',
      'li',
      'locked',
      'nested',
      'grandchild',
      'unknown',
    ])
      expect(canMoveComponent(body, id, richText), id).toBe(false)
  })

  it('目標有完整路徑；排除來源子樹、鎖定與特殊結構，搜尋到舊文件內省略 children 的空欄', () => {
    const { search, destination, dialog } = setup([
      container('source', [container('child')]),
      container('section', [{ id: 'col', type: 'column', name: 'empty' }]),
      { ...container('locked', [container('inside')]), locked: true },
      { ...container('faq', [container('q')]), tagName: 'DETAILS' },
      { ...container('slot'), type: 'shortcode' },
      { ...container('rich'), type: 'rich-text' },
    ])
    expect([...destination.options].map((o) => o.value)).toEqual(['頁面', 'section', 'col'])
    query(search, 'SECTION Ｅｍｐｔｙ')
    expect(destination.value).toBe('col')
    expect(destination.selectedOptions[0]?.textContent).toBe('頁面 › section › empty')
    expect(dialog.querySelector('.sigil-move-source')?.textContent).toContain('頁面 › source')
  })

  it('同名路徑可區辨；匿名空欄與未命名區段有可讀名稱', () => {
    const { destination } = setup([
      container('source'),
      { id: 'a', type: 'section', children: [{ id: 'c1', type: 'column' }] },
      { id: 'b', type: 'section', children: [{ id: 'c2', type: 'column' }] },
    ])
    const names = [...destination.options].map((entry) => entry.textContent)
    expect(names).toContain('頁面 › 區段 › 欄')
    expect(names).toContain('頁面 › 區段 · 2 › 欄')
  })

  it('預覽與搜尋不寫入文件，確認寫入一次且可復原', () => {
    const { engine, destination, position, before, preview, confirm, onClose, trigger } = setup([
      container('source'),
      container('target', [container('a'), container('b')]),
    ])
    const original = engine.getTree()
    change(destination, 'target')
    change(position, 'before')
    expect(confirm.disabled).toBe(true)
    change(before, 'b')
    expect(preview.textContent).toContain('頁面 › target · 在「b」之前')
    expect(engine.getTree()).toBe(original)
    expect(engine.canUndo()).toBe(false)
    confirm.click()
    expect(engine.getTree().children?.[0]?.children?.map((node) => node.id)).toEqual([
      'a',
      'source',
      'b',
    ])
    expect(onClose).toHaveBeenCalledExactlyOnceWith(true)
    expect(document.activeElement).toBe(trigger)
    engine.undo()
    expect(engine.getTree()).toBe(original)
    expect(engine.canUndo()).toBe(false)
  })

  it('同一容器的指定位置使用排除來源後的順序，原位置不能送出', () => {
    const { engine, position, before, confirm } = setup([
      container('a'),
      container('source'),
      container('b'),
      container('c'),
    ])
    change(position, 'before')
    expect([...before.options].map((opt) => opt.value)).not.toContain('source')
    change(before, 'b')
    expect(confirm.disabled).toBe(true)
    change(before, 'c')
    expect(confirm.disabled).toBe(false)
    confirm.click()
    expect(engine.getTree().children?.map((node) => node.id)).toEqual(['a', 'b', 'source', 'c'])
  })

  it('重新讀取目標與同層元件，外部鎖定或刪除後不會改移到別處', () => {
    const { engine, destination, position, before, confirm, preview } = setup([
      container('source'),
      container('target', [container('a'), container('b')]),
      container('other'),
    ])
    const move = vi.spyOn(engine, 'move')
    change(destination, 'target')
    change(position, 'before')
    change(before, 'b')
    engine.remove('b')
    expect(before.value).toBe('')
    expect(confirm.disabled).toBe(true)
    change(before, 'a')
    engine.update('target', { locked: true })
    expect(destination.value).toBe('')
    expect(preview.textContent).toContain('選擇目的地')
    confirm.click()
    expect(move).not.toHaveBeenCalled()
  })

  it('分頁顯示目的地，搜尋可直接抵達結果上限之外，沒有符合時停用提交', () => {
    const { search, destination, confirm, dialog } = setup([
      container('source'),
      ...Array.from({ length: 300 }, (_, i) => container('page-' + i)),
    ])
    expect(destination.options.length).toBeLessThan(100)
    const more = dialog.querySelector<HTMLButtonElement>('.sigil-move-more')!
    const count = destination.options.length
    more.click()
    expect(destination.options.length).toBeGreaterThan(count)
    query(search, 'page-299')
    expect(destination.value).toBe('page-299')
    expect(more.hidden).toBe(true)
    query(search, 'missing')
    expect(destination.disabled).toBe(true)
    expect(confirm.disabled).toBe(true)
  })

  it('Esc、取消、外部切換選取與銷毀都回復焦點且只通知一次', () => {
    for (const kind of ['esc', 'cancel', 'selection', 'lock', 'destroy']) {
      const { engine, dialog, search, trigger, onClose, close } = setup([
        container('source'),
        container('other'),
      ])
      expect(document.activeElement).toBe(search)
      if (kind === 'esc')
        search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      if (kind === 'cancel')
        dialog.querySelector<HTMLButtonElement>('.sigil-move-actions .sigil-btn--ghost')!.click()
      if (kind === 'selection') engine.select('other')
      if (kind === 'lock') engine.update('source', { locked: true })
      if (kind === 'destroy') close()
      close()
      expect(dialog.isConnected, kind).toBe(false)
      expect(onClose, kind).toHaveBeenCalledExactlyOnceWith(false)
      expect(document.activeElement, kind).toBe(trigger)
      expect(engine.canUndo(), kind).toBe(kind === 'lock')
    }
  })

  it('語系切換會更新對話框文字並保留搜尋和選取', () => {
    const i18n = createI18n({
      zh: {},
      en: { 'move.title': 'Move component', 'move.first': 'Beginning' },
    })
    const { dialog, search, position, destination, preview } = setup(
      [container('source'), container('target')],
      'source',
      i18n,
    )
    query(search, 'target')
    change(position, 'first')
    i18n.setLocale('en')
    expect(dialog.querySelector('h2')?.textContent).toBe('Move component')
    expect(search.value).toBe('target')
    expect(destination.value).toBe('target')
    expect(preview.textContent).toContain('Beginning')
  })
})

describe('複製到指定位置', () => {
  it('將完整副本插在指定元件之前，保留原件和外部參照，副本的 HTML ID 與內部連結一致', () => {
    const source: ComponentNode = {
      ...container('source', [
        { id: 'title', type: 'text', content: '場次', attributes: { ID: 'title' } },
        {
          id: 'link',
          type: 'button',
          tagName: 'a',
          content: '前往',
          attributes: { href: '#title', 'aria-labelledby': 'title outside' },
        },
      ]),
      style: { display: 'grid' },
      responsiveStyles: { mobile: { display: 'block' } },
    }
    const outside = {
      ...container('outside'),
      attributes: { id: 'outside', 'aria-describedby': 'title' },
    }
    const { engine, dialog, copy, confirm, destination, position, before, onClose } = setup([
      source,
      container('target', [container('a'), container('b')]),
      outside,
    ])
    const original = engine.getTree()
    const insert = vi.spyOn(engine, 'insert')
    copy.click()
    expect(dialog.querySelector('h2')?.textContent).toBe('複製到指定位置')
    expect(confirm.textContent).toBe('建立副本')
    change(destination, 'target')
    change(position, 'before')
    change(before, 'b')
    expect(engine.getTree()).toBe(original)
    confirm.click()
    const selected = engine.getSelection()!
    expect(selected).not.toBe('source')
    const cloned = findNode(engine.getTree(), selected)!
    expect(findNode(engine.getTree(), 'target')?.children?.map((child) => child.id)).toEqual([
      'a',
      selected,
      'b',
    ])
    expect(findNode(engine.getTree(), 'source')).toBe(source)
    expect(findNode(engine.getTree(), 'outside')).toBe(outside)
    expect(cloned.children?.map((child) => child.id)).not.toContain('title')
    expect(cloned.children?.map((child) => child.id)).not.toContain('link')
    expect(cloned.children?.map((child) => child.attributes)).toEqual([
      { ID: 'title-copy' },
      { href: '#title-copy', 'aria-labelledby': 'title-copy outside' },
    ])
    expect(cloned.responsiveStyles).toEqual(source.responsiveStyles)
    expect(cloned.style).toEqual(source.style)
    expect(insert).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledExactlyOnceWith(true, selected)
    engine.undo()
    expect(engine.getTree()).toBe(original)
    expect(engine.canUndo()).toBe(false)
    engine.redo()
    expect(engine.getSelection()).toBe(selected)
    expect(findNode(engine.getTree(), selected)).toBe(cloned)
  })

  it('同一容器可複製到原件前；切換模式保留搜尋及仍合法的目的地和位置', () => {
    const { engine, dialog, move, copy, search, destination, position, before, confirm, preview } =
      setup([container('row', [container('source'), container('second')])])
    expect(move.checked).toBe(true)
    query(search, 'row')
    change(position, 'before')
    change(before, 'second')
    expect(confirm.disabled).toBe(true)
    copy.click()
    expect(move.checked).toBe(false)
    expect(copy.checked).toBe(true)
    expect(confirm.disabled).toBe(false)
    expect(search.value).toBe('row')
    expect(before.value).toBe('second')
    expect(destination.value).toBe('row')
    change(before, 'source')
    expect(preview.textContent).toContain('在「source」之前')
    move.click()
    expect(dialog.querySelector('h2')?.textContent).toBe('移動元件')
    expect(before.value).toBe('')
    expect(confirm.disabled).toBe(true)
    copy.click()
    change(before, 'source')
    confirm.click()
    expect(findNode(engine.getTree(), 'row')?.children?.map((child) => child.id)).toEqual([
      engine.getSelection(),
      'source',
      'second',
    ])
  })

  it('可從副本模式直接開始，鍵盤可操作兩種模式，語系切換維持模式與文字', () => {
    const i18n = createI18n({
      zh: {},
      en: {
        'move.mode': 'Action',
        'move.mode_copy': 'Create a copy',
        'move.copy_title': 'Copy to',
        'move.copy_confirm': 'Create copy',
        'move.confirm': 'Move',
        'move.title': 'Move component',
      },
    })
    const { engine, dialog, confirm, copy, move, search, trigger, onClose } = setup(
      [container('source')],
      'source',
      i18n,
      { mode: 'copy' },
    )
    i18n.setLocale('en')
    expect(copy.checked).toBe(true)
    expect(dialog.querySelector('h2')?.textContent).toBe('Copy to')
    expect(dialog.querySelector('[role=radiogroup]')?.getAttribute('aria-label')).toBe('Action')
    expect(copy.parentElement?.textContent).toBe('Create a copy')
    expect(confirm.textContent).toBe('Create copy')
    expect(confirm.disabled).toBe(false)
    expect(document.activeElement).toBe(search)
    confirm.focus()
    confirm.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(document.activeElement).toBe(copy)
    copy.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }))
    expect(document.activeElement).toBe(confirm)
    move.click()
    expect(confirm.disabled).toBe(true)
    expect(confirm.textContent).toBe('Move')
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(document.activeElement).toBe(trigger)
    expect(engine.canUndo()).toBe(false)
    expect(onClose).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('重新解析目前來源、目的地和相對元件；不會複製到已鎖定或消失的目的地', () => {
    const richText = {
      supports: (node: ComponentNode) => node.attributes?.['data-rich'] === 'true',
    }
    const { engine, destination, position, before, confirm, onClose } = setup(
      [
        container('source'),
        container('parent', [container('target', [container('a')])]),
        { ...container('rich', [container('inside')]), attributes: { 'data-rich': 'true' } },
        { ...container('short', [container('slot')]), shortcode: { name: 'slot', props: {} } },
      ],
      'source',
      undefined,
      { mode: 'copy', richText },
    )
    expect([...destination.options].map((option) => option.value)).toEqual([
      '頁面',
      'parent',
      'target',
      'a',
    ])
    change(destination, 'target')
    change(position, 'before')
    change(before, 'a')
    engine.remove('a')
    expect(before.value).toBe('')
    expect(confirm.disabled).toBe(true)
    change(position, 'last')
    engine.update('parent', { locked: true })
    expect(destination.value).toBe('')
    expect(confirm.disabled).toBe(true)
    confirm.click()
    expect(onClose).not.toHaveBeenCalled()
    engine.update('parent', { locked: false })
    change(destination, 'target')
    engine.update('source', { name: '改名後' })
    confirm.click()
    const selected = engine.getSelection()!
    expect(findNode(engine.getTree(), selected)?.name).toBe('改名後')
    expect(onClose).toHaveBeenCalledExactlyOnceWith(true, selected)
  })

  it.each(['undo', 'select', 'remove-on-select'])(
    '宿主在插入時執行 %s 時，只回報一次取消並尊重宿主選取',
    (during) => {
      const { engine, confirm, onClose } = setup(
        [container('source'), container('other')],
        'source',
        undefined,
        { mode: 'copy' },
      )
      engine.subscribe((event) => {
        if (event.type === 'patch' && event.patch.type === 'insert') {
          if (during === 'undo') engine.undo()
          if (during === 'select') engine.select('other')
        }
        if (
          during === 'remove-on-select' &&
          event.type === 'selection' &&
          event.id &&
          event.id !== 'source'
        )
          engine.remove(event.id)
      })
      confirm.click()
      expect(onClose).toHaveBeenCalledExactlyOnceWith(false)
      if (during === 'select') expect(engine.getSelection()).toBe('other')
      else expect(engine.getTree().children?.length).toBe(2)
    },
  )

  it('送出時會重新詢問宿主 resolver，避免在已由宿主接管的容器內插入', () => {
    const owned = new Set<string>()
    const richText = { supports: (node: ComponentNode) => owned.has(node.id) }
    const { engine, destination, confirm } = setup(
      [container('source'), container('target')],
      'source',
      undefined,
      { mode: 'copy', richText },
    )
    change(destination, 'target')
    owned.add('target')
    confirm.click()
    expect(destination.value).toBe('')
    expect(confirm.disabled).toBe(true)
    expect(engine.canUndo()).toBe(false)
  })

  it('組字時保留輸入和對話框，完成後更新搜尋；宿主切成 inert 不建立副本', () => {
    const { engine, search, destination, dialog, confirm, onClose, trigger } = setup(
      [container('source'), container('活動區')],
      'source',
      undefined,
      { mode: 'copy' },
    )
    const original = engine.getTree()
    search.dispatchEvent(new Event('compositionstart'))
    query(search, '活動')
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }))
    confirm.click()
    expect(destination.value).toBe('頁面')
    expect(dialog.isConnected).toBe(true)
    expect(engine.getTree()).toBe(original)
    search.dispatchEvent(new Event('compositionend'))
    expect(destination.value).toBe('活動區')
    trigger.setAttribute('inert', '')
    confirm.click()
    expect(engine.canUndo()).toBe(false)
    expect(onClose).toHaveBeenCalledExactlyOnceWith(false)
  })
})

function sourcePicker(dialog: HTMLDialogElement) {
  const element = dialog.querySelector<HTMLElement>('.sigil-move-siblings')!
  const expand = element.querySelector<HTMLButtonElement>('button[aria-expanded]')!
  const search = element.querySelector<HTMLInputElement>('input[type=search]')!
  const checkboxes = () =>
    Array.from(element.querySelectorAll<HTMLInputElement>('input[type=checkbox]'))
  const checkbox = (id: string) => checkboxes().find((input) => input.value === id)!
  return {
    element,
    expand,
    search,
    checkboxes,
    checkbox,
    more: element.querySelector<HTMLButtonElement>('.sigil-move-more-siblings')!,
    clear: element.querySelector<HTMLButtonElement>('.sigil-move-reset-siblings')!,
    list: element.querySelector<HTMLElement>('.sigil-move-sibling-list')!,
    selectMatches: element.querySelector<HTMLButtonElement>('.sigil-move-select-matches')!,
    clearMatches: element.querySelector<HTMLButtonElement>('.sigil-move-clear-matches')!,
    review: element.querySelector<HTMLButtonElement>('.sigil-move-review-selected')!,
    prune: dialog.querySelector<HTMLButtonElement>('.sigil-move-prune-selection')!,
  }
}

describe('一起選取同層元件', () => {
  it('可跨過未選取的同層元件，一次搬移到指定位置並復原', () => {
    const { engine, dialog, confirm, destination, position, before, preview, onClose } = setup([
      container('來源', [
        container('甲', [container('甲內')]),
        container('保留'),
        container('source', [container('來源裡面')]),
        { ...container('鎖'), locked: true },
        container('另一側'),
      ]),
      container('目的', [container('尾')]),
    ])
    const original = engine.getTree()
    const picker = sourcePicker(dialog)
    expect(picker.expand.getAttribute('aria-expanded')).toBe('false')
    expect(picker.checkboxes()).toHaveLength(0)
    picker.expand.click()
    expect(picker.checkboxes().map((input) => input.value)).toEqual(['甲', '保留', 'source'])
    expect(picker.checkbox('source').disabled).toBe(true)
    expect(picker.checkbox('source').checked).toBe(true)
    picker.checkbox('甲').click()
    expect([...destination.options].map((option) => option.value)).not.toContain('甲內')
    expect([...destination.options].map((option) => option.value)).not.toContain('甲')
    change(position, 'before')
    expect([...before.options].map((option) => option.value)).toEqual(['', '保留', '鎖', '另一側'])
    change(before, '另一側')
    expect(confirm.disabled).toBe(true)
    expect(preview.textContent).toContain('鎖定項目')
    change(destination, '目的')
    change(before, '尾')
    expect(preview.textContent).toContain('已選 2 個元件')
    expect(confirm.disabled).toBe(false)
    expect(engine.canUndo()).toBe(false)
    confirm.click()
    expect(onClose).toHaveBeenCalledExactlyOnceWith(true)
    expect(engine.getSelection()).toBe('source')
    expect(findNode(engine.getTree(), '來源')!.children!.map((child) => child.id)).toEqual([
      '保留',
      '鎖',
      '另一側',
    ])
    expect(findNode(engine.getTree(), '目的')!.children!.map((child) => child.id)).toEqual([
      '甲',
      'source',
      '尾',
    ])
    engine.undo()
    expect(engine.getTree()).toBe(original)
    expect(engine.canUndo()).toBe(false)
  })

  it('切換操作保留來源勾選與搜尋，可在選取的同層元件前建立副本', () => {
    const { engine, dialog, copy, move, position, before, confirm, onClose } = setup([
      container('source'),
      container('保留'),
      container('參照'),
    ])
    const original = engine.getTree()
    const picker = sourcePicker(dialog)
    picker.expand.click()
    query(picker.search, '參照')
    picker.checkbox('參照').click()
    change(position, 'before')
    copy.click()
    expect(picker.search.value).toBe('參照')
    expect(picker.checkbox('參照').checked).toBe(true)
    change(before, 'source')
    move.click()
    expect(before.value).toBe('')
    expect(confirm.disabled).toBe(true)
    copy.click()
    change(before, 'source')
    confirm.click()
    const children = engine.getTree().children!
    expect(children.map((node) => node.name)).toEqual(['source', '參照', 'source', '保留', '參照'])
    expect(children[0]!.id).toBe(engine.getSelection())
    expect(children[1]!.id).not.toBe('參照')
    expect(onClose).toHaveBeenCalledExactlyOnceWith(true, children[0]!.id)
    engine.undo()
    expect(engine.getTree()).toBe(original)
    expect(engine.canUndo()).toBe(false)
  })

  it('同層元件被鎖定後必須重新選取，可只保留目前元件', () => {
    const { engine, dialog, destination, confirm, preview } = setup([
      container('來源', [container('source'), container('甲')]),
      container('目的'),
    ])
    const picker = sourcePicker(dialog)
    picker.expand.click()
    picker.checkbox('甲').click()
    change(destination, '目的')
    engine.update('甲', { locked: true })
    expect(confirm.disabled).toBe(true)
    expect(preview.textContent).toContain('請重新選取')
    confirm.click()
    expect(findNode(engine.getTree(), '目的')!.children).toBeUndefined()
    picker.clear.click()
    expect(confirm.disabled).toBe(false)
    confirm.click()
    expect(findNode(engine.getTree(), '目的')!.children?.map((node) => node.id)).toEqual(['source'])
  })

  it('舊宿主僅提供批量複製時，保留單項移動與已選取的群組', () => {
    const { engine, dialog, move, copy, confirm } = setup([container('source'), container('甲')])
    engine.moveChildren = undefined
    engine.update('甲', { name: '甲二' })
    const picker = sourcePicker(dialog)
    expect(picker.element.hidden).toBe(true)
    expect(move.disabled).toBe(false)
    expect(confirm.disabled).toBe(false)
    copy.click()
    picker.expand.click()
    query(picker.search, '甲二')
    picker.selectMatches.click()
    expect(move.disabled).toBe(true)
    picker.clear.click()
    expect(move.disabled).toBe(false)
    move.click()
    expect(picker.element.hidden).toBe(true)
    confirm.click()
    expect(engine.getTree().children?.map((node) => node.id)).toEqual(['甲', 'source'])
  })

  it.each(['undo', 'remove-on-select'])('同步宿主執行 %s 時不回報整組副本建立完成', (during) => {
    const { engine, dialog, copy, destination, confirm, onClose } = setup([
      container('來源', [container('source'), container('甲')]),
      container('目的'),
    ])
    const picker = sourcePicker(dialog)
    copy.click()
    picker.expand.click()
    picker.checkbox('甲').click()
    change(destination, '目的')
    engine.subscribe((event) => {
      if (during === 'undo' && event.type === 'tree' && event.childChanges && engine.canUndo())
        engine.undo()
      if (during === 'remove-on-select' && event.type === 'selection' && event.id !== 'source') {
        const extra = findNode(engine.getTree(), '目的')?.children?.[1]
        if (extra) engine.remove(extra.id)
      }
    })
    confirm.click()
    expect(onClose).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('依實際畫布目的地的能力提示單項或多項跨容器搬移，複製時清除', () => {
    const surface = document.createElement('iframe')
    document.body.append(surface)
    cleanups.push(() => surface.remove())
    const canvas = surface.contentDocument!
    const source = canvas.createElement('section')
    source.dataset.sigilId = '原位'
    const target = canvas.createElement('section')
    target.dataset.sigilId = '目的'
    canvas.body.append(source, target)
    Object.defineProperty(target, 'moveBefore', { value: undefined, configurable: true })
    const frame = canvas.createElement('iframe')
    frame.dataset.sigilId = 'source'
    source.append(frame)
    const extras = canvas.createElement('div')
    extras.dataset.sigilId = '甲'
    source.append(extras)

    const { dialog, copy, move, destination, confirm, engine } = setup(
      [container('原位', [container('source'), container('甲')]), container('目的')],
      'source',
      undefined,
      { getCanvasDocument: () => canvas },
    )
    const notice = dialog.querySelector<HTMLElement>('.sigil-move-frame-notice')!
    change(destination, '目的')
    expect(notice.hidden).toBe(false)
    expect(
      document.getElementById(confirm.getAttribute('aria-describedby')!)?.textContent,
    ).toContain('先儲存')
    copy.click()
    expect(notice.hidden).toBe(true)
    expect(confirm.hasAttribute('aria-describedby')).toBe(false)
    frame.remove()
    source.append(canvas.createElement('aside'))
    extras.append(canvas.createElement('iframe'))
    move.click()
    expect(notice.hidden).toBe(true)
    const picker = sourcePicker(dialog)
    picker.expand.click()
    picker.checkbox('甲').click()
    expect(notice.hidden).toBe(false)
    Object.defineProperty(target, 'moveBefore', { value: () => {}, configurable: true })
    change(destination, '目的')
    expect(notice.hidden).toBe(true)
    Object.defineProperty(target, 'moveBefore', { value: undefined })
    const previous = engine.getTree()
    confirm.click()
    expect(engine.getTree()).toBe(previous)
    expect(notice.hidden).toBe(false)
    confirm.click()
    expect(findNode(engine.getTree(), '目的')?.children?.map((node) => node.id)).toEqual([
      'source',
      '甲',
    ])
  })

  it('長列表支援分批顯示、輸入法與搜尋，切換語系時保留焦點與勾選', () => {
    const i18n = createI18n({ zh: {}, en: {} })
    const { engine, dialog, preview } = setup(
      [container('source'), ...Array.from({ length: 80 }, (_, i) => container('sibling-' + i))],
      'source',
      i18n,
    )
    const picker = sourcePicker(dialog)
    picker.expand.click()
    expect(picker.checkboxes()).toHaveLength(40)
    picker.more.click()
    expect(picker.checkboxes()).toHaveLength(80)
    picker.search.dispatchEvent(new CompositionEvent('compositionstart'))
    query(picker.search, 'ＳＩＢＬＩＮＧ－７９')
    expect(picker.checkboxes()).toHaveLength(80)
    picker.search.dispatchEvent(new CompositionEvent('compositionend'))
    expect(picker.checkboxes().map((check) => check.value)).toEqual(['sibling-79'])
    picker.checkbox('sibling-79').focus()
    picker.checkbox('sibling-79').click()
    i18n.setLocale('en')
    expect(picker.expand.textContent).toBe('Select siblings')
    expect(preview.textContent).toContain('2 components selected')
    expect(picker.checkbox('sibling-79').checked).toBe(true)
    expect(document.activeElement).toBe(picker.checkbox('sibling-79'))
    picker.expand.click()
    picker.expand.click()
    expect(picker.search.value).toBe('ＳＩＢＬＩＮＧ－７９')
    expect(engine.canUndo()).toBe(false)
  })
})

describe('搜尋並核對多個搬移來源', () => {
  it('宿主變更隱藏目前的控制項時，鍵盤焦點仍留在可操作的搜尋欄', () => {
    const { engine, dialog, search } = setup([
      container('source'),
      ...Array.from({ length: 40 }, (_, i) => container('sibling-' + i)),
    ])
    const picker = sourcePicker(dialog)
    picker.expand.click()
    picker.more.focus()
    engine.remove('sibling-39')
    expect(picker.more.hidden).toBe(true)
    expect(document.activeElement).toBe(picker.search)
    engine.update('sibling-0', { locked: true })
    expect(picker.element.hidden).toBe(true)
    expect(document.activeElement).toBe(search)
  })

  it('一次加入未載入的相符元件，保留其他勾選及鎖定界線，再以一筆歷程搬移', () => {
    const matches = Array.from({ length: 85 }, (_, i) => container('陶藝場次-' + i))
    const { engine, dialog, destination, confirm, preview } = setup([
      container('來源', [
        container('備註'),
        container('source'),
        ...matches,
        { ...container('鎖'), locked: true },
        container('陶藝場次-鎖後'),
      ]),
      container('目的'),
    ])
    const original = engine.getTree()
    const picker = sourcePicker(dialog)
    picker.expand.click()
    picker.checkbox('備註').click()
    query(picker.search, '陶藝場次')
    expect(picker.checkboxes()).toHaveLength(40)
    expect(picker.selectMatches.textContent).toBe('選取所有相符項目（85）')
    picker.selectMatches.click()
    expect(preview.textContent).toContain('已選 87 個元件')
    expect(engine.getTree()).toBe(original)
    expect(engine.canUndo()).toBe(false)
    picker.review.click()
    expect(
      picker
        .checkboxes()
        .slice(0, 2)
        .map((node) => node.value),
    ).toEqual(['備註', 'source'])
    picker.more.click()
    picker.more.click()
    expect(picker.checkboxes()).toHaveLength(87)
    picker.checkbox('陶藝場次-84').click()
    expect(picker.checkbox('陶藝場次-84')).toBeUndefined()
    change(destination, '目的')
    confirm.click()
    const moved = engine.getTree()
    expect(findNode(moved, '目的')?.children?.map((node) => node.id)).toEqual([
      '備註',
      'source',
      ...matches.slice(0, -1).map((node) => node.id),
    ])
    expect(findNode(moved, '來源')?.children?.map((node) => node.id)).toEqual([
      '陶藝場次-84',
      '鎖',
      '陶藝場次-鎖後',
    ])
    engine.undo()
    expect(engine.getTree()).toBe(original)
    expect(engine.canUndo()).toBe(false)
    engine.redo()
    expect(engine.getTree()).toBe(moved)
  })

  it('只取消相符項的勾選，保留搜尋之外的元件及符合搜尋的起始元件', () => {
    const { engine, dialog, destination, confirm, preview } = setup([
      container('來源', [
        { ...container('source'), name: '講座開始' },
        container('講座上午'),
        container('地圖'),
        container('講座下午'),
      ]),
      container('目的'),
    ])
    const picker = sourcePicker(dialog)
    picker.expand.click()
    picker.checkbox('地圖').click()
    picker.checkbox('講座上午').click()
    query(picker.search, '講座')
    expect(picker.selectMatches.hidden).toBe(false)
    expect(picker.clearMatches.textContent).toBe('取消相符勾選（1）')
    picker.selectMatches.focus()
    picker.selectMatches.click()
    expect(picker.selectMatches.hidden).toBe(true)
    expect(document.activeElement).toBe(picker.clearMatches)
    expect(picker.clearMatches.textContent).toBe('取消相符勾選（2）')
    picker.clearMatches.click()
    expect(picker.clearMatches.hidden).toBe(true)
    expect(document.activeElement).toBe(picker.selectMatches)
    expect(picker.checkbox('source').checked).toBe(true)
    expect(preview.textContent).toContain('已選 2 個元件')
    query(picker.search, '未命中')
    expect(picker.selectMatches.hidden).toBe(true)
    expect(picker.clearMatches.hidden).toBe(true)
    change(destination, '目的')
    confirm.click()
    expect(findNode(engine.getTree(), '目的')?.children?.map((node) => node.id)).toEqual([
      'source',
      '地圖',
    ])
  })

  it('核對時忽略原搜尋；返回保留查詢、展開量與捲動位置，逐項排除後鍵盤焦點仍可繼續', () => {
    const i18n = createI18n({ zh: {}, en: {} })
    const siblings = Array.from({ length: 90 }, (_, i) => container('Session-' + i))
    const { engine, dialog, trigger, onClose } = setup(
      [container('source'), ...siblings],
      'source',
      i18n,
    )
    const original = engine.getTree()
    const picker = sourcePicker(dialog)
    picker.expand.click()
    query(picker.search, 'ＳＥＳＳＩＯＮ')
    picker.more.click()
    picker.checkbox('Session-68').click()
    picker.checkbox('Session-70').click()
    picker.list.scrollTop = 275
    picker.review.click()
    expect(picker.checkboxes().map((check) => check.value)).toEqual([
      'source',
      'Session-68',
      'Session-70',
    ])
    expect(picker.checkbox('source').disabled).toBe(true)
    picker.checkbox('Session-68').focus()
    picker.checkbox('Session-68').click()
    expect(document.activeElement).toBe(picker.checkbox('Session-70'))
    i18n.setLocale('en')
    expect(picker.review.textContent).toBe('Back to siblings')
    expect(document.activeElement).toBe(picker.checkbox('Session-70'))
    picker.review.click()
    expect(picker.search.value).toBe('ＳＥＳＳＩＯＮ')
    expect(picker.checkboxes()).toHaveLength(80)
    expect(picker.list.scrollTop).toBe(275)
    expect(picker.checkbox('Session-68').checked).toBe(false)
    expect(picker.checkbox('Session-70').checked).toBe(true)
    picker.expand.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(onClose).toHaveBeenCalledExactlyOnceWith(false)
    expect(engine.getTree()).toBe(original)
    expect(engine.canUndo()).toBe(false)
    expect(document.activeElement).toBe(trigger)
  })

  it.each(['刪除', '鎖定'])('宿主%s已勾選的元件後，可僅移除失效項目再確認', (action) => {
    const { engine, dialog, confirm, destination } = setup([
      container('來源', [
        container('source'),
        container('共同甲'),
        { ...container('共同乙'), name: '陶藝海報' },
        container('共同丙'),
      ]),
      container('目的'),
    ])
    const picker = sourcePicker(dialog)
    picker.expand.click()
    query(picker.search, '共同')
    picker.selectMatches.click()
    change(destination, '目的')
    if (action === '刪除') engine.remove('共同乙')
    else engine.update('共同乙', { locked: true })
    const before = engine.getTree()
    const valid = action === '刪除' ? ['source', '共同甲', '共同丙'] : ['source', '共同甲']
    expect(confirm.disabled).toBe(true)
    confirm.click()
    expect(engine.getTree()).toBe(before)
    picker.review.click()
    expect(picker.checkbox('共同乙')?.checked).toBe(true)
    expect(picker.checkbox('共同乙').parentElement?.textContent).toContain('陶藝海報')
    expect(picker.checkbox('共同乙').parentElement?.textContent).toContain('已失效')
    expect(picker.prune.textContent).toBe(`移除失效項目（${4 - valid.length}）`)
    picker.prune.click()
    expect(picker.checkboxes().map((check) => check.value)).toEqual(valid)
    expect(engine.getTree()).toBe(before)
    expect(confirm.disabled).toBe(false)
    confirm.click()
    expect(findNode(engine.getTree(), '目的')?.children?.map((node) => node.id)).toEqual(valid)
    engine.undo()
    expect(engine.getTree()).toBe(before)
  })

  it('組字中不套用舊搜尋的批次操作，完成組字後僅操作新相符項目', () => {
    const { engine, dialog, destination, confirm, preview } = setup([
      container('來源', [container('source'), container('午後原稿'), container('晨間初稿')]),
      container('目的'),
    ])
    const picker = sourcePicker(dialog)
    picker.expand.click()
    query(picker.search, '午後')
    picker.search.dispatchEvent(new CompositionEvent('compositionstart'))
    query(picker.search, '晨間')
    picker.selectMatches.click()
    expect(preview.textContent).not.toContain('已選 2 個元件')
    confirm.click()
    expect(engine.canUndo()).toBe(false)
    picker.search.dispatchEvent(new CompositionEvent('compositionend'))
    picker.selectMatches.click()
    change(destination, '目的')
    confirm.click()
    expect(findNode(engine.getTree(), '目的')?.children?.map((node) => node.id)).toEqual([
      'source',
      '晨間初稿',
    ])
  })

  it('宿主搬移全部已選項目至新來源時，確認前須明確接受目前來源位置', () => {
    const { engine, dialog, destination, confirm } = setup([
      container('來源', [container('source'), container('一起搬')]),
      container('新來源'),
      container('目的'),
    ])
    const picker = sourcePicker(dialog)
    picker.expand.click()
    picker.checkbox('一起搬').click()
    change(destination, '目的')
    engine.moveChildren!('來源', ['source', '一起搬'], '新來源', 0)
    const before = engine.getTree()
    expect(confirm.disabled).toBe(true)
    expect(picker.prune.textContent).toBe('採用目前來源位置')
    picker.prune.click()
    expect(engine.getTree()).toBe(before)
    expect(confirm.disabled).toBe(false)
    confirm.click()
    expect(findNode(engine.getTree(), '目的')?.children?.map((node) => node.id)).toEqual([
      'source',
      '一起搬',
    ])
    engine.undo()
    expect(engine.getTree()).toBe(before)
  })
})

it.each(['before', 'after'])(
  '參照移出後保留原名稱、查詢及候選，直到重新選擇（%s）',
  (direction) => {
    const card = (id: string, content: string): ComponentNode => ({
      ...container(id, [{ id: id + '-title', type: 'text', tagName: 'h2', content }]),
      name: '議程卡',
    })
    const { engine, dialog, destination, position, before, preview, confirm } = setup([
      container('source'),
      container('上午', [
        card('print', '印刷 第一場'),
        card('paper', '印刷 第二場'),
        card('wood', '木刻 第三場'),
      ]),
      container('下午'),
    ])
    const filter = dialog.querySelector<HTMLInputElement>('.sigil-move-before-search')!
    change(destination, '上午')
    change(position, direction)
    query(filter, '不存在')
    expect(preview.textContent).not.toContain('移出')
    query(filter, '印刷')
    change(before, 'print')
    engine.move('print', '下午', 0)
    expect(confirm.disabled).toBe(true)
    expect(preview.textContent).toContain('印刷 第一場')
    expect(preview.textContent).toContain('重新選擇參照元件')
    expect(before.value).toBe('')
    expect(filter.value).toBe('印刷')
    expect([...before.options].map((option) => option.value)).toContain('paper')
    engine.update('source', { name: '更新的來源' })
    for (const queryText of ['印刷', '', '議程卡']) {
      query(filter, queryText)
      expect(confirm.disabled).toBe(true)
      expect(before.value).toBe('')
      expect(preview.textContent).toContain('印刷 第一場')
    }
    const latest = engine.getTree()
    if (direction === 'before') change(position, 'first')
    else {
      filter.dispatchEvent(new CompositionEvent('compositionstart'))
      query(filter, '第二場')
      expect(before.value).toBe('')
      expect(confirm.disabled).toBe(true)
      filter.dispatchEvent(new CompositionEvent('compositionend'))
      expect(before.value).toBe('paper')
    }
    expect(confirm.disabled).toBe(false)
    expect(preview.textContent).not.toContain('重新選擇參照元件')
    expect(engine.getTree()).toBe(latest)
  },
)
