import { createEngine, createI18n, type ComponentNode } from '@cluion/sigil-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createInspector, type InspectorOptions } from '../src/inspector.js'
import { createStyleTransfer } from '../src/style-transfer.js'
import * as presetStore from '../src/style-presets.js'

const dispose: Array<() => void> = []
afterEach(() => {
  for (const fn of dispose.splice(0)) fn()
})

const source: ComponentNode = {
  id: 'source',
  name: '活動卡',
  type: 'section',
  style: {
    color: 'navy',
    'font-size': '1.5rem',
    padding: '24px',
    display: 'grid',
    '--BrandShade': 'teal',
  },
  responsiveStyles: { mobile: { padding: '12px', color: 'teal' } },
}
function fixture(
  nodes: ComponentNode[] = [source, { id: 'a', type: 'text' }, { id: 'b', type: 'button' }],
  options: InspectorOptions = {},
) {
  const engine = createEngine({
    doc: { version: 1, root: { id: 'page', type: 'section', children: nodes } },
  })
  const container = document.createElement('div')
  document.body.append(container)
  const i18n = createI18n(
    {
      zh: {},
      en: {
        'style.transfer_scope': 'Styles to apply',
        'style.transfer_selected': '{selected} of {total} selected',
        'style.transfer_group.appearance': 'Appearance',
      },
    },
    'zh',
  )
  const inspector = createInspector(engine, container, { i18n, ...options })
  dispose.push(() => {
    inspector.destroy()
    engine.destroy()
    container.remove()
  })
  engine.select(nodes[0]!.id)
  container.querySelector<HTMLButtonElement>('[role=tab][id$="-style"]')!.click()
  const button = (id: string) =>
    container.querySelector<HTMLButtonElement>('[data-style-transfer="' + id + '"]')!
  const groups = () => container.querySelector<HTMLElement>('.sigil-style-transfer-groups')!
  const list = () => Array.from(groups().querySelectorAll<HTMLInputElement>('input'))
  const scope = () => container.querySelector<HTMLElement>('.sigil-style-transfer-scope')!
  const count = () => container.querySelector('.sigil-style-transfer-count')!.textContent
  return { engine, inspector, i18n, container, button, groups, list, scope, count }
}
describe('selective style transfer', () => {
  it('blocks the previous clipboard while a selected preset is loading and releases it on failure or a device change', async () => {
    const frame = document.createElement('iframe')
    const host = document.createElement('div')
    host.className = 'sigil-canvas-host'
    host.append(frame)
    document.body.append(host)
    dispose.push(() => host.remove())
    const create = vi.spyOn(presetStore, 'createStylePresets')
    dispose.push(() => create.mockRestore())
    const prepare = vi.fn()
    const h = fixture([source, { id: 'target', type: 'text', style: { color: 'gold' } }], {
      canvasFrame: frame,
      prepareStyleBrush: prepare,
      stylePresetStorageKey: false,
    })
    const store = create.mock.results.at(-1)!.value!
    await store.add('報名卡配色', 'desktop', { color: 'teal' })
    const preset = store.list()[0]!
    const read = vi.spyOn(store, 'get')
    h.button('copy').click()
    h.engine.select('target')
    const toggle = () => h.container.querySelector<HTMLButtonElement>('.sigil-preset-toggle')!
    const load = () => h.container.querySelector<HTMLButtonElement>('.sigil-preset-load')!
    const clipboard = () => h.container.querySelector('.sigil-style-transfer-source')!.textContent
    const tools = ['copy', 'apply', 'batch', 'brush']
    function expectBusy(busy: boolean) {
      for (const tool of tools) expect(h.button(tool).disabled, tool).toBe(busy)
    }
    function startRead() {
      let resolve!: (value: presetStore.StylePreset | undefined) => void
      let reject!: (error: Error) => void
      read.mockReturnValueOnce(
        new Promise((done, failed) => {
          resolve = done
          reject = failed
        }),
      )
      load().focus()
      load().click()
      expectBusy(true)
      return { resolve, reject }
    }
    toggle().click()
    expect(h.button('brush').hidden).toBe(false)
    const stale = startRead()
    h.inspector.setDevice('mobile')
    expectBusy(false)
    const failed = startRead()
    stale.resolve(preset)
    await Promise.resolve()
    expectBusy(true)
    failed.reject(new Error('storage unavailable'))
    await vi.waitFor(() => expectBusy(false))
    expect(h.container.querySelector('.sigil-preset-panel [role=status]')?.textContent).toContain(
      '無法存取',
    )
    expect(clipboard()).toContain('活動卡')
    const last = startRead()
    for (const tool of tools) h.button(tool).dispatchEvent(new Event('click'))
    expect(prepare).not.toHaveBeenCalled()
    expect(document.querySelector('.sigil-style-target-dialog')).toBeNull()
    expect(h.engine.canUndo()).toBe(false)
    expect(clipboard()).toContain('活動卡')
    last.resolve(preset)
    await vi.waitFor(() => expect(clipboard()).toContain('已載入樣式預設「報名卡配色」'))
    expectBusy(false)
    expect(document.activeElement).toBe(h.button('apply'))
    h.button('apply').click()
    expect(h.engine.getTree().children![1]!.responsiveStyles).toEqual({ mobile: { color: 'teal' } })
  })

  it('respects a parent locked after choosing a single style target', () => {
    const h = fixture([
      source,
      { id: 'section', type: 'section', children: [{ id: 'child', type: 'text' }] },
    ])
    h.button('copy').click()
    h.engine.select('child')
    const before = h.engine.getTree().children![1]!.children![0]
    h.engine.update('section', { locked: true })
    expect(h.button('apply').disabled).toBe(true)
    h.button('apply').click()
    expect(h.engine.getTree().children![1]!.children![0]).toBe(before)
    h.engine.update('section', { locked: false })
    expect(h.button('apply').disabled).toBe(false)
    h.button('apply').click()
    expect(h.engine.getTree().children![1]!.children![0]!.style?.color).toBe('navy')
  })
  it('keeps the batch picker through an inspector refresh and returns focus to the live action', async () => {
    const h = fixture()
    expect(h.button('batch').hidden).toBe(true)
    h.button('copy').click()
    const previous = h.button('batch')
    previous.click()
    const dialog = document.querySelector<HTMLDialogElement>('.sigil-style-target-dialog')!
    dialog.querySelector<HTMLInputElement>('input[value="a"]')!.click()
    h.i18n.setLocale('en')
    await Promise.resolve()
    expect(previous.isConnected).toBe(false)
    expect(dialog.open).toBe(true)
    expect(dialog.querySelector<HTMLInputElement>('input[value="a"]')!.checked).toBe(true)
    dialog.querySelector<HTMLButtonElement>('.sigil-style-target-apply')!.click()
    expect(dialog.isConnected).toBe(false)
    expect(document.activeElement).toBe(h.button('batch'))
    expect(h.engine.getTree().children?.[1]?.style?.color).toBe('navy')
    expect(h.container.querySelector('.sigil-style-transfer-status')!.textContent).toContain('1')
  })

  it('rejects a pending batch if its editing context changes before confirmation', async () => {
    const h = fixture()
    h.button('copy').click()
    h.button('batch').click()
    const dialog = document.querySelector<HTMLDialogElement>('.sigil-style-target-dialog')!
    dialog.querySelector<HTMLInputElement>('input[value="a"]')!.click()
    h.inspector.setDevice('mobile')
    dialog.querySelector<HTMLButtonElement>('.sigil-style-target-apply')!.click()
    await Promise.resolve()
    expect(dialog.isConnected).toBe(false)
    expect(h.engine.canUndo()).toBe(false)
    h.button('batch').click()
    expect(document.querySelector('.sigil-style-target-dialog[open]')).toBeTruthy()
    h.engine.select(null)
    await Promise.resolve()
    expect(document.querySelector('.sigil-style-target-dialog')).toBeNull()
  })

  it('uses the checkbox in the mounting document when the SDK controls are embedded in another frame', () => {
    const h = fixture()
    const frame = document.createElement('iframe')
    document.body.append(frame)
    const mount = frame.contentDocument!.body
    const transfer = createStyleTransfer(h.engine)
    try {
      transfer.mount(mount, source, 'desktop')
      mount.querySelector<HTMLButtonElement>('[data-style-transfer=copy]')!.click()
      mount.querySelector<HTMLButtonElement>('[data-style-transfer=scope]')!.click()
      mount.querySelector<HTMLInputElement>('[data-style-group=spacing]')!.click()
      expect(mount.querySelector('.sigil-style-transfer-count')?.textContent).toBe('已選 4/5 類')
    } finally {
      transfer.destroy()
      frame.remove()
    }
  })
  it('exposes only groups present in the copied breakpoint and resets every group on another copy', () => {
    const h = fixture([
      {
        id: 'a',
        type: 'text',
        style: { color: 'navy', 'font-weight': '700' },
        responsiveStyles: { mobile: { display: 'grid' } },
      },
    ])
    expect(h.scope().hidden).toBe(true)
    h.button('copy').click()
    expect(h.scope().hidden).toBe(false)
    expect(h.groups().hidden).toBe(true)
    expect(h.button('scope').getAttribute('aria-controls')).toBe(h.groups().id)
    expect(h.button('scope').getAttribute('aria-expanded')).toBe('false')
    h.button('scope').click()
    expect(h.count()).toBe('已選 2/2 類')
    expect(h.list().map((c) => c.labels?.[0]?.textContent)).toEqual(['外觀', '文字排版'])
    h.list()[0]!.click()
    expect(h.count()).toBe('已選 1/2 類')
    h.inspector.setDevice('mobile')
    expect(h.list().map((c) => c.checked)).toEqual([false, true])
    h.button('copy').click()
    expect(h.list().map((c) => c.dataset.styleGroup)).toEqual([
      'appearance',
      'typography',
      'layout',
    ])
    expect(h.list().every((c) => c.checked)).toBe(true)
    expect(h.engine.canUndo()).toBe(false)
  })
  it('applies only appearance to consecutive targets in one step each, preserving content and other device layers', () => {
    const original = {
      id: 'a',
      type: 'text',
      content: 'Sign up',
      attributes: { id: 'form' },
      style: { padding: '2px', display: 'inline', 'font-size': '14px', '--BrandShade': 'pink' },
      responsiveStyles: { tablet: { display: 'block' } },
    }
    const h = fixture([source, original, { id: 'b', type: 'button', style: { padding: '8px' } }])
    h.inspector.setDevice('mobile')
    h.button('copy').click()
    h.button('scope').click()
    expect(h.list().map((c) => c.dataset.styleGroup)).toEqual([
      'appearance',
      'typography',
      'spacing',
      'layout',
      'other',
    ])
    for (const c of h.list().slice(1)) c.click()
    expect(h.count()).toBe('已選 1/5 類')
    h.engine.select('a')
    h.inspector.setDevice('tablet')
    const before = h.engine.getTree()
    h.button('apply').focus()
    h.button('apply').click()
    expect(document.activeElement).toBe(h.button('apply'))
    expect(h.engine.getTree().children![1]).toEqual({
      ...original,
      responsiveStyles: { tablet: { display: 'block', color: 'teal' } },
    })
    expect(h.engine.getHistory().entries).toHaveLength(2)
    h.button('apply').click()
    expect(h.engine.getHistory().entries).toHaveLength(2)
    expect(h.container.querySelector('.sigil-style-transfer-status')?.textContent).toBe(
      '樣式已相同',
    )
    h.engine.select('b')
    h.inspector.setDevice('desktop')
    h.button('apply').click()
    expect(h.engine.getTree().children![2]!.style).toEqual({ padding: '8px', color: 'teal' })
    expect(h.engine.getHistory().entries).toHaveLength(3)
    h.engine.undo()
    h.engine.undo()
    expect(h.engine.getTree()).toBe(before)
    h.engine.redo()
    h.engine.redo()
    expect(h.engine.getTree().children![2]!.style?.color).toBe('teal')
  })
  it('retains the focused checkbox and selected scope through locale, Undo and device changes; an empty scope cannot write', () => {
    const h = fixture()
    h.button('copy').click()
    h.button('scope').click()
    h.engine.select('a')
    const old = h.list()[0]!
    h.list().forEach((c) => c.click())
    old.focus()
    expect(h.button('apply').disabled).toBe(true)
    h.button('apply').dispatchEvent(new Event('click'))
    expect(h.engine.canUndo()).toBe(false)
    h.i18n.setLocale('en')
    expect(h.count()).toBe('0 of 5 selected')
    expect(document.activeElement).toBe(h.list()[0])
    expect(h.list()[0]?.labels?.[0]?.textContent).toBe('Appearance')
    h.inspector.setDevice('tablet')
    expect(document.activeElement).toBe(h.list()[0])
    expect(h.button('apply').disabled).toBe(true)
    old.click()
    expect(h.button('apply').disabled).toBe(true)
    h.list()[0]!.click()
    h.engine.update('a', { name: 'changed' })
    h.engine.undo()
    expect(document.activeElement).toBe(h.list()[0])
    expect(h.count()).toBe('1 of 5 selected')
    h.button('scope').focus()
    h.button('scope').click()
    expect(h.groups().hidden).toBe(true)
    expect(h.button('scope').getAttribute('aria-expanded')).toBe('false')
    expect(h.button('apply').disabled).toBe(false)
  })
  it('writes included declarations after conflicting shorthands and preserves the original declaration order on Undo', () => {
    const h = fixture([
      { id: 'source', type: 'section', style: { 'padding-left': '5px', color: 'navy' } },
      {
        id: 'target',
        type: 'section',
        style: { 'padding-left': '5px', padding: '2px', color: 'olive' },
      },
    ])
    h.button('copy').click()
    h.button('scope').click()
    h.list()[0]!.click()
    h.engine.select('target')
    const before = h.engine.getTree()
    const update = vi.spyOn(h.engine, 'update')
    h.button('apply').click()
    expect(update).toHaveBeenCalledWith('target', {
      style: { 'padding-left': '5px' },
      appendStyleDeclarations: true,
    })
    expect(Object.keys(h.engine.getTree().children![1]!.style!)).toEqual([
      'padding',
      'color',
      'padding-left',
    ])
    h.button('apply').click()
    expect(update).toHaveBeenCalledTimes(1)
    h.engine.undo()
    expect(h.engine.getTree()).toBe(before)
  })

  it('derives mixed groups from exact declarations and keeps the property focus after a device change', () => {
    const h = fixture([
      {
        id: 'source',
        type: 'section',
        style: { 'background-color': 'navy', 'border-radius': '8px' },
      },
      {
        id: 'target',
        type: 'section',
        style: { 'background-color': 'orange', 'border-radius': '20px' },
      },
    ])
    h.button('copy').click()
    h.engine.select('target')
    h.button('scope').click()
    const details = h.container.querySelector<HTMLDetailsElement>(
      '.sigil-style-transfer-declarations',
    )!
    details.open = true
    details.dispatchEvent(new Event('toggle'))
    const radius = () =>
      h.container.querySelector<HTMLInputElement>('[data-style-declaration="border-radius"]')!
    const spacing = () =>
      h.container.querySelector<HTMLInputElement>('[data-style-declaration="background-color"]')!
    expect(radius().closest('label')?.textContent).toContain('目前 20px')
    radius().focus()
    radius().click()
    expect(h.list()[0]!.indeterminate).toBe(true)
    h.inspector.setDevice('mobile')
    expect(document.activeElement).toBe(radius())
    expect(radius().checked).toBe(false)
    spacing().click()
    expect(h.button('apply').disabled).toBe(true)
    expect(h.button('batch').disabled).toBe(true)
    spacing().click()
    h.button('apply').click()
    expect(h.engine.getTree().children![1]!.responsiveStyles).toEqual({
      mobile: { 'background-color': 'navy' },
    })
    h.list()[0]!.click()
    expect(radius().checked).toBe(true)
    expect(h.list()[0]!.indeterminate).toBe(false)
  })
})
