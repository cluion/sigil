import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEngine, createI18n, findNode, type ComponentNode } from '@cluion/sigil-core'
import { prepareTableOfContents, applyTableOfContents } from '../src/table-of-contents.js'
import {
  openTableOfContentsUpdateDialog,
  type TableOfContentsUpdateDialogOptions,
} from '../src/table-of-contents-update-dialog.js'

const cleanups: (() => void)[] = []
afterEach(() => {
  for (const cb of cleanups.splice(0)) cb()
})
const heading = (id: string, content: string): ComponentNode => ({
  id,
  type: 'text',
  tagName: 'h2',
  content,
})
function fixture(extra: ComponentNode[] = []) {
  const root: ComponentNode = {
    id: 'root',
    type: 'section',
    children: [
      heading('intro', 'Doors open'),
      heading('ink', 'Printmaking'),
      heading('late', 'Materials'),
      ...extra,
    ],
  }
  const engine = createEngine({ doc: { version: 1, root } })
  const plan = prepareTableOfContents(
    engine,
    new Set(['intro', 'ink']),
    'start',
    'Workshop guide',
    { linkLabels: new Map([['ink', 'Ink workshop']]) },
  )
  if (!plan.ok || applyTableOfContents(engine, plan) !== 'applied') throw Error('initial menu')
  const nav = plan.nav,
    rows = nav.children![1]!.children!
  cleanups.push(() => engine.destroy())
  return { engine, nav, rows }
}
type Fixture = ReturnType<typeof fixture>
function open({ engine, rows }: Fixture, opts: Partial<TableOfContentsUpdateDialogOptions> = {}) {
  const mount = document.createElement('div'),
    trigger = document.createElement('button')
  mount.append(trigger)
  document.body.append(mount)
  const onUpdated = vi.fn(),
    onClose = vi.fn(),
    i18n = createI18n({ en: {}, zh: {} }, 'en')
  const handle = openTableOfContentsUpdateDialog({
    mount,
    engine,
    nodeId: rows[0]!.children![0]!.id,
    i18n,
    trigger,
    onUpdated,
    onClose,
    ...opts,
  })
  const dialog = mount.querySelector('dialog')!
  const button = (id: string) =>
    dialog.querySelector<HTMLButtonElement>('[data-toc-update-action="' + id + '"]')!
  const box = (id: string) =>
    dialog.querySelector<HTMLInputElement>('[data-toc-update-id="' + id + '"]')!
  const follow = (id: string) =>
    dialog.querySelector<HTMLInputElement>('[data-toc-update-follow="' + id + '"]')!
  const orphan = (id: string) =>
    dialog.querySelector<HTMLInputElement>('[data-toc-update-orphan="' + id + '"]')!
  const change = (kind: string, id?: string) =>
    dialog.querySelector(
      '[data-toc-update-change="' +
        kind +
        '"]' +
        (id ? '[data-toc-update-heading="' + id + '"]' : ''),
    )
  const status = dialog.querySelector<HTMLElement>('[role=status]')!
  const search = dialog.querySelector<HTMLInputElement>('[data-toc-update-search]')!
  function query(value: string) {
    search.value = value
    search.dispatchEvent(new Event('input'))
  }
  function key(el: HTMLElement, k: string) {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  }
  cleanups.unshift(() => {
    handle.close()
    mount.remove()
  })
  return {
    mount,
    engine,
    dialog,
    button,
    box,
    follow,
    orphan,
    change,
    status,
    query,
    key,
    search,
    i18n,
    trigger,
    onUpdated,
    onClose,
  }
}

