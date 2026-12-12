import { describe, it, expect, onTestFinished } from 'vitest'
import type { ComponentNode } from '@cluion/sigil-core'
import { findInsertionGap } from '../src/canvas-insertion-gap.js'

function layout(style: string, count: number, rect: (i: number) => DOMRect) {
  const container = document.createElement('section')
  container.style.cssText = style
  let reads = 0
  const children: ComponentNode[] = Array.from({ length: count }, (_, index) => {
    const id = 'item-' + index
    const element = document.createElement('p')
    element.dataset.sigilId = id
    element.getBoundingClientRect = () => {
      reads++
      return rect(index)
    }
    container.append(element)
    return { id, type: 'text' }
  })
  const parent: ComponentNode = { id: 'root', type: 'section', children }
  document.body.append(container)
  onTestFinished(() => container.remove())
  return {
    parent,
    container,
    reads: () => reads,
    at: (x: number, y: number) => findInsertionGap(container, parent, { x, y }),
  }
}

describe('畫布插入間隙', () => {
  it('只在相鄰內容重疊的寬度內提供落點，不把左右留白誤作間距', () => {
    const { at } = layout('display:block', 3, (i) => new DOMRect(i * 20, i * 60, 180, 40))
    expect(at(40, 44)).toMatchObject({
      item: { index: 1, anchor: { id: 'item-1' } },
      line: { axis: 'y', start: 20, end: 180, center: 50, size: 20 },
    })
    expect(at(12, 50)).toBeUndefined()
    expect(at(40, 60)).toBeUndefined()
    expect(at(240, 90)).toBeUndefined()
    expect(at(50, 165)).toBeUndefined()
  })
  it('跳過不佔版面的元件，仍使用原文件的索引', () => {
    const { container, at } = layout(
      'display:flex; flex-direction:row-reverse',
      3,
      (i) => new DOMRect(200 - i * 100, 20, 80, 36),
    )
    ;(container.children[1] as HTMLElement).style.display = 'none'
    expect(at(103, 34)?.item.index).toBe(2)
  })
  it('折行後分別辨認列內和跨列空隙，以整列的高度判定起點', () => {
    const { at } = layout(
      'display:flex; flex-wrap:wrap',
      4,
      (i) => new DOMRect((i % 2) * 110, Math.floor(i / 2) * 90, 90, i === 0 ? 70 : 50),
    )
    expect(at(100, 26)?.item.index).toBe(1)
    expect(at(100, 117)?.item.index).toBe(3)
    expect(at(156, 60)).toBeUndefined()
    expect(at(156, 76)).toMatchObject({
      item: { index: 2 },
      line: { axis: 'y', start: 0, end: 200, center: 80, size: 20 },
    })
  })
  it('最後一列未填滿時，上一列下方整段空隙都指向下一列開頭', () => {
    const { at } = layout(
      'display:grid',
      3,
      (i) => new DOMRect((i % 2) * 110, Math.floor(i / 2) * 72, 90, 50),
    )
    expect(at(180, 62)).toMatchObject({
      item: { index: 2 },
      line: { axis: 'y', start: 0, end: 200 },
    })
    expect(at(180, 90)).toBeUndefined()
  })
  it('直排文字和反向換列依照實際軸向計算', () => {
    const vertical = layout(
      'writing-mode:vertical-rl',
      3,
      (i) => new DOMRect(200 - i * 100, 10, 80, 120),
    )
    expect(vertical.at(90, 40)?.item.index).toBe(2)
    const flex = layout(
      'display:flex;flex-wrap:wrap-reverse',
      4,
      (i) => new DOMRect((i % 2) * 110, 100 - Math.floor(i / 2) * 80, 90, 60),
    )
    expect(flex.at(132, 93)?.item.index).toBe(2)
  })
  it.each([
    ['display:grid;grid-auto-flow:row dense', ''],
    ['display:grid', 'grid-row-start:2'],
    ['display:flex', 'order:1'],
    ['display:flex', 'position:absolute'],
    ['display:flex', 'visibility:hidden'],
  ])('不為不可靠的排列推測位置 %s %s', (style, itemStyle) => {
    const { container, at } = layout(style, 2, (i) => new DOMRect(i * 100, 0, 80, 40))
    ;(container.children[1] as HTMLElement).style.cssText = itemStyle
    expect(at(90, 20)).toBeUndefined()
  })
  it('不跨過已鎖定的容器，且文件與畫面不同步時不提供位置', () => {
    const { parent, container, at } = layout(
      'display:flex',
      2,
      (i) => new DOMRect(i * 100, 0, 80, 40),
    )
    parent.locked = true
    expect(at(90, 20)).toBeUndefined()
    parent.locked = false
    container.children[1]!.setAttribute('data-sigil-id', 'other')
    expect(at(90, 20)).toBeUndefined()
  })
  it('長清單改用鄰近項目定位，避免每次移動都量測五千個元件', () => {
    const { at, reads } = layout(
      'display:block',
      5000,
      (i) => new DOMRect(0, (i - 3761) * 54, 240, 40),
    )
    expect(at(32, 49)?.item.index).toBe(3762)
    expect(reads()).toBeLessThan(110)
  })
})
