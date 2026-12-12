import { afterEach, expect, it, vi } from 'vitest'
import { createEngine, createRenderer, type ComponentNode } from '@cluion/sigil-core'
import { createStyleChangesPreviewFrame } from '../src/style-transfer-preview-frame.js'
import {
  applyStyleTransferTargets,
  collectStyleTransferUpdates,
  type StyleTransferSnapshot,
} from '../src/style-transfer-targets.js'

const cleanup: Array<() => void> = []
afterEach(() => {
  for (const close of cleanup.splice(0).reverse()) close()
})

function fixture() {
  const target: ComponentNode = {
    id: 'card',
    type: 'text',
    tagName: 'p',
    attributes: { style: 'font-weight:600' },
    style: { padding: '1px', color: 'black' },
    responsiveStyles: {
      tablet: { color: 'purple' },
      mobile: { 'padding-left': '10px', padding: '8px' },
    },
  }
  const root: ComponentNode = {
    id: 'root',
    type: 'section',
    children: [
      { id: 'source', type: 'text', style: { color: 'yellow' } },
      {
        id: 'list',
        type: 'section',
        style: { 'overflow-y': 'auto' },
        children: [target, { id: 'group', type: 'text', content: 'Group' }],
      },
      { id: 'hidden', type: 'text', hiddenOn: ['mobile'] },
      {
        id: 'locked',
        type: 'section',
        locked: true,
        children: [{ id: 'locked-card', type: 'text' }],
      },
      { id: 'other', type: 'text', content: 'Other' },
    ],
  }
  const snapshot: StyleTransferSnapshot = {
    id: 'source',
    name: 'Brand',
    device: 'mobile',
    values: { color: 'navy !important', padding: '12px', 'padding-left': '10px' },
    selected: new Set(['appearance', 'spacing']),
  }
  const ids = new Set(['card', 'hidden', 'locked-card', 'source', 'group'])
  const engine = createEngine({ doc: { version: 1, root } })
  const host = document.createElement('iframe')
  const mount = document.createElement('div')
  document.body.append(host, mount)
  const doc = host.contentDocument!
  const source = createRenderer({ device: 'mobile' })
  source.mount(root, doc.body)
  const input = doc.createElement('input')
  input.value = 'Unsubmitted'
  doc.querySelector('[data-sigil-id=group]')!.append(input)
  const ready = vi.fn()
  Object.defineProperty(host.contentWindow!, 'innerWidth', { configurable: true, value: 437 })
  const preview = createStyleChangesPreviewFrame(mount, {
    canvasFrame: host,
    root,
    device: 'mobile',
    changes: collectStyleTransferUpdates(root, snapshot, 'mobile', ids),
    title: 'Mobile styles',
    onReady: ready,
  })
  cleanup.push(() => {
    preview.destroy()
    source.destroy()
    engine.destroy()
    host.remove()
    mount.remove()
  })
  function node(id: string, frame = preview.frame) {
    return frame.contentDocument!.querySelector<HTMLElement>('[data-sigil-id="' + id + '"]')!
  }
  return { root, host, engine, mount, input, preview, node, ready, ids, snapshot }
}

it('previews exactly the one-step style edit, without changing the model, live controls or history', async () => {
  const { host, engine, input, preview, node, ready, ids, snapshot } = fixture()
  const before = engine.getTree()
  const live = node('card', host)
  const initialCss = live.style.cssText
  const selected = node('card')
  const copiedControl = preview.frame.contentDocument!.querySelector('input')!
  await new Promise<void>((done) => requestAnimationFrame(() => done()))
  expect(ready).toHaveBeenCalledOnce()
  expect(preview.frame.style.width).toBe('437px')
  expect(copiedControl.value).toBe('Unsubmitted')
  expect(copiedControl.disabled).toBe(input.disabled)
  expect(copiedControl.tabIndex).toBe(-1)
  expect(
    copiedControl.dispatchEvent(new Event('beforeinput', { bubbles: true, cancelable: true })),
  ).toBe(false)
  expect(selected.style.color).toBe('navy')
  expect(selected.style.getPropertyPriority('color')).toBe('important')
  expect(selected.style.fontWeight).toBe('600')
  expect(node('hidden').style.display).toBe('none')
  expect(node('locked-card').style.color).toBe('')
  expect(node('other').style.color).toBe('')
  expect(node('source').style.color).toBe('yellow')
  preview.setAfter(false)
  expect(selected.style.color).toBe('purple')
  expect(selected.style.paddingLeft).toBe('8px')
  expect(node('hidden').style.display).toBe('none')
  preview.setAfter(true)
  expect(node('card')).toBe(selected)
  expect(selected.style.paddingLeft).toBe('10px')
  expect(preview.frame.contentDocument!.querySelector('input')).toBe(copiedControl)
  expect(input.value).toBe('Unsubmitted')
  expect(live.style.cssText).toBe(initialCss)
  expect(engine.getTree()).toBe(before)
  expect(engine.canUndo()).toBe(false)
  expect(applyStyleTransferTargets(engine, snapshot, 'mobile', ids)).toBe(3)
  const committed = createRenderer({ device: 'mobile' })
  const actual = document.createElement('div')
  try {
    committed.mount(engine.getTree(), actual)
    expect(actual.querySelector<HTMLElement>('[data-sigil-id=card]')!.style.cssText).toBe(
      selected.style.cssText,
    )
  } finally {
    committed.destroy()
  }
})

