import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEngine, type ComponentNode, type ResponsiveDevice } from '@cluion/sigil-core'
import { createColorPins } from '../src/color-pins.js'
import { createInspector } from '../src/inspector.js'
import { createPropsPanel } from '../src/props.js'

const cleanup: Array<() => void> = []
afterEach(() => {
  for (const dispose of cleanup.splice(0).reverse()) dispose()
})

describe('釘選色彩', () => {
  it('最近用色以等價色去重，重開工作區後保留最後一次套用的值', () => {
    const view = document.defaultView!
    const storageScope = 'recent-colors-field'
    const pins = createColorPins(view, storageScope)
    const isolated = createColorPins(view, false)
    cleanup.push(() => {
      isolated.destroy()
      pins.destroy()
      for (const key of Object.keys(localStorage))
        if (key.startsWith('sigil:recent-color:' + JSON.stringify(storageScope) + ':'))
          localStorage.removeItem(key)
    })
    pins.recordRecent('#369')
    pins.recordRecent('#ffcc00')
    pins.recordRecent('#336699')
    pins.recordRecent('var(--brand)')
    expect(pins.recent().map(({ value }) => value)).toEqual(['#336699', '#ffcc00'])
    expect(isolated.recent()).toEqual([])
    pins.destroy()
    const reopened = createColorPins(view, storageScope)
    cleanup.push(reopened.destroy)
    expect(reopened.recent().map(({ key }) => key)).toEqual(['#336699', '#ffcc00'])
  })

  it('以等價色去重，保留原色值並隔離各儲存範圍', () => {
    const win = {
      localStorage,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    } as unknown as Window
    const first = createColorPins(win, 'editor-a')
    const second = createColorPins(win, 'editor-a')
    const unrelated = createColorPins(win, 'editor-b')
    cleanup.push(() => {
      first.unpin('#336699')
      first.unpin('#fd0')
    })
    expect(first.pin('var(--brand)')).toBe('invalid')
    expect(first.pin('#369')).toBe('saved')
    expect(second.pin('#336699')).toBe('saved')
    expect(second.pin('#fd0')).toBe('saved')
    expect(first.list().map(({ value }) => value)).toEqual(['#369', '#fd0'])
    expect(unrelated.list()).toEqual([])
    expect(first.unpin('#336699')).toBe('saved')
    expect(second.list().map(({ value }) => value)).toEqual(['#fd0'])
  })

  it('明確回報儲存失敗，工作階段範圍仍可使用', () => {
    const win = {
      get localStorage(): Storage {
        throw new Error('Storage disabled')
      },
    } as Window
    const persistent = createColorPins(win, 'closed')
    const session = createColorPins(win, false)
    expect(persistent.pin('#369')).toBe('storage')
    expect(persistent.list()).toEqual([])
    expect(session.pin('#369')).toBe('saved')
    expect(session.list()).toEqual([{ key: '#336699', value: '#369' }])
    expect(createColorPins(win, false).list()).toEqual([])
  })

  it('可命名舊色票並與相同範圍的選色器共用，清空名稱可恢復原色值', () => {
    const win = document.defaultView!
    const first = createColorPins(win, 'named-brand')
    const second = createColorPins(win, 'named-brand')
    const key = 'sigil:color-pin:"named-brand":#336699'
    localStorage.setItem(key, '#369')
    cleanup.push(() => localStorage.removeItem(key))
    expect(first.list()).toEqual([{ key: '#336699', value: '#369' }])
    expect(first.rename('#336699', ' 品牌主色 ')).toBe('saved')
    expect(second.list()).toEqual([{ key: '#336699', value: '#369', name: '品牌主色' }])
    expect(second.pin('#336699')).toBe('saved')
    expect(second.rename('#369', '第 1 行\n第 2 行')).toBe('invalid_name')
    expect(first.list()[0]).toMatchObject({ value: '#369', name: '品牌主色' })
    expect(second.rename('#369', '')).toBe('saved')
    expect(localStorage.getItem(key)).toBe('#369')
    expect(first.list()).toEqual([{ key: '#336699', value: '#369' }])
    expect(second.unpin('#369')).toBe('saved')
    expect(first.rename('#369', '已移除')).toBe('missing')
    expect(first.list()).toEqual([])
  })
})

function mount(
  selected: Partial<ComponentNode>,
  options: {
    device?: ResponsiveDevice
    panel?: 'props' | 'inspector'
    acceptsColorValue?: (color: string) => boolean
  } = {},
) {
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        id: 'page',
        type: 'section',
        children: [
          { id: 'subject', type: 'text', ...selected },
          { id: 'other', type: 'text', style: { color: '#773344', background: '#334455' } },
        ],
      },
    },
  })
  const box = document.createElement('div')
  document.body.append(box)
  engine.select('subject')
  const panel =
    options.panel === 'props'
      ? createPropsPanel(engine, box, options)
      : createInspector(engine, box, options)
  box.querySelector<HTMLButtonElement>('[role="tab"][id$="-style"]')?.click()
  cleanup.push(() => {
    panel.destroy()
    engine.destroy()
    box.remove()
  })
  const root = () => engine.getTree()
  const field = (property: string) => {
    const group = box.querySelector<HTMLElement>(`[data-color-property="${property}"]`)!
    const text = group.querySelector<HTMLInputElement>('input[type="text"]')!
    return {
      group,
      text,
      reset: group.querySelector<HTMLButtonElement>('[data-style-reset]'),
      native: group.querySelector<HTMLInputElement>('input[type="color"]')!,
      palette: group.querySelector<HTMLButtonElement>('.sigil-color-palette-toggle')!,
      fill(value: string) {
        text.value = value
        text.dispatchEvent(new Event('input'))
      },
      key(key: string, extras: KeyboardEventInit = {}) {
        const event = new KeyboardEvent('keydown', {
          bubbles: true,
          cancelable: true,
          key,
          ...extras,
        })
        text.dispatchEvent(event)
        return event
      },
    }
  }
  return { box, root, engine, field, node: () => root().children![0]! }
}

