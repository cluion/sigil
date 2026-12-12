import type { Engine, ResponsiveDevice } from '@cluion/sigil-core'
import {
  createCanvasAppearanceControls,
  type AppearanceControlsOptions,
  type AppearanceResult,
} from './canvas-appearance-controls.js'
import { createLayoutStylePreview } from './canvas-layout-preview.js'
import { uiText } from './i18n.js'

const tool = 'sticky'
const properties = ['position', 'top'] as const
type Changes = Partial<Record<(typeof properties)[number], string>>

function pixelOffset(value: string) {
  if (!/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value)) return
  const number = Number(value)
  if (Number.isFinite(number)) return number
}

export function hasStickyLayout(element: Element) {
  const style = element.ownerDocument.defaultView?.getComputedStyle(element)
  if (!style || style.writingMode !== 'horizontal-tb') return false
  if (style.bottom !== 'auto' || style.left !== 'auto' || style.right !== 'auto') return false
  if (style.position === 'sticky')
    return style.top === 'auto' || /^-?(?:\d+(?:\.\d+)?|\.\d+)px$/.test(style.top)
  return (style.position === 'static' || style.position === 'relative') && style.top === 'auto'
}

function scrollPort(element: HTMLElement) {
  const doc = element.ownerDocument
  const view = doc.defaultView!
  const root = doc.scrollingElement ?? doc.documentElement
  const clips = (value: string) => ['hidden', 'auto', 'scroll', 'overlay'].includes(value)
  const bodyIsViewport = view.getComputedStyle(doc.documentElement).overflowY === 'visible'
  for (
    let parent = element.parentElement;
    parent && parent !== root;
    parent = parent.parentElement
  ) {
    if (parent === doc.body && bodyIsViewport) continue
    const style = view.getComputedStyle(parent)
    if (style.display !== 'contents' && clips(style.overflowY))
      return { element: parent, nested: true, hidden: style.overflowY === 'hidden' }
  }
  const documentOverflow = view.getComputedStyle(bodyIsViewport ? doc.body : root).overflowY
  return { element: root, nested: false, hidden: documentOverflow === 'hidden' }
}

