import { createEngine } from '@cluion/sigil-core'
import { afterEach, expect, it, vi } from 'vitest'
import { createCanvas } from '../src/canvas.js'
import { createInspector } from '../src/inspector.js'
import { createPropsPanel } from '../src/props.js'

const cleanups: (() => void)[] = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup()
  document.body.replaceChildren()
})

async function fixture() {
  const host = document.createElement('div')
  const dock = document.createElement('div')
  const box = document.createElement('div')
  document.body.append(host, dock, box)
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        id: 'page',
        type: 'section',
        children: [
          {
            id: 'card',
            type: 'section',
            style: { padding: '12px', 'background-color': '#183d78' },
            children: [{ id: 'name', type: 'text', content: '報名資訊' }],
          },
          { id: 'other', type: 'section' },
        ],
      },
    },
  })
  const canvas = createCanvas(engine, host, { selectionToolbarContainer: dock })
  cleanups.push(() => canvas.destroy())
  const tools = canvas.styleTools!
  engine.select('card')
  await vi.waitFor(() =>
    expect(tools.inspect('card', 'desktop')?.available('adjust-padding')).toBe(true),
  )
  return { engine, canvas, box, dock, tools }
}

it('rejects stale or hidden targets and closes a draft when its container is locked', async () => {
  const { engine, canvas, dock, tools } = await fixture()
  const finish = vi.fn(() => true)
  const open = () => tools.open('card', 'desktop', 'adjust-padding', finish)
  expect(tools.inspect('other', 'desktop')).toBeUndefined()
  expect(tools.inspect('card', 'mobile')).toBeUndefined()
  expect(tools.open('other', 'desktop', 'adjust-padding', finish)).toBe(false)
  expect(tools.open('card', 'mobile', 'adjust-padding', finish)).toBe(false)
  // @ts-expect-error Simulate an unsupported action supplied by an untyped host.
  expect(tools.open('card', 'desktop', 'unknown', finish)).toBe(false)
  canvas.setMode('preview')
  expect(open()).toBe(false)
  canvas.setMode('edit')
  expect(open()).toBe(true)
  expect(open()).toBe(false)
  const input = dock.querySelector<HTMLInputElement>('[data-padding-value]')!
  input.value = '48'
  input.dispatchEvent(new Event('input', { bubbles: true }))
  expect(tools.inspect('card', 'desktop')?.busy).toBe(true)
  engine.update('page', { locked: true })
  expect(finish).toHaveBeenCalledExactlyOnceWith(false)
  expect(dock.querySelector('[data-padding-value]')).toBeNull()
  expect(tools.inspect('card', 'desktop')?.available('adjust-padding')).toBe(false)
  expect(open()).toBe(false)
  expect(engine.getTree().children?.[0]?.style?.padding).toBe('12px')
  engine.undo()
  expect(engine.canUndo()).toBe(false)
})

it('only mounts the controls when requested and releases the preview subscription on panel disposal', async () => {
  const { engine, box, tools } = await fixture()
  const stop = vi.fn()
  const inspect = vi.spyOn(tools, 'inspect')
  const props = createPropsPanel(engine, box, {
    canvasStyleTools: {
      ...tools,
      subscribe(listener) {
        const release = tools.subscribe(listener)
        return () => {
          release()
          stop()
        }
      },
    },
  })
  const panel = box.querySelector<HTMLDetailsElement>('.sigil-quick-styles')!
  await vi.waitFor(() => expect(panel.hidden).toBe(false))
  expect(panel.open).toBe(false)
  expect(panel.querySelector('[data-quick-style]')).toBeNull()
  panel.open = true
  panel.dispatchEvent(new Event('toggle'))
  const fill = panel.querySelector<HTMLButtonElement>(
    '[data-quick-style="adjust-background-color"]',
  )!
  expect(fill.hidden).toBe(false)
  expect(fill.textContent).toContain('#183D78')
  props.destroy()
  expect(stop).toHaveBeenCalledOnce()
  inspect.mockClear()
  engine.update('card', { style: { 'background-color': '#345678' } })
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  expect(inspect).not.toHaveBeenCalled()
})

it('keeps standalone inspectors usable without a canvas tool provider', async () => {
  const { engine, box } = await fixture()
  const inspector = createInspector(engine, box)
  cleanups.push(() => inspector.destroy())
  inspector.openStyles?.('card')
  expect(box.querySelector('.sigil-quick-styles')).toBeNull()
  expect(box.querySelector('[data-style-property="padding"]')).toBeTruthy()
})
