import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTextContrastReader } from '../src/text-contrast.js'

const box = new DOMRect(20, 30, 72, 16)
let root: HTMLElement
const placed = new WeakMap<Node, DOMRect[]>()
const asList = (rects: DOMRect[]) =>
  Object.assign(rects, { item: (i: number) => rects[i] ?? null }) as DOMRectList

beforeEach(() => {
  root = document.createElement('main')
  document.body.append(root)
  root.style.cssText = 'background-color:white;color:black;font:16px Arial'
  vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function (this: Element) {
    return asList(placed.get(this) ?? [new DOMRect(0, 0, 200, 100)])
  })
  vi.spyOn(Range.prototype, 'getClientRects').mockImplementation(function (this: Range) {
    return asList(placed.get(this.startContainer) ?? [box])
  })
})
afterEach(() => {
  root.remove()
  vi.restoreAllMocks()
})

function element(css: string, parent = root) {
  const el = document.createElement('span')
  el.style.cssText = css
  parent.append(el)
  return el
}
function text(css: string, parent = root) {
  const run = document.createTextNode('活動時間')
  element(css, parent).append(run)
  return run
}
const read = (node: Text) => createTextContrastReader(document).measure(node)
function measured(node: Text) {
  const result = read(node)
  expect(result.kind).toBe('measured')
  if (result.kind !== 'measured') throw Error(result.kind)
  return result
}

