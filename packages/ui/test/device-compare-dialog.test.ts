import { createEngine, createI18n } from '@cluion/sigil-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  openDeviceCompareDialog,
  type DeviceCompareDialogOptions,
  type DeviceCompareReturnState,
} from '../src/device-compare-dialog.js'
import { createDeviceCompareFrame } from '../src/device-compare-frame.js'

vi.mock('../src/device-compare-frame.js', () => ({
  createDeviceCompareFrame: vi.fn(),
}))

const cleanups: Array<() => void> = []
beforeEach(() => {
  vi.mocked(createDeviceCompareFrame)
    .mockReset()
    .mockImplementation((mount, options) => {
      const frame = mount.ownerDocument.createElement('iframe')
      const region = mount.ownerDocument.createElement('div')
      region.setAttribute('role', 'region')
      region.tabIndex = 0
      region.addEventListener('focus', () => options.onPickIntent?.('focus'))
      let currentDevice = options.device
      frame.title = options.title
      region.append(frame)
      mount.append(region)
      const capturePosition = vi.fn(() => ({ top: 0, left: 0, scrollers: [] }))
      return {
        frame,
        readPagePosition: vi.fn(() => undefined),
        jumpToPagePosition: vi.fn(() => false),
        setDraftStyles: vi.fn(),
        locateStyleTarget: vi.fn(() => false),
        setDevice: vi.fn((device, title) => {
          currentDevice = device
          frame.title = title
        }),
        setFit: vi.fn(),
        fitScale: vi.fn(() => 1),
        getZoom: vi.fn(() => 'fit' as const),
        setZoom: vi.fn(),
        setScrollLinked: vi.fn(),
        readScrollAnchor: vi.fn(() => ({
          points: [{ id: 'card', componentFraction: 0.5, viewportFraction: 0.25, ports: [] }],
        })),
        followScrollAnchor: vi.fn(() => true),
        setPicking: vi.fn(),
        setPickPaneActive: vi.fn(),
        selectPickCandidate: vi.fn(() => false),
        reveal: vi.fn(() => currentDevice !== 'mobile'),
        hasHeading: vi.fn(() => false),
        readHeading: vi.fn(() => undefined),
        readSearchComponent: vi.fn(() => undefined),
        hasHiddenStyle: vi.fn(() => false),
        readComputedHidingStyle: vi.fn(() => undefined),
        setComparedStyles: vi.fn(),
        readWrappingStyle: vi.fn(() => undefined),
        readTypography: vi.fn(() => undefined),
        readImageCrop: vi.fn(() => undefined),
        pendingCropImages: vi.fn(() => []),
        observeImageSource: vi.fn(() => undefined),
        readComponentBox: vi.fn(() => undefined),
        readComponentStyles: vi.fn(() => undefined),
        observeComponentBox: vi.fn(() => undefined),
        readTextMeasurements: vi.fn(() => undefined),
        measureComponent: vi.fn(() => ({ kind: 'unavailable' }) as const),
        readLayoutIssues: vi.fn(() => undefined),
        locateLayoutIssue: vi.fn(() => false),
        clearLayoutIssue: vi.fn(),
        revealSearchComponent: vi.fn(() => false),
        revealHeading: vi.fn(() => false),
        retryAfterImageLayout: vi.fn(() => undefined),
        readDisclosures: vi.fn(() => []),
        revealDisclosure: vi.fn(() => false),
        capturePosition,
        captureView: vi.fn(() => ({ position: capturePosition(), disclosures: [] })),
        captureReadingView: vi.fn(() => ({ position: capturePosition(), disclosures: [] })),
        resizeForLayout: vi.fn(),
        restorePosition: vi.fn(() => true),
        destroy: vi.fn(() => region.remove()),
      }
    })
})
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
})

function namedButton(root: ParentNode, name: string) {
  return [...root.querySelectorAll('button')].find(
    (button) => (button.getAttribute('aria-label') ?? button.textContent) === name,
  )!
}

