import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEngine, createI18n, type I18n } from '@cluion/sigil-core'
import * as componentPath from '../src/component-path.js'
import * as layerSection from '../src/layer-section.js'
import { createSelectionPath, type SelectionPathOptions } from '../src/selection-path.js'

const cleanup: Array<() => void> = []
afterEach(() => {
  for (const destroy of cleanup.splice(0)) destroy()
})

function setup(compact = false, i18n?: I18n, options: SelectionPathOptions = {}) {
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        id: 'r',
        type: 'section',
        children: [
          {
            id: 'hero',
            type: 'section',
            name: '主視覺',
            children: [
              {
                id: 'intro',
                type: 'column',
                name: '活動簡介',
                children: [{ id: 'cta', type: 'button', name: '主要行動' }],
              },
            ],
          },
          { id: 'info', type: 'section', name: '活動資訊' },
        ],
      },
    },
  })
  const mount = document.createElement('div')
  document.body.append(mount)
  const onActivate = vi.fn()
  const handle = createSelectionPath(engine, mount, { i18n, compact, onActivate, ...options })
  const nav = mount.querySelector('nav')!
  const trail = nav.querySelector('ol')!
  const labels = () => Array.from(trail.querySelectorAll('[data-path-id]'), (el) => el.textContent)
  const trigger = nav.querySelector<HTMLButtonElement>('.sigil-selection-path-trigger')!
  const dialog = nav.querySelector('dialog')!
  cleanup.push(() => {
    handle.destroy()
    engine.destroy()
    mount.remove()
  })
  return { engine, handle, onActivate, nav, trail, labels, trigger, dialog }
}