describe('文字對比的唯讀 CSS 量測', () => {
  it('以全精度計算 sRGB 與未達門檻的文字色差', () => {
    const run = text('color:#000')
    expect(measured(run)).toMatchObject({ ratio: 21, threshold: 4.5 })
    run.parentElement!.style.color = '#777'
    expect(measured(run).ratio).toBeCloseTo(4.478089453577214, 10)
    run.parentElement!.style.color = 'rgb(118,118,118)'
    expect(measured(run).ratio).toBeCloseTo(4.542224959605253, 10)
  })

  it('從內到外疊合半透明文字和兩層半透明背景，再計算亮度', () => {
    const panel = element('background-color:rgba(0,0,0,.5)')
    const run = text('background-color:rgba(255,255,255,.5);color:rgba(0,0,0,.5)', panel)
    const l = (v: number) => ((v + 0.055) / 1.055) ** 2.4
    expect(measured(run).ratio).toBeCloseTo((l(0.75) + 0.05) / (l(0.375) + 0.05), 10)
  })

  it('使用每段實際字級和字重，區分大小文字及巢狀字級差異', () => {
    const run = text('font-size:18.66px;font-weight:700')
    expect(measured(run).threshold).toBe(4.5)
    run.parentElement!.style.fontSize = '18.67px'
    expect(measured(run).threshold).toBe(3)
    run.parentElement!.style.fontWeight = '600'
    expect(measured(run).threshold).toBe(4.5)
    run.parentElement!.style.fontSize = '24px'
    expect(measured(run).threshold).toBe(3)
  })

  it('同樣比值的深淺反轉可區分，完全遮蔽的背景圖不影響內層實色', () => {
    root.style.backgroundImage = 'linear-gradient(red, blue)'
    const run = text('color:#000;background-color:#fff')
    const first = measured(run)
    run.parentElement!.style.cssText = 'color:#fff;background-color:#000'
    const second = measured(run)
    expect(first.ratio).toBe(second.ratio)
    expect(first.paintKey).not.toBe(second.paintKey)
    run.parentElement!.style.backgroundColor = 'transparent'
    expect(read(run)).toEqual({ kind: 'manual', reason: 'background' })
  })

  it('排除完全隱形文字，保留需要人工檢查的字型效果、父層濾鏡與群組透明度', () => {
    const panel = element('opacity:0')
    const run = text('color:white;background-color:black', panel)
    expect(read(run)).toEqual({ kind: 'hidden' })
    panel.style.opacity = '.7'
    expect(read(run)).toEqual({ kind: 'manual', reason: 'effects' })
    panel.style.cssText = 'filter:brightness(.6)'
    expect(read(run)).toEqual({ kind: 'manual', reason: 'effects' })
    panel.style.cssText = 'animation-name:pulse'
    expect(read(run)).toEqual({ kind: 'manual', reason: 'effects' })
    panel.style.cssText = ''
    run.parentElement!.style.textShadow = '1px 2px 4px #fff'
    expect(read(run)).toEqual({ kind: 'manual', reason: 'effects' })
    run.parentElement!.style.display = 'none'
    expect(read(run)).toEqual({ kind: 'hidden' })
  })

  it('逐批建立幾何索引，確認滑鼠穿透、畫面外且只有半行重疊的實色圖層', () => {
    const run = text('color:black')
    placed.set(run, [new DOMRect(100, 5000, 120, 16)])
    const overlay = element('position:absolute;pointer-events:none;background-color:#555')
    placed.set(overlay, [new DOMRect(209, 4999, 11, 20)])
    const reader = createTextContrastReader(document)
    expect(reader.prepare(1)).toBe(false)
    expect(reader.prepare(1)).toBe(false)
    while (!reader.prepare(1)) {
      /* Finish one node per turn. */
    }
    expect(reader.measure(run)).toEqual({ kind: 'manual', reason: 'overlap' })
    placed.set(overlay, [new DOMRect(230, 4999, 11, 20)])
    expect(measured(run).ratio).toBe(21)
  })

  it('依文字實際位置判斷祖先背景、跨色底及可捲動範圍', () => {
    const panel = element('display:block;background-color:black;position:relative')
    placed.set(panel, [new DOMRect(0, 0, 50, 60)])
    const run = text('position:absolute;color:black', panel)
    placed.set(run, [new DOMRect(130, 20, 30, 10)])
    expect(measured(run).ratio).toBe(21)
    placed.set(run, [new DOMRect(45, 20, 30, 10)])
    expect(read(run)).toEqual({ kind: 'manual', reason: 'coverage' })
    panel.style.overflow = 'hidden'
    expect(measured(run).ratio).toBe(1)
    placed.set(run, [new DOMRect(130, 20, 30, 10)])
    expect(read(run)).toEqual({ kind: 'hidden' })
    panel.style.overflow = 'auto'
    Object.defineProperties(panel, { clientWidth: { value: 50 }, scrollWidth: { value: 200 } })
    expect(measured(run).ratio).toBe(1)
    run.parentElement!.style.position = 'fixed'
    expect(measured(run).ratio).toBe(21)
    panel.style.overflow = 'hidden'
    expect(measured(run).ratio).toBe(21)
    run.parentElement!.style.position = 'absolute'
    panel.style.position = 'static'
    expect(measured(run).ratio).toBe(21)
  })

  it('WebKit 中文字型的上下行框小數誤差仍可讀到段落自身的實色底', () => {
    const run = text('display:block;color:white;background-color:black')
    placed.set(run.parentElement!, [new DOMRect(94, 169, 640, 22)])
    placed.set(run, [new DOMRect(94, 168.8, 144, 22.4)])
    expect(measured(run).ratio).toBe(21)
    const next = text('display:block')
    placed.set(next, [new DOMRect(94, 190.8, 144, 22.4)])
    expect(measured(run).ratio).toBe(21)
    next.parentElement!.style.position = 'absolute'
    expect(read(run)).toEqual({ kind: 'manual', reason: 'overlap' })
  })

  it('圓角按鈕中央可量測，文字落入透明圓角或 content-box 內距時需要人工確認', () => {
    const button = element(
      'display:block;position:relative;background-color:black;border-radius:9999px',
    )
    const run = text('color:white;position:absolute', button)
    placed.set(button, [new DOMRect(0, 0, 120, 40)])
    placed.set(run, [new DOMRect(12, 10, 96, 20)])
    expect(measured(run).ratio).toBe(21)
    placed.set(run, [new DOMRect(0, 1, 15, 12)])
    expect(read(run)).toEqual({ kind: 'manual', reason: 'coverage' })
    button.style.borderRadius = '0px'
    button.style.backgroundClip = 'content-box'
    button.style.padding = '5px 16px'
    placed.set(run, [new DOMRect(8, 12, 60, 16)])
    expect(read(run)).toEqual({ kind: 'manual', reason: 'coverage' })
    placed.set(run, [new DOMRect(20, 12, 60, 16)])
    expect(measured(run).ratio).toBe(21)
  })

  it('陰影可跨出相鄰圖層邊界，未疊到文字時維持量測', () => {
    const run = text('color:black')
    const overlay = element('display:block;box-shadow:20px 0px 4px black')
    placed.set(overlay, [new DOMRect(-10, 0, 12, 100)])
    expect(read(run)).toEqual({ kind: 'manual', reason: 'overlap' })
    placed.set(overlay, [new DOMRect(-100, 0, 10, 100)])
    expect(measured(run).ratio).toBe(21)
  })
})
