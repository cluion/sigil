import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createEngine,
  createTypeRegistry,
  findNode,
  getEffectiveStyle,
  type ComponentNode,
} from '@cluion/sigil-core'
import {
  canEditCanvasSpacing,
  createCanvasSpacingDraft,
  hasCanvasSpacingBox,
} from '../src/canvas-padding-draft.js'

function fixture(extra: Partial<ComponentNode> = {}) {
  const card: ComponentNode = { id: 'card', type: 'section', ...extra }
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        id: 'page',
        type: 'section',
        children: [card, { id: 'other', type: 'section' }],
      },
    },
  })
  engine.select(card.id)
  const iframe = document.createElement('iframe')
  document.body.append(iframe)
  const doc = iframe.contentDocument!
  const element = doc.createElement('section')
  element.dataset.sigilId = card.id
  doc.body.append(element)
  return { engine, card, doc, element }
}
afterEach(() => {
  document.body.replaceChildren()
})

describe('canvas padding draft', () => {
  it('整組拖曳可回到先前的個別數值，查看原始間距期間不寫入文件', () => {
    const { engine, element, doc } = fixture({ style: { padding: '4px 8px 12px 16px' } })
    element.style.padding = '4px 8px 12px 16px'
    const original = engine.getTree()
    const draft = createCanvasSpacingDraft(engine, 'card', 'desktop', element)!
    const sheet = doc.querySelector('style')!.sheet!
    const rule = sheet.cssRules[0] as CSSStyleRule
    expect(draft.compare(true)).toBe(false)
    expect(draft.set('right', 9.5)).toBe(true)
    const restore = draft.checkpoint()
    expect(draft.set('all', 32)).toBe(true)
    expect(draft.compare(true)).toBe(true)
    expect(sheet.disabled).toBe(true)
    expect(draft.values()).toEqual({ top: 4, right: 8, bottom: 12, left: 16 })
    expect(restore()).toBe(false)
    expect(draft.set('top', 87)).toBe(false)
    expect(draft.apply()).toBe(false)
    expect(draft.compare(false)).toBe(true)
    expect(sheet.disabled).toBe(false)
    expect(draft.values().top).toBe(32)
    expect(restore()).toBe(true)
    expect(draft.values()).toEqual({ top: 4, right: 9.5, bottom: 12, left: 16 })
    expect(rule.style.getPropertyValue('padding-top')).toBe('')
    expect(rule.style.getPropertyValue('padding-right')).toBe('9.5px')
    expect(engine.getTree()).toBe(original)
    expect(draft.apply()).toBe(true)
    expect(restore()).toBe(false)
    engine.undo()
    expect(engine.getTree()).toBe(original)
    expect(engine.canUndo()).toBe(false)
  })

  it('預覽清除裝置外距並保留草稿和其他宣告，套用後一次復原', () => {
    const { engine, card, element } = fixture({
      style: { margin: '16px', color: 'navy' },
      responsiveStyles: {
        tablet: { margin: '8px 12px' },
        mobile: { margin: '3px', 'margin-inline-end': '7px', padding: '2px' },
      },
    })
    for (const [key, value] of Object.entries(getEffectiveStyle(card, 'mobile')))
      element.style.setProperty(key, value)
    const original = engine.getTree()
    const originalStyle = element.style.cssText
    const draft = createCanvasSpacingDraft(engine, 'card', 'mobile', element, {
      property: 'margin',
    })!
    expect(draft.canInherit).toBe(true)
    expect(draft.set('top', 22)).toBe(true)
    expect(draft.inherit(true)).toBe(true)
    expect(draft.values().top).toBe(8)
    expect(element.style.getPropertyValue('margin-inline-end')).toBe('')
    expect(element.style.padding).toBe('2px')
    expect(engine.getTree()).toBe(original)
    expect(draft.inherit(false)).toBe(true)
    expect(draft.values().top).toBe(22)
    expect(element.style.cssText).toBe(originalStyle)
    expect(draft.inherit(true)).toBe(true)
    expect(draft.apply()).toBe(true)
    expect(findNode(engine.getTree(), 'card')?.responsiveStyles).toEqual({
      tablet: { margin: '8px 12px' },
      mobile: { padding: '2px' },
    })
    engine.undo()
    expect(engine.getTree()).toBe(original)
    expect(engine.canUndo()).toBe(false)
  })

  it('宿主修改後撤回舊預覽並保留新的 inline 樣式', () => {
    const { engine, card, element } = fixture({
      style: { padding: '6px' },
      responsiveStyles: { mobile: { padding: '10px' } },
    })
    element.style.padding = '10px'
    const draft = createCanvasSpacingDraft(engine, card.id, 'mobile', element)!
    expect(draft.inherit(true)).toBe(true)
    expect(element.style.padding).toBe('6px')
    element.style.setProperty('--host-color', 'teal')
    engine.update('card', { responsiveStyles: { mobile: { padding: '14px' } } })
    expect(draft.apply()).toBe(false)
    expect(element.style.padding).toBe('14px')
    expect(element.style.getPropertyValue('--host-color')).toBe('teal')
    expect(findNode(engine.getTree(), 'card')?.responsiveStyles?.mobile?.padding).toBe('14px')
  })
  it('外距預覽允許負值，成組套用只更新目前裝置及實際變更的邊', () => {
    const { engine, doc, element } = fixture({
      style: { padding: '6px', margin: '24px' },
      responsiveStyles: { tablet: { margin: '5px 14px -2px 14px' } },
    })
    element.style.cssText = 'padding: 6px; margin: 5px 14px -2px 14px'
    const original = engine.getTree()
    const draft = createCanvasSpacingDraft(engine, 'card', 'tablet', element, {
      property: 'margin',
    })!
    expect(draft.values()).toEqual({ top: 5, right: 14, bottom: -2, left: 14 })
    expect(draft.set('vertical', -12)).toBe(true)
    const rule = doc.querySelector('style')!.sheet!.cssRules[0] as CSSStyleRule
    expect(rule.style.getPropertyValue('margin-top')).toBe('-12px')
    expect(rule.style.getPropertyValue('margin-bottom')).toBe('-12px')
    expect(rule.style.getPropertyValue('padding-top')).toBe('')
    expect(engine.getTree()).toBe(original)
    expect(draft.apply()).toBe(true)
    expect(findNode(engine.getTree(), 'card')?.responsiveStyles?.tablet).toEqual({
      margin: '5px 14px -2px 14px',
      'margin-top': '-12px',
      'margin-bottom': '-12px',
    })
    engine.undo()
    expect(engine.getTree()).toBe(original)
    expect(engine.canUndo()).toBe(false)
  })
  it('整組寫入前先檢查各邊，不會留下只改一邊的草稿', () => {
    const { engine, doc, element } = fixture()
    element.style.padding = '4px 8px 12px 16px'
    element.style.setProperty('padding-left', '16px', 'important')
    const accepts = vi.fn((value: string) => value !== '34px')
    const draft = createCanvasSpacingDraft(engine, 'card', 'tablet', element, {
      acceptsValue: accepts,
    })!
    const rule = doc.querySelector('style')!.sheet!.cssRules[0] as CSSStyleRule
    expect(draft.set('horizontal', 28)).toBe(false)
    expect(draft.set('all', 28)).toBe(false)
    expect(draft.set('vertical', 34)).toBe(false)
    expect(draft.values()).toEqual({ top: 4, right: 8, bottom: 12, left: 16 })
    expect(rule.style.getPropertyValue('padding-right')).toBe('')
    expect(rule.style.getPropertyValue('padding-top')).toBe('')
    draft.destroy()
    expect(engine.canUndo()).toBe(false)
    element.style.cssText = 'padding: 4px 8px 12px 16px'
    const editable = createCanvasSpacingDraft(engine, 'card', 'tablet', element)!
    expect(editable.set('vertical', 20)).toBe(true)
    expect(editable.values()).toEqual({ top: 20, right: 8, bottom: 20, left: 16 })
    expect(editable.apply()).toBe(true)
    expect(findNode(engine.getTree(), 'card')?.responsiveStyles?.tablet).toEqual({
      'padding-top': '20px',
      'padding-bottom': '20px',
    })
    engine.undo()
    expect(findNode(engine.getTree(), 'card')?.responsiveStyles).toBeUndefined()
    expect(engine.canUndo()).toBe(false)
  })

  it('從 iframe 的四邊實際值開始；預覽與取消均保留原 DOM 樣式及歷程', () => {
    const { engine, doc, element } = fixture({ style: { padding: 'var(--spacing)' } })
    element.style.padding = '2px 18.5px 4px 1px'
    element.dataset.sigilAdjustingPadding = 'host-value'
    const original = engine.getTree()
    const events = vi.fn()
    engine.subscribe(events)
    const draft = createCanvasSpacingDraft(engine, 'card', 'desktop', element)!
    expect(draft.values()).toEqual({ top: 2, right: 18.5, bottom: 4, left: 1 })
    expect(draft.set('left', 13.25)).toBe(true)
    expect(draft.set('top', 0)).toBe(true)
    const rule = doc.querySelector('style')!.sheet!.cssRules[0] as CSSStyleRule
    expect(rule.style.getPropertyValue('padding-left')).toBe('13.25px')
    expect(rule.style.getPropertyPriority('padding-top')).toBe('important')
    expect(draft.set('left', 1)).toBe(true)
    expect(rule.style.getPropertyValue('padding-left')).toBe('')
    draft.destroy()
    draft.destroy()
    expect(doc.querySelector('style')).toBeNull()
    expect(element.dataset.sigilAdjustingPadding).toBe('host-value')
    expect(element.style.padding).toBe('2px 18.5px 4px 1px')
    expect(engine.getTree()).toBe(original)
    expect(engine.canUndo()).toBe(false)
    expect(events).not.toHaveBeenCalled()
    expect(draft.apply()).toBe(false)
  })

  it('回到原本大小不產生裝置覆寫，不受宿主僅允許整數輸入的限制', () => {
    const { engine, element } = fixture({ style: { padding: '6%' } })
    element.style.padding = '13.25px'
    const original = engine.getTree()
    const draft = createCanvasSpacingDraft(engine, 'card', 'mobile', element, {
      acceptsValue: (value) => /^\d+px$/.test(value),
    })!
    expect(draft.set('right', 10)).toBe(true)
    expect(draft.set('right', 13.25)).toBe(true)
    expect(draft.apply()).toBe(true)
    expect(engine.getTree()).toBe(original)
    expect(engine.canUndo()).toBe(false)
    expect(draft.valid()).toBe(false)
  })

  it('只寫目前裝置實際改動的邊，一次更新與復原，跨過舊簡寫和同名大小寫', () => {
    const mobile = { 'PADDING-LEFT': '3px', 'padding-left': '5px', padding: '10px', color: 'navy' }
    const { engine, element } = fixture({
      style: { padding: '3%' },
      responsiveStyles: { tablet: { padding: '1rem' }, mobile },
    })
    element.style.padding = '10px'
    const original = engine.getTree()
    const events: string[] = []
    engine.subscribe((event) => events.push(event.type))
    const draft = createCanvasSpacingDraft(engine, 'card', 'mobile', element)!
    expect(draft.set('left', 5)).toBe(true)
    expect(draft.set('bottom', 0)).toBe(true)
    expect(draft.apply()).toBe(true)
    const applied = findNode(engine.getTree(), 'card')!
    expect(applied.style).toEqual({ padding: '3%' })
    expect(applied.responsiveStyles?.tablet).toEqual({ padding: '1rem' })
    expect(Object.entries(applied.responsiveStyles!.mobile!)).toEqual([
      ['padding', '10px'],
      ['color', 'navy'],
      ['padding-bottom', '0px'],
      ['padding-left', '5px'],
    ])
    expect(events.filter((event) => event === 'patch')).toHaveLength(1)
    expect(events.filter((event) => event === 'history')).toHaveLength(1)
    engine.undo()
    expect(engine.getTree()).toBe(original)
    expect(engine.canUndo()).toBe(false)
    engine.redo()
    expect(findNode(engine.getTree(), 'card')).toEqual(applied)
  })

  it('保護介面與宿主限制，送出前再核對驗證器；失敗可保留草稿以重試或取消', () => {
    const { engine, element } = fixture()
    const validate = vi.fn(() => true)
    const draft = createCanvasSpacingDraft(engine, 'card', 'desktop', element, {
      acceptsValue: validate,
    })!
    for (const value of [-1, NaN, Infinity]) expect(draft.set('right', value)).toBe(false)
    expect(draft.values().right).toBe(0)
    validate.mockImplementationOnce(() => {
      throw new Error('host unavailable')
    })
    expect(draft.set('right', 8)).toBe(false)
    expect(draft.set('right', 8)).toBe(true)
    validate.mockReturnValueOnce(false)
    expect(draft.apply()).toBe(false)
    expect(draft.valid()).toBe(true)
    expect(engine.canUndo()).toBe(false)
    vi.spyOn(engine, 'update').mockImplementationOnce(() => {
      throw new Error('read-only')
    })
    expect(draft.apply()).toBe(false)
    expect(draft.values().right).toBe(8)
    expect(draft.apply()).toBe(true)
    expect(findNode(engine.getTree(), 'card')?.style).toEqual({ 'padding-right': '8px' })
  })

  it('相鄰文字更新不打斷；選取、父層樣式、鎖定、隱藏、重新掛載均不套用舊草稿', () => {
    for (const change of [
      'selection',
      'ancestor',
      'locked',
      'hidden',
      'device-hidden',
      'replaced',
    ] as const) {
      const { engine, element, doc } = fixture()
      const draft = createCanvasSpacingDraft(engine, 'card', 'desktop', element)!
      engine.update('other', { content: 'unrelated' })
      expect(draft.set('bottom', 20)).toBe(true)
      if (change === 'selection') {
        engine.select('other')
        engine.select('card')
      }
      if (change === 'ancestor') engine.update('page', { style: { width: '500px' } })
      if (change === 'locked') engine.update('page', { locked: true })
      if (change === 'hidden') engine.update('card', { hidden: true })
      if (change === 'device-hidden') engine.update('page', { hiddenOn: ['desktop'] })
      if (change === 'replaced') element.replaceWith(element.cloneNode(true))
      expect(draft.valid()).toBe(false)
      expect(draft.apply()).toBe(false)
      draft.destroy()
      expect(doc.querySelector('style')).toBeNull()
      expect(findNode(engine.getTree(), 'card')?.style).toBeUndefined()
    }
  })

  it('保留宿主的重要 inline 宣告，模型重新套簡寫會抹去宿主值時先拒絕', () => {
    const { engine, element } = fixture({ style: { padding: '10px' } })
    element.style.padding = '10px'
    element.style.setProperty('padding-left', '19px', 'important')
    const draft = createCanvasSpacingDraft(engine, 'card', 'desktop', element)!
    expect(draft.isProtected('left')).toBe(true)
    expect(draft.isProtected('top')).toBe(false)
    expect(draft.set('left', 22)).toBe(false)
    expect(draft.set('top', 12)).toBe(true)
    expect(draft.apply()).toBe(false)
    draft.destroy()
    expect(element.style.getPropertyValue('padding-left')).toBe('19px')
    expect(element.style.getPropertyPriority('padding-left')).toBe('important')
    expect(engine.canUndo()).toBe(false)
  })

  it('辨識原生版面及受管與無框的祖先，使用實際裝置與 registry', () => {
    const { engine, element } = fixture({ tagName: 'ARTICLE' })
    const root = engine.getTree()
    const child = findNode(root, 'card')!
    expect(canEditCanvasSpacing(root, 'card')).toBe(true)
    expect(canEditCanvasSpacing({ ...root, type: 'shortcode' }, 'card')).toBe(false)
    expect(canEditCanvasSpacing({ ...root, type: 'rich-text' }, 'card')).toBe(false)
    expect(canEditCanvasSpacing(root, 'card', { supports: (node) => node.id === 'page' })).toBe(
      false,
    )
    expect(canEditCanvasSpacing({ ...root, attributes: { HIDDEN: '' } }, 'card')).toBe(false)
    expect(canEditCanvasSpacing({ ...root, tagName: 'template' }, 'card')).toBe(false)
    expect(canEditCanvasSpacing({ ...child, type: 'image' }, 'card')).toBe(false)
    const registry = createTypeRegistry({ section: { tagName: 'input' } })
    expect(canEditCanvasSpacing(root, 'card', undefined, registry)).toBe(false)
    const responsive = {
      ...child,
      style: { display: 'contents' },
      responsiveStyles: { mobile: { display: 'grid' } },
    }
    expect(canEditCanvasSpacing(responsive, 'card')).toBe(false)
    expect(canEditCanvasSpacing(responsive, 'card', undefined, undefined, 'mobile')).toBe(true)
    expect(
      canEditCanvasSpacing({ ...child, style: { DISPLAY: 'none', display: 'grid' } }, 'card'),
    ).toBe(true)
    expect(createCanvasSpacingDraft(engine, 'card', 'desktop', element)).toBeUndefined()
    element.style.display = 'contents'
    expect(hasCanvasSpacingBox(element)).toBe(false)
    element.style.display = 'grid'
    element.parentElement!.style.display = 'none'
    expect(hasCanvasSpacingBox(element)).toBe(false)
  })
})