it('follows an on-screen card lost to reflow in the page and its scrollable list, without overriding a deliberate pan', () => {
  const { preview, node } = fixture()
  const frame = preview.frame
  const view = frame.closest<HTMLElement>('[role=region]')!
  const doc = frame.contentDocument!
  const page = doc.documentElement
  const list = node('list')
  const card = node('group')
  const preceding = node('card')
  Object.defineProperty(doc, 'scrollingElement', { value: page })
  Object.defineProperties(view, { clientWidth: { value: 437 }, clientHeight: { value: 300 } })
  Object.defineProperties(frame, { clientWidth: { value: 437 }, clientHeight: { value: 300 } })
  Object.defineProperties(list, {
    clientWidth: { value: 420 },
    clientHeight: { value: 100 },
    scrollHeight: { value: 800 },
  })
  Object.defineProperties(page, { clientHeight: { value: 300 }, scrollHeight: { value: 1800 } })
  let afterListTop = 490
  let afterItemOffset = 320
  const after = () => preceding.style.color === 'navy'
  vi.spyOn(list, 'getBoundingClientRect').mockImplementation(
    () => new DOMRect(0, (after() ? afterListTop : 250) - page.scrollTop, 420, 100),
  )
  vi.spyOn(card, 'getBoundingClientRect').mockImplementation(
    () =>
      new DOMRect(
        0,
        list.getBoundingClientRect().top + (after() ? afterItemOffset : 40) - list.scrollTop,
        150,
        25,
      ),
  )
  preview.setFit(false)
  page.scrollTop = 400
  list.scrollTop = 300
  expect(preview.locate('group', { keepScroll: true })).toBe(true)
  const readingY = card.getBoundingClientRect().top
  expect(readingY).toBe(110)
  preview.setAfter(false)
  expect(card.getBoundingClientRect().top).toBe(readingY)
  expect([page.scrollTop, list.scrollTop]).toEqual([160, 20])
  preview.setAfter(true)
  expect(card.getBoundingClientRect().top).toBe(readingY)
  expect([page.scrollTop, list.scrollTop]).toEqual([400, 300])

  page.scrollTop = 15
  list.scrollTop = 5
  preview.setAfter(false)
  expect([page.scrollTop, list.scrollTop]).toEqual([15, 5])

  afterListTop = 255
  afterItemOffset = 45
  page.scrollTop = 160
  list.scrollTop = 20
  preview.setAfter(true)
  expect([page.scrollTop, list.scrollTop]).toEqual([160, 20])
  expect(card.getBoundingClientRect().top).toBe(120)
})

it('marks only the visible located component, preserving the authored outline and reading position when comparing', () => {
  const { host, preview, node, mount } = fixture()
  const card = node('card')
  const root = preview.frame.contentDocument!.body
  Object.defineProperty(preview.frame.contentDocument!, 'scrollingElement', {
    configurable: true,
    value: root,
  })
  Object.defineProperty(preview.frame, 'clientHeight', { configurable: true, value: 300 })
  const rect = {
    top: 250,
    left: 0,
    right: 100,
    bottom: 275,
    width: 100,
    height: 25,
    x: 0,
    y: 250,
    toJSON() {},
  }
  vi.spyOn(card, 'getBoundingClientRect').mockReturnValue(rect)
  card.style.outline = '4px dotted orange'
  const authoredOutline = card.style.outline
  expect(preview.locate('card')).toBe(true)
  expect(card.hasAttribute('data-sigil-style-preview-target')).toBe(true)
  expect(node('card', host).hasAttribute('data-sigil-style-preview-target')).toBe(false)
  expect(card.style.outline).toBe(authoredOutline)
  expect(root.scrollTop).toBeGreaterThan(0)
  root.scrollTop = 32
  expect(preview.locate('card', { keepScroll: true })).toBe(true)
  expect(root.scrollTop).toBe(32)
  // A boxless grouping can be located by a visible child even when its first child is transparent.
  const group = node('group')
  group.style.display = 'contents'
  const transparent = group.querySelector('input')!
  vi.spyOn(transparent, 'getBoundingClientRect').mockReturnValue(rect)
  Object.defineProperty(transparent, 'checkVisibility', {
    value: (checks?: { opacityProperty?: boolean }) => !checks?.opacityProperty,
  })
  const visible = group.appendChild(preview.frame.contentDocument!.createElement('span'))
  vi.spyOn(visible, 'getBoundingClientRect').mockReturnValue(rect)
  expect(preview.locate('group', { keepScroll: true })).toBe(true)
  expect(visible.hasAttribute('data-sigil-style-preview-target')).toBe(true)
  expect(card.hasAttribute('data-sigil-style-preview-target')).toBe(false)
  expect(preview.locate('hidden')).toBe(false)
  expect(visible.hasAttribute('data-sigil-style-preview-target')).toBe(false)
  preview.destroy()
  expect(mount.childElementCount).toBe(0)
  expect(node('card', host).isConnected).toBe(true)
})
