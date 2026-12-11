import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEngine, createI18n, type HistoryEngine, type I18n } from '@cluion/sigil-core'
import { openHistoryDialog } from '../src/index.js'

const cleanup: Array<() => void> = []
afterEach(() => {
  while (cleanup.length) cleanup.pop()?.()
})

function editor() {
  const engine = createEngine({
    doc: {
      version: 1,
      root: { id: 'title', type: 'text', name: 'Workshop title', content: 'First' },
    },
  })
  cleanup.push(() => engine.destroy())
  return engine
}
function open(engine: HistoryEngine, i18n?: I18n, savedId?: number) {
  const mount = document.createElement('div')
  const trigger = document.createElement('button')
  mount.append(trigger)
  document.body.append(mount)
  trigger.focus()
  const onClose = vi.fn()
  const handle = openHistoryDialog({ mount, engine, trigger, i18n, onClose, savedId })
  cleanup.push(() => {
    handle.close()
    mount.remove()
  })
  const dialog = mount.querySelector<HTMLDialogElement>('[role="dialog"]')!
  const list = dialog.querySelector<HTMLElement>('[role="listbox"]')!
  const query = dialog.querySelector<HTMLInputElement>('input[type="search"]')!
  const status = dialog.querySelector<HTMLElement>('[role="status"]')!
  const search = (value: string) => {
    query.focus()
    query.value = value
    query.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const row = (id: number) => list.querySelector<HTMLElement>(`[data-history-id="${id}"]`)
  const button = (key: string) => dialog.querySelector<HTMLButtonElement>('.sigil-history-' + key)!
  const key = (target: HTMLElement, key: string, shiftKey = false) => {
    const event = new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true })
    target.dispatchEvent(event)
    return event.defaultPrevented
  }
  return {
    parent: mount,
    trigger,
    handle,
    onClose,
    dialog,
    list,
    query,
    status,
    search,
    row,
    button,
    key,
  }
}

