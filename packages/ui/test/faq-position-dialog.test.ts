import { afterEach, expect, it, vi } from 'vitest'
import { createEngine, createI18n, type ComponentNode } from '@cluion/sigil-core'
import { openFAQPositionDialog } from '../src/faq-position-dialog.js'

function setup() {
  const items: ComponentNode[] = Array.from({ length: 9 }, (_, i) => ({
    id: 'item-' + i,
    type: 'section',
    tagName: 'details',
    children: [
      { id: 'q-' + i, type: 'text', tagName: 'summary', content: 'Where should I board?' },
      {
        id: 'a-' + i,
        type: 'text',
        tagName: 'p',
        content: 'Bring your reservation and check the boarding time. '.repeat(8) + 'Pier ' + i,
      },
    ],
  }))
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        id: 'faq',
        type: 'section',
        attributes: { 'data-faq-accordion': 'true' },
        children: items,
      },
    },
  })
  const i18n = createI18n({ en: {}, zh: {} }, 'en')
  engine.select('item-6')
  const panel = document.createElement('div')
  const trigger = document.createElement('button')
  trigger.dataset.faqPositionOpen = ''
  panel.append(trigger)
  document.body.append(panel)
  const closed = vi.fn()
  const cleanup = openFAQPositionDialog({
    panel,
    trigger,
    engine,
    id: 'item-6',
    i18n,
    sourceQuery: 'Pier 6',
    onClose: closed,
  })!
  const dialog = document.querySelector<HTMLDialogElement>('[data-faq-position-dialog]')!
  const input = dialog.querySelector<HTMLInputElement>('[data-faq-position-number]')!
  const find = (key: string) =>
    dialog.querySelector<HTMLButtonElement>('[data-faq-position-' + key + ']')!
  const rows = () =>
    [...dialog.querySelectorAll<HTMLElement>('[data-faq-position-row]')].map(
      (row) => row.dataset.faqItemId,
    )
  function write(el: HTMLInputElement, value: string) {
    el.value = value
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
  after.push(() => {
    cleanup()
    engine.destroy()
    panel.remove()
  })
  return { engine, i18n, closed, trigger, panel, dialog, input, find, rows, write }
}
const after: Array<() => void> = []
afterEach(() => {
  while (after.length) after.pop()?.()
})

it('搜尋長答案中的目的，自行選擇前或後，預覽和歷程使用完整題組的題號', () => {
  const { engine, dialog, input, find, rows, write, trigger, closed } = setup()
  const original = engine.getTree()
  expect(input.value).toBe('7')
  expect(find('apply').disabled).toBe(true)
  find('find').click()
  const search = dialog.querySelector<HTMLInputElement>('[data-faq-search]')!
  expect(document.activeElement).toBe(search)
  write(search, 'Pier 2')
  const match = dialog.querySelector<HTMLButtonElement>('[data-faq-item="item-2"]')!
  expect(match.querySelector('strong')?.textContent).toBe('3. Where should I board?')
  expect(match.querySelector('mark')?.textContent).toBe('Pier')
  match.click()
  expect(input.value).toBe('3')
  expect(rows()).toEqual(['item-1', 'item-6', 'item-2'])
  expect(dialog.querySelector('[data-faq-position-row=moving] span mark')?.textContent).toBe('Pier')
  expect(dialog.querySelector('[data-faq-position-row=next] span')?.textContent).toContain('Pier 2')
  find('after').click()
  expect(input.value).toBe('4')
  expect(rows()).toEqual(['item-2', 'item-6', 'item-3'])
  expect(engine.canUndo()).toBe(false)
  find('apply').click()
  expect(
    engine
      .getTree()
      .children?.slice(2, 5)
      .map((item) => item.id),
  ).toEqual(['item-2', 'item-6', 'item-3'])
  expect(document.activeElement).toBe(trigger)
  expect(closed).toHaveBeenCalledOnce()
  expect(closed).toHaveBeenCalledWith(4)
  engine.undo()
  expect(engine.getTree()).toBe(original)
})

it('重新驗證外部插入，保留仍有效的文案更新，重選位置前不會套用過時的題號', () => {
  const { engine, dialog, input, find, rows, write } = setup()
  write(input, '3')
  engine.update('a-2', { content: 'Use the northwest entrance.' })
  expect(dialog.querySelector('[data-faq-position-row=next] span')?.textContent).toBe(
    'Use the northwest entrance.',
  )
  engine.insert('faq', { id: 'heading', type: 'text', tagName: 'h2', content: 'Morning' }, 0)
  expect(find('apply').disabled).toBe(true)
  expect(rows()).toEqual([])
  expect(document.activeElement).toBe(find('refresh'))
  const afterInsert = engine.getTree()
  find('apply').click()
  expect(engine.getTree()).toBe(afterInsert)
  find('refresh').click()
  expect(input.value).toBe('7')
  expect(document.activeElement).toBe(input)
  write(input, '0')
  expect(find('apply').disabled).toBe(true)
  expect(input.getAttribute('aria-invalid')).toBe('true')
  write(input, '2')
  expect(rows()).toEqual(['item-0', 'item-6', 'item-1'])
})

it('兩端的 Tab 保持在開啟的對話框；Esc 返回目前面板重新掛載的開啟鈕', () => {
  const { engine, panel, trigger, dialog, input, find, write } = setup()
  const fresh = trigger.cloneNode() as HTMLButtonElement
  panel.replaceChildren(fresh)
  write(input, '2')
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }))
  expect(document.activeElement).toBe(find('apply'))
  find('apply').dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
  expect(document.activeElement).toBe(input)
  dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  expect(document.activeElement).toBe(fresh)
  expect(engine.canUndo()).toBe(false)
})

it('宿主修改題組以外的設定時保留正在閱讀的原文；相關文字更新後仍可從同一展開處繼續', () => {
  const { engine, dialog, input, write } = setup()
  write(input, '3')
  const details = () =>
    dialog.querySelector<HTMLDetailsElement>('[data-faq-position-row=moving] details')!
  const mounted = details()
  mounted.open = true
  mounted.querySelector('summary')!.focus()
  engine.update('faq', { name: 'Evening departures' })
  expect(details()).toBe(mounted)
  expect(document.activeElement).toBe(mounted.querySelector('summary'))
  engine.update('a-3', { content: 'Another meeting point.' })
  expect(details().open).toBe(true)
  expect(document.activeElement).toBe(details().querySelector('summary'))
})
