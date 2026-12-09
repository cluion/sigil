import { describe, expect, it } from 'vitest'
import { createTypeRegistry, type ComponentNode } from '@cluion/sigil-core'
import { createTransferDestinationContext } from '../src/transfer-destination-context.js'
import { summaryVisibility } from '../src/template-card-summary.js'
import { createTransferSourceContext } from '../src/transfer-source-context.js'

const section = (id: string, children: ComponentNode[] = []): ComponentNode => ({
  id,
  type: 'section',
  children,
})
const title = (id: string, content: string): ComponentNode => ({
  id,
  type: 'text',
  tagName: 'h2',
  content,
})

describe('destination excerpts', () => {
  it('keeps nested destination headings with the container that owns them', () => {
    const registry = createTypeRegistry({ card: { tagName: 'article' } })
    const child = { ...section('card', [title('name', '陶藝教室')]), type: 'card' }
    const root = section('floor', [child, title('floor-title', '創作樓層')])
    const context = createTransferDestinationContext(undefined, registry)
    expect(context(root, '樓層', new Set())).toEqual(['創作樓層'])
    expect(context(child, '場館', new Set())).toEqual(['陶藝教室'])
  })

  it('skips the source selection, locked or invisible text, and host-owned markup', () => {
    const group = section('group', [
      title('currently-moving', '報名連結'),
      { ...title('locked', '鎖定草稿'), locked: true },
      { ...title('hidden', '未公開文字'), attributes: { 'aria-hidden': 'true' } },
      { id: 'managed', type: 'host', children: [title('inner', '宿主文字')] },
      section('independent', [title('other', '其他場次')]),
      title('remaining', '現場資訊'),
    ])
    const context = createTransferDestinationContext({ supports: (node) => node.type === 'host' })
    const selected = new Set(['currently-moving'])
    expect(context(group, '區段', selected)).toEqual(['現場資訊'])
    selected.add('remaining')
    expect(context(group, '區段', selected)).toEqual([])
    expect(context(group, '區段', new Set(['group']))).toEqual([])
  })

  it('recognizes authored content inside semantic children that cannot themselves be destinations', () => {
    const registry = createTypeRegistry({ roomTitle: { tagName: 'h3' } })
    const figure = {
      ...section('figure', [
        section('layout', [{ id: 'topic', type: 'roomTitle', content: '木作教室' }]),
        { id: 'caption', type: 'text', tagName: 'figcaption', content: '一樓南側' },
      ]),
      tagName: 'figure',
    }
    const context = createTransferDestinationContext(undefined, registry)
    expect(context(section('floor', [figure]), '樓層', new Set())).toEqual(['木作教室', '一樓南側'])
  })

  it('finds an owned heading after a long list of independent cards', () => {
    const cards = Array.from({ length: 300 }, (_, i) =>
      section('card-' + i, [title('heading-' + i, '個別場次 ' + i)]),
    )
    const context = createTransferDestinationContext()
    expect(
      context(section('floor', [...cards, title('floor-title', '二樓空間')]), '樓層', new Set()),
    ).toEqual(['二樓空間'])
  })

  it('does not promote a second summary when the disclosure’s visible one is excluded', () => {
    const group = section('group', [
      {
        ...section('disclosure', [
          { id: 'caption', type: 'text', tagName: 'summary', content: '開啟介紹', locked: true },
          { id: 'extra', type: 'text', tagName: 'summary', content: '展開後的內容' },
        ]),
        tagName: 'details',
      },
    ])
    expect(createTransferDestinationContext()(group, '會場', new Set())).toEqual([])
  })

  it('carries responsive visibility through ancestors and honors a visible text override', () => {
    const card = section('venue', [title('programme', '夜間議程')])
    const source = createTransferSourceContext()
    const destination = createTransferDestinationContext()
    const hidden = summaryVisibility({ ...section('outer'), style: { display: 'none' } })
    expect(source(card, '會場')).toEqual(['夜間議程'])
    expect(source(card, '會場', hidden)).toEqual([])
    expect(destination(card, '會場', new Set(), hidden)).toEqual([])
    const mobileOnly = summaryVisibility({ ...section('outer'), hiddenOn: ['desktop', 'tablet'] })
    expect(source({ ...card, hiddenOn: ['mobile'] }, '會場', mobileOnly)).toEqual([])
    const invisibleText = summaryVisibility({
      ...section('outer'),
      style: { visibility: 'hidden' },
    })
    expect(destination(card, '會場', new Set(), invisibleText)).toEqual([])
    expect(
      destination({ ...card, style: { visibility: 'visible' } }, '會場', new Set(), invisibleText),
    ).toEqual(['夜間議程'])
  })
})
