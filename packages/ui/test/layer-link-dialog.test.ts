import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEngine, createI18n, findNode, type ComponentNode } from '@cluion/sigil-core'
import { editableLink, openLayerLinkDialog } from '../src/layer-link-dialog.js'

const first: ComponentNode = {
  id: 'first',
  type: 'text',
  tagName: 'a',
  content: 'Reserve',
  attributes: { HREF: '#old', target: '_blank' },
}
const second: ComponentNode = {
  id: 'second',
  type: 'button',
  tagName: 'a',
  content: 'Waitlist',
  attributes: { href: '#new' },
}
const section = (id: string, name: string, anchor = id): ComponentNode => ({
  id,
  type: 'section',
  name,
  attributes: { id: anchor },
})
const cleanups: (() => void)[] = []
afterEach(() => {
  for (const clean of cleanups.splice(0)) clean()
})
function setup(...extra: ComponentNode[]) {
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        id: 'page',
        type: 'section',
        children: [first, second, section('checkout', 'Checkout', 'new'), ...extra],
      },
    },
  })
  engine.select(first.id)
  const trigger = document.createElement('button')
  document.body.append(trigger)
  const onClose = vi.fn()
  const i18n = createI18n({ en: {}, zh: {} }, 'en')
  const close = openLayerLinkDialog({
    engine,
    trigger,
    anchor: first.id,
    links: [editableLink(first)!, editableLink(second)!],
    onClose,
    i18n,
  })
  cleanups.push(() => {
    close()
    trigger.remove()
    engine.destroy()
  })
  const dialog = document.querySelector<HTMLDialogElement>('.sigil-layer-link-dialog')!
  const [mode, targets] = dialog.querySelectorAll('select') as NodeListOf<HTMLSelectElement>
  const address = dialog.querySelector('input')!
  const apply = dialog.querySelector<HTMLButtonElement>('button[type=submit]')!
  const cancel = [...dialog.querySelectorAll('button')].find(
    (button) => button.textContent === 'Cancel',
  )!
  const status = dialog.querySelector('[role=status]')!
  function set(control: HTMLSelectElement | HTMLInputElement, value: string) {
    control.value = value
    control.dispatchEvent(new Event(control === address ? 'input' : 'change'))
  }
  function submit() {
    dialog.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
  }
  return {
    engine,
    trigger,
    onClose,
    dialog,
    mode: mode!,
    targets: targets!,
    address,
    apply,
    cancel,
    status,
    set,
    submit,
    i18n,
  }
}

describe('批次修改連結對話框', () => {
  it('只寫入需要更新的連結，保留屬性大小寫、未修改連結與原焦點', () => {
    const { engine, trigger, onClose, dialog, address, status, set, submit } = setup()
    const before = engine.getTree()
    expect(document.activeElement).toBe(address)
    expect(dialog.querySelector('details')?.textContent).toContain('#old')
    set(address, '#new')
    expect(status.querySelector('p')?.textContent).toBe('1 link will change')
    expect(status.querySelector('code')?.textContent).toBe('#new')
    submit()
    expect(findNode(engine.getTree(), first.id)?.attributes).toEqual({
      HREF: '#new',
      target: '_blank',
    })
    expect(findNode(engine.getTree(), second.id)).toBe(second)
    expect(onClose).toHaveBeenCalledOnce()
    expect(onClose).toHaveBeenCalledWith(1)
    expect(document.activeElement).toBe(trigger)
    engine.undo()
    expect(engine.getTree()).toBe(before)
  })

  it('只提供唯一且在所選連結使用裝置上都可見的錨點', () => {
    const { mode, targets, status, apply, set } = setup(
      section('duplicated-1', 'Duplicated section', 'duplicate'),
      section('duplicated-2', 'Conflicting section', 'duplicate'),
      { ...section('mobile', 'Mobile only'), hiddenOn: ['desktop', 'tablet'] },
      {
        ...section('hidden', 'Hidden container'),
        style: { display: 'none' },
        children: [section('nested', 'Nested hidden section')],
      },
      {
        id: 'template',
        type: 'section',
        tagName: 'template',
        children: [section('inside', 'In template')],
      },
    )
    set(mode, 'section')
    expect([...targets.options].map((option) => option.value)).toEqual(['', 'new'])
    expect(apply.disabled).toBe(true)
    set(targets, 'new')
    expect(status.textContent).toContain('#new')
    expect(apply.disabled).toBe(false)
  })

  it('文件自訂基礎網址時不會將其他頁面的片段當作本頁區段', () => {
    const { mode, address, status, apply, set } = setup({
      id: 'base',
      type: 'element',
      tagName: 'base',
      attributes: { href: 'https://example.com/other' },
    })
    set(address, '#new')
    expect(apply.disabled).toBe(true)
    set(mode, 'section')
    expect(status.textContent).toContain('No page sections are available')
    expect(apply.disabled).toBe(true)
  })

  it('從網址或區段搜尋顯示受影響的裝置和連結數，維持套用限制', () => {
    const { dialog, address, targets, status, mode, apply, set } = setup({
      ...section('desktop', 'Desktop schedule'),
      hiddenOn: ['mobile'],
    })
    set(address, '#desktop')
    expect(status.textContent).toBe('This section is hidden · Mobile (2 links)')
    expect(apply.disabled).toBe(true)
    set(mode, 'section')
    const search = dialog.querySelector<HTMLInputElement>('input[type=search]')!
    search.value = 'desktop schedule'
    search.dispatchEvent(new Event('input'))
    expect([...targets.options].map(({ value }) => value)).toEqual([''])
    const unavailable = dialog.querySelector<HTMLDetailsElement>(
      '.sigil-layer-link-section-picker details',
    )!
    expect(unavailable.open).toBe(true)
    expect(unavailable.textContent).toContain('Desktop schedule · #desktop')
    expect(unavailable.textContent).toContain('Mobile (2 links)')
    expect(apply.disabled).toBe(true)
  })

  it('切換類型與語系時保留草稿，並預覽電話格式', () => {
    const { engine, mode, address, apply, status, set, submit, i18n } = setup()
    set(address, 'https://example.com/new')
    set(mode, 'tel')
    set(address, '+886 (2) 2345-6789')
    expect(status.textContent).toContain('tel:+886223456789')
    set(mode, 'url')
    expect(address.value).toBe('https://example.com/new')
    set(mode, 'tel')
    i18n.setLocale('zh')
    expect(apply.textContent).toBe('套用目的地')
    expect(address.value).toBe('+886 (2) 2345-6789')
    submit()
    expect(findNode(engine.getTree(), second.id)?.attributes?.href).toBe('tel:+886223456789')
  })

  it('預覽期間如果圖層被鎖定，停止整批修改並將焦點移到取消', () => {
    const { engine, mode, targets, status, apply, cancel, onClose, set, submit } = setup()
    set(mode, 'section')
    set(targets, 'new')
    expect(apply.disabled).toBe(false)
    engine.update(first.id, { locked: true })
    const current = engine.getTree()
    expect(status.textContent).toContain('The page or selection changed.')
    expect(apply.disabled).toBe(true)
    expect(document.activeElement).toBe(cancel)
    submit()
    expect(engine.getTree()).toBe(current)
    cancel.click()
    expect(onClose).toHaveBeenCalledWith(0)
  })
})
