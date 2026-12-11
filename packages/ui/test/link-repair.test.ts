import { createEngine, type ComponentNode } from '@cluion/sigil-core'
import { describe, expect, it } from 'vitest'
import { applyLinkRepair, inspectLinkRepairs, previewLinkRepairRoot } from '../src/link-repair.js'

function link(id: string, href: string): ComponentNode {
  return {
    id,
    type: 'text',
    tagName: 'a',
    attributes: { HREF: href, target: '_blank' },
    content: id,
  }
}
function section(id: string, rest: Partial<ComponentNode> = {}): ComponentNode {
  return { id, type: 'section', name: id, ...rest }
}
function engineWith(...children: ComponentNode[]) {
  return createEngine({ doc: { version: 1, root: { id: 'root', type: 'section', children } } })
}
const first = link('first', ' #活動 ')
const second = link('second', '#%E6%B4%BB%E5%8B%95')
const existing = section('destination', { attributes: { ID: '聯絡我們' } })
const heading: ComponentNode = { id: 'heading', type: 'text', tagName: 'h2', content: '活動詳情' }

describe('修復頁內連結', () => {
  it('只顯示原目的地在所需裝置，連結及錨點保留，並可一次復原', () => {
    const engine = engineWith(
      { ...link('wide', '#schedule'), hiddenOn: ['mobile', 'tablet'] },
      { ...link('phone', '#schedule'), hiddenOn: ['desktop', 'tablet'], locked: true },
      section('schedule', { attributes: { ID: 'schedule' }, hiddenOn: ['mobile', 'tablet'] }),
    )
    const before = engine.getTree()
    const index = inspectLinkRepairs(before)
    const group = index.groups[0]!
    const original = index.originalFor(group)!
    expect(original).toMatchObject({
      mode: 'show-original',
      id: 'schedule',
      showOn: ['mobile'],
      hiddenOn: ['tablet'],
      devices: ['desktop', 'mobile'],
    })
    expect(group.sources.map(({ id }) => id)).toEqual(['phone'])
    expect(previewLinkRepairRoot(before, original).children![2]!.hiddenOn).toEqual(['tablet'])
    expect(engine.getTree()).toBe(before)
    expect(applyLinkRepair(engine, group, original)).toBe('applied')
    const after = engine.getTree()
    expect(after.children![0]).toBe(before.children![0])
    expect(after.children![1]).toBe(before.children![1])
    expect(after.children![2]).toMatchObject({
      attributes: { ID: 'schedule' },
      hiddenOn: ['tablet'],
    })
    expect(inspectLinkRepairs(after).groups).toEqual([])
    engine.undo()
    expect(engine.getTree()).toBe(before)
    expect(engine.canUndo()).toBe(false)
    engine.redo()
    expect(engine.getTree()).toBe(after)
  })

  it('保留舊式 name 錨點，從全域隱藏改為只在來源使用的裝置顯示', () => {
    const engine = engineWith(
      { ...link('phone', '#legacy'), hiddenOn: ['desktop', 'tablet'] },
      {
        id: 'named',
        type: 'text',
        tagName: 'a',
        content: '到場須知',
        attributes: { NAME: 'legacy' },
        hidden: true,
      },
    )
    const index = inspectLinkRepairs(engine.getTree())
    const group = index.groups[0]!
    const original = index.originalFor(group)!
    expect(original).toMatchObject({
      mode: 'show-original',
      showOn: ['mobile'],
      hiddenOn: ['desktop', 'tablet'],
    })
    expect(applyLinkRepair(engine, group, original)).toBe('applied')
    expect(engine.getTree().children![1]).toMatchObject({
      attributes: { NAME: 'legacy' },
      hiddenOn: ['desktop', 'tablet'],
    })
    expect(engine.getTree().children![1]!.hidden).toBeUndefined()
  })

  it.each(['parent', 'locked', 'style', 'managed'] as const)(
    '拒絕用裝置顯示覆蓋 %s 的原因或權限',
    (reason) => {
      const target = section('place', { attributes: { id: 'place' }, hiddenOn: ['mobile'] })
      const source = link('source', '#place')
      const engine = engineWith(source, section('wrapper', { children: [target] }))
      const index = inspectLinkRepairs(engine.getTree())
      const group = index.groups[0]!
      const expected = index.originalFor(group)!
      if (reason === 'parent') engine.update('wrapper', { hiddenOn: ['mobile'] })
      if (reason === 'locked') engine.update('wrapper', { locked: true })
      if (reason === 'style')
        engine.update('place', { responsiveStyles: { mobile: { display: 'none' } } })
      const richText =
        reason === 'managed'
          ? { supports: (node: ComponentNode) => node.id === 'wrapper' }
          : undefined
      const current = engine.getTree()
      const next = inspectLinkRepairs(current, richText)
      expect(next.originalFor(next.groups[0]!)).toBeUndefined()
      expect(applyLinkRepair(engine, group, expected, { richText })).toBe('stale')
      expect(engine.getTree()).toBe(current)
    },
  )
  it('將相同 fragment 的可見來源一起重指，保留選取、屬性大小寫與外部連結，一次復原', () => {
    const outside = link('outside', '/else#活動')
    const engine = engineWith(first, second, existing, outside)
    engine.select('second')
    const before = engine.getTree()
    const index = inspectLinkRepairs(before)
    expect(index.groups.map((g) => g.fragment)).toEqual(['活動'])
    const group = index.groups[0]!
    expect(group.sources.map((s) => s.id)).toEqual(['first', 'second'])
    const choice = index.targetsFor(group).find((t) => t.id === 'destination')!
    expect(choice.mode).toBe('retarget')
    expect(applyLinkRepair(engine, group, choice)).toBe('applied')
    const after = engine.getTree()
    for (const source of after.children!.slice(0, 2))
      expect(source.attributes).toEqual({
        HREF: '#' + encodeURIComponent('聯絡我們'),
        target: '_blank',
      })
    expect(after.children![3]).toBe(before.children![3])
    expect(engine.getSelection()).toBe('second')
    expect(inspectLinkRepairs(after).groups).toEqual([])
    engine.undo()
    expect(engine.getTree()).toBe(before)
    expect(engine.canUndo()).toBe(false)
    engine.redo()
    expect(engine.getTree()).toBe(after)
    expect(engine.getSelection()).toBe('second')
  })

  it('在未命名錨點的標題上還原原始 id，保留鎖定來源及編碼不同的 href', () => {
    const engine = engineWith(
      section('locked', { locked: true, children: [first] }),
      second,
      existing,
      heading,
    )
    const before = engine.getTree()
    const index = inspectLinkRepairs(before)
    const group = index.groups[0]!
    const choices = index.targetsFor(group)
    expect(choices.map((c) => c.id)).toEqual(['heading'])
    expect(choices[0]).toMatchObject({ mode: 'assign', anchor: '活動', label: '活動詳情' })
    expect(applyLinkRepair(engine, group, choices[0]!)).toBe('applied')
    const children = engine.getTree().children!
    expect(children[0]).toBe(before.children![0])
    expect(children[1]).toBe(before.children![1])
    expect(children[3]!.attributes).toEqual({ id: '活動' })
    engine.undo()
    expect(engine.getTree()).toBe(before)
  })

  it('只改指已選且可編輯的來源至有效的跨頁網址', () => {
    const engine = engineWith(first, { ...second, locked: true }, heading)
    const before = engine.getTree()
    const group = inspectLinkRepairs(before).groups[0]!
    const choice = { mode: 'page', href: '/workshops?day=2#arrival' } as const
    const sourceIds = new Set(['first'])
    expect(applyLinkRepair(engine, group, choice)).toBe('unavailable')
    expect(
      applyLinkRepair(engine, group, { ...choice, href: '//site.example' }, { sourceIds }),
    ).toBe('unavailable')
    expect(engine.getTree()).toBe(before)
    expect(applyLinkRepair(engine, group, choice, { sourceIds })).toBe('applied')
    expect(engine.getTree().children?.[0]?.attributes).toEqual({
      HREF: choice.href,
      target: '_blank',
    })
    expect(engine.getTree().children?.slice(1)).toEqual(before.children?.slice(1))
    engine.undo()
    expect(engine.getTree()).toBe(before)
  })

  it('只改指選取的來源，避開未修復來源的舊錨點並可一次復原', () => {
    const engine = engineWith(
      { ...link('desktop', '#old-schedule'), locked: true, hiddenOn: ['mobile', 'tablet'] },
      { ...link('mobile', '#old-schedule'), hiddenOn: ['desktop', 'tablet'] },
      section('schedule', { name: 'Old Schedule' }),
      section('mobile-target', { attributes: { id: 'mobile-info' }, hiddenOn: ['desktop'] }),
    )
    const before = engine.getTree()
    const index = inspectLinkRepairs(before)
    const group = index.groups[0]!
    const assign = index.targetsFor(group)[0]!
    const sourceIds = new Set(['mobile'])
    const choices = index.targetsFor(group, sourceIds)
    expect(assign).toMatchObject({ id: 'schedule', mode: 'assign', anchor: 'old-schedule' })
    expect(choices).toMatchObject([
      { id: 'schedule', mode: 'create-and-retarget', anchor: 'old-schedule-2' },
      { id: 'mobile-target', mode: 'retarget', anchor: 'mobile-info' },
    ])
    expect(index.targetsFor(group, new Set())).toEqual([])
    expect(index.targetsFor(group, new Set(['desktop']))).toEqual([])
    expect(applyLinkRepair(engine, group, assign, { sourceIds })).toBe('stale')
    expect(applyLinkRepair(engine, group, choices[0]!, { sourceIds: new Set(['unknown']) })).toBe(
      'stale',
    )
    expect(engine.getTree()).toBe(before)
    expect(applyLinkRepair(engine, group, choices[0]!, { sourceIds })).toBe('applied')
    const [desktop, mobile, target] = engine.getTree().children!
    expect(desktop).toBe(before.children![0])
    expect(mobile?.attributes?.HREF).toBe('#old-schedule-2')
    expect(target?.attributes?.id).toBe('old-schedule-2')
    expect(inspectLinkRepairs(engine.getTree()).groups[0]?.sources.map(({ id }) => id)).toEqual([
      'desktop',
    ])
    engine.undo()
    expect(engine.getTree()).toBe(before)
    expect(engine.canUndo()).toBe(false)
  })

  it('只列出可確認缺少的純頁內連結，排除頁首、文字片段、named anchor、重複 id 與不透明內容', () => {
    const native = [
      first,
      link('top', '#Top'),
      link('empty', '#'),
      link('directive', '#missing:~:text=q'),
      link('future-directive', '#else:~:unknown'),
      link('named', '#舊'),
      link('duplicate', '#dup'),
      link('external', 'https://example.org/#gone'),
      link('mail', 'mailto:a@example.org'),
      { id: 'name', type: 'text', tagName: 'a', attributes: { NAME: '舊' } },
      section('dup1', { attributes: { id: 'dup' } }),
      section('dup2', { attributes: { id: 'dup' } }),
    ]
    const index = inspectLinkRepairs(engineWith(...native).getTree())
    expect(index.groups.map((g) => g.fragment)).toEqual(['活動'])
    expect(index.targetsFor(index.groups[0]!)).toEqual([])
    for (const type of ['shortcode', 'rich-text'])
      expect(
        inspectLinkRepairs(engineWith(...native, { id: 'opaque', type }).getTree()).groups,
      ).toEqual([])
    const base = {
      id: 'default-location',
      type: 'text',
      tagName: 'base',
      attributes: { href: '/other-page' },
    }
    expect(inspectLinkRepairs(engineWith(...native, base).getTree()).groups).toEqual([])
  })

  it('讀者可展開 details 內的來源，關閉的 dialog 或行內隱藏的來源則略過', () => {
    const root = engineWith(
      section('dialog', { tagName: 'dialog', children: [link('closed', '#closed')] }),
      section('details', {
        tagName: 'details',
        children: [
          section('summary', { tagName: 'summary', children: [link('summary-link', '#summary')] }),
          link('folded', '#folded'),
          section('folded-target'),
        ],
      }),
      section('raw-style', {
        attributes: { STYLE: 'color: red; display: none !important;' },
        children: [link('hidden', '#raw')],
      }),
    ).getTree()
    const index = inspectLinkRepairs(root)
    expect(index.groups.map((g) => g.fragment)).toEqual(['summary', 'folded'])
    expect(index.targetsFor(index.groups[0]!).map((t) => t.id)).not.toContain('folded-target')
  })

  it('頁首及收合 FAQ 答案內的來源整組重指，無法顯示的內容保持原樣，一次復原', () => {
    const engine = engineWith(
      first,
      section('faq', {
        tagName: 'details',
        hiddenOn: ['desktop'],
        children: [
          section('nested', {
            tagName: 'details',
            children: [second, { ...link('unreachable', '#活動'), hiddenOn: ['tablet', 'mobile'] }],
          }),
        ],
      }),
      existing,
    )
    const before = engine.getTree()
    const index = inspectLinkRepairs(before)
    const group = index.groups[0]!
    expect(group.sources.map((source) => [source.id, source.devices])).toEqual([
      ['first', ['desktop', 'tablet', 'mobile']],
      ['second', ['tablet', 'mobile']],
    ])
    const target = index.targetsFor(group).find((t) => t.id === existing.id)!
    expect(applyLinkRepair(engine, group, target)).toBe('applied')
    const [top, faq] = engine.getTree().children!
    const [answer, unreachable] = faq!.children![0]!.children!
    expect([top, answer, unreachable].map((n) => n!.attributes!.HREF)).toEqual([
      target.href,
      target.href,
      '#活動',
    ])
    engine.undo()
    expect(engine.getTree()).toBe(before)
    expect(engine.canUndo()).toBe(false)
  })

  it('最終授權檢查期間變更文件時，拒絕依過期的樹寫入', () => {
    const engine = engineWith(first, existing)
    const index = inspectLinkRepairs(engine.getTree())
    const group = index.groups[0]!
    let checks = 0
    expect(
      applyLinkRepair(engine, group, index.targetsFor(group)[0]!, {
        canApply() {
          if (++checks === 2) engine.update(existing.id, { attributes: { ID: 'changed' } })
          return true
        },
      }),
    ).toBe('stale')
    expect(engine.getTree().children![0]!.attributes!.HREF).toBe(' #活動 ')
  })

  it('拒絕會重新攔截其他連結的 literal percent id', () => {
    const engine = engineWith(
      link('encoded-again', '#a%252Fb'),
      link('alias', '#a%2Fb'),
      section('working', { attributes: { id: 'a/b' } }),
      heading,
    )
    const index = inspectLinkRepairs(engine.getTree())
    const group = index.groups[0]!
    expect(group.fragment).toBe('a%2Fb')
    expect(index.targetsFor(group).map((t) => t.id)).toEqual(['working'])
  })

  it('來源與目的地使用繼承的可見裝置，涵蓋可見來源所需的全部裝置', () => {
    const engine = engineWith(
      first,
      { ...link('mobile-source', '#only-mobile'), hiddenOn: ['desktop', 'tablet'] },
      section('hidden', { attributes: { inert: '' }, children: [link('invisible', '#inert')] }),
      section('css-hidden', {
        style: { display: 'none' },
        children: [link('invisible-css', '#css')],
      }),
      section('small', { hiddenOn: ['desktop', 'tablet'] }),
      section('all'),
      section('desktop', { responsiveStyles: { mobile: { visibility: 'hidden' } } }),
    )
    const index = inspectLinkRepairs(engine.getTree())
    expect(index.groups.map((g) => g.fragment)).toEqual(['活動', 'only-mobile'])
    expect(index.targetsFor(index.groups[0]!).map((t) => t.id)).toEqual(['all'])
    expect(index.targetsFor(index.groups[1]!).map((t) => t.id)).toEqual(['small', 'all'])
  })

  it('只重指受裝置影響的來源，建立新錨點時避開已有目標及其他連結', () => {
    const engine = engineWith(
      link('everyone', '#old'),
      { ...link('wide', '#old'), hiddenOn: ['mobile'] },
      { ...link('phone', '#old'), hiddenOn: ['desktop', 'tablet'] },
      link('unrelated', '#floor-plan-2'),
      section('old', { attributes: { id: 'old' }, hiddenOn: ['mobile'] }),
      section('floor-plan-existing', { attributes: { id: 'floor-plan' } }),
      section('floor-plan', { name: 'Floor plan' }),
      section('small', { attributes: { id: 'small' }, hiddenOn: ['desktop', 'tablet'] }),
    )
    const before = engine.getTree()
    const index = inspectLinkRepairs(before)
    const group = index.groups.find((item) => item.fragment === 'old')!
    expect(group.reason).toBe('hidden')
    expect(group.sources.map(({ id, unavailableOn }) => [id, unavailableOn])).toEqual([
      ['everyone', ['mobile']],
      ['phone', ['mobile']],
    ])
    const choices = index.targetsFor(group)
    expect(choices.map(({ id }) => id)).toEqual(['floor-plan-existing', 'floor-plan'])
    const choice = choices[1]!
    expect(choice).toMatchObject({ anchor: 'floor-plan-3', mode: 'create-and-retarget' })
    engine.update('old', { hiddenOn: ['desktop'] })
    expect(applyLinkRepair(engine, group, choice)).toBe('stale')
    engine.undo()
    expect(applyLinkRepair(engine, group, choice)).toBe('applied')
    const after = engine.getTree()
    expect(after.children!.slice(0, 4).map((n) => n.attributes!.HREF)).toEqual([
      '#floor-plan-3',
      '#old',
      '#floor-plan-3',
      '#floor-plan-2',
    ])
    expect(after.children![4]).toBe(before.children![4])
    expect(after.children![6]!.attributes!.id).toBe('floor-plan-3')
    expect(inspectLinkRepairs(after).groups.map(({ fragment }) => fragment)).toEqual([
      'floor-plan-2',
    ])
    engine.undo()
    expect(engine.getTree()).toBe(before)
    expect(engine.canUndo()).toBe(false)
    engine.redo()
    expect(engine.getTree()).toBe(after)
  })

  it.each(['add-source', 'change-href', 'move', 'destination-id', 'lock'] as const)(
    '套用時重新核對預覽的來源、目的地與所屬區段 (%s)',
    (change) => {
      const engine = engineWith(
        section('owner', { children: [first] }),
        second,
        existing,
        section('other'),
      )
      const index = inspectLinkRepairs(engine.getTree())
      const group = index.groups[0]!
      const choice = index.targetsFor(group).find((t) => t.id === existing.id)!
      if (change === 'add-source') engine.insert('owner', link('third', '#活動'))
      if (change === 'change-href') engine.update('second', { attributes: { HREF: '#other' } })
      if (change === 'move') engine.move('first', 'other')
      if (change === 'destination-id') engine.update(existing.id, { attributes: { ID: 'changed' } })
      if (change === 'lock') engine.update('owner', { locked: true })
      const current = engine.getTree()
      expect(applyLinkRepair(engine, group, choice)).toBe('stale')
      expect(engine.getTree()).toBe(current)
    },
  )

  it('允許不影響預覽的修改，但宿主搶先接管寫入後的來源、目的地或祖先則全部拒絕', () => {
    const engine = engineWith(first, second, existing, heading, section('other'))
    const root = engine.getTree()
    const index = inspectLinkRepairs(root)
    const group = index.groups[0]!
    const targets = index.targetsFor(group)
    const retarget = targets.find((t) => t.id === existing.id)!
    const assign = targets.find((t) => t.id === heading.id)!
    const supports = (n: ComponentNode) => n.attributes?.HREF === retarget.href
    expect(applyLinkRepair(engine, group, retarget, { richText: { supports } })).toBe('unavailable')
    expect(
      applyLinkRepair(engine, group, assign, {
        richText: {
          supports: (n) => n.children?.some((c) => c.attributes?.id === '活動') === true,
        },
      }),
    ).toBe('unavailable')
    expect(applyLinkRepair({ ...engine, updateLinkAttributes: undefined }, group, assign)).toBe(
      'unavailable',
    )
    expect(engine.getTree()).toBe(root)
    engine.update('other', { name: '無關修改' })
    expect(applyLinkRepair(engine, group, assign)).toBe('applied')
  })
})
