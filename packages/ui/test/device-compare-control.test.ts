import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEngine } from '@cluion/sigil-core'
import { createCanvas } from '../src/canvas.js'
import { createDeviceCompareControl } from '../src/device-compare-control.js'
import {
  openDeviceCompareDialog,
  type DeviceCompareDialogOptions,
  type DeviceCompareReturnState,
} from '../src/device-compare-dialog.js'

vi.mock('../src/device-compare-dialog.js', () => ({ openDeviceCompareDialog: vi.fn() }))
const disposers: (() => void)[] = []
afterEach(() => {
  for (const dispose of disposers.splice(0).reverse()) dispose()
  vi.resetAllMocks()
})

const saved: DeviceCompareReturnState = {
  rootId: 'page',
  componentId: 'heading',
  fit: false,
  editedPane: 1,
  panes: [
    { device: 'tablet' },
    { device: 'mobile', position: { top: 450, left: 12, scrollers: [] } },
  ],
}

async function setup(viewportWidthPinStorageKey?: string | false) {
  const host = document.createElement('div')
  document.body.append(host)
  const trigger = document.createElement('button')
  const mount = document.createElement('section')
  host.append(trigger, mount)
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        id: 'page',
        type: 'section',
        children: [{ id: 'heading', type: 'text', content: 'Before edit' }],
      },
    },
  })
  const canvas = createCanvas(engine, mount, {
    viewportWidthPinStorageKey,
    onModeChange: (mode) => control.setMode(mode),
  })
  const onError = vi.fn(),
    beforeEdit = vi.fn(),
    onEdit = vi.fn()
  const control = createDeviceCompareControl({
    mount: host,
    engine,
    canvas,
    onError,
    onEdit,
    beforeEdit,
  })
  host.append(control.returnButton)
  disposers.push(() => {
    control.destroy()
    canvas.destroy()
    engine.destroy()
    host.remove()
  })
  if (!canvas.iframe.contentDocument?.body.firstElementChild)
    await new Promise<void>((resolve) =>
      canvas.iframe.addEventListener('load', () => resolve(), { once: true }),
    )
  const sessions: { options: DeviceCompareDialogOptions; close: () => void }[] = []
  vi.mocked(openDeviceCompareDialog).mockImplementation((options) => {
    const close = vi.fn(() => options.onClose?.())
    sessions.push({ options, close })
    return { close }
  })
  const pick = (state = saved) => {
    const session = sessions.at(-1)!
    session.close()
    session.options.onEditComponent!(state.componentId, state.panes[state.editedPane].device, state)
  }
  const enter = async () => {
    canvas.setMode('preview')
    control.open(trigger)
    await vi.dynamicImportSettled()
    pick()
  }
  return { canvas, engine, control, trigger, sessions, onError, beforeEdit, onEdit, pick, enter }
}