describe('裝置色彩欄位', () => {
  it.each(['inspector', 'props'] as const)(
    '%s 精確呈現色值，只在提交有效文字時寫入，目前裝置可清除覆寫',
    (panel) => {
      const h = mount(
        {
          style: { color: '#0fa8', background: '#dcb' },
          responsiveStyles: { mobile: { gap: '8px' } },
        },
        { panel, device: 'mobile' },
      )
      const original = h.root()
      const color = h.field('color')
      expect(color.text.value).toBe('#0fa8')
      expect(color.native.value).toBe('#00ffaa')
      expect(color.reset?.disabled).toBe(true)
      expect(h.field('background-color').native.value).toBe('#ddccbb')
      color.fill('#1')
      expect(color.key('s', { ctrlKey: true }).defaultPrevented).toBe(true)
      expect(color.text.getAttribute('aria-invalid')).toBe('true')
      expect(h.root()).toBe(original)
      color.key('Escape')
      expect(color.text.value).toBe('#0fa8')
      const precise = 'var(--accent)'
      color.fill(precise)
      color.text.dispatchEvent(new Event('compositionstart'))
      color.key('Enter')
      expect(h.root()).toBe(original)
      color.text.dispatchEvent(new Event('compositionend'))
      color.key('Enter')
      expect(h.node().responsiveStyles?.mobile).toEqual({ color: precise, gap: '8px' })
      expect(color.text.value).toBe(precise)
      color.reset?.focus()
      color.reset?.click()
      expect(document.activeElement).toBe(color.text)
      expect(color.text.value).toBe('#0fa8')
      expect(h.node().responsiveStyles?.mobile).toEqual({ gap: '8px' })
      h.engine.undo()
      expect(h.field('color').text.value).toBe(precise)
      h.engine.undo()
      expect(h.root()).toBe(original)
    },
  )

  it('重設同裝置簡寫前的背景長屬性，保留背景圖層及一次復原邊界', () => {
    const background = 'linear-gradient(red, blue)'
    const h = mount({ style: { 'background-color': '#334455', background } })
    const original = h.root()
    const bg = h.field('background-color')
    bg.fill('#334455')
    bg.key('Enter')
    const updated = h.node().style!
    expect(updated.background).toBe(background)
    expect(Object.keys(updated)).toEqual(['background', 'background-color'])
    expect(bg.text.value).toBe('#334455')
    h.engine.undo()
    expect(h.root()).toBe(original)
    expect(h.engine.canUndo()).toBe(false)
  })

  it('擷取頁面可用色票並套用一次，拒絕宿主無法保存的色值', () => {
    const accepts = vi.fn((value: string) => !value.startsWith('var(') && value !== '#773344')
    const h = mount({ style: { color: 'transparent' } }, { acceptsColorValue: accepts })
    const original = h.root()
    const color = h.field('color')
    expect(accepts).not.toHaveBeenCalled()
    expect(color.text.value).toBe('transparent')
    expect(color.group.querySelectorAll('.sigil-color-option')).toHaveLength(0)
    color.fill('var(--brand)')
    color.key('Enter')
    expect(color.group.textContent).toContain('無法儲存')
    expect(h.root()).toBe(original)
    color.palette.click()
    expect(color.group.querySelector('button[value="#773344"]')).toBeNull()
    const swatch = color.group.querySelector<HTMLButtonElement>('button[value="#334455"]')!
    swatch.click()
    expect(document.activeElement).toBe(color.palette)
    expect(color.palette.getAttribute('aria-expanded')).toBe('false')
    expect(color.text.value).toBe('#334455')
    expect(h.node().style?.color).toBe('#334455')
    h.engine.undo()
    expect(h.root()).toBe(original)
    expect(h.engine.canUndo()).toBe(false)
  })

  it('鎖定或切換選取會棄置編輯中的草稿，舊欄位不會更動文件', () => {
    const h = mount({ style: { color: 'red' } })
    const field = h.field('color')
    field.fill('navy')
    h.engine.update('subject', { locked: true })
    expect(field.text.disabled).toBe(true)
    expect(field.text.value).toBe('red')
    field.key('Enter')
    h.engine.update('subject', { locked: false })
    field.fill('blue')
    h.engine.select('other')
    field.key('Enter')
    expect(h.node().style?.color).toBe('red')
    expect(h.field('color').text.value).toBe('#773344')
  })

  it('等價色票會標為已選，點選不會改寫色值，直接輸入可保留指定的寫法', () => {
    const h = mount({ style: { color: '#AbC' } })
    h.engine.update('page', { style: { 'background-color': '#aabbcc' } })
    const before = h.root()
    const { group, palette, fill, key } = h.field('color')
    palette.click()
    const swatch = group.querySelector<HTMLButtonElement>('button[value="#aabbcc"]')!
    expect(swatch.getAttribute('aria-pressed')).toBe('true')
    swatch.click()
    expect(h.root()).toBe(before)
    fill('#aabbcc')
    key('Enter')
    expect(h.node().style?.color).toBe('#aabbcc')
    h.engine.undo()
    expect(h.root()).toBe(before)
  })
})
