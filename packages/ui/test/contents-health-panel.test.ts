import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEngine, createI18n, type ComponentNode } from '@cluion/sigil-core'
import {
  createContentsHealthPanel,
  type ContentsHealthPanelOptions,
} from '../src/contents-health-panel.js'
import { prepareTableOfContents, applyTableOfContents } from '../src/table-of-contents.js'

const cleanup: (() => void)[] = []
afterEach(() => {
  for (const dispose of cleanup.splice(0)) dispose()
})
const heading = (id: string, content: string): ComponentNode => ({
  id,
  type: 'text',
  tagName: 'h2',
  content,
})
const section = (id: string, name: string, children: ComponentNode[]): ComponentNode => ({
  id,
  type: 'section',
  name,
  children,
})
function documentWithMenus() {
  const engine = createEngine({
    doc: {
      version: 1,
      root: section('root', 'Classes', [
        section('west', 'Printmaking', [heading('print', 'Paper cutting')]),
        section('east', 'Bookbinding', [heading('book', 'Binding')]),
      ]),
    },
  })
  cleanup.push(() => engine.destroy())
  function insert(id: string, scope: string) {
    const plan = prepareTableOfContents(engine, new Set([id]), 'start', 'Workshop guide')
    if (!plan.ok || applyTableOfContents(engine, plan) !== 'applied') throw Error('initial menu')
    engine.move(plan.nav.id, scope, 0)
    return plan.nav
  }
  const west = insert('print', 'west'),
    east = insert('book', 'east')
  return { engine, west, east, insert }
}
function panel(root: ComponentNode, options: Partial<ContentsHealthPanelOptions> = {}) {
  const mount = document.createElement('div')
  document.body.append(mount)
  const onReview = vi.fn(),
    i18n = createI18n({ en: {}, zh: {} }, 'en')
  const api = createContentsHealthPanel(mount, { root, onReview, i18n, ...options })
  const row = (id: string) =>
    api.el.querySelector<HTMLElement>('[data-contents-health-nav="' + id + '"]')!
  const review = (id: string) =>
    api.el.querySelector<HTMLButtonElement>('[data-contents-health-review="' + id + '"]')!
  const issues = (id: string) =>
    api.el.querySelector<HTMLDetailsElement>('[data-contents-health-issues="' + id + '"]')!
  const summary = api.el.querySelector<HTMLElement>('[data-contents-health-summary]')!
  cleanup.unshift(() => {
    api.destroy()
    mount.remove()
  })
  return { api, el: api.el, row, review, issues, summary, onReview, i18n }
}
describe('匯出前檢查頁面目錄', () => {
  it('無目錄時隱藏面板，獨立檢查可顯示空狀態', () => {
    const empty = section('root', '', [])
    const hidden = panel(empty),
      shown = panel(empty, { expanded: true, showEmpty: true })
    expect(hidden.el.hidden).toBe(true)
    expect(hidden.api.focusMenu('missing')).toBe(false)
    expect(shown.el.hidden).toBe(false)
    expect(shown.el.open).toBe(true)
    expect(shown.el.textContent).toContain('This page has no table of contents.')
    expect(shown.api.focusMenu('missing')).toBe(false)
    expect(document.activeElement).toBe(shown.summary)
  })
  it('區別同名目錄與區段，展開項目理由並帶著對應 nav 與按鈕開啟審閱', () => {
    const { engine, west, east, insert } = documentWithMenus()
    const extra = insert('print', 'west')
    engine.update('print', { content: 'Collage', attributes: { id: 'collage' } })
    engine.remove('book')
    const before = engine.getTree()
    const { el, row, review, issues, onReview, summary, api, i18n } = panel(before)
    expect(el.open).toBe(true)
    expect(summary.textContent).toContain('To review (3)')
    expect(row(west.id).dataset.contentsHealthStatus).toBe('changed')
    expect(row(east.id).dataset.contentsHealthStatus).toBe('unmatched')
    expect(row(west.id).textContent).toContain('Printmaking')
    expect(row(east.id).textContent).toContain('Bookbinding')
    expect(review(west.id).getAttribute('aria-label')).not.toEqual(
      review(extra.id).getAttribute('aria-label'),
    )
    const disclosure = issues(west.id)
    disclosure.open = true
    disclosure.dispatchEvent(new Event('toggle'))
    const issue = disclosure.querySelector('[data-contents-health-issue]')!
    expect(issue.textContent).toContain('Paper cutting')
    expect(issue.textContent).toContain('Link text')
    expect(issue.textContent).toContain('Link destination')
    expect(issue.querySelector('code')?.textContent).toBe('#paper-cutting')
    expect(api.focusMenu(west.id)).toBe(true)
    expect(document.activeElement).toBe(review(west.id))
    const trigger = review(west.id)
    trigger.click()
    expect(onReview).toHaveBeenCalledExactlyOnceWith(west.id, trigger)
    i18n.setLocale('zh')
    api.refreshLocale()
    expect(issues(west.id).open).toBe(true)
    expect(document.activeElement).toBe(review(west.id))
    expect(review(west.id).textContent).toBe('檢視變更')
    expect(review(east.id).textContent).toBe('核對連結')
    expect(engine.getTree()).toBe(before)
  })
  it('核對中的目錄恢復正常、受到保護或消失，返回鍵盤焦點仍能找到結果', () => {
    const { engine, west, east } = documentWithMenus()
    engine.update('print', { content: 'New title' })
    const { api, row, review, el, summary, onReview } = panel(engine.getTree())
    const stale = review(west.id)
    stale.focus()
    engine.undo()
    api.refresh(engine.getTree())
    expect(row(west.id).dataset.contentsHealthStatus).toBe('current')
    expect(document.activeElement).toBe(row(west.id))
    expect(summary.textContent).toContain('All menus are up to date')
    expect(review(west.id)).toBeNull()
    stale.click()
    expect(onReview).not.toHaveBeenCalled()
    engine.update(east.id, { locked: true })
    api.refresh(engine.getTree())
    expect(row(east.id).textContent).toContain('Check these links in the page preview.')
    expect(review(east.id)).toBeNull()
    el.open = false
    expect(api.focusMenu(east.id)).toBe(true)
    expect(el.open).toBe(true)
    expect(document.activeElement).toBe(row(east.id))
    engine.remove(west.id)
    api.refresh(engine.getTree())
    expect(api.focusMenu(west.id)).toBe(false)
    expect(document.activeElement).toBe(summary)
  })
  it('首批顯示待核對目錄，即使它在多份已同步目錄之後', () => {
    const { engine, east, insert } = documentWithMenus()
    for (let i = 0; i < 13; i++) insert('print', 'west')
    engine.update('book', { content: 'After-hours bookbinding' })
    const { el, review } = panel(engine.getTree())
    expect(el.querySelectorAll('[data-contents-health-nav]')).toHaveLength(12)
    expect(
      el.querySelector('[data-contents-health-nav]')?.getAttribute('data-contents-health-nav'),
    ).toBe(east.id)
    expect(review(east.id)).toBeTruthy()
  })
  it('將大量目錄及受影響項目分批載入，返回指定目錄會展開正確的一批', () => {
    const headings = Array.from({ length: 24 }, (_, i) => heading('h' + i, 'Source ' + i))
    const engine = createEngine({ doc: { version: 1, root: section('root', '', headings) } })
    cleanup.push(() => engine.destroy())
    const plan = prepareTableOfContents(
      engine,
      new Set(headings.map((h) => h.id)),
      'start',
      'Index',
    )
    if (!plan.ok || applyTableOfContents(engine, plan) !== 'applied') throw Error('initial menu')
    function copy(node: ComponentNode, suffix: string): ComponentNode {
      return {
        ...node,
        id: node.id + suffix,
        children: node.children?.map((child) => copy(child, suffix)),
      }
    }
    for (let i = 1; i < 18; i++) engine.insert('root', copy(plan.nav, '-' + i))
    for (const h of headings) engine.update(h.id, { content: 'New ' + h.id })
    const { el, api, review, issues, onReview } = panel(engine.getTree(), { expanded: false })
    expect(el.open).toBe(false)
    expect(el.querySelectorAll('[data-contents-health-nav]')).toHaveLength(12)
    const last = plan.nav.id + '-17'
    expect(api.focusMenu(last)).toBe(true)
    expect(document.activeElement).toBe(review(last))
    const details = issues(last)
    details.open = true
    details.dispatchEvent(new Event('toggle'))
    expect(details.querySelectorAll('[data-contents-health-issue]')).toHaveLength(16)
    details.querySelector('button')!.click()
    const loaded = details.querySelectorAll('[data-contents-health-issue]')
    expect(loaded).toHaveLength(24)
    expect(document.activeElement).toBe(loaded[16])
    const oldButton = review(last)
    api.destroy()
    oldButton.click()
    expect(onReview).not.toHaveBeenCalled()
    expect(el.isConnected).toBe(false)
  })
})
