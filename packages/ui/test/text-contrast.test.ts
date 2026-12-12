import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createTextContrastReader,
  measureSolidTextContrast,
  suggestBackgroundContrastColor,
  suggestCanvasBackgroundContrastColors,
  suggestTextContrastColors,
  type TextContrastPaint,
} from '../src/text-contrast.js'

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

describe('色票配色對比', () => {
  it('使用實際比值，並保留白底下剛好未達標的色值', () => {
    expect(measureSolidTextContrast('#000', '#fff', 'white')?.ratio).toBe(21)
    const below = measureSolidTextContrast('#777', 'white', 'black')!
    expect(below.ratio).toBeCloseTo(4.47808945)
    expect(below.usesBackdrop).toBe(false)
    expect(suggestTextContrastColors([{ ...below, threshold: 4.5 }])).toEqual(['#767676'])
  })

  it('依指定襯底合成半透明底色，再合成文字色', () => {
    const white = measureSolidTextContrast('black', 'rgba(255,255,255,0.5)', 'white')
    expect(white).toMatchObject({ ratio: 21, usesBackdrop: true })
    const black = measureSolidTextContrast('rgb(0 0 0 / 50%)', 'rgba(255,255,255,0.5)', 'black')
    expect(black?.background).toEqual([0.5, 0.5, 0.5, 1])
    expect(black?.ink).toEqual([0.25, 0.25, 0.25, 1])
    expect(black?.ratio).toBeGreaterThan(1)
    expect(black?.ratio).toBeLessThan(3)
  })

  it('無法量測時不回傳可能誤判的對比值', () => {
    expect(
      measureSolidTextContrast('color(display-p3 0.9 0.4 0.3)', '#fff', 'white'),
    ).toBeUndefined()
    expect(measureSolidTextContrast('var(--brand)', '#fff', 'white')).toBeUndefined()
  })

  it('保留原字色的透明度，重新量測建議底色與文字的合成對比', () => {
    const ink = 'rgba(255, 255, 255, 0.7)'
    const suggestion = suggestBackgroundContrastColor(ink, '#666666', 'white', 4.5)!
    expect(suggestion).toEqual({ value: '#575757', replacesTransparency: false })
    expect(measureSolidTextContrast(ink, suggestion.value, 'white')!.ratio).toBeGreaterThanOrEqual(
      4.5,
    )
    expect(measureSolidTextContrast(ink, '#585858', 'white')!.ratio).toBeLessThan(4.5)
  })

  it('優先保留底色的透明度，無法達標時才提出不透明底色', () => {
    const translucent = suggestBackgroundContrastColor('black', 'rgba(0, 0, 0, 0.6)', 'white', 4.5)!
    expect(translucent).toEqual({ value: 'rgb(24 24 24 / 0.6)', replacesTransparency: false })
    expect(measureSolidTextContrast('black', translucent.value, 'white')).toMatchObject({
      usesBackdrop: true,
    })
    expect(
      measureSolidTextContrast('black', translucent.value, 'white')!.ratio,
    ).toBeGreaterThanOrEqual(4.5)

    const solid = suggestBackgroundContrastColor(
      '#eeeeee',
      'rgba(255, 255, 255, 0.1)',
      'white',
      4.5,
    )!
    expect(solid).toEqual({ value: '#6c6c6c', replacesTransparency: true })
    expect(measureSolidTextContrast('#eeeeee', solid.value, 'white')!.ratio).toBeGreaterThanOrEqual(
      4.5,
    )
  })

  it('已達標或任何底色都無法使半透明文字達標時不提出建議', () => {
    expect(suggestBackgroundContrastColor('black', '#fff', 'white', 4.5)).toBeUndefined()
    expect(
      suggestBackgroundContrastColor('rgba(0, 0, 0, 0.5)', '#888', 'white', 4.5),
    ).toBeUndefined()
    expect(
      suggestBackgroundContrastColor('color(display-p3 1 0 0)', '#888', 'white', 4.5),
    ).toBeUndefined()
  })

  it('畫布用實際底色上的不同字級選出候選色，保留獨立底色讓預覽驗證', () => {
    const fill = [2 / 3, 2 / 3, 2 / 3, 1] as const
    const body = [1 / 3, 1 / 3, 1 / 3, 1] as const
    const title = [1 / 15, 1 / 15, 1 / 15, 1] as const
    const note = [14 / 15, 14 / 15, 14 / 15, 1] as const
    const paints: TextContrastPaint[] = [
      { foreground: body, ink: body, background: fill, threshold: 4.5 },
      { foreground: title, ink: title, background: fill, threshold: 3 },
      { foreground: note, ink: note, background: [0.1, 0.1, 0.1, 1], threshold: 4.5 },
    ]
    expect(suggestCanvasBackgroundContrastColors(paints, '#aaa')[0]).toBe('#c9c9c9')
    expect(suggestCanvasBackgroundContrastColors(paints, '#aaa8')).toEqual([])
  })
})

describe('文字對比的唯讀 CSS 量測', () => {
  it('以全精度計算 sRGB 與未達門檻的文字色差', () => {
    const run = text('color:#000')
    expect(measured(run)).toMatchObject({ ratio: 21, threshold: 4.5 })
    run.parentElement!.style.color = '#777'
    expect(measured(run).ratio).toBeCloseTo(4.478089453577214, 10)
    run.parentElement!.style.color = 'rgb(118,118,118)'
    expect(measured(run).ratio).toBeCloseTo(4.542224959605253, 10)
  })

  it('從合成後的字色往深淺兩側找接近原色的達標色', () => {
    const paints: TextContrastPaint[] = []
    const run = text('color:#aaa')
    createTextContrastReader(document).measure(run, (paint) => paints.push(paint))
    expect(suggestTextContrastColors(paints)).toEqual(['#767676'])
    run.parentElement!.style.cssText = 'background-color:#000;color:#555'
    paints.length = 0
    createTextContrastReader(document).measure(run, (paint) => paints.push(paint))
    expect(suggestTextContrastColors(paints)).toEqual(['#757575'])
  })

  it('用同一個候選色比對同時出現的背景及字級，找不到共同色值就保留人工試色', () => {
    const ink = [2 / 3, 2 / 3, 2 / 3, 1] as const
    const light: TextContrastPaint = { ink, background: [1, 1, 1, 1], threshold: 4.5 }
    const dark: TextContrastPaint = { ink, background: [0, 0, 0, 1], threshold: 4.5 }
    expect(suggestTextContrastColors([light, dark])).toEqual(['#767676'])
    expect(
      suggestTextContrastColors([light, dark, { ...dark, background: [0.4, 0.4, 0.4, 1] }]),
    ).toEqual([])
    expect(suggestTextContrastColors([dark])).toEqual([])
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
