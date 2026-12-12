import { createEngine, findNode, type ComponentNode, type Engine } from '@cluion/sigil-core'
import { describe, expect, it, vi } from 'vitest'
import { scanTableOfContents } from '../src/contents-health.js'
import {
  applyTableOfContents,
  prepareTableOfContents,
  type ContentsOptions,
} from '../src/table-of-contents.js'

const text = (
  id: string,
  content: string,
  tagName = 'h2',
  props: Partial<ComponentNode> = {},
): ComponentNode => ({ id, type: 'text', tagName, content, ...props })
const section = (
  id: string,
  children: ComponentNode[],
  props: Partial<ComponentNode> = {},
): ComponentNode => ({ id, type: 'section', tagName: 'section', children, ...props })
const make = (...children: ComponentNode[]) =>
  createEngine({ doc: { version: 1, root: section('root', children) } })
function add(e: Engine, ids: string[], title = '課堂目錄', opts: ContentsOptions = {}) {
  const p = prepareTableOfContents(e, new Set(ids), 'start', title, opts)
  if (!p.ok) throw Error(p.reason)
  expect(applyTableOfContents(e, p, opts)).toBe('applied')
  return p.nav
}
const links = (nav: ComponentNode) => nav.children![1]!.children!.map((row) => row.children![0]!)
const scan = (e: Engine) => scanTableOfContents(e.getTree()).menus[0]!
describe('匯出頁面目錄檢查', () => {
  it('按受影響的實際列計數，能同時指出文字、次序、目的地、裝置和層次並在還原後反映現況', () => {
    const e = make(text('a', '材料', 'h2', { attributes: { id: 'material' } }), text('b', '場次'))
    const nav = add(e, ['a', 'b'])
    expect(scan(e)).toMatchObject({ navId: nav.id, status: 'current', affectedRows: 0, issues: [] })
    e.update('a', {
      tagName: 'h3',
      content: '材料與工具',
      attributes: { id: 'supply' },
      hiddenOn: ['mobile'],
    })
    e.move('b', 'root', 1)
    const result = scan(e)
    expect(result.status).toBe('changed')
    expect(result.affectedRows).toBe(2)
    expect(result.issues[0]).toMatchObject({ headingId: 'a', label: '材料', href: '#material' })
    expect(new Set(result.issues[0]!.reasons)).toEqual(
      new Set(['label', 'order', 'destination', 'visibility', 'level']),
    )
    expect(result.issues[1]?.reasons).toEqual(['order'])
    e.undo()
    e.undo()
    expect(scan(e).status).toBe('current')
  })
  it('只檢查原本收錄的目標；作者自訂措辭、手改文字、行內格式與有效的外部或頁內改向不產生文字警告', () => {
    const e = make(
      text('a', '票務'),
      text('b', '地圖'),
      text('c', '講義'),
      text('d', '聯絡'),
      text('other', '額外章節', 'h2', { attributes: { id: 'manual' } }),
    )
    const nav = add(e, ['a', 'b', 'c', 'd'], '索引', { linkLabels: new Map([['a', '付款方式']]) })
    const [, second, third, fourth] = links(nav)
    e.update(second!.id, { content: '作者改用集合位置' })
    e.update(third!.id, { attributes: { href: 'https://example.com/handout' } })
    e.update(fourth!.id, { attributes: { href: '#manual' } })
    e.update('a', { content: '票務與發票' })
    e.update('b', { content: '集合地點' })
    e.update('c', { content: '新版講義' })
    e.update('other', { content: '另一個目的地' })
    expect(scan(e)).toMatchObject({ status: 'current', issues: [] })
    e.update(second!.id, { content: '請看', children: [text('em', '附件', 'em')] })
    expect(scan(e)).toMatchObject({ status: 'current', issues: [] })
  })
  it('追蹤各裝置自動用字，略過手動隱藏且未被讀者看見的差異', () => {
    const e = make(
      text('s', '', 'h2', {
        children: [
          text('wide', '桌面流程', 'span', { hiddenOn: ['mobile'] }),
          text('small', '手機流程', 'span', { hiddenOn: ['desktop', 'tablet'] }),
        ],
      }),
    )
    const nav = add(e, ['s'])
    const link = links(nav)[0]!
    e.update(link.children![0]!.id, { content: '工房安排' })
    e.update('wide', { content: '桌面改名' })
    expect(scan(e).status).toBe('current')
    e.update('small', { content: '手機改名' })
    expect(scan(e).issues[0]?.reasons).toEqual(['label'])
    e.update(nav.children![1]!.children![0]!.id, { hiddenOn: ['mobile'] })
    expect(scan(e).status).toBe('current')
  })
  it('舊版目錄搭配可用片段，區分模稜兩可、失效、具名錨點、頁首以及有效的不同編碼', () => {
    const e = make(
      text('a', '展間', 'h2', { attributes: { id: '展間' } }),
      text('b', '地圖', 'h2', { attributes: { id: 'map' } }),
      text('c', '周邊', 'h2', { attributes: { id: 'local' } }),
    )
    const nav = add(e, ['a', 'b', 'c'])
    const root = structuredClone(e.getTree())
    const old = findNode(root, nav.id)!
    const [a, b, c] = links(old)
    for (const link of links(old)) delete link.contentsSource
    a!.content = '作者現場稱呼'
    a!.attributes!.href = '#展間'
    c!.attributes!.href = '#top'
    expect(scanTableOfContents(root).menus[0]?.status).toBe('current')
    root.children!.push(text('duplicate', '另一張圖', 'h2', { attributes: { id: 'map' } }))
    expect(scanTableOfContents(root).menus[0]).toMatchObject({
      status: 'unmatched',
      affectedRows: 1,
      issues: [{ label: '地圖', href: '#map', reasons: ['unmatched'] }],
    })
    b!.attributes!.href = '#missing'
    expect(scanTableOfContents(root).menus[0]?.issues[0]?.href).toBe('#missing')
    root.children!.push(text('legacy', '', 'a', { attributes: { name: 'missing' } }))
    expect(scanTableOfContents(root).menus[0]?.status).toBe('current')
    b!.attributes!.href = 'https://example.org/map'
    expect(scanTableOfContents(root).menus[0]?.status).toBe('current')
  })
  it('按瀏覽器實際片段目標區分首項同名 ID 與被遮住的目的地', () => {
    const e = make(text('a', '展間', 'h2', { attributes: { id: 'room' } }), text('b', '備用標題'))
    add(e, ['a'])
    e.update('b', { attributes: { id: 'room' } })
    expect(scan(e).status).toBe('current')
    e.move('b', 'root', 1)
    expect(scan(e).issues[0]?.reasons).toEqual(['destination'])
    e.remove('a')
    expect(scan(e).status).toBe('unmatched')
  })
  it('辨識同名目錄所在章節，完整保護寫入鎖與受管內容，排除一般網站導覽與不可見的目錄', () => {
    const e = make(
      section('east', [text('a', '參觀行程')], { name: '東側展館' }),
      section('west', [text('b', '親子說明')]),
    )
    const first = add(e, ['a']),
      second = add(e, ['b'])
    e.move(first.id, 'east', 1)
    e.move(second.id, 'west', 1)
    const cases = () => scanTableOfContents(e.getTree()).menus
    expect(cases().map((m) => [m.section, m.occurrence, m.status])).toEqual([
      ['東側展館', 1, 'current'],
      ['親子說明', 2, 'current'],
    ])
    e.update('west', { locked: true })
    expect(cases()[1]).toMatchObject({ status: 'cannotReview', affectedRows: 0, issues: [] })
    expect(
      scanTableOfContents(e.getTree(), { richText: { supports: (n) => n.id === first.id } })
        .menus[0]?.status,
    ).toBe('cannotReview')
    e.update(first.id, { hidden: true })
    expect(cases()).toHaveLength(1)
    const site = make(
      section('primary', [text('out', '首頁', 'a', { attributes: { href: '/' } })], {
        tagName: 'nav',
        attributes: { 'aria-label': '主導覽' },
      }),
    )
    expect(scanTableOfContents(site.getTree()).menus).toEqual([])
  })
  it('多份目錄共用一個標題索引，掃描不動文件或歷程', () => {
    const e = make(text('source', '編輯器與出版'))
    for (let i = 0; i < 16; i++) add(e, ['source'], '目錄 ' + i)
    const before = e.getTree(),
      json = JSON.stringify(before),
      entries = e.getHistory().entries.length
    const supports = vi.fn(() => false)
    expect(scanTableOfContents(before, { richText: { supports } }).menus).toHaveLength(16)
    expect(
      supports.mock.calls.filter((args) => (args as ComponentNode[])[0]?.id === 'source').length,
    ).toBeLessThanOrEqual(4)
    expect(e.getTree()).toBe(before)
    expect(JSON.stringify(before)).toBe(json)
    expect(e.getHistory().entries).toHaveLength(entries)
  })
})
