import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createEngine,
  createI18n,
  createTypeRegistry,
  type ComponentNode,
  type Engine,
  type RichTextResolver,
} from '@cluion/sigil-core'
import {
  canUngroupComponent,
  readUngroupScope,
  presentationSnapshot,
  ungroupComponents,
} from '../src/ungroup-components.js'
import { openUngroupDialog } from '../src/ungroup-dialog.js'

const heading: ComponentNode = {
  id: 'heading',
  name: '標題',
  type: 'text',
  tagName: 'h2',
  content: '來參加',
  attributes: { id: 'signup' },
}
const link: ComponentNode = {
  id: 'link',
  name: '報名',
  type: 'text',
  tagName: 'a',
  attributes: { href: '#signup' },
  style: { color: 'navy' },
}
function box(children = [heading, link]): ComponentNode {
  return { id: 'box', type: 'column', name: '活動卡片', children }
}
function page(wrapper = box()): ComponentNode {
  return {
    id: 'page',
    name: '活動頁',
    type: 'section',
    children: [{ id: 'intro', type: 'text' }, wrapper, { id: 'outro', type: 'section' }],
  }
}
const cleanups: (() => void)[] = []
afterEach(() => {
  while (cleanups.length) cleanups.pop()?.()
})
function setup(
  wrapper = box(),
  richText?: Pick<RichTextResolver, 'supports'>,
  canSelectChildren?: () => boolean,
) {
  const engine = createEngine({ doc: { version: 1, root: page(wrapper) } })
  engine.select('box')
  const i18n = createI18n({ zh: {}, en: { 'ungroup.parent': 'Parent layer' } }, 'zh')
  const trigger = document.createElement('button')
  document.body.append(trigger)
  trigger.focus()
  const onClose = vi.fn()
  const close = openUngroupDialog({
    engine,
    id: 'box',
    trigger,
    i18n,
    richText,
    canSelectChildren,
    onClose,
  })
  cleanups.push(() => {
    close()
    trigger.remove()
    engine.destroy()
  })
  const dialog = document.querySelector<HTMLDialogElement>('.sigil-ungroup-dialog')!
  const cancel = dialog.querySelector<HTMLButtonElement>('button')!
  const confirm = dialog.querySelector<HTMLButtonElement>('.sigil-ungroup-confirm')!
  return { engine, i18n, onClose, close, trigger, dialog, cancel, confirm }
}
function key(el: HTMLElement, k: string, shiftKey = false) {
  el.dispatchEvent(
    new KeyboardEvent('keydown', { key: k, shiftKey, bubbles: true, cancelable: true }),
  )
}
describe('解除容器的範圍與確認', () => {
  it('保留可合法升層的直接子元件與其整個分支，套用 registry 和宿主管理的結構邊界', () => {
    const sealed: ComponentNode = { id: 'sealed', type: 'section', locked: true }
    const nested = {
      ...box([{ id: 'inner', type: 'section', children: [sealed] }]),
      className: 'columns',
      responsiveStyles: { mobile: { display: 'grid' } },
    }
    expect(readUngroupScope(page(nested), 'box')).toMatchObject({
      parent: { id: 'page' },
      hasStyles: true,
    })
    expect(canUngroupComponent(page(), 'page')).toBe(false)
    expect(canUngroupComponent(page({ ...box(), tagName: 'article' }), 'box')).toBe(false)
    for (const wrapper of [
      { ...box(), content: ' ' },
      { ...box(), attributes: { ID: 'anchor' } },
      { ...box(), attributes: { 'aria-label': 'related' } },
      { ...box(), responsiveStyles: { tablet: { display: 'none' } } },
      box([sealed]),
      box([{ id: 'item', type: 'custom', tagName: 'li' }]),
    ])
      expect(canUngroupComponent(page(wrapper), 'box')).toBe(false)
    expect(
      canUngroupComponent(
        page(box([{ id: 'item', type: 'slot' }])),
        'box',
        undefined,
        createTypeRegistry({ slot: { tagName: 'td' } }),
      ),
    ).toBe(false)
    for (const at of ['page', 'box', 'heading'])
      expect(canUngroupComponent(page(), 'box', { supports: (node) => node.id === at })).toBe(false)
    for (const ancestor of [
      { locked: true },
      { hidden: true },
      { attributes: { inert: '' } },
      { tagName: 'table' },
    ]) {
      expect(canUngroupComponent({ ...page(), ...ancestor }, 'box')).toBe(false)
    }
    expect(
      canUngroupComponent(page(nested), 'box', { supports: (node) => node.id === 'sealed' }),
    ).toBe(true)
  })
  it('取消預設焦點、鍵盤迴圈、雙語與預覽均不改文件；僅外層樣式需要提示', () => {
    const ui = setup()
    const original = ui.engine.getTree()
    expect(document.activeElement).toBe(ui.cancel)
    expect(ui.dialog.querySelector('[role=status]')?.textContent).toContain('2 個子元件標題 · 報名')
    expect(ui.dialog.querySelector('dl')?.textContent).toContain('容器活動卡片父層活動頁')
    expect(ui.dialog.querySelector<HTMLElement>('.sigil-ungroup-impact')?.hidden).toBe(true)
    ui.i18n.setLocale('en')
    expect(ui.dialog.querySelector('dl')?.textContent).toContain('Parent layer')
    expect(ui.confirm.textContent).toBe('Ungroup container')
    key(ui.cancel, 'Tab', true)
    expect(document.activeElement).toBe(ui.confirm)
    key(ui.confirm, 'Tab')
    expect(document.activeElement).toBe(ui.cancel)
    key(ui.cancel, 'Escape')
    expect(ui.dialog.isConnected).toBe(false)
    expect(ui.engine.getTree()).toBe(original)
    expect(ui.engine.canUndo()).toBe(false)
    expect(ui.onClose).toHaveBeenCalledExactlyOnceWith(undefined)
    expect(document.activeElement).toBe(ui.trigger)
  })
  it('範圍顯示首尾，解除有樣式的容器選第一個孩子，單次復原恢復整個文件與選取', () => {
    const inner = [
      heading,
      ...Array.from({ length: 10 }, (_, i): ComponentNode => ({
        id: 'a' + i,
        type: 'image',
        name: '照片 ' + i,
      })),
      link,
    ]
    const ui = setup({ ...box(inner), attributes: { CLASS: 'hero' } })
    const before = ui.engine.getTree()
    expect(ui.dialog.querySelector('[role=status]')?.textContent).toContain(
      '12 個子元件標題 · … · 報名',
    )
    expect(ui.dialog.querySelector<HTMLElement>('.sigil-ungroup-impact')?.hidden).toBe(false)
    ui.confirm.click()
    expect(ui.onClose).toHaveBeenCalledExactlyOnceWith('heading')
    expect(ui.engine.getTree().children?.slice(1, -1)).toEqual(inner)
    expect(ui.engine.getTree().children?.[1]).toBe(before.children![1]!.children![0])
    expect(ui.engine.getSelection()).toBe('heading')
    ui.engine.undo()
    expect(ui.engine.getTree()).toEqual(before)
    expect(ui.engine.canUndo()).toBe(false)
    expect(ui.engine.getSelection()).toBe('box')
  })
  it('勾選後以實際升層順序交接多選，解除仍只佔一步復原', () => {
    const ui = setup(box(), undefined, () => true)
    const before = ui.engine.getTree()
    const checkbox = ui.dialog.querySelector<HTMLInputElement>('input[type=checkbox]')!
    expect(checkbox.disabled).toBe(false)
    expect(checkbox.checked).toBe(false)
    ui.confirm.focus()
    key(ui.confirm, 'Tab')
    expect(document.activeElement).toBe(checkbox)
    key(checkbox, 'Tab', true)
    expect(document.activeElement).toBe(ui.confirm)
    checkbox.click()
    expect(ui.engine.getTree()).toBe(before)
    ui.confirm.click()
    expect(ui.onClose).toHaveBeenCalledExactlyOnceWith('heading', {
      root: ui.engine.getTree(),
      ids: ['heading', 'link'],
    })
    ui.engine.undo()
    expect(ui.engine.getTree()).toEqual(before)
    expect(ui.engine.getSelection()).toBe('box')
    expect(ui.engine.canUndo()).toBe(false)
  })
  it.each(['member', 'reorder', 'parent', 'hidden'])(
    '確認前檢查變更過的 %s 並拒絕舊範圍',
    async (kind) => {
      const ui = setup()
      if (kind === 'member') ui.engine.insert('box', { id: 'extra', type: 'text' })
      if (kind === 'reorder') ui.engine.move('link', 'box', 0)
      if (kind === 'parent') ui.engine.move('box', 'outro')
      if (kind === 'hidden') ui.engine.update('box', { hidden: true })
      const before = ui.engine.getTree()
      ui.confirm.click()
      await Promise.resolve()
      expect(ui.dialog.querySelector('[role=alert]')?.textContent).toContain('重新確認範圍')
      expect(ui.confirm.disabled).toBe(true)
      expect(ui.onClose).not.toHaveBeenCalled()
      expect(ui.engine.getTree()).toBe(before)
    },
  )
  it('列出實際失去的排列、背景、內距、裝置與樣式類別，保留未知 CSS 名稱且限制清單長度', () => {
    const ui = setup({
      ...box(),
      attributes: { class: 'card', style: 'background-color: teal' },
      className: 'feature',
      style: {
        display: 'flex',
        'flex-flow': 'row wrap',
        padding: '1rem',
        transform: 'scale(1)',
        opacity: '.8',
        color: 'navy',
        width: '20rem',
        height: '10rem',
        'max-width': '100%',
      },
      responsiveStyles: { tablet: { 'flex-direction': 'column' }, mobile: { display: 'grid' } },
    })
    const list = ui.dialog.querySelector('.sigil-ungroup-impact ul')!
    expect(list.children.length).toBeLessThanOrEqual(7)
    expect(list.textContent).toContain('水平排列')
    expect(list.textContent).toContain('背景')
    expect(list.textContent).toContain('內距')
    expect(list.textContent).toContain('平板 · 垂直排列')
    expect(list.textContent).toContain('手機 · 格線排列')
    expect(list.textContent).toContain('樣式類別 · feature, card')
    expect(list.textContent).toContain('另有 6 項')
    ui.i18n.setLocale('en')
    expect(list.textContent).toContain('Tablet · Vertical layout')
    expect(list.textContent).toContain('Mobile · Grid layout')
    expect(list.textContent).toContain('6 more')
    ui.close()
    const other = setup({ ...box(), style: { 'max-inline-size': '18rem' } })
    expect(other.dialog.querySelector('.sigil-ungroup-impact li')?.textContent).toBe(
      'max-inline-size',
    )
  })
  it('確認時外層樣式有變即先更新摘要，待作者再次確認才套用', async () => {
    const ui = setup({ ...box(), style: { display: 'flex', 'flex-direction': 'row' } })
    ui.engine.update('box', { style: { 'flex-direction': 'column', padding: '16px' } })
    const before = ui.engine.getTree()
    ui.confirm.click()
    await Promise.resolve()
    expect(ui.engine.getTree()).toBe(before)
    expect(ui.dialog.querySelector('[role=alert]')?.textContent).toContain('樣式已更新')
    expect(ui.dialog.querySelector('.sigil-ungroup-impact ul')?.textContent).toContain('垂直排列')
    expect(ui.dialog.querySelector('.sigil-ungroup-impact ul')?.textContent).toContain('內距')
    expect(ui.dialog.querySelector('.sigil-ungroup-impact ul')?.textContent).not.toContain(
      '水平排列',
    )
    expect(ui.confirm.disabled).toBe(false)
    ui.confirm.click()
    expect(ui.engine.getSelection()).toBe('heading')
    expect(ui.dialog.isConnected).toBe(false)
  })
  it('宿主先切換選取或關閉編輯區後無法繼續確認', () => {
    const selected = setup()
    selected.engine.select('intro')
    expect(selected.dialog.isConnected).toBe(false)
    expect(selected.engine.getSelection()).toBe('intro')
    const inert = setup()
    inert.trigger.setAttribute('inert', '')
    inert.confirm.click()
    expect(inert.dialog.isConnected).toBe(false)
    expect(inert.engine.canUndo()).toBe(false)
  })
  it('相容引擎使用單筆父層更新；同步宿主另選其他元件後尊重其選取', () => {
    for (const hostSelects of [true, false]) {
      const engine = createEngine({ doc: { version: 1, root: page() } })
      engine.select('box')
      const update = vi.fn(engine.update)
      const legacy: Engine = { ...engine, unwrapChildren: undefined, update }
      if (hostSelects)
        engine.subscribe((event) => {
          if (event.type === 'patch') engine.select('outro')
        })
      const first = ungroupComponents(legacy, 'box', {
        parentId: 'page',
        ids: ['heading', 'link'],
        presentation: presentationSnapshot(box()),
      })
      expect(first).toBe(hostSelects ? null : 'heading')
      expect(engine.getSelection()).toBe(hostSelects ? 'outro' : 'heading')
      expect(update).toHaveBeenCalledOnce()
      engine.undo()
      expect(engine.getTree()).toEqual(page())
      expect(engine.canUndo()).toBe(false)
      engine.destroy()
    }
  })
  it('宿主在確認前一度無法讀取，仍可重試；已異動才拋錯時停用重送', () => {
    const supports = vi.fn(() => false)
    const ui = setup(box(), { supports })
    supports.mockImplementationOnce(() => {
      throw new Error('internal-state')
    })
    ui.confirm.click()
    expect(ui.dialog.querySelector('[role=alert]')?.textContent).toContain('再試一次')
    expect(ui.dialog.textContent).not.toContain('internal-state')
    expect(ui.engine.canUndo()).toBe(false)
    const stop = ui.engine.subscribe((event) => {
      if (event.type === 'tree') throw new Error('internal-write')
    })
    ui.confirm.click()
    stop()
    expect(ui.confirm.disabled).toBe(true)
    expect(ui.dialog.querySelector('[role=alert]')?.textContent).toContain('確認畫布')
    const history = ui.engine.getHistory()
    ui.confirm.click()
    expect(ui.engine.getHistory()).toEqual(history)
  })
})
