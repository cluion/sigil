import { createEngine, findNode, type ComponentNode, type SigilDoc } from '@cluion/sigil-core'
import { describe, expect, it, vi } from 'vitest'
import {
  inspectTableOfContents,
  prepareTableOfContents,
  applyTableOfContents,
} from '../src/table-of-contents.js'

const section = (
  id: string,
  children: ComponentNode[],
  props: Partial<ComponentNode> = {},
): ComponentNode => ({ id, type: 'section', tagName: 'section', children, ...props })
const text = (
  id: string,
  tagName: string,
  content: string,
  props: Partial<ComponentNode> = {},
): ComponentNode => ({ id, type: 'text', tagName, content, ...props })
const make = (...children: ComponentNode[]) =>
  createEngine({ doc: { version: 1, root: section('root', children) } })
const ids = (...values: string[]) => new Set(values)

describe('章節目錄', () => {
  it('依原文件次序列出原生標題，合併裝置可見性但略過隱藏、受管與改寫語意內容', () => {
    const root = section('root', [
      section('mobile', [text('a', 'h2', '開場')], { hiddenOn: ['desktop', 'tablet'] }),
      text('b', 'h1', '講義'),
      section('wide', [text('c', 'h2', '桌面')], {
        attributes: { style: 'display:none!important' },
        responsiveStyles: { mobile: { display: 'block' } },
      }),
      text('d', 'h2', '材料', { children: [text('em', 'em', '與工具')] }),
      section('hidden', [text('e', 'h2', '隱藏')], { attributes: { 'aria-hidden': 'true' } }),
      section('custom', [text('f', 'h2', '外掛')], { tagName: 'x-gallery' }),
      text('g', 'h2', '其他', { attributes: { role: 'presentation' } }),
      section('opaque', [text('h', 'h2', '其餘')]),
      section('closed', [text('summary', 'summary', 'FAQ'), text('i', 'h2', '答案')], {
        tagName: 'details',
      }),
    ])
    const result = inspectTableOfContents(root, {
      richText: { supports: (n) => n.id === 'opaque' },
    })
    expect(result.headings.map((r) => [r.id, r.title, r.devices])).toEqual([
      ['a', '開場', ['mobile']],
      ['b', '講義', ['desktop', 'tablet', 'mobile']],
      ['d', '材料與工具', ['desktop', 'tablet', 'mobile']],
    ])
  })

  it('在頁首封面之後插入，對同一普通樣式容器內的主標題提供相鄰位置，避開特殊父層', () => {
    const title = text('title', 'h1', '講義')
    const main = text('main', 'h2', '內文')
    const hero = section('hero', [title], { tagName: 'header' })
    const positions = (root: ComponentNode) =>
      inspectTableOfContents(root).positions.map((p) => [p.id, p.parentId, p.index])
    expect(positions(section('root', [hero, main]))).toEqual([
      ['after-title', 'root', 1],
      ['start', 'root', 0],
    ])
    expect(
      positions(
        section('root', [
          section('cover', [title, text('description', 'p', '開場'), main]),
          text('last', 'h2', '第二章'),
        ]),
      )[0],
    ).toEqual(['after-title', 'cover', 1])
    expect(
      positions(
        section('root', [section('article', [title, main], { style: { padding: '12px' } })]),
      ),
    ).toEqual([
      ['after-title', 'article', 1],
      ['start', 'root', 0],
    ])
    expect(
      positions(
        section('root', [
          section('list', [section('item', [title, main], { tagName: 'li' })], { tagName: 'ol' }),
        ]),
      ),
    ).toEqual([['start', 'root', 0]])
    expect(positions(section('root', [title, main], { tagName: 'ol' }))).toEqual([])
  })

  it('舊連結保持首個同名目的地，後續同名與新標題不得占用現有、保留的或尚未補上的片段', () => {
    const e = make(
      text('old', 'a', '舊頁首', { attributes: { href: '#workshop' } }),
      text('reserved', 'a', '等待補回', { attributes: { href: '#workshop-2' } }),
      text('legacy', 'a', '舊錨點', { attributes: { name: 'workshop-3' } }),
      text('first', 'h2', '甲', { attributes: { id: 'workshop' }, locked: true }),
      text('next', 'h2', '乙', { attributes: { ID: 'workshop' } }),
      text('fresh', 'h3', 'Workshop'),
      text('locked', 'h3', '鎖定', { locked: true }),
    )
    const root = e.getTree()
    expect(inspectTableOfContents(root).headings.find((h) => h.id === 'locked')?.available).toBe(
      false,
    )
    const p = prepareTableOfContents(e, ids('fresh', 'next', 'first'), 'start', '活動章節')
    expect(p.ok).toBe(true)
    if (!p.ok) return
    expect(p.entries.map((x) => [x.id, x.fragment, x.indent, x.newAnchor])).toEqual([
      ['first', '#workshop', 0, false],
      ['next', '#workshop-4', 0, true],
      ['fresh', '#workshop-5', 1, true],
    ])
    expect(e.getTree()).toBe(root)
    expect(applyTableOfContents(e, p)).toBe('applied')
    const result = e.getTree()
    expect(result.children?.[0]).toBe(p.nav)
    expect(findNode(result, 'first')).toBe(findNode(root, 'first'))
    expect(findNode(result, 'next')?.attributes).toEqual({ ID: 'workshop-4' })
    expect(findNode(result, 'fresh')?.attributes).toEqual({ id: 'workshop-5' })
    expect(findNode(result, 'old')?.attributes?.href).toBe('#workshop')
    expect(e.getHistory().entries).toHaveLength(2)
    e.undo()
    expect(e.getTree()).toBe(root)
    e.redo()
    expect(e.getTree()).toBe(result)
  })

  it('預覽的錨點保留原文，明確區分中文字、字面的百分比編碼與新增的 HTML ID', () => {
    const e = make(
      text('characters', 'h2', '展間', { attributes: { ID: '午後' } }),
      text('literal', 'h2', '符號', { attributes: { id: '50%2F' } }),
      text('new', 'h2', '材料'),
    )
    const p = prepareTableOfContents(e, ids('literal', 'characters', 'new'), 'start', '目錄')
    if (!p.ok) throw Error(p.reason)
    expect(p.entries.map((entry) => [entry.anchorName, entry.fragment])).toEqual([
      ['午後', '#' + encodeURIComponent('午後')],
      ['50%2F', '#50%252F'],
      ['材料', '#' + encodeURIComponent('材料')],
    ])
    expect(p.anchors.get('new')?.value).toBe('材料')
  })

  it('同名標題能使用自訂連結文字，保留裝置專用的用字與顯示範圍，作者的圖層名稱只留在編輯器', () => {
    const e = make(
      section(
        'adult',
        [text('one', 'h2', '須知', { hiddenOn: ['mobile'] }), text('sub', 'h3', '準備')],
        { name: '成人' },
      ),
      section('family', [text('two', 'h2', '須知')], { name: '親子' }),
      text('empty', 'h3', '', { name: '工作備註' }),
      text('versions', 'h3', '', {
        children: [
          text('desk', 'em', '票務與入場', { hiddenOn: ['mobile'] }),
          text('mob', 'em', '入場', { hiddenOn: ['desktop', 'tablet'] }),
        ],
      }),
    )
    const p = prepareTableOfContents(e, ids('two', 'one', 'sub', 'versions'), 'start', '行前導覽', {
      linkLabels: new Map([
        ['two', '陪同入場須知'],
        ['one', '  '],
      ]),
    })
    if (!p.ok) throw Error(p.reason)
    expect(p.entries.map((h) => h.linkText)).toEqual(['須知', '準備', '陪同入場須知', '票務與入場'])
    expect(inspectTableOfContents(e.getTree()).headings.map((h) => h.id)).not.toContain('empty')
    expect(JSON.stringify(p.nav)).not.toMatch(/工作備註|成人|親子/)
    const list = p.nav.children?.[1]?.children
    expect(p.entries[3]?.linkVariants).toEqual([
      { linkText: '票務與入場', devices: ['desktop', 'tablet'] },
      { linkText: '入場', devices: ['mobile'] },
    ])
    expect(p.entries[0]?.linkVariants).toBeUndefined()
    expect(list?.map((row) => row.hiddenOn)).toEqual([['mobile'], undefined, undefined, undefined])
    expect(
      list?.[3]?.children?.[0]?.children?.map((span) => [span.content, span.hiddenOn]),
    ).toEqual([
      ['票務與入場', ['mobile']],
      ['入場', ['desktop', 'tablet']],
    ])
    expect(p.nav.hiddenOn).toBeUndefined()
    const wide = prepareTableOfContents(e, ids('one'), 'start', '場次')
    expect(wide.ok && wide.nav.hiddenOn).toEqual(['mobile'])
    const custom = prepareTableOfContents(e, ids('versions'), 'start', '場次', {
      linkLabels: new Map([['versions', '共用文字']]),
    })
    if (!custom.ok) throw Error(custom.reason)
    expect(custom.entries[0]?.linkVariants).toBeUndefined()
    const link = custom.nav.children?.[1]?.children?.[0]?.children?.[0]
    expect(link?.content).toBe('共用文字')
    expect(link?.children).toBeUndefined()
  })

  it('預覽核對宿主收到的精確文件，容量不符或驗收後文件被動過不寫入', () => {
    const e = make(text('a', 'h2', '版畫'))
    const before = e.getTree()
    let checked: SigilDoc | undefined
    const validateDocument = vi.fn((doc: SigilDoc) => {
      checked = structuredClone(doc)
      doc.root.children = []
      return undefined
    })
    const p = prepareTableOfContents(e, ids('a'), 'start', '導覽', { validateDocument })
    if (!p.ok) throw Error(p.reason)
    expect(e.getTree()).toBe(before)
    expect(
      prepareTableOfContents(e, ids('a'), 'start', '導覽', { validateDocument: () => '減少章節' }),
    ).toEqual({ ok: false, reason: 'capacity', message: '減少章節' })
    expect(applyTableOfContents(e, p, { validateDocument })).toBe('applied')
    expect(e.getTree()).toEqual(checked?.root)
    expect(validateDocument).toHaveBeenCalledTimes(2)
    e.undo()
    e.update('a', { content: '另一章' })
    expect(applyTableOfContents(e, p)).toBe('stale')
    expect(e.getTree().children).toHaveLength(1)
  })

  it('新增錨點或加入導覽後若會由 resolver 接管，保護原稿；宿主重入期間不接受過期預覽', () => {
    const e = make(text('a', 'h2', '課表'))
    const before = e.getTree()
    for (const supports of [
      (n: ComponentNode) => n.attributes?.id === '課表',
      (n: ComponentNode) => n.tagName === 'nav',
      (n: ComponentNode) => n.id === 'root' && n.children?.length === 2,
    ]) {
      expect(
        prepareTableOfContents(e, ids('a'), 'start', '目錄', { richText: { supports } }),
      ).toEqual({ ok: false, reason: 'unavailable' })
    }
    expect(e.getTree()).toBe(before)
    const p = prepareTableOfContents(e, ids('a'), 'start', '目錄')
    if (!p.ok) throw Error(p.reason)
    expect(
      applyTableOfContents(e, p, {
        validateDocument() {
          e.update('a', { content: '已更改' })
          return undefined
        },
      }),
    ).not.toBe('applied')
    expect(e.getTree().children).toHaveLength(1)
    expect(e.getTree().children?.[0]?.attributes).toBeUndefined()
  })
})
