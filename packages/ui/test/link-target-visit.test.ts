import { createEngine, type ResponsiveDevice } from '@cluion/sigil-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createLinkTargetReveal } from '../src/link-target-reveal.js'
import { createLinkTargetVisitControl, type LinkTargetVisit } from '../src/link-target-visit.js'

const cleanups: (() => void)[] = []
afterEach(() => cleanups.splice(0).forEach((cleanup) => cleanup()))

function setup() {
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        id: 'page',
        type: 'section',
        children: [
          { id: 'cta', type: 'text', tagName: 'a', attributes: { href: '#where' } },
          { id: 'target', type: 'text', tagName: 'h2', attributes: { id: 'where' } },
          { id: 'elsewhere', type: 'text', tagName: 'p' },
        ],
      },
    },
  })
  const mount = document.createElement('div')
  document.body.append(mount)
  let width: number | null = 612
  let device: ResponsiveDevice = 'tablet'
  const canvas = {
    getDevice: () => device,
    getViewportWidth: () => width,
    setViewportWidth: vi.fn((next: number) => {
      width = next
      device = 'tablet'
    }),
    setDevice(next: ResponsiveDevice) {
      width = null
      device = next
    },
    revealSelection: vi.fn(),
  }
  const prepareReturn = vi.fn(() => true)
  const onReturn = vi.fn()
  const control = createLinkTargetVisitControl({ engine, mount, canvas, prepareReturn, onReturn })
  cleanups.push(() => {
    control.destroy()
    engine.destroy()
    mount.remove()
  })
  const visit: LinkTargetVisit = {
    sourceId: 'cta',
    targetId: 'target',
    kind: 'link',
    query: '材料',
  }
  engine.select(visit.targetId)
  control.visit(visit)
  const button = mount.querySelector('button')!
  return { engine, canvas, control, button, onReturn, prepareReturn, visit }
}

describe('返回連結來源', () => {
  it('跨裝置定位等畫布調整後才捲動，返回時恢復原本寬度', () => {
    const { engine, button, canvas, control, visit } = setup()
    control.visit({ ...visit, device: 'desktop' })
    expect(canvas.getDevice()).toBe('desktop')
    expect(canvas.revealSelection).toHaveBeenLastCalledWith({
      focusToolbar: true,
      openDisclosures: true,
      afterLayout: true,
    })
    button.click()
    expect(canvas.setViewportWidth).toHaveBeenCalledWith(612)
    expect(engine.getSelection()).toBe('cta')
  })

  it('恢復精確畫布寬度，讓原元件接續同一搜尋', () => {
    const { engine, button, canvas, onReturn, visit } = setup()
    const tree = engine.getTree()
    canvas.setDevice('mobile')
    button.click()
    expect(canvas.setViewportWidth).toHaveBeenCalledWith(612)
    expect(engine.getSelection()).toBe('cta')
    expect(onReturn).toHaveBeenCalledWith(visit, button)
    expect(engine.getTree()).toBe(tree)
    expect(engine.canUndo()).toBe(false)
    expect(button.hidden).toBe(true)
  })

  it('保留尚未能完成的返回，改選或來源消失後清除路徑', () => {
    const { engine, button, control, onReturn, prepareReturn, visit } = setup()
    prepareReturn.mockReturnValue(false)
    button.click()
    expect(button.hidden).toBe(false)
    expect(engine.getSelection()).toBe('target')
    expect(onReturn).not.toHaveBeenCalled()
    engine.select('elsewhere')
    expect(button.hidden).toBe(true)
    engine.select('target')
    control.visit(visit)
    engine.remove('cta')
    expect(button.hidden).toBe(true)
  })
})

it('依父區段的可見裝置更新定位提示，所有裝置都隱藏時停用定位', () => {
  const { engine } = setup()
  const mount = document.createElement('div')
  const lifetime = new AbortController()
  cleanups.push(() => lifetime.abort())
  let device: ResponsiveDevice = 'mobile'
  let onDeviceChange: (current: ResponsiveDevice) => void = () => {}
  const unsubscribe = vi.fn()
  const onReveal = vi.fn()
  const reveal = createLinkTargetReveal({
    engine,
    mount,
    signal: lifetime.signal,
    viewport: {
      getDevice: () => device,
      subscribeDevice(listener) {
        onDeviceChange = listener
        return unsubscribe
      },
    },
    kind: 'image',
    sourceId: 'cta',
    query: () => '材料',
    canReveal: () => true,
    onReveal,
  })
  engine.update('page', { hiddenOn: ['mobile'] })
  reveal.setTarget('target')
  const button = mount.querySelector('button')!
  expect(button.textContent).toBe('切到平板並定位區段')
  button.click()
  expect(onReveal).toHaveBeenCalledWith({
    sourceId: 'cta',
    targetId: 'target',
    query: '材料',
    kind: 'image',
    device: 'tablet',
  })
  device = 'tablet'
  onDeviceChange(device)
  expect(button.textContent).toBe('在畫布定位區段')

  engine.update('page', { style: { display: 'none' } })
  reveal.refresh()
  expect(button.disabled).toBe(true)
  expect(mount.querySelector('[role="status"]')?.textContent).toBe(
    '目前沒有可定位這個目的地的裝置。',
  )
  button.click()
  expect(onReveal).toHaveBeenCalledTimes(1)
  lifetime.abort()
  expect(unsubscribe).toHaveBeenCalledOnce()
})
