import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEngine, updateNode, type ComponentNode } from '@cluion/sigil-core'
import { createInspector } from '../src/inspector.js'
import { createPropsPanel } from '../src/props.js'
import { openLayerTypographyDialog } from '../src/layer-typography-dialog.js'
import {
  fontSizePreviewPatch,
  typographyValues,
  writeTypography,
  type AcceptsTypographyValue,
} from '../src/typography.js'

const cleanups: (() => void)[] = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
  vi.restoreAllMocks()
})

function mount(
  kind: 'inspector' | 'props',
  original: ComponentNode,
  acceptsTypographyValue?: AcceptsTypographyValue,
  acceptsStyleDeclaration?: (property: string, value: string) => boolean,
) {
  const engine = createEngine({ doc: { version: 1, root: original } })
  engine.select(original.id)
  const div = document.createElement('div')
  document.body.append(div)
  const panel =
    kind === 'props'
      ? createPropsPanel(engine, div, { acceptsTypographyValue, acceptsStyleDeclaration })
      : createInspector(engine, div, { acceptsTypographyValue, acceptsStyleDeclaration })
  if (kind === 'inspector') {
    div.querySelector<HTMLButtonElement>('[role="tab"][id$="-style"]')!.click()
    Array.from(div.querySelectorAll<HTMLButtonElement>('.sigil-style-section-title button'))
      .find((el) => el.textContent === '文字')!
      .click()
  }
  cleanups.push(() => {
    panel.destroy()
    div.remove()
  })
  const preset = () => div.querySelector<HTMLSelectElement>('[data-typography-preset]')!
  const input = (prop: string) =>
    div.querySelector<HTMLInputElement>(`input[data-style-property="${prop}"]`)!
  function choose(value: string) {
    const select = preset()
    select.value = value
    select.dispatchEvent(new Event('change'))
  }
  function draft(prop: string, value: string) {
    const field = input(prop)
    field.focus()
    field.value = value
    field.dispatchEvent(new Event('input'))
    return field
  }
  return { engine, div, panel, preset, input, choose, draft }
}

function press(field: HTMLElement, key: string, ctrlKey = false) {
  const event = new KeyboardEvent('keydown', { key, ctrlKey, bubbles: true, cancelable: true })
  field.dispatchEvent(event)
  return event
}

