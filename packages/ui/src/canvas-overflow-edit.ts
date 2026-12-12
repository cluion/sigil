import type { Engine, ResponsiveDevice } from '@cluion/sigil-core'
import {
  createCanvasAppearanceControls,
  type AppearanceControlsOptions,
  type AppearanceResult,
} from './canvas-appearance-controls.js'
import { createLayoutStylePreview, keepLayoutPreviewInFrame } from './canvas-layout-preview.js'
import { uiText } from './i18n.js'

const axes = ['overflow-x', 'overflow-y'] as const
type Axis = (typeof axes)[number]
const modes = {
  visible: ['顯示', 'Visible'],
  clip: ['裁切', 'Clip'],
  hidden: ['隱藏', 'Hidden'],
  auto: ['需要時捲動', 'Scroll as needed'],
  scroll: ['捲動', 'Scroll'],
} as const
type Mode = keyof typeof modes
const choices = Object.keys(modes) as Mode[]
const names = {
  'overflow-x': ['水平溢出', 'Horizontal overflow'],
  'overflow-y': ['垂直溢出', 'Vertical overflow'],
} as const
const tool = 'overflow'

function modeOf(value: string): Mode | undefined {
  return choices.find((mode) => mode === value)
}

export function createCanvasOverflowDraft(
  engine: Engine,
  element: HTMLElement,
  device: ResponsiveDevice,
  canContinue: () => boolean,
  acceptsStyleDeclaration?: (property: string, value: string) => boolean,
) {
  const view = element.ownerDocument.defaultView!
  const initialScroll = { left: element.scrollLeft, top: element.scrollTop }
  const preview = createLayoutStylePreview(
    { engine, element, device, canContinue },
    { 'overflow-x': choices, 'overflow-y': choices },
    undefined,
    { 'overflow-x': ['overflow', 'overflow-x'], 'overflow-y': ['overflow', 'overflow-y'] },
  )
  if (!preview) return
  const initialValue = (axis: Axis) => {
    const computed = modeOf(preview.initial[axis]) ?? 'visible'
    const authored = modeOf(element.style.getPropertyValue(axis))
    if (preview.protectedProperties.has(axis) || !authored) return computed
    // The browser can make a visible or clipped axis scroll when its partner scrolls.
    if (
      authored === computed ||
      (authored === 'visible' && computed === 'auto') ||
      (authored === 'clip' && computed === 'hidden')
    )
      return authored
    return computed
  }
  const initial = {
    'overflow-x': initialValue('overflow-x'),
    'overflow-y': initialValue('overflow-y'),
  }
  let changes: Partial<Record<Axis, Mode>> = {}
  let inheriting = false

  function allowed(axis: Axis, mode: Mode) {
    try {
      return acceptsStyleDeclaration?.(axis, mode) !== false
    } catch {
      return false
    }
  }
  function atOriginalScroll() {
    element.scrollLeft = initialScroll.left
    element.scrollTop = initialScroll.top
  }
  atOriginalScroll()
  const editable = (axis: Axis) => !preview.protectedProperties.has(axis)
  const show = () => {
    preview.show(changes)
    keepLayoutPreviewInFrame(element)
  }

  return {
    kind: 'overflow' as const,
    value: () => axes.map((axis) => changes[axis] ?? initial[axis]).join(' '),
    changed: () => Object.keys(changes).length > 0,
    protected: () => axes.every((axis) => !editable(axis)),
    canInherit: () => preview.canInheritScope(),
    editable,
    comparison: {
      available: preview.comparison.available,
      get showingOriginal() {
        return preview.comparison.showingOriginal
      },
      toggle() {
        if (!preview.comparison.toggle()) return false
        if (preview.comparison.showingOriginal) atOriginalScroll()
        return true
      },
    },
    measurement() {
      const style = view.getComputedStyle(element)
      const page = element.ownerDocument.scrollingElement
      const pageOverflow = page ? page.scrollWidth - page.clientWidth : 0
      return {
        horizontal: modeOf(style.overflowX) ?? 'visible',
        vertical: modeOf(style.overflowY) ?? 'visible',
        width: Math.max(0, element.scrollWidth - element.clientWidth),
        height: Math.max(0, element.scrollHeight - element.clientHeight),
        pageOverflow: pageOverflow > 1 ? pageOverflow : 0,
      }
    },
    set(_scope: typeof tool, raw: string): AppearanceResult {
      if (!preview.valid() || preview.comparison.showingOriginal) return 'unchanged'
      inheriting = false
      const values = raw.split(' ').map(modeOf)
      if (values.length !== axes.length || values.includes(undefined)) return 'invalid'
      const pending: typeof changes = {}
      for (const [index, axis] of axes.entries()) {
        const mode = values[index]!
        if (mode === initial[axis] || !editable(axis)) continue
        if (!allowed(axis, mode)) return 'unsupported'
        pending[axis] = mode
      }
      changes = pending
      show()
      return Object.keys(changes).length ? 'changed' : 'unchanged'
    },
    inherit() {
      inheriting = preview.previewInheritance()
      if (inheriting) keepLayoutPreviewInFrame(element)
      else show()
      return inheriting
    },
    resume() {
      inheriting = false
      show()
    },
    apply() {
      if (inheriting) return preview.applyInheritance() === 'applied'
      for (const axis of axes) {
        const mode = changes[axis]
        if (mode && !allowed(axis, mode)) return false
      }
      return preview.apply(changes) === 'applied'
    },
    valid: preview.valid,
    destroy() {
      preview.destroy()
      atOriginalScroll()
    },
  }
}