describe('更新既有頁面目錄', () => {
  it('從連結開啟比較，保留別名，明確選擇收錄項目，套用與復原各一次', () => {
    const f = fixture()
    f.engine.update('intro', {
      content: 'Morning check-in',
      attributes: { id: 'morning' },
      hiddenOn: ['mobile'],
    })
    f.engine.move('ink', 'root', 1)
    const before = f.engine.getTree()
    const { dialog, button, change, box, follow, query, search, key, onUpdated, trigger } = open(f)
    const renamed = change('renamed', 'intro')!
    expect(renamed.querySelector('del')?.textContent).toBe('Doors open')
    expect(renamed.querySelector('ins')?.textContent).toBe('Morning check-in')
    expect(change('destination', 'intro')?.textContent).toContain('#morning')
    expect(change('devices', 'intro')?.textContent).toContain('Desktop / Tablet')
    expect(change('moved', 'intro')).toBeTruthy()
    expect(change('custom', 'ink')?.textContent).toContain('Ink workshop')
    expect(change('added', 'late')).toBeNull()
    button('choose').click()
    expect(document.activeElement).toBe(search)
    expect(follow('ink').checked).toBe(false)
    query('materials')
    expect(box('intro')).toBeNull()
    key(search, 'ArrowDown')
    expect(document.activeElement).toBe(box('late'))
    box('late').click()
    button('preview').click()
    expect(change('added', 'late')?.textContent).toContain('Materials')
    expect(f.engine.getTree()).toBe(before)
    f.engine.select('late')
    expect(button('refresh').hidden).toBe(true)
    expect(button('apply').disabled).toBe(false)
    button('apply').click()
    expect(onUpdated).toHaveBeenCalledExactlyOnceWith(f.nav.id)
    expect(dialog.isConnected).toBe(false)
    expect(document.activeElement).toBe(trigger)
    const after = f.engine.getTree()
    const live = findNode(after, f.nav.id)!.children![1]!.children!
    expect(live.map((r) => r.children![0]!.content)).toEqual([
      'Ink workshop',
      'Morning check-in',
      'Materials',
    ])
    f.engine.undo()
    expect(f.engine.getTree()).toBe(before)
    f.engine.redo()
    expect(f.engine.getTree()).toBe(after)
  })
  it('保留或明確移除無來源連結，逐一決定是否改用標題', () => {
    const f = fixture()
    f.engine.remove('intro')
    const { button, change, orphan, follow, box } = open(f)
    expect(change('removed')).toBeNull()
    button('choose').click()
    expect(orphan(f.rows[0]!.id).checked).toBe(true)
    orphan(f.rows[0]!.id).click()
    box('ink').click()
    expect(button('preview').disabled).toBe(true)
    expect(follow('ink').disabled).toBe(true)
    box('ink').click()
    follow('ink').click()
    button('preview').click()
    expect(change('removed')?.textContent).toContain('Doors open')
    expect(change('renamed', 'ink')?.querySelector('ins')?.textContent).toBe('Printmaking')
    button('choose').click()
    expect(orphan(f.rows[0]!.id).checked).toBe(false)
    expect(follow('ink').checked).toBe(true)
    button('preview').click()
    button('apply').click()
    expect(findNode(f.engine.getTree(), f.rows[0]!.id)).toBeNull()
    expect(
      findNode(f.engine.getTree(), f.nav.id)?.children![1]!.children?.map(
        (row) => row.children![0]!.content,
      ),
    ).toEqual(['Printmaking'])
  })
  it('首頁保留手動外部連結並顯示真正的網址；替換最後一個未配對項目前能先預覽', () => {
    const f = fixture()
    f.engine.remove('intro')
    f.engine.remove('ink')
    const external = 'https://example.org/booking'
    f.engine.update(f.rows[1]!.children![0]!.id, { attributes: { href: external } })
    const before = f.engine.getTree()
    const { dialog, change, button, box, status } = open(f)
    const summary = dialog.querySelector('[data-toc-update-summary]')!
    expect(summary.textContent).toContain('2 links without a matching heading')
    expect(summary.textContent).not.toContain('up to date')
    expect(change('unmatched')?.textContent).toContain('Doors open')
    const orphanRow = (index: number) =>
      dialog.querySelector('[data-toc-update-row="' + f.rows[index]!.id + '"]')!
    expect(orphanRow(1).textContent).toContain(external)
    const exclude = (index: number) =>
      orphanRow(index).querySelector<HTMLButtonElement>('[data-toc-update-action=exclude]')!.click()
    exclude(0)
    expect(change('removed')?.textContent).toContain('Doors open')
    exclude(1)
    expect(status.textContent).toMatch(/at least one/i)
    expect(button('preview').disabled).toBe(true)
    box('late').click()
    button('preview').click()
    expect(dialog.querySelectorAll('[data-toc-update-change=removed]')).toHaveLength(2)
    expect(f.engine.getTree()).toBe(before)
    button('apply').click()
    expect(
      findNode(f.engine.getTree(), f.nav.id)?.children![1]!.children?.map(
        (row) => row.children![0]!.content,
      ),
    ).toEqual(['Materials'])
  })
  it('裝置預覽切換會反映顯示差異、實際連結名稱與完整 href', () => {
    const f = fixture()
    f.engine.update('intro', { hiddenOn: ['mobile'] })
    const { dialog } = open(f)
    const result = dialog.querySelector<HTMLDetailsElement>('[data-toc-update-reader]')!
    const viewport = result.querySelector('select')!
    result.open = true
    result.dispatchEvent(new Event('toggle'))
    expect([...result.querySelectorAll('li strong')].map((el) => el.textContent)).toEqual([
      'Doors open',
      'Ink workshop',
    ])
    viewport.value = 'mobile'
    viewport.dispatchEvent(new Event('change'))
    expect([...result.querySelectorAll('li strong')].map((el) => el.textContent)).toEqual([
      'Ink workshop',
    ])
    expect(result.querySelector('li small')?.getAttribute('title')).toBe('#printmaking')
  })
  it('同一章節分裝置改名時，單列只呈現該裝置實際的新舊文字', () => {
    const f = fixture()
    f.engine.update('intro', {
      content: '',
      children: [
        { id: 'desk-label', type: 'text', content: 'Tickets and admission', hiddenOn: ['mobile'] },
        { id: 'mob-label', type: 'text', content: 'Door tickets', hiddenOn: ['desktop', 'tablet'] },
      ],
    })
    const { dialog } = open(f)
    const changes = [...dialog.querySelectorAll('[data-toc-update-change=renamed]')]
    const row = changes.find((el) => el.querySelector('small')?.textContent?.includes('Mobile'))!
    expect(row.querySelector('del')?.textContent).toBe('Doors open')
    expect(row.querySelector('ins')?.textContent).toBe('Door tickets')
    expect(row.textContent).not.toContain('Tickets and admission')
  })
  it('直接編輯過行內格式的目錄列提示保留原稿且不提供覆寫文字', () => {
    const f = fixture()
    const link = f.rows[1]!.children![0]!
    const inline = { id: 'custom-em', type: 'text', tagName: 'em', content: 'Ink in person' }
    f.engine.update(link.id, { content: '', children: [inline] })
    f.engine.update('ink', { content: 'New heading' })
    const { button, box, follow, dialog } = open(f)
    button('choose').click()
    expect(box('ink').closest('label')?.textContent).toContain('Ink in person')
    expect(box('ink').closest('label')?.textContent).toContain('Inline formatting is preserved')
    expect(follow('ink')).toBeNull()
    box('late').click()
    button('preview').click()
    const reader = dialog.querySelector<HTMLDetailsElement>('[data-toc-update-reader]')!
    reader.open = true
    reader.dispatchEvent(new Event('toggle'))
    expect(reader.querySelector('[data-toc-update-entry=ink] strong')?.textContent).toBe(
      'Ink in person',
    )
    button('apply').click()
    expect(findNode(f.engine.getTree(), link.id)?.children).toEqual([inline])
  })
  it('草稿期間的來源變更需要重新核對，保留可用選擇並攔截舊預覽', () => {
    const f = fixture()
    const { button, status, box, change, search, dialog } = open(f)
    expect(button('apply').disabled).toBe(true)
    button('choose').click()
    box('late').click()
    f.engine.update('intro', { content: 'Revised opening' })
    expect(status.textContent).toMatch(/page changed/i)
    button('refresh').click()
    expect(document.activeElement).toBe(search)
    expect(box('late').checked).toBe(true)
    button('preview').click()
    expect(change('renamed')?.textContent).toContain('Revised opening')
    button('apply').focus()
    f.engine.remove(f.nav.id)
    expect(button('apply').hidden).toBe(true)
    expect(document.activeElement).toBe(button('refresh'))
    button('refresh').click()
    expect(status.textContent).toMatch(/cannot be updated/i)
    expect(dialog.querySelectorAll('[data-toc-update-id]')).toHaveLength(0)
  })
  it('保留超限草稿、長清單與搜尋鍵盤流程，關閉時回到觸發點', () => {
    const f = fixture(Array.from({ length: 70 }, (_, i) => heading('extra' + i, 'Extra ' + i)))
    const before = f.engine.getTree()
    let overflow = false
    const { button, dialog, box, status, query, key, search, i18n, trigger, onClose } = open(f, {
      validateDocument: () => (overflow ? 'Too many menu items' : undefined),
    })
    button('choose').click()
    expect(dialog.querySelectorAll('[data-toc-update-id]')).toHaveLength(32)
    button('more').click()
    expect(dialog.querySelectorAll('[data-toc-update-id]')).toHaveLength(64)
    query('extra 69')
    box('extra69').click()
    overflow = true
    button('preview').click()
    expect(status.textContent).toBe('Too many menu items')
    expect(box('extra69').checked).toBe(true)
    i18n.setLocale('zh')
    expect(button('preview').textContent).toBe('預覽變更')
    dialog.dispatchEvent(new Event('compositionstart'))
    key(search, 'Escape')
    expect(dialog.open).toBe(true)
    dialog.dispatchEvent(new Event('compositionend'))
    key(search, 'Escape')
    expect(onClose).toHaveBeenCalledExactlyOnceWith('done')
    expect(document.activeElement).toBe(trigger)
    expect(f.engine.getTree()).toBe(before)
  })
})
