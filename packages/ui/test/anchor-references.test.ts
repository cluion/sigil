import {
  createEngine,
  listHtmlAnchorReferences,
  type ComponentNode,
  type I18n,
} from '@cluion/sigil-core'
import { describe, expect, it, vi } from 'vitest'
import { canInspectAnchorReferences, inspectAnchorReferences } from '../src/anchor-references.js'
const text = (
  id: string,
  tagName: string,
  content: string,
  extra: Partial<ComponentNode> = {},
): ComponentNode => ({ id, type: 'text', tagName, content, ...extra })
const group = (
  id: string,
  children: ComponentNode[],
  extra: Partial<ComponentNode> = {},
): ComponentNode => ({ id, type: 'section', tagName: 'section', children, ...extra })
const link = (id: string, extra: Partial<ComponentNode> = {}) =>
  text(id, 'a', '立即報名', { attributes: { href: '#studio' }, ...extra })
const target = text('target', 'h2', '版畫工房', { attributes: { ID: 'studio' } })
describe('頁內錨點的結構化引用', () => {
  it('保留每個屬性的大小寫與原值，分辨同名 CTA、目錄、行內和圖片連結', () => {
    const signup = group('guest', [text('guest-title', 'h2', '訪客場次'), link('guest-cta')], {
      name: '來賓區',
    })
    const nav = group(
      'list',
      [
        group(
          'item',
          [
            link('toc', {
              content: '工房位置',
              contentsSource: {
                headingId: 'target',
                fragment: '#studio',
                labels: { desktop: '工房位置' },
              },
            }),
          ],
          { tagName: 'li' },
        ),
      ],
      { tagName: 'nav', attributes: { 'aria-label': '展館索引' } },
    )
    const root = group('page', [
      target,
      signup,
      group('family', [
        text('family-title', 'h2', '親子場次'),
        link('family-cta'),
        link('family-again'),
      ]),
      nav,
      text('paragraph', 'p', '請至入口，', { children: [link('inline', { content: '先報名' })] }),
      group(
        'gallery',
        [
          link('photo', {
            content: undefined,
            children: [
              group(
                'picture',
                [{ id: 'art', type: 'image', attributes: { alt: '工房入口海報' } }],
                { tagName: 'picture' },
              ),
            ],
          }),
        ],
        { name: '相簿' },
      ),
      text('status', 'p', '報到提示', {
        attributes: { 'ARIA-DESCRIBEDBY': 'extra studio studio', 'aria-controls': 'studio' },
      }),
    ])
    const report = inspectAnchorReferences(root, 'target')!
    expect(report).toMatchObject({
      label: '版畫工房',
      name: 'studio',
      referenceCount: 8,
      duplicate: false,
    })
    expect(report.rows.map((r) => [r.nodeId, r.attribute, r.value])).toEqual(
      listHtmlAnchorReferences(root, 'target')!.references.map((r) => [
        r.nodeId,
        r.attribute,
        r.value,
      ]),
    )
    expect(report.rows.map((r) => r.kind)).toEqual([
      'link',
      'link',
      'link',
      'contents',
      'inline',
      'image',
      'attribute',
      'attribute',
    ])
    expect(report.rows[0]?.context).toContain('來賓區')
    expect(report.rows[1]?.context).toContain('親子場次')
    expect(report.rows[1]?.context).toContain('(1/2)')
    expect(report.rows[2]?.context).toContain('(2/2)')
    expect(report.rows[3]?.context).toContain('展館索引')
    expect(report.rows[4]?.context).toContain('請至入口')
    expect(report.rows[5]?.label).toBe('工房入口海報')
    expect(report.rows[7]?.context).toBe(report.rows[6]?.context)
  })

  it('來源在鎖定、受管、隱藏與各裝置條件下仍可查明，詳情區收合並不抹除原生連結的可定位裝置', () => {
    const root = group('page', [
      target,
      group('lock', [link('restricted', { hiddenOn: ['mobile'] })], { locked: true }),
      group('hidden', [link('invisible')], { style: { display: 'none' } }),
      group('managed', [link('plugin')]),
      group('real-faq', [text('summary', 'summary', '問題'), link('faq')], { tagName: 'details' }),
      group('responsive', [link('phone')], {
        style: { display: 'none' },
        responsiveStyles: { mobile: { display: 'block' } },
      }),
      group('template', [link('template-child')], { tagName: 'template' }),
    ])
    const report = inspectAnchorReferences(root, 'target', {
      richText: { supports: (n) => n.id === 'managed' },
    })!
    expect(report.rows.map((r) => [r.nodeId, r.devices, r.hidden, r.locked, r.managed])).toEqual([
      ['restricted', ['desktop', 'tablet'], false, true, false],
      ['invisible', [], true, false, false],
      ['plugin', ['desktop', 'tablet', 'mobile'], false, false, true],
      ['faq', ['desktop', 'tablet', 'mobile'], false, false, false],
      ['phone', ['mobile'], false, false, false],
      ['template-child', [], true, false, false],
    ])
  })

  it('同名或鎖定目標可檢查，沒有 ID 的目標不可用；同一來源元件的裝置與名稱只計算一次', () => {
    const attrs = {
      'aria-labelledby': 'studio',
      'aria-controls': 'studio',
      'aria-describedby': 'studio',
    }
    const root = group('page', [
      { ...target, locked: true },
      text('other', 'p', '另一處', { attributes: { id: 'studio' } }),
      text('row', 'p', '三個屬性', { attributes: attrs }),
      link('none', { attributes: {} }),
    ])
    expect(canInspectAnchorReferences(root, 'target')).toBe(true)
    expect(canInspectAnchorReferences(root, 'none')).toBe(false)
    expect(inspectAnchorReferences(root, 'none')).toBeUndefined()
    expect(inspectAnchorReferences(root, 'other')).toMatchObject({
      duplicate: true,
      fragment: null,
      referenceCount: 3,
    })
    const supports = vi.fn((node: ComponentNode) => node.type === 'rich-text')
    const report = inspectAnchorReferences(root, 'target', { richText: { supports } })!
    expect(report.rows).toHaveLength(3)
    expect(supports.mock.calls.filter(([n]) => n.id === 'row')).toHaveLength(1)
    expect(report.rows.every((r) => r.context === report.rows[0]?.context)).toBe(true)
    const lone = group('unused', [], { attributes: { id: 'only' } })
    const e = createEngine({ doc: { version: 1, root: lone } })
    expect(inspectAnchorReferences(e.getTree(), 'unused')).toMatchObject({
      referenceCount: 0,
      rows: [],
    })
    expect(e.canUndo()).toBe(false)
  })
  it('通用元件名稱與頁面位置會使用宿主語系，不會把原始 HTML 內容當成結構化引用', () => {
    const i18n: I18n = {
      setLocale: () => {},
      t: (key) => ({ 'path.page': 'Page', 'component.link': 'Link' })[key] ?? key,
    }
    const root = group('page', [
      target,
      text('go', 'a', '', { attributes: { href: '#studio' } }),
      { id: 'rich', type: 'rich-text', content: '<a href="#studio">private content</a>' },
    ])
    expect(inspectAnchorReferences(root, 'target', { i18n })?.rows).toMatchObject([
      { label: 'Link', context: expect.stringContaining('Page') },
    ])
  })
})
