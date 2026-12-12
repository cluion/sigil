import { describe, expect, it } from 'vitest'
import type { ComponentNode } from '@cluion/sigil-core'
import { createRecentSelectionSection } from '../src/recent-selection-section.js'
import { describeSelectionDestination } from '../src/selection-navigation-label.js'

describe('章節標題與最近選取', () => {
  const morning: ComponentNode = {
    id: 'morning',
    type: 'text',
    tagName: 'h2',
    content: '上午場',
  }
  const reserve: ComponentNode = { id: 'reserve', type: 'button', content: '報名' }
  const path = (root: ComponentNode, id: string) =>
    describeSelectionDestination(root, id, (node) => node.name ?? node.content ?? '頁面')

  it('以實際章節辨別同名按鈕，標題改名或隱藏時隨文件更新', () => {
    const evening = { ...morning, id: 'evening', content: '晚場' }
    const later = { ...reserve, id: 'later' }
    const root = { id: 'page', type: 'section', children: [morning, reserve, evening, later] }
    const sectionFor = createRecentSelectionSection()
    expect(sectionFor(path(root, reserve.id))).toBe('上午場')
    expect(sectionFor(path(root, later.id))).toBe('晚場')
    const updated = { ...evening, content: '加開場' }
    expect(
      sectionFor(path({ ...root, children: [morning, reserve, updated, later] }, later.id)),
    ).toBe('加開場')
    const hidden = { ...updated, style: { display: 'none' } }
    expect(
      sectionFor(path({ ...root, children: [morning, reserve, hidden, later] }, later.id)),
    ).toBe('上午場')
  })

  it('略過路徑已顯示的章節名，卡片內的標題只影響其內部', () => {
    const card: ComponentNode = {
      id: 'card',
      type: 'section',
      name: '上午場',
      children: [morning, reserve],
    }
    const footer = { ...reserve, id: 'footer' }
    const root = { id: 'page', type: 'section', children: [card, footer] }
    const sectionFor = createRecentSelectionSection()
    expect(sectionFor(path(root, reserve.id))).toBe('')
    expect(sectionFor(path(root, footer.id))).toBe('')
  })
})