function open(
  withSelection = true,
  onEditComponent?: DeviceCompareDialogOptions['onEditComponent'],
) {
  const mount = document.createElement('main')
  const trigger = document.createElement('button')
  const canvasFrame = document.createElement('iframe')
  mount.append(trigger, canvasFrame)
  document.body.append(mount)
  trigger.focus()
  const i18n = createI18n({ zh: {}, en: {} }, 'zh')
  const engine = createEngine({
    doc: {
      version: 1,
      root: {
        id: 'agenda',
        type: 'section',
        children: [{ id: 'card', type: 'text', content: '原稿' }],
      },
      stylesheets: [{ id: 'card-style', rules: '.card{display:flex}' }],
    },
  })
  engine.update('card', { content: '尚未儲存', hiddenOn: ['mobile'] })
  if (withSelection) engine.select('card')
  const snapshot = engine.toJSON()
  const history = engine.getHistory()
  const onClose = vi.fn()
  const dialogHandle = openDeviceCompareDialog({
    mount,
    engine,
    canvasFrame,
    trigger,
    i18n,
    onClose,
    onEditComponent,
  })
  for (const [, options] of vi.mocked(createDeviceCompareFrame).mock.calls) options.onReady?.()
  const el = mount.querySelector('dialog')!
  const selects = [...el.querySelectorAll<HTMLSelectElement>('.sigil-compare-pane-head select')]
  const button = (caption: string) => namedButton(el, caption)
  const change = (index: number, device: string) => {
    selects[index]!.value = device
    selects[index]!.dispatchEvent(new Event('change', { bubbles: true }))
  }
  cleanups.push(() => {
    dialogHandle.close()
    mount.remove()
    engine.destroy()
  })
  return {
    mount,
    engine,
    snapshot,
    history,
    el,
    selects,
    change,
    button,
    canvasFrame,
    trigger,
    i18n,
    onClose,
    dialogHandle,
  }
}