export function createCanvasStickyDraft(
  engine: Engine,
  element: HTMLElement,
  device: ResponsiveDevice,
  canContinue: () => boolean,
  acceptsStyleDeclaration?: (property: string, value: string) => boolean,
  reveal?: (beforeScroll: (scroller: Element | Window) => void) => void,
) {
  if (!hasStickyLayout(element)) return
  const preview = createLayoutStylePreview(
    { engine, element, device, canContinue },
    { position: ['static', 'relative', 'sticky'], top: ['0px', '45px'] },
    undefined,
    { position: ['position'], top: ['top'] },
  )
  if (!preview) return
  const { protectedProperties } = preview
  const original = preview.initial
  const view = element.ownerDocument.defaultView!
  const port = scrollPort(element)
  let restoreTrialScroll: (() => void) | undefined
  let value =
    original.position === 'sticky' ? 'sticky ' + original.top.replace(/px$/, '') : 'flow 0'
  let changes: Changes = {}
  let inheriting = false

  function allowed(pending: Changes) {
    return properties.every((property) => {
      const value = pending[property]
      if (value === undefined) return true
      try {
        return (
          !protectedProperties.has(property) && acceptsStyleDeclaration?.(property, value) !== false
        )
      } catch {
        return false
      }
    })
  }
  function measure() {
    const bounds = port.element.getBoundingClientRect()
    const top = port.nested ? bounds.top + port.element.clientTop : 0
    return {
      distance: Math.round(element.getBoundingClientRect().top - top),
      height: port.nested ? port.element.clientHeight : view.innerHeight,
      maxScroll: Math.max(0, port.element.scrollHeight - port.element.clientHeight),
    }
  }
  function restoreScroll() {
    const restore = restoreTrialScroll
    restoreTrialScroll = undefined
    restore?.()
  }
  return {
    kind: 'sticky' as const,
    value: () => value,
    changed: () => properties.some((property) => changes[property] !== undefined),
    protected: () => properties.some((name) => protectedProperties.has(name)),
    canInherit: () => preview.canInheritScope(),
    comparison: preview.comparison,
    set(_scope: typeof tool, raw: string): AppearanceResult {
      if (!preview.valid() || preview.comparison.showingOriginal) return 'unchanged'
      const [mode, input] = raw.split(' ')
      if (mode !== 'sticky' && mode !== 'flow') return 'invalid'
      const offset = pixelOffset(input ?? '')
      if (mode === 'sticky' && offset === undefined) return 'invalid'
      const position =
        mode === 'sticky' ? mode : original.position === 'relative' ? 'relative' : 'static'
      const top = mode === 'sticky' ? `${offset}px` : 'auto'
      const pending: Changes = {}
      if (position !== original.position) pending.position = position
      if (top !== original.top) pending.top = top
      if (!allowed(pending)) return 'unsupported'
      inheriting = false
      value = raw
      changes = pending
      preview.show(changes)
      return pending.position || pending.top ? 'changed' : 'unchanged'
    },
    inherit() {
      inheriting = preview.previewInheritance()
      if (!inheriting) preview.show(changes)
      return inheriting
    },
    resume() {
      inheriting = false
      preview.show(changes)
    },
    apply() {
      if (inheriting) return preview.applyInheritance() === 'applied'
      return allowed(changes) && preview.apply(changes) === 'applied'
    },
    scrollState() {
      const { distance, maxScroll } = measure()
      return {
        distance,
        hidden: port.hidden,
        canScroll: !port.hidden && maxScroll > port.element.scrollTop + 1,
        atTrial: !!restoreTrialScroll,
      }
    },
    testScroll() {
      if (!preview.valid()) return
      if (restoreTrialScroll) return restoreScroll()
      const { distance, height, maxScroll } = measure()
      const start = port.element.scrollTop
      if (port.hidden || start >= maxScroll - 1) return
      const step = Math.max(height * 0.6, distance + height * 0.25)
      const offsets = new Map<Element | Window, { top: number; left: number }>()
      function saveOffset(scroller: Element | Window) {
        if (scroller === view) scroller = element.ownerDocument.scrollingElement ?? scroller
        if (offsets.has(scroller)) return
        offsets.set(
          scroller,
          'scrollY' in scroller
            ? { top: scroller.scrollY, left: scroller.scrollX }
            : { top: scroller.scrollTop, left: scroller.scrollLeft },
        )
      }
      saveOffset(port.element)
      port.element.scrollTo({ top: Math.min(maxScroll, start + step), behavior: 'instant' })
      const actual = measure().distance
      if (
        view.getComputedStyle(element).position === 'sticky' &&
        actual < height &&
        actual + element.offsetHeight > 0
      )
        reveal?.(saveOffset)
      restoreTrialScroll = () => {
        for (const [scroller, offset] of offsets)
          scroller.scrollTo({ ...offset, behavior: 'instant' })
      }
    },
    onScroll(listener: () => void) {
      const target = port.nested ? port.element : view
      target.addEventListener('scroll', listener, { passive: true })
      return () => target.removeEventListener('scroll', listener)
    },
    valid: preview.valid,
    destroy() {
      preview.destroy()
      restoreScroll()
    },
  }
}

const labels = {
  title: ['調整捲動固定', 'Adjust sticky positioning'],
  value: ['捲動行為', 'Scroll behavior'],
  hint: ['', ''],
  presets: ['', ''],
  original: ['查看原設定', 'Show original'],
  originalShown: ['畫布目前顯示原設定。', 'The canvas is showing the original positioning.'],
  resume: ['返回預覽', 'Return to preview'],
  inherit: ['預覽沿用上層裝置', 'Preview inherited positioning'],
  inherited: [
    '套用後會移除此裝置的位置覆寫。',
    'Applying clears this device’s positioning overrides.',
  ],
  edit: ['返回固定設定', 'Back to positioning settings'],
  apply: ['套用捲動設定', 'Apply positioning'],
  cancel: ['取消', 'Cancel'],
  protected: [
    '目前由較高優先順序的 CSS 控制。',
    'A higher-priority CSS declaration controls this position.',
  ],
  invalid: ['請輸入有效的像素數值。', 'Enter a valid pixel offset.'],
  unsupported: ['無法儲存這個位置設定。', 'This positioning value cannot be saved.'],
  failed: ['無法套用位置設定。', 'Could not apply the positioning.'],
  inheritFailed: ['目前無法預覽沿用上層裝置。', 'Inherited positioning could not be previewed.'],
} as const