const labels = {
  title: ['調整內容溢出', 'Adjust overflow'],
  value: ['溢出方式', 'Overflow behavior'],
  hint: ['', ''],
  presets: ['', ''],
  original: ['查看原設定', 'Show original'],
  originalShown: ['畫布目前顯示原設定。', 'The canvas is showing the original overflow.'],
  resume: ['返回預覽', 'Return to preview'],
  inherit: ['預覽沿用上層', 'Preview inherited'],
  inherited: [
    '套用後會移除此裝置的溢出覆寫。',
    'Applying removes the overflow overrides for this device.',
  ],
  edit: ['返回溢出設定', 'Back to overflow settings'],
  apply: ['套用溢出設定', 'Apply overflow'],
  cancel: ['取消', 'Cancel'],
  protected: [
    '溢出方式由較高優先順序的 CSS 宣告控制。',
    'Higher-priority CSS declarations control the overflow.',
  ],
  invalid: ['請選擇水平與垂直方向的溢出方式。', 'Choose how overflow works in both directions.'],
  unsupported: ['這個溢出設定無法儲存。', 'This overflow value cannot be saved.'],
  failed: [
    '無法套用溢出設定。請核對頁面樣式後再試。',
    'Could not apply the overflow. Check the page styles and try again.',
  ],
  inheritFailed: ['目前無法預覽沿用上層。', 'The inherited overflow could not be previewed.'],
} as const

export function createCanvasOverflowControls(
  options: AppearanceControlsOptions<typeof tool> & {
    draft: Pick<
      NonNullable<ReturnType<typeof createCanvasOverflowDraft>>,
      'editable' | 'measurement'
    >
  },
) {
  const doc = options.mount.ownerDocument
  const feedback = doc.createElement('p')
  feedback.className = 'sigil-appearance-detail sigil-appearance-overflow-result'
  feedback.setAttribute('role', 'status')
  const modeText = (mode: Mode, language: 0 | 1) =>
    uiText(options.i18n, 'canvas.overflow_mode_' + mode, modes[mode][language])
  return createCanvasAppearanceControls({
    ...options,
    availableTools: [],
    name: tool,
    primary: tool,
    labels,
    presets: [],
    detail() {
      const blocked = axes.filter((axis) => !options.draft.editable(axis))
      const axis = blocked[0]
      if (blocked.length !== 1 || !axis) return
      return [
        `${names[axis][0]}由現有 CSS 控制。`,
        `${names[axis][1]} is controlled by the existing CSS.`,
      ] as const
    },
    feedback: () => ({
      element: feedback,
      refresh({ language }) {
        const { horizontal, vertical, width, height, pageOverflow } = options.draft.measurement()
        const values = {
          x: modeText(horizontal, language),
          y: modeText(vertical, language),
          width,
          height,
        }
        const text = uiText(
          options.i18n,
          'canvas.overflow_measurement',
          language
            ? 'Canvas · Horizontal {x}, vertical {y} · Overflow {width} × {height} px'
            : '畫布 · 水平{x}、垂直{y} · 超出 {width} × {height} px',
        ).replace(/\{(\w+)\}/g, (token, name: string) =>
          Object.hasOwn(values, name) ? String(values[name as keyof typeof values]) : token,
        )
        const page = pageOverflow
          ? uiText(
              options.i18n,
              'canvas.overflow_page_amount',
              language ? 'Page overflow {width} px' : '頁面橫向溢出 {width} px',
            ).replace('{width}', String(pageOverflow))
          : uiText(
              options.i18n,
              'canvas.overflow_page_fits',
              language ? 'Page fits the preview width' : '頁面符合預覽寬度',
            )
        const status = `${text} · ${page}`
        if (feedback.textContent !== status) feedback.textContent = status
      },
      destroy: () => feedback.remove(),
    }),
    valueField: (_, onInput) => {
      const element = doc.createElement('div')
      element.className = 'sigil-appearance-value-fields'
      const controls = axes.map((axis) => {
        const label = doc.createElement('label')
        const caption = doc.createElement('span')
        const wrap = doc.createElement('span')
        wrap.className = 'sigil-appearance-scope-input'
        const select = doc.createElement('select')
        const entries = choices.map((mode) => {
          const option = doc.createElement('option')
          option.value = mode
          select.append(option)
          return { option, mode }
        })
        select.addEventListener('change', onInput)
        wrap.append(select)
        label.append(caption, wrap)
        element.append(label)
        return { axis, caption, select, entries }
      })
      return {
        element,
        focusTarget: (controls.find(({ axis }) => options.draft.editable(axis)) ?? controls[0]!)
          .select,
        read: () => controls.map(({ select }) => select.value).join(' '),
        write(value) {
          const values = value.split(' ')
          for (const [index, control] of controls.entries()) control.select.value = values[index]!
        },
        refresh({ disabled, statusId, language }) {
          for (const { axis, caption, select, entries } of controls) {
            caption.textContent = uiText(options.i18n, 'canvas.' + axis, names[axis][language])
            select.disabled = disabled || !options.draft.editable(axis)
            select.setAttribute('aria-describedby', statusId)
            for (const { option, mode } of entries) {
              option.textContent =
                mode === 'auto'
                  ? uiText(
                      options.i18n,
                      'canvas.overflow_mode_auto_short',
                      language ? 'As needed' : '需要時捲動',
                    )
                  : modeText(mode, language)
            }
          }
        },
      }
    },
  })
}
