import {
  createEngine,
  findNode,
  type ComponentNode,
  type Engine,
  type SigilDoc,
} from '@cluion/sigil-core'
import { describe, expect, it } from 'vitest'
import { applyTableOfContents, prepareTableOfContents } from '../src/table-of-contents.js'
import {
  applyTableOfContentsUpdate,
  findTableOfContentsForSelection,
  inspectTableOfContentsUpdate,
  prepareTableOfContentsUpdate,
  type ContentsUpdateOptions,
} from '../src/table-of-contents-update.js'

const heading = (
  id: string,
  content: string,
  props: Partial<ComponentNode> = {},
): ComponentNode => ({ id, type: 'text', tagName: 'h2', content, ...props })
const make = (...children: ComponentNode[]) =>
  createEngine({ doc: { version: 1, root: { id: 'page', type: 'section', children } } })
const idSet = (...ids: string[]) => new Set(ids)
function insert(e: Engine, ids: string[], opts: ContentsUpdateOptions = {}) {
  const p = prepareTableOfContents(e, new Set(ids), 'start', 'Sections', opts)
  if (!p.ok) throw Error(p.reason)
  expect(applyTableOfContents(e, p, opts)).toBe('applied')
  return p.nav
}
function plan(e: Engine, navId: string, ids: string[], opts: ContentsUpdateOptions = {}) {
  const p = prepareTableOfContentsUpdate(e, navId, new Set(ids), opts)
  if (!p.ok) throw Error(p.reason)
  return p
}
const rows = (nav: ComponentNode) => nav.children![1]!.children!
const link = (row: ComponentNode) => row.children![0]!
describe('更新原生章節目錄', () => {
  it('辨認選取的目錄與子項，保留原生行內標記，避開普通導覽、外掛與受鎖內容', () => {
    const e = make(heading('one', 'Travel'), heading('two', 'Supplies'))
    const nav = insert(e, ['one', 'two']),
      item = link(rows(nav)[1]!)
    expect(findTableOfContentsForSelection(e.getTree(), item.id)).toBe(nav)
    expect(findTableOfContentsForSelection(e.getTree(), 'two')).toBeUndefined()
    expect(
      findTableOfContentsForSelection(e.getTree(), nav.id, {
        richText: { supports: (n) => n.id === item.id },
      }),
    ).toBeUndefined()
    const hand = structuredClone(nav)
    for (const row of rows(hand)) delete link(row).contentsSource
    delete hand.style
    expect(findTableOfContentsForSelection(make(hand).getTree(), hand.id)).toBeUndefined()
    e.update(item.id, {
      children: [{ id: 'inline', type: 'text', tagName: 'em', content: 'Hand annotated' }],
    })
    expect(inspectTableOfContentsUpdate(e.getTree(), nav.id)?.rows[1]).toMatchObject({
      formatted: true,
      label: 'SuppliesHand annotated',
    })
    e.update(item.id, { children: [{ id: 'widget', type: 'section', tagName: 'figure' }] })
    expect(inspectTableOfContentsUpdate(e.getTree(), nav.id)).toBeUndefined()
    e.undo()
    e.update('page', { locked: true })
    expect(findTableOfContentsForSelection(e.getTree(), nav.id)).toBeUndefined()
  })
  it('已加行內強調的目錄可繼續更新目的地與其他章節，預覽沿用各裝置實際看見的文字', () => {
    const e = make(heading('h', 'Tickets'), heading('times', 'Hours'))
    const nav = insert(e, ['h', 'times']),
      a = link(rows(nav)[0]!)
    e.update(a.id, {
      content: '',
      children: [
        { id: 'marked', type: 'text', tagName: 'strong', content: 'Collect' },
        { id: 'extra', type: 'text', tagName: 'em', content: ' at the desk', hiddenOn: ['mobile'] },
      ],
    })
    e.update('h', { attributes: { id: 'new-tickets' } })
    e.update('times', { content: 'Studio hours' })
    const before = findNode(e.getTree(), a.id)!
    const p = plan(e, nav.id, ['h', 'times'])
    expect(p.entries[0]?.linkVariants).toEqual([
      { linkText: 'Collect at the desk', devices: ['desktop', 'tablet'] },
      { linkText: 'Collect', devices: ['mobile'] },
    ])
    expect(applyTableOfContentsUpdate(e, p)).toBe('applied')
    const after = findNode(e.getTree(), a.id)!
    expect(after.attributes?.href).toBe('#new-tickets')
    expect(after.children).toBe(before.children)
    expect(link(rows(findNode(e.getTree(), nav.id)!)[1]!).content).toBe('Studio hours')
    e.undo()
    expect(findNode(e.getTree(), a.id)).toBe(before)
    e.redo()
    expect(findNode(e.getTree(), a.id)).toBe(after)
  })
  it('預覽順序、連結目的地、制式與自訂文字及增刪，一次套用並保留原生元件、註記、樣式與作者 ID', () => {
    const e = make(
      heading('one', 'Opening', { attributes: { id: 'previous' } }),
      heading('two', 'Outdoors'),
      heading('gone', 'Closing'),
      heading('extra', 'Parking'),
    )
    const nav = insert(e, ['one', 'two', 'gone'], {
      linkLabels: new Map([['two', 'Meet outside']]),
    })
    const [one, two, gone] = rows(nav)
    e.update(nav.id, { name: 'Staff map', className: 'paper' })
    e.update(link(one!).id, {
      name: 'Internal note',
      className: 'important',
      attributes: { title: 'Details' },
    })
    e.update('one', { content: 'Welcome', attributes: { id: 'new' } })
    e.update('two', { content: 'Exit to the garden' })
    e.move('two', 'page', 1)
    e.remove('gone')
    const inspect = inspectTableOfContentsUpdate(e.getTree(), two!.id)!
    expect(inspect.selectedIds).toEqual(idSet('one', 'two'))
    expect(inspect.rows.map((row) => [row.headingId, row.custom])).toEqual([
      ['one', false],
      ['two', true],
      [undefined, false],
    ])
    const kept = plan(e, nav.id, ['one', 'two'])
    expect(rows(kept.nav)).toContain(gone)
    const p = plan(e, nav.id, ['one', 'two', 'extra'], { keepOrphans: new Set() })
    expect(p.changes.map((c) => c.kind)).toEqual(
      expect.arrayContaining(['moved', 'custom', 'renamed', 'destination', 'removed', 'added']),
    )
    expect(p.entries.map((x) => x.linkText)).toEqual(['Meet outside', 'Welcome', 'Parking'])
    expect(
      rows(p.nav)
        .map((x) => x.id)
        .slice(0, 2),
    ).toEqual([two!.id, one!.id])
    expect(link(rows(p.nav)[1]!)).toMatchObject({
      id: link(one!).id,
      name: 'Internal note',
      className: 'important',
      attributes: { href: '#new', title: 'Details' },
    })
    expect(p.nav).toMatchObject({ id: nav.id, name: 'Staff map', className: 'paper' })
    expect(p.nav.children![0]).toBe(nav.children![0])
    expect(p.nav.children![1]!.id).toBe(nav.children![1]!.id)
    const before = e.getTree()
    let reviewed: SigilDoc | undefined
    expect(
      applyTableOfContentsUpdate(e, p, {
        validateDocument(doc) {
          reviewed = doc
          return undefined
        },
      }),
    ).toBe('applied')
    const updated = e.getTree()
    expect(reviewed?.root).toEqual(updated)
    expect(findNode(updated, 'extra')?.attributes?.id).toBe('parking')
    e.undo()
    expect(e.getTree()).toBe(before)
    e.redo()
    expect(e.getTree()).toBe(updated)
    const clean = plan(e, nav.id, ['one', 'two', 'extra'])
    expect(clean.changed).toBe(false)
    expect(applyTableOfContentsUpdate(e, clean)).toBe('unchanged')
  })
  it('按裝置更新自動標籤並持續保護個別裝置的手動文字，允許改跟來源', () => {
    const e = make(
      heading('one', '', {
        children: [
          heading('desk', 'Plan', { tagName: 'span', hiddenOn: ['mobile'] }),
          heading('phone', 'Map', { tagName: 'span', hiddenOn: ['desktop', 'tablet'] }),
        ],
      }),
    )
    const nav = insert(e, ['one']),
      original = link(rows(nav)[0]!)
    expect(original.contentsSource).toEqual({
      indent: 0,
      headingId: 'one',
      labels: { desktop: 'Plan', tablet: 'Plan', mobile: 'Map' },
      fragment: '#plan',
    })
    const [wide, narrow] = original.children!
    e.update(narrow!.id, { content: 'In my pocket' })
    e.update('desk', { content: 'Full programme' })
    e.update('phone', { content: 'Pocket guide' })
    const first = plan(e, nav.id, ['one'])
    expect(first.changes.filter((c) => c.kind === 'renamed').map((c) => c.device)).toEqual([
      'desktop',
      'tablet',
    ])
    const next = link(rows(first.nav)[0]!)
    expect(next.children?.map((x) => [x.id, x.content])).toEqual([
      [wide!.id, 'Full programme'],
      [narrow!.id, 'In my pocket'],
    ])
    expect(applyTableOfContentsUpdate(e, first)).toBe('applied')
    e.update('phone', { content: 'Quick route' })
    const keep = plan(e, nav.id, ['one'])
    expect(keep.changed).toBe(false)
    const follow = plan(e, nav.id, ['one'], { useHeadingLabels: idSet('one') })
    expect(follow.changes).toContainEqual(
      expect.objectContaining({
        kind: 'renamed',
        device: 'mobile',
        before: 'In my pocket',
        after: 'Quick route',
      }),
    )
    expect(applyTableOfContentsUpdate(e, follow)).toBe('applied')
    e.update('one', { hiddenOn: ['tablet'] })
    const fewer = plan(e, nav.id, ['one'])
    expect(fewer.changes).toContainEqual(
      expect.objectContaining({
        kind: 'devices',
        before: 'desktop,tablet,mobile',
        after: 'desktop,mobile',
      }),
    )
    expect(rows(fewer.nav)[0]?.hiddenOn).toEqual(['tablet'])
    expect(fewer.nav.hiddenOn).toEqual(['tablet'])
  })
  it('保留作者另行隱藏的手機項目，同時還原重新可見的標題裝置', () => {
    const e = make(
      heading('one', 'Class size'),
      heading('two', 'Station', { hiddenOn: ['tablet'] }),
    )
    const nav = insert(e, ['one', 'two'])
    const first = rows(nav)[0]!
    e.update(first.id, { hiddenOn: ['mobile'] })
    e.update('one', { content: 'Capacity', hiddenOn: ['mobile'] })
    e.update('two', { content: 'Workstation', hiddenOn: [] })
    const turned = plan(e, nav.id, ['one', 'two'])
    expect(turned.entries.map((x) => x.devices)).toEqual([
      ['desktop', 'tablet'],
      ['desktop', 'tablet', 'mobile'],
    ])
    expect(rows(turned.nav).map((x) => x.hiddenOn)).toEqual([['mobile'], undefined])
    expect(applyTableOfContentsUpdate(e, turned)).toBe('applied')
    e.update('one', { hiddenOn: [], content: 'Seats' })
    const again = plan(e, nav.id, ['one', 'two'])
    expect(again.entries[0]?.devices).toEqual(['desktop', 'tablet'])
    expect(rows(again.nav)[0]?.hiddenOn).toEqual(['mobile'])
    expect(again.changes.filter((x) => x.kind === 'devices')).toEqual([])
  })
  it('收起某個裝置或整列時仍保留個別裝置手寫的目錄文字', () => {
    const e = make(
      heading('one', '', {
        children: [
          heading('desktop', 'Desk', { tagName: 'span', hiddenOn: ['mobile'] }),
          heading('phone', 'Mobile', { tagName: 'span', hiddenOn: ['desktop', 'tablet'] }),
        ],
      }),
      heading('two', 'Second'),
    )
    const nav = insert(e, ['one', 'two'])
    const first = rows(nav)[0]!
    const mobile = link(first).children![1]!
    e.update(first.id, { hidden: true })
    e.update(mobile.id, { content: 'Visitor note' })
    e.update('phone', { content: 'Pocket plan' })
    e.update('two', { content: 'New second title' })
    const p = plan(e, nav.id, ['one', 'two'])
    expect(p.entries[0]?.devices).toEqual([])
    expect(link(rows(p.nav)[0]!).children?.map((n) => n.content)).toEqual(['Desk', 'Visitor note'])
    expect(rows(p.nav)[0]?.hidden).toBe(true)
    expect(applyTableOfContentsUpdate(e, p)).toBe('applied')
    e.update(first.id, { hidden: false })
    const revealed = plan(e, nav.id, ['one', 'two'])
    expect(link(rows(revealed.nav)[0]!).children?.map((n) => n.content)).toEqual([
      'Desk',
      'Visitor note',
    ])
  })
  it('依新選取層級重排產生的縮排，維持作者改過的邊距與其他圖層樣式', () => {
    const e = make(heading('one', 'First'), heading('two', 'Second'), heading('three', 'Notes'))
    const nav = insert(e, ['one', 'two', 'three'])
    const second = rows(nav)[1]!,
      notes = rows(nav)[2]!
    e.update(second.id, { style: { color: 'tomato' } })
    // Exactly one generated level, but the row was originally flush with its siblings.
    e.update(notes.id, { style: { 'margin-left': '0.875rem' } })
    e.update('two', { tagName: 'h3' })
    e.update('three', { tagName: 'h4' })
    const p = plan(e, nav.id, ['one', 'two', 'three'])
    expect(p.changes.filter((c) => c.kind === 'indent')).toEqual([
      {
        kind: 'indent',
        rowId: second.id,
        headingId: 'two',
        before: '1',
        after: '2',
        device: undefined,
      },
    ])
    expect(rows(p.nav)[1]?.style).toEqual({ color: 'tomato', 'margin-left': '0.875rem' })
    expect(rows(p.nav)[2]?.style).toEqual({ 'margin-left': '0.875rem' })
    expect(applyTableOfContentsUpdate(e, p)).toBe('applied')
    e.update('two', { tagName: 'h2' })
    const back = plan(e, nav.id, ['one', 'two', 'three'])
    expect(rows(back.nav)[1]?.style).toEqual({ color: 'tomato' })
    expect(rows(back.nav)[2]?.style).toEqual({ 'margin-left': '0.875rem' })
  })
  it('手動改 href 不復寫，新指向相同標題保留 URL 拼法，外部連結與失效來源可保留或移除', () => {
    const e = make(heading('one', 'First'), heading('two', 'Second', { attributes: { id: '二' } }))
    const nav = insert(e, ['one']),
      row = rows(nav)[0]!,
      first = link(row)
    e.update(first.id, { attributes: { href: '#二' } })
    const state = inspectTableOfContentsUpdate(e.getTree(), nav.id)!
    expect(state.selectedIds).toEqual(idSet('two'))
    const p = plan(e, nav.id, ['two'])
    expect(link(rows(p.nav)[0]!).attributes?.href).toBe('#二')
    expect(link(rows(p.nav)[0]!).contentsSource?.headingId).toBe('two')
    expect(applyTableOfContentsUpdate(e, p)).toBe('applied')
    e.update(first.id, { attributes: { href: 'https://example.com/programme' } })
    const external = plan(e, nav.id, [])
    expect(external.changed).toBe(false)
    expect(external.entries[0]?.fragment).toBe('https://example.com/programme')
    const retained = plan(e, nav.id, ['one'])
    expect(rows(retained.nav)[0]).toBe(findNode(e.getTree(), row.id))
    const removed = plan(e, nav.id, ['one'], { keepOrphans: new Set() })
    expect(removed.changes.some((c) => c.rowId === row.id && c.kind === 'removed')).toBe(true)
    expect(prepareTableOfContentsUpdate(e, nav.id, new Set(), { keepOrphans: new Set() })).toEqual({
      ok: false,
      reason: 'empty',
    })
  })
  it('舊目錄依唯一實際片段配對，保留不同的作者文字，重名 ID 不猜測對應', () => {
    const seed = make(
      heading('one', 'A', { attributes: { id: '百分%25' } }),
      heading('two', 'B', { attributes: { id: 'second' } }),
    )
    const nav = insert(seed, ['one', 'two'])
    const root = structuredClone(seed.getTree())
    const native = findNode(root, nav.id)!
    for (const row of rows(native)) delete link(row).contentsSource
    const first = link(rows(native)[0]!)
    first.content = 'Handout'
    root.children!.push(
      heading('duplicate', 'Hidden alternative', { attributes: { id: 'second' } }),
    )
    const e = createEngine({ doc: { version: 1, root } })
    const state = inspectTableOfContentsUpdate(e.getTree(), nav.id)!
    expect(state.rows.map((row) => [row.headingId, row.custom])).toEqual([
      ['one', true],
      [undefined, true],
    ])
    expect(plan(e, nav.id, ['one']).changed).toBe(false)
    const update = plan(e, nav.id, ['one'], { useHeadingLabels: idSet('one') })
    expect(link(rows(update.nav)[0]!)).toMatchObject({
      id: first.id,
      content: 'A',
      contentsSource: { headingId: 'one' },
    })
    expect(applyTableOfContentsUpdate(e, update)).toBe('applied')
  })
  it('重驗宿主容量、過期快照與變動的富文字邊界，拒絕時不會留下錨點或部分更新', () => {
    const e = make(heading('one', 'A'), heading('two', 'B')),
      nav = insert(e, ['one'])
    const root = e.getTree()
    const validateDocument = (doc: SigilDoc) =>
      findNode(doc.root, 'two')?.attributes?.id === 'b' ? 'limit' : undefined
    expect(
      prepareTableOfContentsUpdate(e, nav.id, idSet('one', 'two'), { validateDocument }),
    ).toEqual({ ok: false, reason: 'capacity', message: 'limit' })
    const p = plan(e, nav.id, ['one', 'two'])
    expect(applyTableOfContentsUpdate(e, p, { validateDocument })).toBe('unavailable')
    expect(
      applyTableOfContentsUpdate(e, p, { richText: { supports: (n) => n.id === 'two' } }),
    ).toBe('stale')
    expect(e.getTree()).toBe(root)
    e.update('one', { content: 'Change during review' })
    expect(applyTableOfContentsUpdate(e, p)).toBe('stale')
    expect(findNode(e.getTree(), 'two')?.attributes).toBeUndefined()
  })
})