describe('device comparison dialog', () => {
  it('links from the last used pane in either direction and stops when switched off', () => {
    const h = open(false)
    const factory = vi.mocked(createDeviceCompareFrame)
    const [left, right] = factory.mock.results.map((result) => result.value!)
    const [first, second] = factory.mock.calls.map(([, options]) => options)
    const sync = h.button('同步捲動')
    expect(sync.getAttribute('aria-pressed')).toBe('false')
    second!.onReadingScroll?.()
    expect(right!.readScrollAnchor).not.toHaveBeenCalled()
    h.el.querySelectorAll('[role=region]')[1]!.dispatchEvent(new Event('wheel', { bubbles: true }))
    sync.focus()
    sync.click()
    expect(sync.getAttribute('aria-pressed')).toBe('true')
    expect(left!.followScrollAnchor).toHaveBeenCalledOnce()
    expect(right!.followScrollAnchor).not.toHaveBeenCalled()
    first!.onReadingScroll?.()
    expect(right!.followScrollAnchor).not.toHaveBeenCalled()
    const regions = h.el.querySelectorAll('[role=region]')
    regions[0]!.dispatchEvent(new Event('wheel', { bubbles: true }))
    first!.onReadingScroll?.()
    expect(right!.followScrollAnchor).toHaveBeenCalledOnce()
    expect(document.activeElement).toBe(sync)
    vi.mocked(left!.followScrollAnchor).mockReturnValueOnce(false)
    regions[1]!.dispatchEvent(new Event('wheel', { bubbles: true }))
    second!.onReadingScroll?.()
    const notice = h.el.querySelector('.sigil-compare-pane-head [role=status]')!
    expect(notice.textContent).toBe('此處沒有可同步顯示的元件。')
    h.i18n.setLocale('en')
    expect(notice.textContent).toBe('No matching component is visible here.')
    expect(h.button('Sync scrolling')).toBe(sync)
    second!.onReadingScroll?.()
    expect(notice.textContent).toBe('')
    sync.click()
    second!.onReadingScroll?.()
    expect(right!.readScrollAnchor).toHaveBeenCalledTimes(3)
    expect(left!.setScrollLinked).toHaveBeenLastCalledWith(false)
    expect(h.engine.getHistory()).toEqual(h.history)
    expect(h.engine.getSelection()).toBeNull()
  })

  it('relinks from the edited pane after both return positions are ready', () => {
    const edit = vi.fn<NonNullable<DeviceCompareDialogOptions['onEditComponent']>>()
    const h = open(false, edit)
    h.button('同步捲動').click()
    h.change(1, 'tablet')
    h.button('選取元件來編輯').click()
    const factory = vi.mocked(createDeviceCompareFrame)
    const selected = factory.mock.calls[1]![1]
    vi.mocked(factory.mock.results[1]!.value!.capturePosition).mockReturnValue({
      top: 180,
      left: 0,
      scrollers: [],
      anchor: { id: 'card', top: 270, left: 10 },
    })
    selected.onPickIntent?.('pointer')
    selected.onPick?.('card')
    const state = edit.mock.calls[0]![2]
    expect(state.scrollLinked).toBe(true)
    const handle = openDeviceCompareDialog({
      mount: h.mount,
      engine: h.engine,
      canvasFrame: h.canvasFrame,
      i18n: h.i18n,
      returnState: state,
    })
    cleanups.unshift(handle.close)
    const [first, second] = factory.mock.calls.slice(2).map(([, item]) => item)
    const [left, right] = factory.mock.results.slice(2).map((item) => item.value!)
    second!.onReady?.()
    expect(left!.followScrollAnchor).not.toHaveBeenCalled()
    first!.onReady?.()
    expect(right!.readScrollAnchor).toHaveBeenCalledExactlyOnceWith('card')
    expect(left!.followScrollAnchor).toHaveBeenCalledOnce()
    expect(right!.followScrollAnchor).not.toHaveBeenCalled()
    handle.close()
    second!.onReadingScroll?.()
    expect(right!.readScrollAnchor).toHaveBeenCalledOnce()
  })

  it('only offers component editing when the host handles the return', () => {
    const h = open()
    expect(h.button('選取元件來編輯')).toBeUndefined()
    for (const [, options] of vi.mocked(createDeviceCompareFrame).mock.calls)
      expect(options.onPick).toBeUndefined()
  })

  it('picks from the current device after swapping panes and closes before editing', () => {
    const callback = vi.fn()
    const h = open(true, callback)
    callback.mockImplementation(() => {
      expect(h.el.isConnected).toBe(false)
      expect(h.onClose).toHaveBeenCalledOnce()
      expect(document.activeElement).toBe(h.trigger)
    })
    const factory = vi.mocked(createDeviceCompareFrame)
    const [left, right] = factory.mock.calls.map(([, opt]) => opt)
    left!.onPick!('card')
    expect(callback).not.toHaveBeenCalled()
    const pick = h.button('選取元件來編輯')
    pick.click()
    expect(pick.getAttribute('aria-pressed')).toBe('true')
    expect(document.activeElement).toBe(h.el.querySelector('[role=region]'))
    const hint = document.getElementById(left!.pickInstructionsId!)!
    expect(hint.hidden).toBe(false)
    expect(hint.textContent).toContain('方向鍵')
    for (const result of factory.mock.results)
      expect(result.value!.setPicking).toHaveBeenCalledWith(true, 'card')
    expect(left!.getPickLabel?.('card', h.snapshot.root.children![0]!)).toBe('尚未儲存')
    h.change(0, 'mobile')
    left!.onPick!('card')
    expect(callback).not.toHaveBeenCalled()
    expect(hint.textContent).toContain('目前無法編輯')
    right!.onPickIntent?.('pointer')
    right!.onPick!('card')
    expect(callback).toHaveBeenCalledExactlyOnceWith(
      'card',
      'desktop',
      expect.objectContaining({
        rootId: 'agenda',
        componentId: 'card',
        editedPane: 1,
      }),
    )
    right!.onPick!('card')
    expect(callback).toHaveBeenCalledTimes(1)
    expect(h.engine.getHistory()).toEqual(h.history)
  })

  it('moves the active outline and keyboard focus together when pointing between panes', () => {
    const edit = vi.fn()
    const h = open(true, edit)
    const factory = vi.mocked(createDeviceCompareFrame)
    const [first, second] = factory.mock.results.map((result) => result.value!)
    const [left, right] = factory.mock.calls.map(([, port]) => port)
    const regions = h.el.querySelectorAll<HTMLElement>('[role=region]')
    h.button('選取元件來編輯').click()
    expect(first!.setPickPaneActive).toHaveBeenLastCalledWith(true)
    expect(second!.setPickPaneActive).toHaveBeenLastCalledWith(false)
    right!.onPickIntent?.('pointer')
    expect(document.activeElement).toBe(regions[1])
    expect(first!.setPickPaneActive).toHaveBeenLastCalledWith(false)
    expect(second!.setPickPaneActive).toHaveBeenLastCalledWith(true)
    left!.onPick?.('card')
    expect(edit).not.toHaveBeenCalled()
    h.selects[1]!.focus()
    left!.onPickIntent?.('pointer')
    expect(document.activeElement).toBe(h.selects[1])
    expect(first!.setPickPaneActive).toHaveBeenLastCalledWith(true)
    regions[1]!.focus()
    expect(first!.setPickPaneActive).toHaveBeenLastCalledWith(false)
    expect(second!.setPickPaneActive).toHaveBeenLastCalledWith(true)
    right!.onPick?.('agenda')
    expect(edit).toHaveBeenCalledExactlyOnceWith(
      'agenda',
      'mobile',
      expect.objectContaining({
        editedPane: 1,
      }),
    )
  })

  it('cancels picking on the first Escape and returns focus to the original preview on the second', () => {
    const callback = vi.fn()
    const h = open(false, callback)
    const factory = vi.mocked(createDeviceCompareFrame)
    const left = factory.mock.calls[0]![1]
    const hint = document.getElementById(left.pickInstructionsId!)!
    h.button('選取元件來編輯').click()
    h.i18n.setLocale('en')
    const pick = h.button('Select component to edit')
    expect(hint.textContent).toContain('arrow keys')
    left.onEscape?.()
    expect(h.el.open).toBe(true)
    expect(document.activeElement).toBe(pick)
    expect(pick.getAttribute('aria-pressed')).toBe('false')
    expect(hint.hidden).toBe(true)
    for (const result of factory.mock.results)
      expect(result.value!.setPicking).toHaveBeenLastCalledWith(false, null)
    h.el.dispatchEvent(new Event('cancel', { cancelable: true }))
    expect(h.el.isConnected).toBe(false)
    expect(document.activeElement).toBe(h.trigger)
    expect(callback).not.toHaveBeenCalled()
    for (const result of factory.mock.results)
      expect(result.value!.capturePosition).not.toHaveBeenCalled()
  })

  it('reopens the latest draft at both captured positions with the edited pane in focus', () => {
    const edit = vi.fn<NonNullable<DeviceCompareDialogOptions['onEditComponent']>>()
    const h = open(true, edit)
    const factory = vi.mocked(createDeviceCompareFrame)
    const [left, right] = factory.mock.results.map((entry) => entry.value!)
    const first = { left: 47, top: 61, scrollers: [] }
    const second = { left: 8, top: 875, scrollers: [] }
    vi.mocked(left!.capturePosition).mockReturnValue(first)
    vi.mocked(right!.capturePosition).mockReturnValue(second)
    h.change(1, 'tablet')
    h.change(0, 'tablet')
    h.button('原尺寸').click()
    h.button('選取元件來編輯').click()
    h.el.querySelector('.sigil-compare-panes')!.scrollTop = 43
    const rightOpts = factory.mock.calls[1]![1]
    rightOpts.onPickIntent?.('pointer')
    rightOpts.onPick!('card')
    expect(left!.capturePosition).toHaveBeenCalledExactlyOnceWith(undefined)
    expect(right!.capturePosition).toHaveBeenCalledExactlyOnceWith('card')
    const state = edit.mock.calls[0]![2]
    expect(state).toEqual({
      rootId: 'agenda',
      componentId: 'card',
      editedPane: 1,
      fit: false,
      panesScrollTop: 43,
      panes: [
        { device: 'tablet', position: first },
        { device: 'desktop', position: second },
      ],
    } satisfies DeviceCompareReturnState)

    h.engine.update('card', { content: '最新草稿' })
    const resumedClose = vi.fn<NonNullable<DeviceCompareDialogOptions['onClose']>>()
    const handle = openDeviceCompareDialog({
      mount: h.mount,
      canvasFrame: h.canvasFrame,
      engine: h.engine,
      returnState: state,
      onEditComponent: edit,
      onClose: resumedClose,
    })
    cleanups.unshift(handle.close)
    const el = h.mount.querySelector('dialog')!
    const fresh = factory.mock.results.slice(2).map((entry) => entry.value!)
    for (const [, opts] of factory.mock.calls.slice(2)) {
      expect(opts.root.children![0]!.content).toBe('最新草稿')
      opts.onReady?.()
    }
    expect(
      [...el.querySelectorAll<HTMLSelectElement>('.sigil-compare-pane-head select')].map(
        (item) => item.value,
      ),
    ).toEqual(['tablet', 'desktop'])
    expect(fresh[0]!.restorePosition).toHaveBeenCalledExactlyOnceWith(first)
    expect(fresh[1]!.restorePosition).toHaveBeenCalledExactlyOnceWith(second)
    for (const frame of fresh) {
      expect(frame.setZoom).toHaveBeenCalledExactlyOnceWith(1)
      expect(frame.reveal).not.toHaveBeenCalled()
      expect(frame.setPicking).not.toHaveBeenCalled()
    }
    expect(document.activeElement).toBe(el.querySelectorAll('[role=region]')[1])
    expect(el.querySelector('.sigil-compare-panes')!.scrollTop).toBe(43)
    const pickAgain = namedButton(el, '選取元件來編輯')
    pickAgain.click()
    expect(document.activeElement).toBe(el.querySelectorAll('[role=region]')[1])
    expect(fresh[1]!.setPickPaneActive).toHaveBeenLastCalledWith(true)
    factory.mock.calls[3]![1].onEscape?.()
    expect(
      el.querySelector('.sigil-compare-zoom button:last-of-type')?.getAttribute('aria-pressed'),
    ).toBe('true')
    el.querySelector<HTMLButtonElement>('.sigil-compare-zoom button')!.click()
    const select = el.querySelector<HTMLSelectElement>('.sigil-compare-pane-head select')!
    select.value = 'mobile'
    select.dispatchEvent(new Event('change', { bubbles: true }))
    const nextPosition = { left: 0, top: 930, scrollers: [] }
    vi.mocked(fresh[1]!.capturePosition).mockReturnValue(nextPosition)
    handle.close()
    expect(resumedClose).toHaveBeenCalledExactlyOnceWith({
      ...state,
      fit: true,
      panes: [
        { device: 'mobile', position: { top: 0, left: 0, scrollers: [] } },
        { device: 'desktop', position: nextPosition },
      ],
    })
    expect(fresh[1]!.capturePosition).toHaveBeenCalledExactlyOnceWith('card')
    expect(h.onClose.mock.calls).toEqual([[]])
    expect(edit).toHaveBeenCalledTimes(1)
  })

  it.each([false, true])(
    'keeps unread pane positions when closing early (first ready: %s)',
    (ready) => {
      const h = open()
      h.dialogHandle.close()
      const factory = vi.mocked(createDeviceCompareFrame)
      const state: DeviceCompareReturnState = {
        rootId: 'agenda',
        componentId: 'card',
        editedPane: 0,
        fit: true,
        panes: [
          { device: 'desktop', position: { left: 0, top: 240, scrollers: [] } },
          { device: 'mobile', position: { left: 12, top: 375, scrollers: [] } },
        ],
      }
      const onClose = vi.fn<NonNullable<DeviceCompareDialogOptions['onClose']>>()
      const handle = openDeviceCompareDialog({
        mount: h.mount,
        engine: h.engine,
        canvasFrame: h.canvasFrame,
        returnState: state,
        onClose,
      })
      const firstFrame = factory.mock.results[2]!.value!
      const secondFrame = factory.mock.results[3]!.value!
      const moved = { left: 0, top: 595, scrollers: [] }
      if (ready) {
        factory.mock.calls[2]![1].onReady?.()
        vi.mocked(firstFrame.capturePosition).mockReturnValue(moved)
      }
      handle.close()
      expect(onClose).toHaveBeenCalledExactlyOnceWith({
        ...state,
        panes: [ready ? { device: 'desktop', position: moved } : state.panes[0], state.panes[1]],
      })
      expect(firstFrame.capturePosition).toHaveBeenCalledTimes(ready ? 1 : 0)
      expect(secondFrame.capturePosition).not.toHaveBeenCalled()
    },
  )

  it('returns to a hidden anchor with a notice and discards view positions from another page', () => {
    const h = open()
    h.dialogHandle.close()
    const factory = vi.mocked(createDeviceCompareFrame)
    const state: DeviceCompareReturnState = {
      rootId: 'agenda',
      componentId: 'card',
      editedPane: 0,
      fit: true,
      panes: [
        { device: 'mobile', position: { left: 0, top: 630, scrollers: [] } },
        { device: 'tablet' },
      ],
    }
    function reopen(restore: DeviceCompareReturnState) {
      const handle = openDeviceCompareDialog({
        mount: h.mount,
        engine: h.engine,
        canvasFrame: h.canvasFrame,
        returnState: restore,
      })
      cleanups.unshift(handle.close)
      const frames = factory.mock.results.slice(-2).map((entry) => entry.value!)
      vi.mocked(frames[0]!.restorePosition).mockReturnValue(false)
      for (const [, opts] of factory.mock.calls.slice(-2)) opts.onReady?.()
      return { handle, frames, el: h.mount.querySelector('dialog')! }
    }
    const hidden = reopen(state)
    expect(hidden.el.querySelector('.sigil-compare-pane [role=status]')?.textContent).toContain(
      '無法顯示剛編輯的元件',
    )
    expect(hidden.frames[1]!.reveal).not.toHaveBeenCalled()
    hidden.handle.close()
    const fresh = reopen({ ...state, rootId: 'different-page' })
    expect(
      [...fresh.el.querySelectorAll<HTMLSelectElement>('.sigil-compare-pane-head select')].map(
        (el) => el.value,
      ),
    ).toEqual(['desktop', 'mobile'])
    expect(fresh.frames[0]!.restorePosition).not.toHaveBeenCalled()
    expect(fresh.frames[0]!.reveal).toHaveBeenCalledWith('card')
  })

  it('rejects a stale, locked or removed component including changes from onClose', () => {
    const edit = vi.fn()
    const h = open(true, edit)
    h.button('選取元件來編輯').click()
    const opts = vi.mocked(createDeviceCompareFrame).mock.calls[0]![1]
    opts.onPick!('removed')
    h.engine.update('agenda', { locked: true })
    opts.onPick!('card')
    expect(edit).not.toHaveBeenCalled()
    expect(h.el.open).toBe(true)
    h.engine.update('agenda', { locked: false })
    h.onClose.mockImplementation(() => h.engine.remove('card'))
    opts.onPick!('card')
    expect(h.el.isConnected).toBe(false)
    expect(edit).not.toHaveBeenCalled()
  })

  it('compares the unsaved root and page CSS, locates the selection, and keeps pane changes out of history', () => {
    const h = open()
    const factory = vi.mocked(createDeviceCompareFrame)
    expect(factory).toHaveBeenCalledTimes(2)
    for (const [, options] of factory.mock.calls) {
      expect(options.root).toBe(h.snapshot.root)
      expect(options.stylesheets).toBe(h.snapshot.stylesheets)
      expect(options.canvasFrame).toBe(h.canvasFrame)
    }
    expect(h.selects.map((el) => el.value)).toEqual(['desktop', 'mobile'])
    expect(document.activeElement).toBe(h.selects[0])
    const [left, right] = factory.mock.results.map((result) => result.value!)
    expect(left!.reveal).toHaveBeenCalledWith('card')
    expect(right!.reveal).toHaveBeenCalledWith('card')
    expect(h.el.querySelector('.sigil-compare-pane:last-child [role=status]')?.textContent).toBe(
      '「尚未儲存」在手機隱藏。',
    )
    h.change(1, 'tablet')
    expect(h.el.querySelector('.sigil-compare-pane:last-child [role=status]')?.textContent).toBe('')
    expect(left!.setDevice).not.toHaveBeenCalled()
    expect(right!.setDevice).toHaveBeenCalledWith('tablet', expect.stringContaining('768 px'))
    h.button('原尺寸').click()
    for (const frame of [left, right]) expect(frame!.setZoom).toHaveBeenCalledWith(1)
    expect(h.button('原尺寸').getAttribute('aria-pressed')).toBe('true')
    h.button('符合面板').click()
    expect(h.button('符合面板').getAttribute('aria-pressed')).toBe('true')
    h.button('定位選取元件').click()
    expect(left!.reveal).toHaveBeenCalledTimes(2)
    expect(right!.reveal).toHaveBeenCalledTimes(3)
    expect(factory).toHaveBeenCalledTimes(2)
    expect(h.engine.getTree()).toBe(h.snapshot.root)
    expect(h.engine.getHistory()).toEqual(h.history)
    expect(h.engine.getSelection()).toBe('card')
  })

  it('waits before announcing a missing image and keeps the notice when its layout stays inaccessible', () => {
    const h = open()
    const right = vi.mocked(createDeviceCompareFrame).mock.results[1]!.value!
    const notice = h.el.querySelector<HTMLElement>('.sigil-compare-pane:last-child [role=status]')!
    let settled!: (visible: boolean) => void
    const cancel = vi.fn()
    vi.mocked(right.retryAfterImageLayout).mockImplementation(
      (_id: string, _retry: () => boolean, done: (visible: boolean) => void) => {
        settled = done
        return cancel
      },
    )
    h.button('定位選取元件').click()
    expect(notice.hidden).toBe(true)
    settled(true)
    expect(notice.hidden).toBe(true)
    h.button('定位選取元件').click()
    settled(false)
    expect(notice.hidden).toBe(false)
    expect(notice.textContent).toBe('「尚未儲存」在手機隱藏。')
    h.button('定位選取元件').click()
    h.dialogHandle.close()
    expect(cancel).toHaveBeenCalledOnce()
  })

  it('translates existing frames in place and closes from a preview back to the opener', () => {
    const h = open(false)
    const factory = vi.mocked(createDeviceCompareFrame)
    h.i18n.setLocale('en')
    expect(h.el.querySelector('h2')?.textContent).toBe('Compare devices')
    expect(h.selects[0]!.getAttribute('aria-label')).toBe('First preview device')
    expect(h.selects[1]!.selectedOptions[0]!.textContent).toBe('Mobile · 375 px')
    expect(h.button('Locate selection').hidden).toBe(true)
    expect(h.el.querySelectorAll('iframe')[0]?.title).toContain('Desktop')
    expect(factory).toHaveBeenCalledTimes(2)
    factory.mock.calls[1]![1].onEscape?.()
    expect(h.el.isConnected).toBe(false)
    expect(document.activeElement).toBe(h.trigger)
    h.dialogHandle.close()
    expect(h.onClose).toHaveBeenCalledOnce()
    for (const result of factory.mock.results) expect(result.value!.destroy).toHaveBeenCalledOnce()
  })

  it('swaps the sizes when choosing the device already shown in the other pane', () => {
    const h = open()
    h.change(0, 'mobile')
    expect(h.selects.map((el) => el.value)).toEqual(['mobile', 'desktop'])
    expect(h.el.querySelector('.sigil-compare-pane:first-child [role=status]')?.textContent).toBe(
      '「尚未儲存」在手機隱藏。',
    )
    expect(h.el.querySelector('.sigil-compare-pane:last-child [role=status]')?.textContent).toBe('')
    expect(h.engine.getHistory()).toEqual(h.history)
  })

  it('leaves the native select in charge of dismissing an open list with Escape', () => {
    const h = open()
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    h.selects[0]!.dispatchEvent(escape)
    expect(escape.defaultPrevented).toBe(false)
    expect(h.el.open).toBe(true)
    h.el.dispatchEvent(new Event('cancel', { cancelable: true }))
    expect(h.el.isConnected).toBe(false)
    expect(document.activeElement).toBe(h.trigger)
  })

  it('cycles keyboard focus between the last preview and the first dialog control', () => {
    const h = open(false)
    const portal = h.el
      .querySelector('.sigil-compare-pane:last-child .sigil-compare-viewport')!
      .appendChild(document.createElement('div'))
    portal.tabIndex = 0
    portal.focus()
    portal.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
    )
    expect(document.activeElement).toBe(h.button('符合面板'))
    h.button('符合面板').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }),
    )
    expect(document.activeElement).toBe(portal)
  })

  it('cleans up and reports initialization failure so a host can retry', () => {
    const mount = document.body.appendChild(document.createElement('main'))
    const canvasFrame = mount.appendChild(document.createElement('iframe'))
    const engine = createEngine({ doc: { version: 1, root: { id: 'card', type: 'section' } } })
    const onClose = vi.fn()
    const show = vi.spyOn(HTMLDialogElement.prototype, 'showModal').mockImplementationOnce(() => {
      throw new Error('modal unavailable')
    })
    try {
      expect(() => openDeviceCompareDialog({ mount, engine, canvasFrame, onClose })).toThrow(
        'modal unavailable',
      )
      expect(onClose).toHaveBeenCalledOnce()
      expect(mount.querySelector('dialog')).toBeNull()
      expect(createDeviceCompareFrame).not.toHaveBeenCalled()
      const handle = openDeviceCompareDialog({ mount, engine, canvasFrame, onClose })
      expect(mount.querySelector('dialog')?.open).toBe(true)
      handle.close()
    } finally {
      show.mockRestore()
      engine.destroy()
      mount.remove()
    }
  })

  it('leaves the other pane usable when a frame fails to open', () => {
    vi.mocked(createDeviceCompareFrame).mockImplementationOnce(() => {
      throw new Error('unavailable')
    })
    const h = open()
    expect(h.selects[0]!.disabled).toBe(true)
    expect(h.button('同步捲動').disabled).toBe(true)
    expect(h.el.querySelector('.sigil-compare-pane-head [role=status]')?.textContent).toContain(
      '無法載入',
    )
    expect(document.activeElement).toBe(h.selects[1])
    expect(h.selects[1]!.disabled).toBe(false)
    h.el.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    )
    expect(h.el.isConnected).toBe(false)
    expect(document.activeElement).toBe(h.trigger)
  })
})