const copy = {
  flow: ['隨內容捲動', 'Scroll with content'],
  sticky: ['固定在捲動區頂端', 'Stick to the top'],
  offset: ['距頂端（px）', 'Top offset (px)'],
  test: ['向下試捲', 'Test scroll down'],
  reset: ['回到捲動起點', 'Return to scroll start'],
  hidden: ['上層容器限制了捲動。', 'The parent container prevents scrolling.'],
  end: ['目前無法繼續向下捲動。', 'There is no more room to scroll down.'],
  distance: [
    '元件距捲動區頂端 {px} px。',
    'The component is {px} px from the top of its scroll area.',
  ],
} as const

export function createCanvasStickyControls(
  options: AppearanceControlsOptions<typeof tool> & {
    draft: Pick<
      NonNullable<ReturnType<typeof createCanvasStickyDraft>>,
      'scrollState' | 'testScroll' | 'onScroll'
    >
  },
) {
  const doc = options.mount.ownerDocument
  const text = (key: keyof typeof copy, language: 0 | 1) =>
    uiText(options.i18n, 'canvas.sticky_' + key, copy[key][language])

  return createCanvasAppearanceControls({
    ...options,
    availableTools: [],
    name: tool,
    primary: tool,
    labels,
    presets: [],
    valueField(_, onInput) {
      const element = doc.createElement('div')
      element.className = 'sigil-appearance-value-fields'
      const label = doc.createElement('label')
      const caption = doc.createElement('span')
      const wrap = doc.createElement('span')
      wrap.className = 'sigil-appearance-scope-input'
      const select = doc.createElement('select')
      const choices = (['flow', 'sticky'] as const).map((key) => {
        const option = doc.createElement('option')
        option.value = key
        select.append(option)
        return { key, option }
      })
      const offsetField = doc.createElement('label')
      const offsetLabel = doc.createElement('span')
      const offset = doc.createElement('input')
      offset.type = 'number'
      offset.step = 'any'
      select.addEventListener('change', () => {
        if (select.value === 'sticky' && !offset.value) offset.value = '0'
        onInput()
      })
      offset.addEventListener('input', onInput)
      wrap.append(select)
      label.append(caption, wrap)
      offsetField.append(offsetLabel, offset)
      element.append(label, offsetField)
      return {
        element,
        focusTarget: select,
        read: () => select.value + ' ' + offset.value,
        write(value) {
          const [mode, pixels] = value.split(' ')
          select.value = mode!
          offset.value = pixels === 'auto' ? '' : (pixels ?? '')
        },
        refresh({ label, disabled, invalid, statusId, language }) {
          caption.textContent = label
          for (const { key, option } of choices) option.textContent = text(key, language)
          select.disabled = disabled
          select.setAttribute('aria-describedby', statusId)
          offsetField.hidden = select.value !== 'sticky'
          offsetLabel.textContent = text('offset', language)
          offset.disabled = disabled || offsetField.hidden
          offset.setAttribute('aria-invalid', String(invalid))
          offset.setAttribute('aria-describedby', statusId)
        },
      }
    },
    feedback() {
      const row = doc.createElement('div')
      row.className = 'sigil-appearance-contrast-panel'
      const test = doc.createElement('button')
      test.type = 'button'
      const result = doc.createElement('small')
      result.setAttribute('role', 'status')
      row.append(test, result)
      let language: 0 | 1 = 0
      function refresh(announce = true) {
        const state = options.draft.scrollState()
        test.textContent = text(state.atTrial ? 'reset' : 'test', language)
        test.disabled = !state.atTrial && !state.canScroll
        if (!announce) return
        const message = state.hidden
          ? text('hidden', language)
          : !state.canScroll && !state.atTrial
            ? text('end', language)
            : text('distance', language).replace('{px}', String(state.distance))
        if (result.textContent !== message) result.textContent = message
      }
      test.addEventListener('click', () => {
        options.draft.testScroll()
        refresh()
      })
      const stop = options.draft.onScroll(() => refresh(false))
      return {
        element: row,
        refresh(state) {
          language = state.language
          refresh()
        },
        destroy() {
          stop()
          row.remove()
        },
      }
    },
  })
}