describe('元件路徑', () => {
  it('changes an inline link label in place when visible children change, move or disappear', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'r',
          type: 'section',
          children: [
            {
              id: 'cta',
              type: 'text',
              tagName: 'a',
              children: [
                { id: 'first', type: 'text', tagName: 'strong', content: '前往' },
                { id: 'child', type: 'text', tagName: 'span', content: '報名' },
              ],
            },
            { id: 'later', type: 'text', tagName: 'em', content: '表' },
          ],
        },
      },
    })
    const mount = document.body.appendChild(document.createElement('div'))
    engine.select('child')
    const handle = createSelectionPath(engine, mount)
    const link = mount.querySelector<HTMLButtonElement>('[data-path-id="cta"]')!
    try {
      link.focus()
      expect(link.textContent).toBe('前往報名')
      engine.update('first', { attributes: { 'aria-hidden': 'true' } })
      expect(link.textContent).toBe('報名')
      engine.move('later', 'cta')
      expect(link.textContent).toBe('報名表')
      engine.remove('later')
      expect(link.textContent).toBe('報名')
      engine.undo()
      expect(link.textContent).toBe('報名表')
      expect(document.activeElement).toBe(link)
      expect(mount.querySelector('[data-path-id="cta"]')).toBe(link)
    } finally {
      handle.destroy()
      engine.destroy()
      mount.remove()
    }
  })
  it('從根到目前項顯示名稱與 ID，以鍵盤原生按鈕選取祖先並保留文件', () => {
    const { engine, onActivate, nav, trail, labels } = setup()
    expect(nav.hidden).toBe(true)
    const original = engine.getTree()
    engine.select('cta')
    expect(nav.hidden).toBe(false)
    expect(nav.getAttribute('aria-label')).toBe('元件路徑')
    expect(labels()).toEqual(['頁面', '主視覺', '活動簡介', '主要行動'])
    const current = trail.querySelector('[aria-current="location"]')!
    expect(current.tagName).toBe('SPAN')
    expect(current.getAttribute('title')).toContain('cta')
    const button = trail.querySelector<HTMLButtonElement>('button[data-path-id="hero"]')!
    button.click()
    expect(engine.getSelection()).toBe('hero')
    expect(labels()).toEqual(['頁面', '主視覺'])
    expect(document.activeElement).toBe(trail.querySelector('[aria-current]'))
    expect(onActivate).toHaveBeenCalledExactlyOnceWith('hero')
    expect(engine.getTree()).toBe(original)
    expect(engine.canUndo()).toBe(false)
    trail.querySelector('button')!.click()
    expect(labels()).toEqual(['頁面'])
    expect(trail.querySelector('button')).toBeNull()
    engine.select(null)
    expect(nav.hidden).toBe(false)
    expect(trail.children.length).toBe(0)
  })

  it('內容、樣式、無關分支或相同選取不重掃整棵樹，也不重建已聚焦的路徑', () => {
    const { engine, trail } = setup()
    engine.select('cta')
    const search = vi.spyOn(componentPath, 'findComponentPath')
    cleanup.push(() => search.mockRestore())
    const button = trail.querySelector('button')!
    button.focus()
    engine.update('cta', { content: '報名' })
    engine.update('hero', { style: { color: 'red' } })
    engine.update('intro', { attributes: { title: '摘要標題' } })
    engine.update('info', { name: '其他區段' })
    engine.insert('info', { id: 'other', type: 'text' })
    engine.move('other', 'r')
    engine.remove('other')
    engine.select('cta')
    expect(search).not.toHaveBeenCalled()
    expect(trail.querySelector('button')).toBe(button)
    expect(document.activeElement).toBe(button)
  })

  it('先用圖層名再用匯入的 ARIA 名稱、HTML ID，並同步名稱與屬性的移除', () => {
    const engine = createEngine({
      doc: {
        version: 1,
        root: {
          id: 'root',
          type: 'section',
          attributes: { ID: 'workshop' },
          children: [
            {
              id: 'intro',
              type: 'column',
              attributes: { 'ARIA-LABEL': '活動概要', id: 'intro-section' },
            },
          ],
        },
      },
    })
    engine.select('intro')
    const mount = document.createElement('div')
    const handle = createSelectionPath(engine, mount)
    const text = () =>
      Array.from(mount.querySelectorAll('[data-path-id]'), (item) => item.textContent)
    try {
      expect(text()).toEqual(['workshop', '活動概要'])
      engine.update('intro', { name: '活動說明' })
      expect(text()[1]).toBe('活動說明')
      engine.update('intro', { name: '', removeAttributes: ['aria-label'] })
      expect(text()[1]).toBe('intro-section')
      engine.update('intro', { attributes: { id: 'new-intro' } })
      expect(text()[1]).toBe('new-intro')
      engine.update('intro', { removeAttributes: ['ID'] })
      expect(text()[1]).toBe('欄')
      engine.update('root', { removeAttributes: ['id'] })
      expect(text()[0]).toBe('頁面')
    } finally {
      handle.destroy()
      engine.destroy()
    }
  })

  it('搬移祖先、復原重做、改名與刪除時維持完整路徑', () => {
    const { engine, nav, labels } = setup()
    engine.select('cta')
    engine.move('intro', 'info')
    expect(labels()).toEqual(['頁面', '活動資訊', '活動簡介', '主要行動'])
    engine.undo()
    expect(labels()[1]).toBe('主視覺')
    engine.redo()
    expect(labels()[1]).toBe('活動資訊')
    engine.update('info', { name: '立即報名' })
    expect(labels()[1]).toBe('立即報名')
    engine.remove('intro')
    expect(nav.hidden).toBe(true)
    expect(labels()).toEqual([])
    engine.undo()
    expect(labels()).toEqual(['頁面', '立即報名', '活動簡介', '主要行動'])
    engine.remove('cta')
    expect(nav.hidden).toBe(true)
    expect(engine.getSelection()).toBeNull()
  })

  it('尚未載入的選取在子樹插入後可顯示，鎖定圖層與 shortcode 可供定位', () => {
    const { engine, nav, labels, trail } = setup()
    engine.select('missing')
    expect(nav.hidden).toBe(true)
    engine.insert('info', {
      id: 'embed',
      type: 'shortcode',
      shortcode: { name: 'calendar', props: {} },
      locked: true,
      children: [{ id: 'missing', type: 'text', tagName: 'small' }],
    })
    expect(labels()).toEqual(['頁面', '活動資訊', 'sc:calendar', 'small'])
    trail.querySelector<HTMLButtonElement>('[data-path-id="embed"]')!.click()
    expect(engine.getSelection()).toBe('embed')
  })

  it('手機顯示完整階層、焦點回到觸發器，取消保留原本選取', () => {
    const { engine, trigger, dialog, onActivate } = setup(true)
    engine.select('cta')
    trigger.focus()
    trigger.click()
    expect(dialog.open).toBe(true)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(dialog.querySelector('[data-path-id="intro"]'))
    expect(dialog.querySelector('[aria-current]')?.textContent).toBe('主要行動')
    dialog.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }))
    expect(dialog.open).toBe(false)
    expect(document.activeElement).toBe(trigger)
    expect(engine.getSelection()).toBe('cta')
    expect(onActivate).not.toHaveBeenCalled()
    trigger.click()
    dialog.querySelector<HTMLButtonElement>('[data-path-id="intro"]')!.click()
    expect(engine.getSelection()).toBe('intro')
    expect(onActivate).toHaveBeenCalledExactlyOnceWith('intro')
    expect(document.activeElement).toBe(trigger)
    expect(dialog.open).toBe(false)
    expect(engine.canUndo()).toBe(false)
  })

  it('啟用上層導覽前保留未提交的輸入，並重查上層仍在目前元件路徑中', () => {
    const beforeNavigate = vi.fn<() => boolean>(() => true)
    const { engine, trigger, dialog, onActivate } = setup(true, undefined, { beforeNavigate })
    engine.select('cta')
    trigger.click()
    const intro = dialog.querySelector<HTMLButtonElement>('button[data-path-id="intro"]')!
    beforeNavigate.mockReturnValueOnce(false)
    intro.click()
    expect(dialog.open).toBe(true)
    expect(engine.getSelection()).toBe('cta')
    beforeNavigate.mockImplementationOnce(() => {
      engine.move('cta', 'info')
      return true
    })
    intro.click()
    expect(dialog.open).toBe(true)
    expect(engine.getSelection()).toBe('cta')
    expect(onActivate).not.toHaveBeenCalled()
    dialog.querySelector<HTMLButtonElement>('button[data-path-id="info"]')!.click()
    expect(engine.getSelection()).toBe('info')
    expect(dialog.open).toBe(false)
    expect(onActivate).toHaveBeenCalledExactlyOnceWith('info')
  })

  it('語系切換保留對話框與焦點，改為桌面時焦點跟著目前項', () => {
    const i18n = createI18n({
      zh: {},
      en: { 'path.title': 'Component path', 'path.page': 'Page', 'path.close': 'Close' },
    })
    const { engine, handle, dialog, nav, trail, trigger } = setup(true, i18n)
    engine.select('cta')
    trigger.click()
    i18n.setLocale('en')
    expect(dialog.open).toBe(true)
    expect(nav.getAttribute('aria-label')).toBe('Component path')
    expect(dialog.querySelector('h2')?.textContent).toBe('Component path')
    expect(dialog.querySelector('button')?.textContent).toBe('Close')
    expect(dialog.querySelector('[data-path-id="r"]')?.textContent).toBe('Page')
    expect(document.activeElement).toBe(dialog.querySelector('[data-path-id="intro"]'))
    handle.setCompact(false)
    expect(dialog.open).toBe(false)
    expect(trigger.hidden).toBe(true)
    expect(document.activeElement).toBe(trail.querySelector('[aria-current]'))
    handle.setCompact(true)
    expect(document.activeElement).toBe(trigger)
  })

  it('外部選取、隱藏及銷毀均關閉對話框，清理後舊按鈕不會復活', () => {
    const { engine, handle, nav, trigger, dialog } = setup(true)
    engine.select('cta')
    trigger.click()
    engine.select('hero')
    expect(dialog.open).toBe(false)
    trigger.click()
    expect(dialog.querySelector('[aria-current]')?.textContent).toBe('主視覺')
    handle.setVisible(false)
    expect(nav.hidden).toBe(true)
    expect(dialog.open).toBe(false)
    handle.setVisible(true)
    trigger.click()
    handle.destroy()
    expect(dialog.open).toBe(false)
    expect(nav.isConnected).toBe(false)
    trigger.click()
    expect(dialog.open).toBe(false)
  })

  it('桌面從空白回到上一個選取，前後切換保留焦點與文件的復原狀態', () => {
    const { engine, handle, nav, trail, onActivate } = setup()
    const history = nav.querySelector<HTMLElement>('.sigil-path-history')!
    const back = history.querySelector<HTMLButtonElement>('[data-direction="back"]')!
    const forward = history.querySelector<HTMLButtonElement>('[data-direction="forward"]')!
    engine.select('cta')
    expect(back.hidden).toBe(true)
    expect(forward.hidden).toBe(true)
    engine.select('info')
    expect(history.hidden).toBe(false)
    expect(back.hidden).toBe(false)
    expect(back.title).toContain('主要行動')
    expect(forward.disabled).toBe(true)
    engine.select(null)
    expect(nav.hidden).toBe(false)
    expect(back.title).toContain('活動資訊')
    back.click()
    expect(engine.getSelection()).toBe('info')
    expect(document.activeElement).toBe(back)
    back.click()
    expect(trail.querySelector('[aria-current]')?.textContent).toBe('主要行動')
    expect(document.activeElement).toBe(forward)
    forward.click()
    expect(trail.querySelector('[aria-current]')?.textContent).toBe('活動資訊')
    expect(document.activeElement).toBe(back)
    expect(onActivate.mock.calls.map(([id]) => id)).toEqual(['info', 'cta', 'info'])
    expect(engine.canUndo()).toBe(false)
    handle.setVisible(false)
    expect(handle.canNavigate('back')).toBe(false)
    expect(handle.navigate('back')).toBe(false)
    expect(nav.hidden).toBe(true)
    handle.setVisible(true)
    expect(handle.canNavigate('back')).toBe(true)
    handle.destroy()
    expect(handle.navigate('back')).toBe(false)
  })

  it('手機保持對話框並逐次更新目前路徑，同名目標的順序、改名與語系隨文件變動', () => {
    const i18n = createI18n({
      zh: {},
      en: {
        'path.page': 'Page',
        'path.previous': 'Previous selection',
        'path.next': 'Next selection',
      },
    })
    const onNavigate = vi.fn()
    const { engine, dialog, trigger, onActivate } = setup(true, i18n, { onNavigate })
    const back = dialog.querySelector<HTMLButtonElement>('[data-direction="back"]')!
    const forward = dialog.querySelector<HTMLButtonElement>('[data-direction="forward"]')!
    engine.update('hero', { name: '活動' })
    engine.update('info', { name: '活動' })
    engine.select('hero')
    engine.select('cta')
    engine.select('info')
    trigger.click()
    expect(back.textContent).toContain('1. 活動 › 活動簡介 › 主要行動')
    back.click()
    expect(document.activeElement).toBe(back)
    expect(dialog.querySelector('[aria-current]')?.textContent).toBe('主要行動')
    expect(back.textContent).toContain('1. 活動')
    expect(forward.textContent).toContain('2. 活動')
    i18n.setLocale('en')
    expect(back.getAttribute('aria-label')).toBe('Previous selection')
    expect(back.textContent).toContain('Page › 1. 活動')
    engine.update('hero', { name: '主題' })
    expect(back.textContent).toContain('Page › 1. 主題')
    engine.move('hero', 'r', 1)
    expect(back.textContent).toContain('Page › 2. 主題')
    back.click()
    expect(dialog.querySelector('[aria-current]')?.textContent).toBe('主題')
    expect(document.activeElement).toBe(forward)
    forward.click()
    expect(dialog.querySelector('[aria-current]')?.textContent).toBe('主要行動')
    expect(dialog.open).toBe(true)
    dialog.querySelector<HTMLButtonElement>('.sigil-path-close')!.click()
    expect(document.activeElement).toBe(trigger)
    expect(onNavigate.mock.calls.map(([id]) => id)).toEqual(['cta', 'hero', 'cta'])
    expect(onActivate).not.toHaveBeenCalled()
  })

  it('宿主可保留未提交的編輯，前置操作變更選取或目的地時不會跳到其他元件', () => {
    const beforeNavigate = vi.fn<() => boolean>()
    const { engine, handle, onActivate } = setup(false, undefined, { beforeNavigate })
    engine.select('cta')
    expect(handle.navigate('back')).toBe(false)
    expect(beforeNavigate).not.toHaveBeenCalled()
    engine.select('info')
    beforeNavigate.mockReturnValueOnce(false)
    expect(handle.navigate('back')).toBe(false)
    expect(engine.getSelection()).toBe('info')
    beforeNavigate.mockImplementationOnce(() => {
      engine.remove('cta')
      return true
    })
    expect(handle.navigate('back')).toBe(false)
    engine.select('hero')
    beforeNavigate.mockImplementationOnce(() => {
      engine.select('r')
      return true
    })
    expect(handle.navigate('back')).toBe(false)
    expect(engine.getSelection()).toBe('r')
    expect(onActivate).not.toHaveBeenCalled()
  })

  it('已有前後選取目標時，一般文字及樣式編輯重用位置且不搜尋整份文件', () => {
    const { engine, handle, nav } = setup()
    engine.select('cta')
    engine.select('hero')
    engine.select('info')
    handle.navigate('back')
    const back = nav.querySelector<HTMLButtonElement>('button[data-direction="back"]')!
    const forward = nav.querySelector<HTMLButtonElement>('button[data-direction="forward"]')!
    const search = vi.spyOn(componentPath, 'findComponentPath')
    cleanup.push(() => search.mockRestore())
    engine.update('cta', { name: '報名' })
    engine.update('info', { name: '說明' })
    engine.update('intro', { style: { color: 'blue' } })
    engine.update('info', { content: '更新內文' })
    expect(back.title).toContain('報名')
    expect(forward.title).toContain('說明')
    expect(search).not.toHaveBeenCalled()
  })

  it.each([false, true])('從空白回到唯一目的地時保留鍵盤焦點 (compact=%s)', (compact) => {
    const { engine, nav, dialog, trail, trigger } = setup(compact)
    engine.select('cta')
    engine.select(null)
    if (compact) trigger.click()
    const back = (compact ? dialog : nav).querySelector<HTMLButtonElement>(
      '[data-direction="back"]',
    )!
    back.click()
    expect(engine.getSelection()).toBe('cta')
    expect(nav.hidden).toBe(false)
    expect(dialog.open).toBe(compact)
    expect(document.activeElement).toBe(
      compact ? dialog.querySelector('.sigil-path-close') : trail.querySelector('[aria-current]'),
    )
  })

  it('窄版同層導覽更新相鄰名稱，走到邊界時可在原視窗反向', () => {
    const { engine, handle, dialog, trigger, onActivate } = setup(true)
    engine.select('hero')
    trigger.click()
    const previous = dialog.querySelector<HTMLButtonElement>('[aria-label="上一個同層元件"]')!
    const next = dialog.querySelector<HTMLButtonElement>('[aria-label="下一個同層元件"]')!
    const detail = () =>
      document.getElementById(next.getAttribute('aria-describedby')!)?.textContent
    expect(previous.disabled).toBe(true)
    expect(detail()).toBe('2. 活動資訊')
    engine.update('info', { name: '最新場次' })
    expect(detail()).toBe('2. 最新場次')
    const history = engine.getHistory().currentId
    next.click()
    expect(engine.getSelection()).toBe('info')
    expect(dialog.open).toBe(true)
    expect(document.activeElement).toBe(previous)
    expect(next.disabled).toBe(true)
    previous.click()
    expect(engine.getSelection()).toBe('hero')
    expect(document.activeElement).toBe(next)
    expect(onActivate.mock.calls).toEqual([['info'], ['hero']])
    expect(engine.getHistory().currentId).toBe(history)

    engine.select('cta')
    expect(handle.canNavigateSibling('previous')).toBe(false)
    expect(handle.canNavigateSibling('next')).toBe(false)
  })

  it('套用草稿時宿主重新排序，會重新核對原本的相鄰位置', () => {
    const beforeNavigate = vi.fn(() => true)
    const { engine, handle, onActivate } = setup(false, undefined, { beforeNavigate })
    engine.select('hero')
    expect(handle.canNavigateSibling('next')).toBe(true)
    beforeNavigate.mockImplementationOnce(() => {
      engine.move('info', 'r', 0)
      return true
    })
    expect(handle.navigateSibling('next')).toBe(false)
    expect(engine.getSelection()).toBe('hero')
    expect(onActivate).not.toHaveBeenCalled()
    expect(handle.navigateSibling('previous')).toBe(true)
    expect(engine.getSelection()).toBe('info')
    expect(onActivate).toHaveBeenCalledExactlyOnceWith('info')
  })

  it('最近選取依名稱與父路徑搜尋，Enter 直接跳轉且可以回到原元件', () => {
    const { engine, handle, nav, onActivate } = setup()
    const button = nav.querySelector<HTMLButtonElement>('.sigil-path-recent')!
    engine.select('cta')
    expect(button.hidden).toBe(false)
    expect(handle.canOpenRecent()).toBe(true)
    engine.select('intro')
    engine.select('info')
    expect(button.hidden).toBe(false)
    button.click()
    const modal = document.querySelector<HTMLDialogElement>('.sigil-recent-dialog')!
    const input = modal.querySelector('input')!
    expect(document.activeElement).toBe(input)
    expect(modal.querySelectorAll('[role=option]')).toHaveLength(2)
    input.value = '主要 主視覺'
    input.dispatchEvent(new Event('input'))
    expect(modal.querySelector('[aria-selected=true]')?.textContent).toContain('主要行動')
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(engine.getSelection()).toBe('cta')
    expect(modal.isConnected).toBe(false)
    expect(document.activeElement).toBe(button)
    expect(onActivate).toHaveBeenCalledExactlyOnceWith('cta')
    expect(handle.navigate('back')).toBe(true)
    expect(engine.getSelection()).toBe('info')
    expect(engine.canUndo()).toBe(false)
  })

  it('固定動作只影響開啟選單時的元件，重複執行也不會反轉狀態', () => {
    const { engine, handle, nav } = setup()
    const shortcut = nav.querySelector<HTMLButtonElement>('.sigil-path-pinned')!
    const before = engine.getTree()
    engine.select('cta')
    const pin = handle.pinAction()!
    expect(pin.label).toBe('固定目前元件')
    engine.select('info')
    pin.run()
    expect(shortcut.hidden).toBe(true)
    expect(engine.getSelection()).toBe('info')

    engine.select('cta')
    pin.run()
    pin.run()
    expect(shortcut.hidden).toBe(false)
    expect(handle.pinAction()?.label).toBe('取消固定目前元件')
    expect(engine.getTree()).toBe(before)
    expect(engine.canUndo()).toBe(false)
    handle.setVisible(false)
    expect(handle.pinAction()).toBeUndefined()
  })

  it('保留查詢、焦點與語系，動態改名搬移或刪除時不讓 Enter 誤選下一筆', () => {
    const i18n = createI18n({
      zh: {},
      en: {
        'path.recent': 'Recent selections',
        'path.search_recent': 'Search recent selections',
        'path.no_recent_matches': 'No matching components',
      },
    })
    const { engine, handle } = setup(false, i18n)
    engine.select('intro')
    engine.select('cta')
    engine.select('info')
    expect(handle.openRecent()).toBe(true)
    const modal = document.querySelector<HTMLDialogElement>('.sigil-recent-dialog')!
    const input = modal.querySelector('input')!
    engine.move('cta', 'r')
    engine.update('cta', { name: '立即報名' })
    expect(modal.querySelector('[aria-selected=true]')?.getAttribute('aria-label')).toContain(
      '頁面 › 3. 立即報名',
    )
    engine.remove('cta')
    expect(input.hasAttribute('aria-activedescendant')).toBe(false)
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(engine.getSelection()).toBe('info')
    input.value = 'abcd'
    input.dispatchEvent(new Event('input'))
    i18n.setLocale('en')
    expect(input.getAttribute('aria-label')).toBe('Search recent selections')
    expect(input.value).toBe('abcd')
    expect(document.activeElement).toBe(input)
    expect(modal.querySelector('[role=status]')?.textContent).toBe('No matching components')
    input.value = ''
    input.dispatchEvent(new Event('input'))
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(engine.getSelection()).toBe('intro')
  })

  it('手機取消回原路徑面板，成功後收起面板並把焦點交回元件路徑', () => {
    const { engine, trigger, dialog } = setup(true)
    engine.select('cta')
    engine.select('info')
    trigger.click()
    const opener = dialog.querySelector<HTMLButtonElement>('.sigil-path-recent')!
    opener.click()
    const modal = () => document.querySelector<HTMLDialogElement>('.sigil-recent-dialog')!
    expect(dialog.open).toBe(false)
    modal()
      .querySelector('input')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(dialog.open).toBe(true)
    expect(document.activeElement).toBe(opener)
    opener.click()
    modal().querySelector<HTMLElement>('[role=option]')!.click()
    expect(engine.getSelection()).toBe('cta')
    expect(dialog.open).toBe(false)
    expect(modal()).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })

  it('子元件移入或移出目前容器時同步更新入口與搜尋結果', () => {
    const { engine, nav, trail } = setup()
    engine.select('info')
    const opener = nav.querySelector<HTMLButtonElement>('.sigil-path-children-trigger')!
    expect(opener.hidden).toBe(true)
    engine.move('intro', 'info')
    expect(opener.hidden).toBe(false)
    opener.click()
    const picker = nav.querySelector<HTMLDialogElement>('.sigil-children-dialog')!
    const oldRow = picker.querySelector<HTMLButtonElement>('[data-child-id="intro"]')!
    oldRow.focus()
    engine.move('intro', 'hero')
    expect(opener.hidden).toBe(true)
    expect(picker.querySelectorAll('[data-child-id]')).toHaveLength(0)
    expect(document.activeElement).toBe(picker.querySelector('input'))
    oldRow.click()
    expect(engine.getSelection()).toBe('info')
    engine.insert('info', { id: 'place', type: 'text', content: '活動地點' })
    expect(opener.hidden).toBe(false)
    const tree = engine.getTree()
    picker.querySelector<HTMLButtonElement>('[data-child-id="place"]')!.click()
    expect(engine.getSelection()).toBe('place')
    expect(engine.getTree()).toBe(tree)
    expect(document.activeElement).toBe(trail.querySelector('[aria-current]'))
  })

  it('重新確認巢狀結果的容器仍可瀏覽，並保留搜尋詞', () => {
    const beforeNavigate = vi.fn(() => true)
    const { engine, nav } = setup(false, undefined, { beforeNavigate })
    engine.insert('hero', {
      id: 'other',
      type: 'section',
      name: '其他活動',
      children: [{ id: 'other-cta', type: 'button', name: '主要行動' }],
    })
    engine.select('hero')
    nav.querySelector<HTMLButtonElement>('.sigil-path-children-trigger')!.click()
    const dialog = nav.querySelector<HTMLDialogElement>('.sigil-children-dialog')!
    const search = dialog.querySelector<HTMLInputElement>('input[type=search]')!
    const row = () => dialog.querySelector<HTMLButtonElement>('[data-child-id="cta"]')
    dialog.querySelector<HTMLInputElement>('input[type=checkbox]')!.click()
    search.value = '主要行動'
    search.dispatchEvent(new Event('input'))
    expect(row()?.textContent).toContain('活動簡介')
    beforeNavigate.mockImplementationOnce(() => {
      engine.update('intro', { tagName: 'template' })
      return true
    })
    row()!.click()
    expect(engine.getSelection()).toBe('hero')
    expect(dialog.open).toBe(true)
    expect(row()).toBeNull()
    expect(search.value).toBe('主要行動')
    expect(document.activeElement).toBe(search)
    dialog.querySelector<HTMLButtonElement>('[data-child-id="other-cta"]')!.click()
    expect(engine.getSelection()).toBe('other-cta')
    expect(dialog.open).toBe(false)
  })

  it('拒絕開啟時保留原焦點，拒絕選取時保留查詢，預覽與卸載清除對話框', () => {
    const beforeNavigate = vi.fn(() => false)
    const { engine, handle, trigger } = setup(true, undefined, { beforeNavigate })
    engine.select('cta')
    engine.select('info')
    trigger.focus()
    expect(handle.openRecent()).toBe(false)
    expect(document.activeElement).toBe(trigger)
    beforeNavigate.mockReturnValueOnce(true)
    expect(handle.openRecent()).toBe(true)
    const input = document.querySelector<HTMLInputElement>('.sigil-recent-dialog input')!
    input.value = '主要'
    input.dispatchEvent(new Event('input'))
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(input.value).toBe('主要')
    expect(document.activeElement).toBe(input)
    expect(engine.getSelection()).toBe('info')
    handle.setVisible(false)
    expect(input.isConnected).toBe(false)
    expect(handle.openRecent()).toBe(false)
    handle.setVisible(true)
    beforeNavigate.mockReturnValue(true)
    expect(handle.openRecent()).toBe(true)
    handle.destroy()
    expect(document.querySelector('.sigil-recent-dialog')).toBeNull()
    expect(handle.canOpenRecent()).toBe(false)
  })

  it('只在清單開啟時解析章節標題，搜尋與顯示會跟隨標題語意與可見性', () => {
    const { engine, handle } = setup()
    const index = vi.spyOn(layerSection, 'indexLayerSections')
    cleanup.push(() => index.mockRestore())
    engine.insert('r', { id: 'early', type: 'text', tagName: 'h2', content: '早場' }, 0)
    engine.insert('r', { id: 'late', type: 'text', tagName: 'div', content: '晚場' }, 2)
    engine.select('cta')
    engine.select('info')
    engine.select('r')
    expect(index).not.toHaveBeenCalled()
    handle.openRecent()
    expect(index).toHaveBeenCalledTimes(1)
    const modal = document.querySelector<HTMLDialogElement>('.sigil-recent-dialog')!
    const input = modal.querySelector('input')!
    input.value = '晚場'
    input.dispatchEvent(new Event('input'))
    const row = () => modal.querySelector('[role=option]')
    expect(row()).toBeNull()
    engine.update('late', { attributes: { role: 'heading', 'aria-level': '2' } })
    expect(row()?.getAttribute('aria-label')).toContain('晚場')
    expect(row()?.querySelector('small')?.textContent).toContain('晚場')
    engine.update('late', { style: { display: 'none' } })
    expect(row()).toBeNull()
    engine.undo()
    expect(row()?.textContent).toContain('晚場')
    engine.update('late', { content: '午場' })
    expect(row()).toBeNull()
    input.value = '午場'
    input.dispatchEvent(new Event('input'))
    expect(row()?.getAttribute('aria-label')).toContain('活動資訊')
  })

  it('中文組字的 Enter 或 Escape 保留最近清單，送出最後一鍵後再接受選擇', async () => {
    const { engine, handle } = setup()
    engine.select('cta')
    engine.select('info')
    handle.openRecent()
    const input = document.querySelector<HTMLInputElement>('.sigil-recent-dialog input')!
    input.dispatchEvent(new Event('compositionstart'))
    const enter = () =>
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    enter()
    expect(engine.getSelection()).toBe('info')
    input.value = '主要'
    input.dispatchEvent(new Event('compositionend'))
    enter()
    expect(input.isConnected).toBe(true)
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
    enter()
    expect(engine.getSelection()).toBe('cta')
  })
})
