import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEngine, createI18n, type ComponentNode } from '@cluion/sigil-core'
import {
  openAnchorReferencesDialog,
  type AnchorReferencesDialogOptions,
  type AnchorReferencesResume,
} from '../src/anchor-references-dialog.js'

const disposals: (() => void)[] = []
afterEach(() => {
  for (const dispose of disposals.splice(0)) dispose()
})
const link = (id: string, extra: Partial<ComponentNode> = {}): ComponentNode => ({
  id,
  type: 'text',
  tagName: 'a',
  content: 'Book a place',
  attributes: { href: '#workshop' },
  ...extra,
})
const target: ComponentNode = {
  id: 'destination',
  type: 'text',
  tagName: 'h2',
  content: 'Weekend workshop',
  attributes: { id: 'workshop' },
}
const group = (id: string, name: string, children: ComponentNode[]): ComponentNode => ({
  id,
  type: 'section',
  name,
  children,
})
function setup(
  children: ComponentNode[] = [
    target,
    group('west', 'Evening print studio', [
      link('registration'),
      {
        id: 'note',
        name: 'Ticket details',
        type: 'text',
        tagName: 'p',
        attributes: { 'ARIA-DESCRIBEDBY': 'coach   workshop', 'aria-labelledby': 'workshop' },
      },
    ]),
    group('east', 'Family workshop', [
      link('other', { hiddenOn: ['desktop', 'tablet'], locked: true }),
    ]),
  ],
  opts: Partial<AnchorReferencesDialogOptions> = {},
) {
  const engine = createEngine({ doc: { version: 1, root: group('root', 'Class guide', children) } })
  engine.select('destination')
  const original = engine.getTree(),
    mount = document.createElement('div'),
    trigger = document.createElement('button')
  mount.append(trigger)
  document.body.append(mount)
  trigger.focus()
  const i18n = createI18n({ en: {}, zh: {} }, 'en'),
    onClose = vi.fn(),
    onReveal = vi.fn()
  const handle = openAnchorReferencesDialog({
    mount,
    engine,
    nodeId: 'destination',
    trigger,
    i18n,
    onClose,
    onReveal,
    ...opts,
  })
  const dialog = mount.querySelector('dialog')!
  const query = dialog.querySelector<HTMLInputElement>('[data-anchor-refs-search]')!
  const filter = dialog.querySelector<HTMLSelectElement>('[data-anchor-refs-filter]')!
  const status = dialog.querySelector<HTMLElement>('[role=status]')!
  const count = dialog.querySelector('[data-anchor-refs-count]')!
  const row = (id: string, attribute?: string) =>
    dialog.querySelector<HTMLElement>(
      '[data-anchor-refs-source="' +
        id +
        '"]' +
        (attribute ? '[data-anchor-refs-attribute="' + attribute + '"]' : ''),
    )
  const button = (action: string, scope: ParentNode = dialog) =>
    scope.querySelector<HTMLButtonElement>('[data-anchor-refs-action="' + action + '"]')!
  function search(value: string) {
    query.value = value
    query.dispatchEvent(new Event('input', { bubbles: true }))
  }
  function choose(value: string) {
    filter.value = value
    filter.dispatchEvent(new Event('change', { bubbles: true }))
  }
  function key(el: HTMLElement, key: string) {
    el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  }
  disposals.push(() => {
    handle.close()
    mount.remove()
    engine.destroy()
  })
  return {
    engine,
    mount,
    handle,
    dialog,
    trigger,
    i18n,
    row,
    button,
    query,
    filter,
    search,
    choose,
    key,
    status,
    count,
    onClose,
    onReveal,
    original,
  }
}