describe.each(['inspector', 'props'] as const)('%s 的文字排版', (kind) => {
  it('宿主限制公式時，流體字級僅顯示預覽，取消會回到字級工具', () => {
    const original = { id: 'n', type: 'text', content: '活動標題', style: { 'font-size': '24px' } }
    const { engine, div } = mount(kind, original, (_property, value) => !value.includes('calc('))
    const trigger = div.querySelector<HTMLButtonElement>('[data-typography-fluid]')!
    trigger.click()
    const dialog = document.querySelector<HTMLDialogElement>('.sigil-fluid-font')!
    expect(dialog.open).toBe(true)
    expect(dialog.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(true)
    expect(dialog.querySelector('output')?.textContent).toBe('18 px')
    expect(engine.getTree()).toEqual(original)
    dialog.querySelector<HTMLButtonElement>('button[type=button]')!.click()
    expect(dialog.isConnected).toBe(false)
    expect(document.activeElement).toBe(trigger)
    expect(engine.canUndo()).toBe(false)
  })

  it('以單步歷程套用預設；手機只寫入和較寬裝置相異的值，保留標籤/其他樣式/焦點', () => {
    const original = {
      id: 'n',
      type: 'text',
      tagName: 'p',
      content: '長篇介紹',
      style: { color: 'teal', 'font-size': '1rem', 'font-weight': 'normal', 'line-height': '1.2' },
      responsiveStyles: {
        tablet: { 'letter-spacing': 'normal' },
        mobile: { 'text-align': 'center' },
      },
    }
    const { engine, panel, preset, input, choose } = mount(kind, original)
    panel.setDevice('mobile')
    preset().focus()
    choose('body')
    expect(engine.getTree()).toEqual({
      ...original,
      responsiveStyles: {
        tablet: original.responsiveStyles.tablet,
        mobile: { 'text-align': 'center', 'line-height': '1.6' },
      },
    })
    expect(input('line-height').value).toBe('1.6')
    expect(input('font-size').placeholder).toContain('1rem')
    expect(preset().value).toBe('body')
    const after = engine.getTree()
    choose('body')
    expect(engine.getTree()).toBe(after)
    engine.undo()
    expect(engine.canUndo()).toBe(false)
    expect(engine.getTree()).toEqual(original)
    expect(preset().value).toBe('')
    expect(document.activeElement).toBe(preset())
    engine.redo()
    expect(preset().value).toBe('body')
    expect(input('line-height').value).toBe('1.6')
    panel.setDevice('desktop')
    expect(preset().value).toBe('')
    choose('display')
    expect(engine.getTree().style).toMatchObject({
      'font-size': 'clamp(2rem, 5vw, 4rem)',
      'font-weight': '700',
      'line-height': '1.1',
      'letter-spacing': '-0.035em',
      color: 'teal',
    })
    const weight = input('font-size')
      .closest('.sigil-typography-fields')!
      .querySelector<HTMLSelectElement>('select[data-style-property="font-weight"]')!
    expect(weight.value).toBe('bold')
    expect(Array.from(weight.options).map((option) => option.value)).toEqual([
      '',
      'normal',
      '600',
      'bold',
      '__sigil_custom__',
    ])
    engine.update('n', { locked: true })
    expect(preset().disabled).toBe(true)
    expect(input('line-height').disabled).toBe(true)
    const locked = engine.getTree()
    choose('caption')
    expect(engine.getTree()).toBe(locked)
  })
  it('區分輸入草稿與已套用值，保留有效字級即時預覽，外部更新、Esc 和按鍵存檔會同步', () => {
    const { engine, input, draft, preset, div, panel } = mount(
      kind,
      { id: 'n', type: 'text', style: { 'line-height': '1.2' } },
      (prop, value) => value !== 'var(--tracking)' && !(prop === 'font-weight' && value === '700'),
    )
    expect(preset().querySelector<HTMLOptionElement>('option[value="display"]')!.disabled).toBe(
      true,
    )
    const size = draft('font-size', '1.25em')
    expect(engine.getTree().style?.['font-size']).toBe('1.25em')
    draft('font-size', 'clamp(1rem,')
    press(size, 'Enter')
    expect(size.getAttribute('aria-invalid')).toBe('true')
    expect(size.value).toBe('clamp(1rem,')
    press(size, 'Escape')
    expect(size.value).toBe('1.25em')
    panel.setDevice('mobile')
    const invalid = draft('line-height', 'not-a-size')
    press(invalid, 'Enter')
    expect(invalid.getAttribute('aria-invalid')).toBe('true')
    expect(invalid.value).toBe('not-a-size')
    expect(engine.getTree().responsiveStyles).toBeUndefined()
    press(invalid, 'Escape')
    const leading = draft('line-height', '1.75')
    expect(engine.getTree().responsiveStyles).toBeUndefined()
    expect(press(leading, 's', true).defaultPrevented).toBe(false)
    expect(engine.getTree().responsiveStyles?.mobile).toEqual({ 'line-height': '1.75' })
    const track = draft('letter-spacing', 'var(--tracking)')
    expect(press(track, 's', true).defaultPrevented).toBe(true)
    expect(track.getAttribute('aria-invalid')).toBe('true')
    engine.update('n', { responsiveStyles: { mobile: { 'letter-spacing': '0.04em' } } })
    expect(track.value).toBe('0.04em')
    expect(track.hasAttribute('aria-invalid')).toBe(false)
    draft('letter-spacing', '-0.03em').dispatchEvent(new FocusEvent('blur'))
    expect(engine.getTree().responsiveStyles?.mobile?.['letter-spacing']).toBe('-0.03em')
    div.querySelector<HTMLButtonElement>('[data-style-reset="letter-spacing"]')!.click()
    expect(engine.getTree().responsiveStyles?.mobile?.['letter-spacing']).toBeUndefined()
    expect(document.activeElement).toBe(input('letter-spacing'))
    const weight = div.querySelector<HTMLSelectElement>('[data-style-property="font-weight"]')!
    weight.value = '__sigil_custom__'
    weight.dispatchEvent(new Event('change'))
    const custom = div.querySelector<HTMLInputElement>('[data-typography-custom="font-weight"]')!
    custom.value = '700'
    custom.dispatchEvent(new Event('input'))
    press(custom, 'Enter')
    expect(custom.getAttribute('aria-invalid')).toBe('true')
    expect(engine.getTree().responsiveStyles?.mobile?.['font-weight']).toBeUndefined()
  })

  it('讓本裝置的字型覆寫贏過 font 簡寫，清除覆寫會保留原樣式', () => {
    const font = 'italic 500 24px/1.5 Georgia, serif'
    const { engine, div, panel } = mount(
      kind,
      {
        id: 'n',
        type: 'text',
        style: { 'font-family': 'system-ui' },
        responsiveStyles: { mobile: { 'font-family': 'sans-serif', font } },
      },
      undefined,
      (property, value) => property !== 'font-family' || !value.includes('Blocked'),
    )
    panel.setDevice('mobile')
    const select = () =>
      div.querySelector<HTMLSelectElement>('select[data-style-property="font-family"]')!
    const input = () =>
      div.querySelector<HTMLInputElement>('[data-typography-custom="font-family"]')!
    const choose = (value: string) => {
      select().value = value
      select().dispatchEvent(new Event('change'))
    }
    const before = engine.getTree()
    choose('ui-monospace, monospace')
    const layout = engine.getTree().responsiveStyles?.mobile
    expect(Object.keys(layout!)).toEqual(['font', 'font-family'])
    expect(layout).toEqual({ font, 'font-family': 'ui-monospace, monospace' })
    engine.undo()
    expect(engine.getTree()).toEqual(before)
    engine.redo()
    choose('__sigil_custom__')
    expect(document.activeElement).toBe(input())
    input().value = 'Blocked Font, serif'
    input().dispatchEvent(new Event('input'))
    press(input(), 'Enter')
    expect(input().getAttribute('aria-invalid')).toBe('true')
    expect(engine.getTree().responsiveStyles?.mobile).toEqual(layout)
    input().value = 'Courier New, monospace'
    input().dispatchEvent(new Event('input'))
    press(input(), 'Enter')
    expect(input().hasAttribute('aria-invalid')).toBe(false)
    expect(engine.getTree().responsiveStyles?.mobile?.['font-family']).toBe(
      'Courier New, monospace',
    )
    div.querySelector<HTMLButtonElement>('[data-style-reset="font-family"]')!.click()
    expect(engine.getTree().responsiveStyles?.mobile).toEqual({ font })
    expect(engine.getTree().style).toEqual(before.style)
    expect(document.activeElement).toBe(select())
  })

  it('換行選項保留匯入值、遵守宿主限制並可回到上層設定', () => {
    const { engine, div, panel } = mount(
      kind,
      {
        id: 'n',
        type: 'text',
        style: { 'white-space': 'nowrap' },
        responsiveStyles: { mobile: { 'white-space': 'preserve nowrap' } },
      },
      undefined,
      (property, value) => property !== 'overflow-wrap' || value !== 'anywhere',
    )
    panel.setDevice('mobile')
    const whitespace = div.querySelector<HTMLSelectElement>('[data-style-property="white-space"]')!
    const words = div.querySelector<HTMLSelectElement>('[data-style-property="overflow-wrap"]')!
    expect(whitespace.value).toBe('preserve nowrap')
    expect(words.querySelector<HTMLOptionElement>('option[value="anywhere"]')?.disabled).toBe(true)
    words.value = 'anywhere'
    words.dispatchEvent(new Event('change'))
    expect(engine.getTree().responsiveStyles?.mobile?.['overflow-wrap']).toBeUndefined()
    words.value = 'break-word'
    words.dispatchEvent(new Event('change'))
    expect(engine.getTree().responsiveStyles?.mobile).toEqual({
      'white-space': 'preserve nowrap',
      'overflow-wrap': 'break-word',
    })
    div.querySelector<HTMLButtonElement>('[data-style-reset="white-space"]')!.click()
    expect(document.activeElement).toBe(whitespace)
    expect(whitespace.value).toBe('')
    expect(engine.getTree().style).toEqual({ 'white-space': 'nowrap' })
    expect(engine.getTree().responsiveStyles?.mobile).toEqual({ 'overflow-wrap': 'break-word' })
  })

  it('讓換行分布覆寫排在 text-wrap 簡寫之後，復原與清除保留換行模式', () => {
    const { engine, div, panel } = mount(
      kind,
      {
        id: 'n',
        type: 'text',
        style: { 'text-wrap-style': 'auto' },
        responsiveStyles: { mobile: { 'text-wrap-style': 'auto', 'text-wrap': 'nowrap' } },
      },
      undefined,
      (property, value) => property !== 'text-wrap-style' || value !== 'pretty',
    )
    panel.setDevice('mobile')
    const field = div.querySelector<HTMLSelectElement>('[data-style-property="text-wrap-style"]')!
    expect(field.querySelector<HTMLOptionElement>('option[value="pretty"]')?.disabled).toBe(true)
    const before = engine.getTree()
    field.value = 'balance'
    field.dispatchEvent(new Event('change'))
    const styles = engine.getTree().responsiveStyles!.mobile!
    expect(Object.keys(styles)).toEqual(['text-wrap', 'text-wrap-style'])
    expect(styles).toEqual({ 'text-wrap': 'nowrap', 'text-wrap-style': 'balance' })
    engine.undo()
    expect(engine.getTree()).toBe(before)
    engine.redo()
    div.querySelector<HTMLButtonElement>('[data-style-reset="text-wrap-style"]')!.click()
    expect(engine.getTree().responsiveStyles?.mobile).toEqual({ 'text-wrap': 'nowrap' })
    expect(engine.getTree().style).toEqual(before.style)
    expect(document.activeElement).toBe(
      div.querySelector('[data-style-property="text-wrap-style"]'),
    )
  })
})

it('批次排版遵守宿主限制，裝置或文件變更後停止套用', () => {
  const children: ComponentNode[] = [
    { id: 'a', type: 'text', content: '甲' },
    { id: 'b', type: 'text', content: '乙' },
  ]
  const engine = createEngine({ doc: { version: 1, root: { id: 'r', type: 'section', children } } })
  const trigger = document.createElement('button')
  document.body.append(trigger)
  let sameDevice = true
  const onClose = vi.fn()
  const close = openLayerTypographyDialog({
    engine,
    trigger,
    members: children,
    device: 'mobile',
    accepts: (_property, value) => !value.startsWith('clamp(') && value !== '40px',
    isCurrent: () => sameDevice,
    onClose,
  })
  cleanups.push(() => {
    close()
    trigger.remove()
    engine.destroy()
  })
  const dialog = document.querySelector<HTMLDialogElement>('.sigil-layer-type-dialog')!
  const preset = dialog.querySelector('select')!
  const apply = dialog.querySelector<HTMLButtonElement>('[type="submit"]')!
  expect(preset.querySelector<HTMLOptionElement>('[value="display"]')!.disabled).toBe(true)
  preset.value = 'custom'
  preset.dispatchEvent(new Event('change'))
  const size = dialog.querySelector<HTMLInputElement>('input[placeholder="1.25rem"]')!
  const height = dialog.querySelector<HTMLInputElement>('input[placeholder="1.45"]')!
  height.value = '1.5'
  size.value = '40px'
  size.dispatchEvent(new Event('input', { bubbles: true }))
  expect(size.getAttribute('aria-invalid')).toBe('true')
  expect(apply.disabled).toBe(true)
  dialog.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
  expect(engine.canUndo()).toBe(false)
  size.value = '24px'
  size.dispatchEvent(new Event('input', { bubbles: true }))
  expect(apply.disabled).toBe(false)
  sameDevice = false
  dialog.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
  expect(apply.disabled).toBe(true)
  expect(engine.canUndo()).toBe(false)
  sameDevice = true
  engine.update('a', { content: '新內容' })
  dialog.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
  expect(apply.disabled).toBe(true)
  expect(engine.getTree().children?.map((layer) => layer.responsiveStyles)).toEqual([
    undefined,
    undefined,
  ])
  close()
  expect(onClose).toHaveBeenCalledWith(0)
})

it('批次沿用對齊需明確勾選，並使用宿主的通用樣式規則', () => {
  const children: ComponentNode[] = [
    { id: 'source', type: 'text', content: '甲', style: { 'text-align': 'end' } },
    { id: 'target', type: 'text', content: '乙', style: { 'text-align': 'left' } },
  ]
  const engine = createEngine({ doc: { version: 1, root: { id: 'r', type: 'section', children } } })
  const before = engine.getTree()
  const trigger = document.createElement('button')
  document.body.append(trigger)
  const acceptsTypography = vi.fn(() => true)
  const close = openLayerTypographyDialog({
    engine,
    trigger,
    members: children,
    device: 'mobile',
    accepts: acceptsTypography,
    acceptsStyleDeclaration: (property, value) => property !== 'text-align' || value !== 'center',
    isCurrent: () => true,
    onClose: vi.fn(),
  })
  cleanups.push(() => {
    close()
    trigger.remove()
    engine.destroy()
  })
  const dialog = document.querySelector<HTMLDialogElement>('.sigil-layer-type-dialog')!
  const preset = dialog.querySelector('select')!
  const apply = dialog.querySelector<HTMLButtonElement>('[type="submit"]')!
  preset.value = 'custom'
  preset.dispatchEvent(new Event('change'))
  const alignment = dialog.querySelector<HTMLSelectElement>('.sigil-layer-type-alignment select')!
  expect(alignment.querySelector<HTMLOptionElement>('option[value="center"]')!.disabled).toBe(true)
  alignment.value = 'center'
  alignment.dispatchEvent(new Event('input', { bubbles: true }))
  expect(alignment.getAttribute('aria-invalid')).toBe('true')
  expect(apply.disabled).toBe(true)
  expect(engine.getTree()).toBe(before)

  preset.value = 'reference'
  preset.dispatchEvent(new Event('change'))
  const source = dialog.querySelector<HTMLSelectElement>('.sigil-layer-style-reference select')!
  source.value = 'source'
  source.dispatchEvent(new Event('input', { bubbles: true }))
  const checkbox = dialog.querySelector<HTMLInputElement>(
    '[aria-labelledby$="-reference-text-align-name"]',
  )!
  expect(checkbox.checked).toBe(false)
  expect(apply.disabled).toBe(true)
  checkbox.click()
  expect(apply.disabled).toBe(false)
  dialog.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
  expect(engine.getTree().children?.[0]).toBe(before.children?.[0])
  expect(engine.getTree().children?.[1]?.responsiveStyles).toEqual({
    mobile: { 'text-align': 'end' },
  })
  expect(acceptsTypography).not.toHaveBeenCalledWith('text-align', expect.any(String))
  engine.undo()
  expect(engine.getTree()).toBe(before)
})

it('批次使用繼承會清除所選裝置的長寫，保留含簡寫的欄位並一次復原', () => {
  const children: ComponentNode[] = [
    {
      id: 'a',
      type: 'text',
      content: '甲',
      responsiveStyles: {
        tablet: { 'line-height': '1.7' },
        mobile: { 'LINE-HEIGHT': '1.2', color: 'red' },
      },
    },
    {
      id: 'b',
      type: 'text',
      content: '乙',
      responsiveStyles: {
        mobile: {
          font: 'italic 500 20px/1.5 serif',
          'line-height': '1.3',
          'letter-spacing': '1px',
        },
      },
    },
    {
      id: 'c',
      type: 'text',
      content: '丙',
      responsiveStyles: { mobile: { all: 'unset', 'letter-spacing': '.5px' } },
    },
  ]
  const engine = createEngine({ doc: { version: 1, root: { id: 'r', type: 'section', children } } })
  const before = engine.getTree()
  const trigger = document.createElement('button')
  document.body.append(trigger)
  const onClose = vi.fn()
  const close = openLayerTypographyDialog({
    engine,
    trigger,
    members: children,
    device: 'mobile',
    isCurrent: () => true,
    onClose,
  })
  cleanups.push(() => {
    close()
    trigger.remove()
    engine.destroy()
  })
  const dialog = document.querySelector<HTMLDialogElement>('.sigil-layer-type-dialog')!
  const preset = dialog.querySelector('select')!
  preset.value = 'inherit'
  preset.dispatchEvent(new Event('change'))
  const fields = [...dialog.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].filter(
    (input) => !input.closest('[hidden]'),
  )
  fields.find((input) => input.labels?.item(0)?.textContent === '行高')!.click()
  fields.find((input) => input.labels?.item(0)?.textContent === '字距')!.click()
  expect(dialog.querySelector('[role="status"]')?.textContent).toBe('將更新 2 個圖層')
  expect(dialog.querySelector('li:nth-child(2) small')?.textContent).toContain('保留 行高')
  expect(dialog.querySelector('li:nth-child(3) small')?.textContent).toContain('保留 行高、字距')
  expect(engine.getTree()).toBe(before)
  dialog.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
  expect(engine.getTree().children?.map(({ responsiveStyles }) => responsiveStyles)).toEqual([
    { tablet: { 'line-height': '1.7' }, mobile: { color: 'red' } },
    { mobile: { font: 'italic 500 20px/1.5 serif', 'line-height': '1.3' } },
    children[2]!.responsiveStyles,
  ])
  expect(onClose).toHaveBeenCalledExactlyOnceWith(2)
  engine.undo()
  expect(engine.getTree()).toBe(before)
})

it('編輯相同裝置的舊長寫時移到 font 簡寫後；保留字型家族、字型樣式和其他裝置', () => {
  const original = {
    id: 'n',
    type: 'text',
    style: { 'font-size': '20px', font: 'italic bold 18px/1.3 serif', 'letter-spacing': '1px' },
    responsiveStyles: { tablet: { 'font-weight': '400' } },
  }
  const engine = createEngine({ doc: { version: 1, root: original } })
  engine.select('n')
  writeTypography(engine, 'n', 'desktop', { 'font-size': '24px', 'line-height': '1.5' }, true)
  const keys = Object.keys(engine.getTree().style!)
  expect(keys.indexOf('font-size')).toBeGreaterThan(keys.indexOf('font'))
  expect(keys.indexOf('line-height')).toBeGreaterThan(keys.indexOf('font'))
  expect(engine.getTree().style?.font).toBe(original.style.font)
  expect(typographyValues(engine.getTree(), 'tablet')['font-weight'].effective).toBe('400')
  engine.undo()
  expect(engine.getTree()).toBe(original)
  expect(engine.canUndo()).toBe(false)
})

it('流體字級的預覽保留和儲存相同的簡寫宣告順序', () => {
  const original: ComponentNode = {
    id: 'n',
    type: 'text',
    responsiveStyles: {
      mobile: { 'font-size': '20px', font: 'italic 18px serif', 'letter-spacing': '1px' },
    },
  }
  const engine = createEngine({ doc: { version: 1, root: original } })
  engine.select('n')
  const value = 'clamp(18px, 4vw, 28px)'
  const projected = updateNode(original, 'n', fontSizePreviewPatch(original, 'mobile', value))
  writeTypography(engine, 'n', 'mobile', { 'font-size': value }, false)
  expect(Object.entries(projected.responsiveStyles?.mobile ?? {})).toEqual(
    Object.entries(engine.getTree().responsiveStyles?.mobile ?? {}),
  )
  expect(typographyValues(projected, 'mobile')['font-size'].effective).toBe(value)
})