describe('returning to device comparison', () => {
  it('consumes a paused preview once after a round trip through editing', async () => {
    const { canvas, engine, control, trigger, sessions } = await setup()
    canvas.setMode('preview')
    control.open(trigger)
    await vi.dynamicImportSettled()
    const first = sessions[0]!
    first.close()
    const paused = {
      rootId: saved.rootId,
      fit: saved.fit,
      panes: saved.panes,
      readingPane: 1 as const,
    }
    first.options.onPause!(paused)

    canvas.setMode('edit')
    expect(control.returnButton.hidden).toBe(true)
    engine.update('heading', { content: 'After editing' })
    canvas.setMode('preview')
    control.open(trigger)
    const resumed = sessions[1]!
    expect(resumed.options.pausedView).toBe(paused)
    expect(resumed.options.returnState).toBeUndefined()
    resumed.close()

    control.open(trigger)
    expect(sessions[2]!.options.pausedView).toBeUndefined()
  })

  it('uses the same session-only viewport shortcuts in single preview and comparison', async () => {
    const { canvas, control, trigger, sessions } = await setup(false)
    const shortcuts = canvas.viewportSizeShortcuts!
    expect(shortcuts.add({ width: 390, height: 844 }, 'Tall phone')).toEqual({
      status: 'saved',
      persisted: false,
    })
    canvas.setMode('preview')
    control.open(trigger)
    await vi.dynamicImportSettled()
    const shared = sessions[0]!.options.viewportSizeShortcuts
    expect(shared).toBe(shortcuts)
    expect(shared?.add({ width: 390, height: 667 }, 'Short phone')).toEqual({
      status: 'saved',
      persisted: false,
    })
    expect(shortcuts.list().map(({ name }) => name)).toEqual(['Short phone', 'Tall phone'])
  })

  it('keeps the latest two pane positions when browsing from edit mode and reselecting a different device', async () => {
    const { canvas, engine, control, trigger, sessions, pick, beforeEdit, onEdit } = await setup()
    expect(control.returnButton.hidden).toBe(true)
    control.open(trigger)
    expect(sessions).toHaveLength(0)
    canvas.setMode('preview')
    control.open(trigger)
    control.open(trigger)
    expect(trigger.getAttribute('aria-busy')).toBe('true')
    await vi.dynamicImportSettled()
    expect(sessions).toHaveLength(1)
    expect(trigger.hasAttribute('aria-busy')).toBe(false)
    sessions[0]!.close()
    expect(control.returnButton.hidden).toBe(true)
    control.open(trigger)
    pick()
    expect(control.returnButton.hidden).toBe(false)
    expect(beforeEdit).not.toHaveBeenCalled()
    control.returnButton.click()
    const returned = sessions.at(-1)!
    expect(returned.options.returnState).toBe(saved)
    const moved: DeviceCompareReturnState = { ...saved, fit: true, editedPane: 0 }
    returned.options.onClose!(moved)
    control.returnButton.click()
    expect(sessions.at(-1)!.options.returnState).toBe(moved)
    pick(moved)
    expect(canvas.getViewportWidth()).toBe(768)
    expect(beforeEdit).toHaveBeenCalledTimes(1)
    expect(onEdit).toHaveBeenCalledTimes(2)
    expect(engine.canUndo()).toBe(false)
    control.returnButton.click()
    const opened = sessions.at(-1)!
    control.destroy()
    expect(opened.close).toHaveBeenCalledOnce()
    const opens = sessions.length
    control.returnButton.click()
    control.open(trigger)
    expect(sessions).toHaveLength(opens)
    expect(control.returnButton.isConnected).toBe(false)
  })

  it('keeps the composition draft and offers the same return when the author completes it', async () => {
    const { canvas, control, engine, enter, onError, sessions } = await setup()
    await enter()
    canvas.startEditing('heading')
    const heading = canvas.iframe.contentDocument!.querySelector('[data-sigil-id=heading]')!
    heading.dispatchEvent(new Event('compositionstart', { bubbles: true }))
    heading.textContent = '晚場報名'
    control.returnButton.click()
    expect(sessions).toHaveLength(1)
    expect(canvas.getEditingId()).toBe('heading')
    expect(engine.getTree().children![0]!.content).toBe('Before edit')
    expect(onError).toHaveBeenCalledExactlyOnceWith('editing')
    heading.dispatchEvent(new Event('compositionend', { bubbles: true }))
    control.returnButton.click()
    expect(sessions.at(-1)!.options.returnState).toBe(saved)
    expect(canvas.getEditingId()).toBeNull()
    expect(engine.getTree().children![0]!.content).toBe('晚場報名')
    engine.undo()
    expect(engine.getTree().children![0]!.content).toBe('Before edit')
    expect(engine.canUndo()).toBe(false)
  })

  it('cancels a pending first open on mode change or destruction', async () => {
    const { canvas, control, trigger, sessions, onError } = await setup()
    trigger.setAttribute('aria-busy', 'false')
    canvas.setMode('preview')
    control.open(trigger)
    expect(trigger.getAttribute('aria-busy')).toBe('true')
    canvas.setMode('edit')
    expect(trigger.getAttribute('aria-busy')).toBe('false')
    await vi.dynamicImportSettled()
    expect(sessions).toHaveLength(0)

    canvas.setMode('preview')
    control.open(trigger)
    expect(trigger.getAttribute('aria-busy')).toBe('true')
    control.destroy()
    await vi.dynamicImportSettled()
    expect(trigger.getAttribute('aria-busy')).toBe('false')
    expect(sessions).toHaveLength(0)
    expect(onError).not.toHaveBeenCalled()
  })
})