describe('查看錨點參照', () => {
  it('逐屬性列出現有參照，依來源區段、原始值與類型交叉搜尋，瀏覽保留稿件及選取', () => {
    const {
      dialog,
      row,
      button,
      search,
      choose,
      query,
      count,
      engine,
      original,
      onReveal,
      trigger,
    } = setup()
    expect(dialog.querySelector('[data-anchor-refs-target]')?.textContent).toContain('#workshop')
    expect(count.textContent).toBe('References (4)')
    expect(
      row('note', 'ARIA-DESCRIBEDBY')?.querySelector('[data-anchor-refs-raw]')?.textContent,
    ).toBe('coach   workshop')
    expect(
      row('note', 'aria-labelledby')?.querySelector('[data-anchor-refs-key]')?.textContent,
    ).toBe('aria-labelledby')
    search('family place')
    expect(count.textContent).toBe('Matches (1 of 4)')
    expect(row('other')?.querySelector('mark')?.textContent).toBeTruthy()
    expect(row('registration')).toBeNull()
    choose('attribute')
    expect(count.textContent).toBe('Matches (0 of 4)')
    expect(dialog.textContent).toContain('No matching references.')
    button('clear').click()
    expect(document.activeElement).toBe(query)
    expect(count.textContent).toBe('Matches (2 of 4)')
    search('coach describedby')
    expect(count.textContent).toBe('Matches (1 of 4)')
    expect(onReveal).not.toHaveBeenCalled()
    button('close').click()
    expect(document.activeElement).toBe(trigger)
    expect(engine.getTree()).toBe(original)
    expect(engine.getSelection()).toBe('destination')
    expect(engine.canUndo()).toBe(false)
  })
  it('明確點選才定位來源，在 close 與回焦後交給宿主正確的手機版本', () => {
    const order: string[] = []
    const s = setup(undefined, {
      onClose: () => {
        expect(s.dialog.isConnected).toBe(false)
        expect(document.activeElement).toBe(s.trigger)
        order.push('close')
      },
      onReveal: (id, device) => order.push([id, device].join(':')),
    })
    const go = s.button('reveal', s.row('other')!)
    expect(go.textContent).toBe('View on Mobile')
    expect(s.row('other')?.textContent).toContain('Locked')
    expect(order).toEqual([])
    go.click()
    expect(order).toEqual(['close', 'other:mobile'])
    go.click()
    expect(order).toHaveLength(2)
    expect(s.engine.getSelection()).toBe('destination')
    expect(s.engine.canUndo()).toBe(false)
  })
  it('同名錨點標示共用引用；受管理及隱藏來源保留證據且不能定位', () => {
    const s = setup(
      [
        target,
        { ...target, id: 'duplicate' },
        link('hidden', { hidden: true }),
        group('host', 'Protected', [link('inside')]),
      ],
      { richText: { supports: (n) => n.id === 'host' } },
    )
    const warning = s.dialog.querySelector<HTMLElement>('[data-anchor-refs-duplicate]')!
    expect(warning.hidden).toBe(false)
    expect(warning.textContent).toContain('#workshop')
    for (const [id, state] of [
      ['hidden', 'hidden'],
      ['inside', 'host-managed'],
    ] as const) {
      const row = s.row(id)!
      expect(row.textContent).toContain(state)
      expect(row.querySelector('[data-anchor-refs-action=reveal]')).toBeNull()
      expect(row.querySelector('[data-anchor-refs-raw]')?.textContent).toBe('#workshop')
    }
  })
  it('來源與目標變更時不能使用舊按鈕；舊目標被取代必須明確重新核對', async () => {
    const s = setup()
    const old = s.button('reveal', s.row('registration')!)
    s.engine.update('registration', { attributes: { href: '#elsewhere' } })
    old.click()
    expect(s.dialog.open).toBe(true)
    expect(s.onReveal).not.toHaveBeenCalled()
    expect(s.row('registration')).toBeNull()
    const other = s.button('reveal', s.row('other')!)
    other.focus()
    s.engine.remove('destination')
    s.engine.insert(
      'root',
      { ...target, content: 'New workshop', attributes: { id: 'new-workshop' } },
      0,
    )
    await Promise.resolve()
    expect(s.button('refresh').hidden).toBe(false)
    expect(document.activeElement).toBe(s.button('refresh'))
    other.click()
    expect(s.onReveal).not.toHaveBeenCalled()
    s.button('refresh').click()
    expect(s.dialog.querySelector('[data-anchor-refs-target]')?.textContent).toContain(
      '#new-workshop',
    )
    expect(s.dialog.textContent).toContain('This page has no references to this anchor.')
    s.engine.remove('destination')
    await Promise.resolve()
    s.button('refresh').click()
    expect(s.status.textContent).toContain('no anchor to inspect')
  })
  it('長清單漸進載入並將焦點移至新列，支援方向鍵、輸入法與切換語系', () => {
    const s = setup([
      target,
      ...Array.from({ length: 74 }, (_, i) => link('source-' + i, { content: 'Station ' + i })),
    ])
    const rows = () => s.dialog.querySelectorAll('[data-anchor-refs-source]')
    expect(rows()).toHaveLength(32)
    s.button('more').click()
    expect(rows()).toHaveLength(64)
    expect(document.activeElement).toBe(s.button('reveal', s.row('source-32')!))
    s.key(s.query, 'ArrowDown')
    expect(document.activeElement).toBe(s.button('reveal', s.row('source-0')!))
    s.key(document.activeElement as HTMLElement, 'End')
    expect(document.activeElement).toBe(s.button('reveal', s.row('source-63')!))
    s.i18n.setLocale('zh')
    expect(s.dialog.querySelector('h2')?.textContent).toBe('查看錨點參照')
    expect(document.activeElement).toBe(s.button('reveal', s.row('source-63')!))
    s.query.dispatchEvent(new Event('compositionstart', { bubbles: true }))
    s.search('station 73')
    s.key(s.query, 'Escape')
    expect(rows()).toHaveLength(64)
    expect(s.dialog.open).toBe(true)
    s.query.dispatchEvent(new Event('compositionend', { bubbles: true }))
    expect(rows()).toHaveLength(1)
    s.key(s.query, 'Escape')
    expect(s.dialog.isConnected).toBe(false)
    expect(s.onReveal).not.toHaveBeenCalled()
  })
  it('回到同一個目標時還原搜尋、類型與已載入的分頁，依屬性定位來源或下一列', () => {
    const extras = Array.from({ length: 70 }, (_, index) => link('link-' + index))
    const s = setup([target, ...extras])
    s.choose('link')
    s.search('book')
    s.button('more').click()
    s.dialog.querySelector<HTMLElement>('.sigil-ar-body')!.scrollTop = 37
    s.button('reveal', s.row('link-48')!).click()
    const saved = s.onReveal.mock.calls[0]![2] as AnchorReferencesResume
    expect(saved).toEqual({
      targetId: 'destination',
      query: 'book',
      filter: 'link',
      limit: 64,
      sourceId: 'link-48',
      attribute: 'href',
      index: 48,
      scrollTop: 37,
    })
    function reopen(state: AnchorReferencesResume) {
      const onReveal = vi.fn()
      const handle = openAnchorReferencesDialog({
        mount: s.mount,
        engine: s.engine,
        nodeId: 'destination',
        i18n: s.i18n,
        trigger: s.trigger,
        resume: state,
        onReveal,
      })
      const dialog = s.mount.querySelector('dialog')!
      const again = dialog.querySelector<HTMLInputElement>('[data-anchor-refs-search]')!
      expect(again.value).toBe('book')
      expect(dialog.querySelector<HTMLSelectElement>('[data-anchor-refs-filter]')?.value).toBe(
        'link',
      )
      return { handle, dialog, search: again }
    }
    let opened = reopen(saved)
    expect(opened.dialog.querySelectorAll('[data-anchor-refs-source]')).toHaveLength(64)
    expect(document.activeElement?.closest<HTMLElement>('li')?.dataset.anchorRefsSource).toBe(
      'link-48',
    )
    opened.handle.close()
    s.engine.update('link-48', { attributes: { href: '#another' } })
    opened = reopen(saved)
    expect(document.activeElement?.closest<HTMLElement>('li')?.dataset.anchorRefsSource).toBe(
      'link-49',
    )
    opened.handle.close()
    opened = reopen({ ...saved, index: 100 })
    expect(document.activeElement).toBe(opened.search)
    opened.handle.close()
  })
  it('來源在同一份文件中被宿主管理後，重新驗證阻止跳轉', () => {
    let managed = false
    const s = setup([target, link('registration')], {
      richText: { supports: (n) => managed && n.id === 'registration' },
    })
    const maybe = s.button('reveal', s.row('registration')!)
    managed = true
    maybe.click()
    expect(s.dialog.open).toBe(true)
    expect(s.row('registration')?.textContent).toContain('host-managed')
    expect(s.row('registration')?.querySelector('button')).toBeNull()
    expect(s.onReveal).not.toHaveBeenCalled()
  })
})
