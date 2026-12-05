import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEngine, createI18n, findNode, type ComponentNode } from '@cluion/sigil-core'
import { openHeadingLevelDialog } from '../src/heading-level-dialog.js'

const h = (
  id: string,
  level: number,
  content: string,
  more: Partial<ComponentNode> = {},
): ComponentNode => ({
  id,
  type: 'text',
  tagName: 'h' + level,
  content,
  ...more,
})
const standard = [
  h('title', 1, 'Print workshops'),
  h('room', 2, 'Print lab', { hiddenOn: ['mobile'] }),
  h('session', 3, 'Inking ', {
    attributes: { id: 'inking' },
    children: [{ id: 'sample', type: 'text', tagName: 'em', content: 'a plate' }],
  }),
  h('agenda', 2, 'Programme'),
  h('break', 5, 'Tea break'),
]
const cleanups: (() => void)[] = []
afterEach(() => {
  for (const close of cleanups.splice(0)) close()
})
function setup(children: ComponentNode[] = standard) {
  const engine = createEngine({
    doc: { version: 1, root: { id: 'page', type: 'section', children } },
  })
  const mount = document.createElement('main'),
    trigger = document.createElement('button')
  mount.append(trigger)
  document.body.append(mount)
  engine.select('title')
  const initial = engine.getTree(),
    onClose = vi.fn(),
    i18n = createI18n({ en: {}, zh: {} }, 'en')
  const handle = openHeadingLevelDialog({ mount, engine, i18n, trigger, onClose })
  const dialog = mount.querySelector<HTMLDialogElement>('dialog')!
  const action = (key: string) =>
    dialog.querySelector<HTMLButtonElement>('[data-heading-review-action="' + key + '"]')!
  const item = (id: string) =>
    dialog.querySelector<HTMLButtonElement>('[data-heading-review-id="' + id + '"]')
  const device = dialog.querySelector<HTMLSelectElement>('[data-heading-review-device]')!
  const level = dialog.querySelector<HTMLSelectElement>('[data-heading-review-level]')!
  const search = dialog.querySelector<HTMLInputElement>('[data-heading-review-search]')!
  function choose(el: HTMLSelectElement, value: string) {
    el.value = value
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  function query(value: string) {
    search.value = value
    search.dispatchEvent(new Event('input', { bubbles: true }))
  }
  function keys(el: HTMLElement, key: string) {
    el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  }
  const context = dialog.querySelector<HTMLElement>('[data-heading-review-context]')!
  const status = dialog.querySelector<HTMLElement>('[role=status]')!
  cleanups.push(() => {
    handle.close()
    mount.remove()
    engine.destroy()
  })
  return {
    engine,
    initial,
    action,
    item,
    device,
    level,
    search,
    choose,
    query,
    keys,
    context,
    status,
    dialog,
    i18n,
    trigger,
    onClose,
    handle,
  }
}

describe('從大綱檢查標題層級', () => {
  it('依裝置找出跳級、預覽相鄰的完整文字，套用和復原各一次', () => {
    const { engine, initial, action, item, device, level, choose, context, trigger, onClose } =
      setup()
    expect(item('session')).toBeNull()
    choose(device, 'mobile')
    item('session')!.click()
    expect(context.textContent).toContain('H1 Print workshops')
    expect(context.textContent).toContain('H3 Inking a plate')
    expect(level.value).toBe('2')
    expect(document.activeElement).toBe(level)
    expect(engine.getTree()).toBe(initial)
    action('apply').click()
    expect(findNode(engine.getTree(), 'session')).toEqual({
      ...findNode(initial, 'session'),
      tagName: 'h2',
    })
    expect(engine.getSelection()).toBe('title')
    expect(action('undo').disabled).toBe(false)
    action('undo').click()
    expect(engine.getTree()).toBe(initial)
    expect(engine.canUndo()).toBe(false)
    expect(document.activeElement).toBe(item('session'))
    action('close').click()
    expect(document.activeElement).toBe(trigger)
    expect(onClose).toHaveBeenCalledExactlyOnceWith('done')
  })
  it('可改用其他層級及繼續核對剩餘項目，新的宿主編輯有自己的歷史', () => {
    const { engine, level, choose, action, item } = setup()
    item('break')!.click()
    expect(level.value).toBe('3')
    choose(level, '2')
    action('apply').click()
    expect(findNode(engine.getTree(), 'break')?.tagName).toBe('h2')
    engine.update('room', { content: 'Later host edit' })
    expect(action('undo').disabled).toBe(true)
    action('undo').click()
    action('next').click()
    expect(item('break')).toBeNull()
    expect(findNode(engine.getTree(), 'room')?.content).toBe('Later host edit')
  })
  it('即時呈現已變更的前文，阻止舊選項套用，且重新核對仍需作者確認', async () => {
    const { engine, item, context, level, action, status } = setup()
    item('break')!.click()
    engine.update('agenda', { tagName: 'h3', content: 'Revised programme' })
    await Promise.resolve()
    expect(status.textContent).toContain('heading or its context changed')
    expect(level.disabled).toBe(true)
    expect(action('apply').hidden).toBe(true)
    expect(document.activeElement).toBe(action('refresh'))
    action('refresh').click()
    expect(context.textContent).toContain('H3 Revised programme')
    expect(level.value).toBe('4')
    expect(findNode(engine.getTree(), 'break')?.tagName).toBe('h5')
    action('apply').click()
    expect(findNode(engine.getTree(), 'break')?.tagName).toBe('h4')
  })
  it('從已完成的搜尋結果繼續核對，可找到其餘的標題', () => {
    const { item, query, search, choose, device, action } = setup()
    choose(device, 'mobile')
    query('inking')
    item('session')!.click()
    action('apply').click()
    action('next').click()
    expect(search.value).toBe('')
    expect(item('session')).toBeNull()
    expect(item('break')).not.toBeNull()
    expect(document.activeElement).toBe(item('break'))
  })
  it('當宿主先解決目前項目時回到即時清單，保留另一個新加入的標題', async () => {
    const { engine, item, status, action } = setup()
    item('break')!.click()
    engine.update('break', { tagName: 'h3' })
    engine.insert('page', h('new', 5, 'Visitor feedback'))
    action('apply').click()
    expect(findNode(engine.getTree(), 'break')?.tagName).toBe('h3')
    action('refresh').click()
    await Promise.resolve()
    expect(item('break')).toBeNull()
    expect(item('new')).not.toBeNull()
    expect(status.textContent).toContain('no longer')
  })
  it('鎖定項目可核對前後文，沒有套用動作', () => {
    const { engine, initial, item, action, dialog } = setup([
      h('first', 4, 'Course title', { locked: true }),
    ])
    item('first')!.click()
    expect(dialog.textContent).toContain('First visible heading')
    expect(action('apply').hidden).toBe(true)
    action('apply').click()
    expect(engine.getTree()).toBe(initial)
  })
  it('可依前一標題和當前標題查找首批之外的同名小節，返回時保留焦點及查詢', () => {
    const repeated = Array.from({ length: 42 }, (_, i) => [
      h('station-' + i, 2, 'Station ' + i),
      h('slot-' + i, 5, 'Open workshop'),
    ]).flat()
    const { item, search, query, keys, action, dialog, i18n, trigger } = setup([
      h('home', 1, 'Exhibition'),
      ...repeated,
    ])
    expect(dialog.querySelectorAll('[data-heading-review-id]')).toHaveLength(32)
    action('more').click()
    expect(document.activeElement).toBe(item('slot-32'))
    query('station 41 workshop')
    expect(dialog.querySelectorAll('[data-heading-review-id]')).toHaveLength(1)
    search.focus()
    keys(search, 'ArrowDown')
    expect(document.activeElement).toBe(item('slot-41'))
    i18n.setLocale('zh')
    expect(document.activeElement).toBe(item('slot-41'))
    item('slot-41')!.click()
    action('back').click()
    expect(search.value).toBe('station 41 workshop')
    expect(document.activeElement).toBe(item('slot-41'))
    search.dispatchEvent(new Event('compositionstart', { bubbles: true }))
    keys(search, 'Escape')
    expect(dialog.open).toBe(true)
    search.dispatchEvent(new Event('compositionend', { bubbles: true }))
    keys(search, 'Escape')
    expect(document.activeElement).toBe(trigger)
  })
  it('用會場名辨認前一標題也完全同名的項目', () => {
    const venues = ['Oak room', 'Birch room'].map((name, i): ComponentNode => ({
      id: 'v' + i,
      type: 'section',
      name,
      children: [h('prev' + i, 2, 'Exhibition'), h('current' + i, 4, 'Schedule')],
    }))
    const { item, query, context } = setup([h('top', 1, 'Festival'), ...venues])
    query('birch schedule')
    expect(item('current0')).toBeNull()
    expect(item('current1')?.textContent).toContain('Birch room')
    item('current1')!.click()
    expect(context.textContent).toContain('Birch room')
  })
  it('預覽層級選擇造成的後續跳級，切換草稿及宿主變動會即時更新', async () => {
    const children = [
      h('top', 1, 'Open house'),
      h('room', 2, 'Printing lab', { hiddenOn: ['mobile'] }),
      h('sample', 3, 'Ink mixing'),
      h('materials', 4, 'Materials', { hiddenOn: ['mobile'] }),
      h('tail', 2, 'Booking'),
    ]
    const { item, dialog, engine, initial, level, device, choose, action } = setup(children)
    choose(device, 'mobile')
    item('sample')!.click()
    const impact = dialog.querySelector<HTMLElement>('[data-heading-review-impact]')!
    expect(impact.hidden).toBe(false)
    expect(impact.textContent).toContain('Desktop / Tablet · H4 Materials')
    expect(impact.textContent).not.toContain('Mobile')
    expect(dialog.querySelector('h3')?.textContent).toContain('Mobile')
    choose(level, '4')
    expect(impact.hidden).toBe(true)
    choose(level, '2')
    expect(impact.hidden).toBe(false)
    expect(action('apply').disabled).toBe(false)
    expect(engine.getTree()).toBe(initial)
    engine.update('materials', { hidden: true })
    await Promise.resolve()
    expect(impact.hidden).toBe(true)
    expect(action('apply').disabled).toBe(false)
    action('back').click()
    expect(findNode(engine.getTree(), 'sample')?.tagName).toBe('h3')
  })
  it('空清單說明可檢查範圍，宿主關閉只通知一次', () => {
    const { status, dialog, handle, onClose } = setup([
      { id: 'cms', type: 'shortcode', shortcode: { name: 'cms', props: {} } },
    ])
    expect(status.textContent).toContain('No native headings')
    expect(dialog.textContent).toContain('host-managed')
    handle.close()
    handle.close()
    expect(onClose).toHaveBeenCalledExactlyOnceWith('dismiss')
  })
})