describe('編輯歷程對話框', () => {
  it('保留步驟名稱供同一編輯器搜尋，並結束連續輸入群組', () => {
    const engine = editor()
    engine.update('title', { content: 'Invitation draft' })
    const original = engine.getHistory()
    const ui = open(engine)
    ui.button('name_step').click()
    const form = ui.dialog.querySelector<HTMLFormElement>('.sigil-history-naming')!
    const input = form.querySelector('input')!
    input.value = 'Before art direction'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    form.requestSubmit()
    expect(engine.getHistory()).toEqual(original)
    expect(ui.row(original.currentId)?.textContent).toContain('Before art direction')

    engine.update('title', { content: 'New working title' })
    expect(engine.getHistory().currentId).not.toBe(original.currentId)
    expect(engine.getHistoryDocument?.(original.currentId)?.root.content).toBe('Invitation draft')
    ui.handle.close()
    const reopened = open(engine)
    const filter = reopened.dialog.querySelector<HTMLInputElement>(
      '.sigil-history-named-only input',
    )!
    filter.click()
    expect(reopened.list.querySelectorAll('[role=option]')).toHaveLength(1)
    expect(reopened.row(original.currentId)?.textContent).toContain('Before art direction')
    reopened.row(original.currentId)!.click()
    reopened.button('name_step').click()
    reopened.button('remove_step_name').click()
    expect(filter.checked).toBe(false)
    expect(filter.closest('[hidden]')).toBeTruthy()
    expect(engine.getTree().content).toBe('New working title')
  })

  it('宿主沿用歷程 ID 時，不使用已變更的比較基準', () => {
    const engine = editor()
    const checkpoint = vi
      .spyOn(engine, 'checkpointHistory')
      .mockImplementation(() => engine.getHistory().currentId)
    cleanup.push(() => checkpoint.mockRestore())
    engine.update('title', { content: 'Saved for comparison' })
    const id = engine.getHistory().currentId
    const ui = open(engine)
    ui.button('set_reference').click()
    expect(ui.row(id)?.hasAttribute('data-history-reference')).toBe(true)

    engine.update('title', { content: 'Changed by continuing to type' })
    expect(engine.getHistory().currentId).toBe(id)
    expect(ui.row(id)?.hasAttribute('data-history-reference')).toBe(false)
    expect(ui.button('compare').textContent).toBe('與上一步比較')
    expect(ui.dialog.querySelector('.sigil-history-reference-strip')?.textContent).toContain(
      '比較基準已變更或離開歷程',
    )
  })

  it('重做分支被取代時，清除其比較基準並保留搜尋焦點', () => {
    const engine = editor()
    engine.update('title', { content: 'Future booking' })
    const id = engine.getHistory().currentId
    engine.undo()
    const ui = open(engine)
    ui.search('Future booking')
    ui.row(id)!.click()
    ui.button('set_reference').click()
    expect(ui.button('clear_reference').hidden).toBe(false)
    ui.button('clear_reference').focus()

    engine.update('title', { content: 'A new branch' })
    expect(ui.button('clear_reference').hidden).toBe(true)
    expect(ui.button('compare').disabled).toBe(true)
    expect(ui.query.value).toBe('Future booking')
    expect(document.activeElement).toBe(ui.query)
  })

  it('關閉已失效的歷程還原時返回原查詢，舊來源無法修改新分支', () => {
    const engine = editor()
    engine.update('title', { content: 'Future booking' })
    const id = engine.getHistory().currentId
    engine.undo()
    const ui = open(engine)
    ui.search('Future booking')
    ui.row(id)!.click()
    ui.button('restore_fields').click()
    const review = ui.parent.querySelector<HTMLDialogElement>('.sigil-page-change-review')!
    const button = (label: string) =>
      [...review.querySelectorAll('button')].find((item) => item.textContent === label)!
    review.querySelector<HTMLButtonElement>('.sigil-page-change-list button')!.click()
    review.querySelector<HTMLInputElement>('input[type=checkbox]')!.click()
    expect(button('還原所選欄位（1）').disabled).toBe(false)

    engine.update('title', { content: 'The new branch' })
    expect(review.querySelector('[role=status]')?.textContent).toContain('來源步驟已變更或離開歷程')
    expect(button('還原所選欄位（1）').disabled).toBe(true)
    expect(button('重新整理').hidden).toBe(true)
    button('還原所選欄位（1）').click()
    expect(engine.getTree().content).toBe('The new branch')

    const close = button('返回歷程')
    expect(document.activeElement).toBe(close)
    close.click()
    expect(review.isConnected).toBe(false)
    expect(ui.query.value).toBe('Future booking')
    expect(document.activeElement).toBe(ui.query)
  })

  it('先選擇歷程才確認跳轉，取消或只開啟視窗都不改文件', () => {
    const engine = editor()
    engine.update('title', { content: '第二段' })
    engine.batch(() => engine.update('title', { content: '第三段' }))
    const { entries } = engine.getHistory()
    const [initial, past, latest] = entries
    engine.undo()
    const before = engine.getTree()
    const jump = vi.spyOn(engine, 'goToHistory')
    const ui = open(engine)
    expect(ui.dialog.open).toBe(true)
    expect(document.activeElement).toBe(ui.list)
    expect(ui.row(initial!.id)?.textContent).toContain('開啟文件')
    expect(ui.row(past!.id)?.getAttribute('aria-current')).toBe('step')
    expect(ui.row(latest!.id)?.textContent).toContain('可重做')
    expect(ui.row(latest!.id)?.querySelector('.sigil-history-detail')?.textContent).toBe('第三段')
    expect(ui.row(past!.id)?.querySelector('.sigil-history-detail')?.textContent).toBe('第二段')
    expect(ui.button('restore').disabled).toBe(true)

    ui.row(latest!.id)!.click()
    expect(ui.row(latest!.id)?.getAttribute('aria-selected')).toBe('true')
    expect(ui.row(past!.id)?.getAttribute('aria-current')).toBe('step')
    expect(engine.getTree()).toBe(before)
    expect(jump).not.toHaveBeenCalled()
    ui.button('restore').click()
    expect(jump).toHaveBeenCalledExactlyOnceWith(latest!.id)
    expect(engine.getTree().content).toBe('第三段')
    expect(ui.dialog.isConnected).toBe(false)
    expect(document.activeElement).toBe(ui.trigger)
    ui.handle.close()
    expect(ui.onClose).toHaveBeenCalledOnce()
  })

  it('Tab 在可用控制項間循環，Escape 放棄選定的步驟並把焦點還給原按鈕', () => {
    const engine = editor()
    engine.update('title', { content: '第二段' })
    const before = engine.getTree()
    const ui = open(engine)
    ui.query.focus()
    expect(ui.key(ui.query, 'Tab', true)).toBe(true)
    expect(document.activeElement).toBe(ui.button('close'))
    expect(ui.key(ui.button('close'), 'Tab')).toBe(true)
    expect(document.activeElement).toBe(ui.query)
    ui.list.focus()
    expect(ui.key(ui.list, 'Home')).toBe(true)
    expect(ui.button('restore').disabled).toBe(false)
    ui.query.focus()
    ui.key(ui.query, 'Tab', true)
    expect(document.activeElement).toBe(ui.button('restore'))
    ui.key(ui.button('restore'), 'Escape')
    expect(engine.getTree()).toBe(before)
    expect(document.activeElement).toBe(ui.trigger)
    expect(ui.onClose).toHaveBeenCalledOnce()
  })

  it('若外部編輯取代已選的重做分支，停用舊確認並顯示新的目前步驟', () => {
    const engine = editor()
    engine.update('title', { content: '即將移除' })
    const removedId = engine.getHistory().currentId
    engine.undo()
    const ui = open(engine)
    ui.row(removedId)!.click()
    ui.button('restore').focus()
    engine.update('title', { content: '保留新分支' })
    expect(ui.row(removedId)).toBeNull()
    expect(ui.button('restore').disabled).toBe(true)
    expect(document.activeElement).toBe(ui.list)
    const current = ui.row(engine.getHistory().currentId)!
    expect(current.getAttribute('aria-current')).toBe('step')
    expect(current.getAttribute('aria-selected')).toBe('true')
    expect(ui.list.getAttribute('aria-activedescendant')).toBe(current.id)
    ui.button('restore').click()
    expect(engine.getTree().content).toBe('保留新分支')
  })

  it('搜尋全部歷程的名稱、動作與文字，鍵盤按篩選順序選取，再以原步驟 ID 套用', () => {
    const engine = editor()
    for (let i = 1; i <= 96; i++) {
      const content = i === 7 || i === 42 ? 'Early registration ' + i : 'Draft ' + i
      engine.batch(() => engine.update('title', { content }))
    }
    const before = engine.getHistory()
    const early = before.entries[7]!.id
    const next = before.entries[42]!.id
    const ui = open(engine, undefined, early)
    expect(ui.row(early)).toBeNull()
    ui.search('edited text')
    expect(ui.status.textContent).toBe('96 個相符步驟')
    ui.button('earlier').click()
    expect(ui.list.querySelector('[role="option"]')?.getAttribute('aria-posinset')).toBe('17')
    ui.search('edited text workshop Early registration')
    expect(ui.status.textContent).toBe('2 個相符步驟')
    expect(ui.row(early)?.getAttribute('aria-posinset')).toBe('1')
    expect(ui.row(early)?.getAttribute('aria-setsize')).toBe('2')
    expect(ui.row(early)?.dataset.historySaved).toBe('true')
    expect(ui.row(early)?.querySelector('mark')?.textContent).toBe('Workshop')
    expect(ui.button('restore').disabled).toBe(true)

    ui.key(ui.query, 'ArrowDown')
    expect(document.activeElement).toBe(ui.list)
    expect(ui.row(early)?.getAttribute('aria-selected')).toBe('true')
    ui.key(ui.list, 'ArrowDown')
    expect(ui.row(next)?.getAttribute('aria-selected')).toBe('true')
    expect(engine.getHistory().currentId).toBe(before.currentId)
    ui.button('restore').click()
    expect(engine.getHistory().currentId).toBe(next)
    expect(engine.getTree().content).toBe('Early registration 42')
    expect(engine.canRedo()).toBe(true)
  })

  it('查詢期間被取代的重做步驟會離開結果，停用還原並將焦點帶回搜尋', () => {
    const engine = editor()
    engine.update('title', { content: 'Temporary wording' })
    const old = engine.getHistory().currentId
    engine.undo()
    const ui = open(engine)
    ui.search('temporary')
    ui.row(old)!.click()
    ui.button('restore').focus()
    engine.update('title', { content: 'New branch' })
    expect(ui.list.hidden).toBe(true)
    expect(ui.status.textContent).toContain('找不到相符的步驟')
    expect(ui.button('restore').disabled).toBe(true)
    expect(document.activeElement).toBe(ui.query)
    ui.button('clear_search').click()
    expect(ui.query.value).toBe('')
    expect(ui.list.hidden).toBe(false)
    expect(ui.row(engine.getHistory().currentId)?.getAttribute('aria-selected')).toBe('true')
  })

  it('舊分支在預覽期間被取代時，停用該快照的還原與下載', () => {
    const engine = editor()
    engine.update('title', { content: 'Temporary wording' })
    const previewId = engine.getHistory().currentId
    engine.undo()
    const before = engine.getTree()
    const ui = open(engine)
    ui.search('temporary')
    ui.row(previewId)!.click()
    ui.button('preview').click()
    expect(ui.dialog.hasAttribute('data-previewing')).toBe(true)
    expect(ui.list.closest('[hidden]')).toBeTruthy()
    expect(engine.getTree()).toBe(before)
    expect(ui.button('restore').disabled).toBe(false)
    expect(ui.button('download_step').disabled).toBe(false)

    engine.update('title', { content: 'New branch' })
    expect(ui.button('restore').disabled).toBe(true)
    expect(ui.button('download_step').disabled).toBe(true)
    expect(ui.dialog.querySelector('.sigil-history-preview-status')?.textContent).toContain(
      '歷程步驟已變更',
    )
    ui.button('restore').click()
    expect(engine.getTree().content).toBe('New branch')
    ui.button('back_to_steps').click()
    expect(ui.dialog.hasAttribute('data-previewing')).toBe(false)
    expect(ui.list.hidden).toBe(true)
    expect(ui.query.value).toBe('temporary')
    expect(document.activeElement).toBe(ui.query)
  })

  it('已儲存位置可非同步更新且不干擾目前位置、焦點或所選步驟，丟棄的分支不再標記', () => {
    const engine = editor()
    const first = engine.getHistory().currentId
    engine.update('title', { content: '新內容' })
    const latest = engine.getHistory().currentId
    const ui = open(engine, undefined, first)
    const originalRow = ui.row(first)!
    expect(originalRow.dataset.historySaved).toBe('true')
    expect(originalRow.dataset.historyState).toBe('past')
    originalRow.click()
    const badge = originalRow.querySelector('.sigil-history-saved')
    ui.handle.setSavedId(first)
    expect(originalRow.querySelector('.sigil-history-saved')).toBe(badge)
    ui.handle.setSavedId(latest)
    expect(ui.row(first)).toBe(originalRow)
    expect(originalRow.querySelector('.sigil-history-saved')).toBeNull()
    expect(originalRow.getAttribute('aria-selected')).toBe('true')
    expect(ui.row(latest)?.getAttribute('aria-current')).toBe('step')
    expect(ui.row(latest)?.textContent).toContain('已儲存')
    expect(document.activeElement).toBe(ui.list)
    engine.undo()
    expect(ui.row(latest)?.dataset.historyState).toBe('redo')
    expect(ui.row(latest)?.dataset.historySaved).toBe('true')
    engine.update('title', { content: '不同分支' })
    ui.handle.setSavedId(latest)
    expect(ui.list.querySelector('[data-history-saved]')).toBeNull()
    ui.handle.setSavedId(first)
    ui.handle.setSavedId(undefined)
    expect(ui.list.querySelector('[data-history-saved]')).toBeNull()
  })

  it('長歷程分批呈現並可用鍵盤與按鈕定位開端、目前與最新，不會套用待選步驟', () => {
    const engine = editor()
    for (let i = 0; i < 234; i++) {
      engine.batch(() => engine.update('title', { content: String(i) }))
    }
    const history = engine.getHistory()
    const current = history.entries[117]!.id
    engine.goToHistory(current)
    const jump = vi.spyOn(engine, 'goToHistory')
    const ui = open(engine)
    const options = () => ui.list.querySelectorAll('[role="option"]')
    expect(options()).toHaveLength(40)
    expect(ui.row(current)).toBeTruthy()
    expect(ui.row(current)?.getAttribute('aria-setsize')).toBe('235')
    expect(ui.button('last_saved').hidden).toBe(true)
    const saved = history.entries[17]!.id
    ui.handle.setSavedId(saved)
    ui.button('last_saved').click()
    expect(ui.row(saved)?.getAttribute('aria-selected')).toBe('true')
    expect(ui.row(saved)?.dataset.historySaved).toBe('true')
    expect(engine.getHistory().currentId).toBe(current)
    ui.button('first').click()
    expect(ui.row(history.entries[0]!.id)?.getAttribute('aria-selected')).toBe('true')
    ui.button('later').click()
    expect(options()[0]?.getAttribute('aria-posinset')).toBe('41')
    ui.key(ui.list, 'ArrowUp')
    expect(options()[0]?.getAttribute('aria-posinset')).toBe('1')
    ui.key(ui.list, 'End')
    expect(options()).toHaveLength(40)
    expect(options()[0]?.getAttribute('aria-posinset')).toBe('196')
    expect(ui.row(history.entries.at(-1)!.id)?.getAttribute('aria-selected')).toBe('true')
    ui.button('current_step').click()
    expect(ui.row(current)?.getAttribute('aria-selected')).toBe('true')
    expect(ui.button('restore').disabled).toBe(true)
    expect(engine.getHistory().currentId).toBe(current)
    expect(jump).not.toHaveBeenCalled()
  })

  it('121 筆開啟時顯示最後 40 步，方向鍵與翻頁都可連續往返邊界', () => {
    const engine = editor()
    for (let i = 1; i <= 120; i++) {
      engine.batch(() => engine.update('title', { content: String(i) }))
    }
    const { entries, currentId } = engine.getHistory()
    const ui = open(engine)
    function expectPage(start: number) {
      const rows = Array.from(ui.list.querySelectorAll<HTMLElement>('[role="option"]'))
      expect(rows.map((row) => Number(row.dataset.historyId))).toEqual(
        entries.slice(start, start + 40).map((entry) => entry.id),
      )
    }
    function expectSelected(index: number) {
      const row = ui.row(entries[index]!.id)!
      expect(row.getAttribute('aria-selected')).toBe('true')
      expect(ui.list.getAttribute('aria-activedescendant')).toBe(row.id)
    }
    expectPage(81)
    expectSelected(120)
    expect(ui.row(currentId)?.getAttribute('aria-current')).toBe('step')
    const firstOfLatestPage = ui.row(entries[81]!.id)
    for (let i = 119; i >= 81; i--) {
      ui.key(ui.list, 'ArrowUp')
      expectSelected(i)
    }
    expect(ui.row(entries[81]!.id)).toBe(firstOfLatestPage)
    ui.key(ui.list, 'ArrowUp')
    expectPage(41)
    expectSelected(80)
    ui.key(ui.list, 'ArrowDown')
    expectPage(81)
    expectSelected(81)
    ui.button('earlier').click()
    expectPage(41)
    expectSelected(80)
    ui.button('later').click()
    expectPage(81)
    expectSelected(81)
    ui.key(ui.list, 'Home')
    ui.key(ui.list, 'ArrowUp')
    expectPage(0)
    expectSelected(0)
    ui.key(ui.list, 'End')
    ui.key(ui.list, 'ArrowDown')
    expectPage(81)
    expectSelected(120)
    expect(engine.getHistory().currentId).toBe(currentId)
  })

  it('英文內建字串可覆寫，切換語系保留選取及焦點，顯示純文字摘要並省略重複內容', () => {
    const engine = editor()
    engine.update('title', { content: 'Workshop title' })
    const duplicate = engine.getHistory().currentId
    engine.batch(() => engine.update('title', { content: 'Use 5 < 7 & 8 > 6' }))
    const latest = engine.getHistory().currentId
    const i18n = createI18n({ zh: {}, en: { 'history.title': 'Document revisions' } }, 'en')
    const ui = open(engine, i18n)
    expect(ui.dialog.querySelector('h2')?.textContent).toBe('Document revisions')
    expect(ui.list.getAttribute('aria-label')).toBe('History steps')
    expect(ui.row(duplicate)?.querySelector('.sigil-history-detail')).toBeNull()
    const summary = ui.row(latest)?.querySelector('.sigil-history-detail')
    expect(summary?.textContent).toBe('Use 5 < 7 & 8 > 6')
    expect(summary?.childElementCount).toBe(0)
    ui.key(ui.list, 'Home')
    const id = ui.list.getAttribute('aria-activedescendant')
    expect(ui.button('restore').textContent).toBe('Restore this step')
    i18n.setLocale('zh')
    expect(ui.button('restore').textContent).toBe('回到這一步')
    expect(ui.list.getAttribute('aria-activedescendant')).toBe(id)
    expect(document.activeElement).toBe(ui.list)
    ui.button('close').click()
    expect(engine.getHistory().currentId).toBe(latest)
  })
})
