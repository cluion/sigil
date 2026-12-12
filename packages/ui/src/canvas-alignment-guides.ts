import { createId, type I18n, type ReactiveI18n, type ResponsiveDevice } from '@cluion/sigil-core'
import { canvasViewportScale } from './canvas-visibility.js'
import { subscribeLocale, uiText } from './i18n.js'

const labels = {
  title: ['設定對齊參考線', 'Configure alignment guides'],
  columns: ['欄數', 'Columns'],
  margin: ['左右留白（px）', 'Side margins (px)'],
  gap: ['欄距（px）', 'Column gap (px)'],
  center: ['顯示中線', 'Show center line'],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
  width: ['每欄 {width} px', '{width} px per column'],
  invalid: [
    '欄數須為 1–24，留白及欄距須為 0–512 px 的整數。',
    'Enter 1–24 columns and whole-number margins and gaps from 0 to 512 px.',
  ],
  too_narrow: [
    '此寬度放不下這些欄格。請減少欄數、留白或欄距。',
    'The columns do not fit at this width. Reduce the column count, margins, or gaps.',
  ],
  defaults: ['使用裝置預設', 'Use device defaults'],
  hide: ['隱藏參考線', 'Hide guides'],
  cancel: ['取消', 'Cancel'],
  apply: ['顯示參考線', 'Show guides'],
} as const

const css = `
.sigil-alignment-grid {
  box-sizing:border-box;display:grid;grid-auto-rows:1fr;pointer-events:none;
}
.sigil-alignment-grid[hidden] {display:none;}
.sigil-alignment-grid > span {
  background:rgb(79 70 229 / .08);border-inline:1px solid rgb(79 70 229 / .52);
}
.sigil-alignment-grid[data-center]::after {
  content:'';position:absolute;inset-block:0;left:50%;border-inline-start:1px dashed #c026d3;
}
.sigil-canvas-alignment-grid {position:absolute;overflow:hidden;}
.sigil-alignment-guide-dialog {
  width:min(25rem,calc(100% - 24px));max-inline-size:none;max-block-size:calc(100dvh - 24px);
  box-sizing:border-box;padding:16px;overflow:auto;overscroll-behavior:contain;
  color:var(--sigil-color-text,#172033);background:var(--sigil-color-surface,#fff);
  border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:10px;
  box-shadow:0 16px 48px #0f172a40;font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-alignment-guide-dialog::backdrop {background:#0f172a70;}
.sigil-theme-dark .sigil-alignment-guide-dialog {
  color-scheme:dark;--alignment-guide-action-text:#0f172a;--alignment-guide-error:#fca5a5;
}
.sigil-alignment-guide-dialog h2 {margin:0;font-size:1.125rem;}
.sigil-alignment-guide-dialog form {display:grid;gap:10px;}
.sigil-alignment-guide-dialog p {margin:0;color:var(--sigil-color-muted,#475569);}
.sigil-alignment-guide-dialog [data-invalid] {color:var(--alignment-guide-error,#b91c1c);}
.sigil-alignment-guide-fields {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;}
.sigil-alignment-guide-fields label {display:grid;align-content:space-between;gap:4px;overflow-wrap:anywhere;}
.sigil-alignment-guide-dialog :is(button,input[type=number]) {
  box-sizing:border-box;min-inline-size:0;min-block-size:44px;padding:4px 8px;font:inherit;
  color:inherit;background:inherit;border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:6px;
}
.sigil-alignment-guide-dialog input[type=number] {inline-size:100%;font-size:16px;}
.sigil-alignment-guide-dialog button {cursor:pointer;overflow-wrap:anywhere;}
.sigil-alignment-guide-dialog button:disabled {opacity:.55;cursor:default;}
.sigil-alignment-guide-dialog :is(button,input):focus-visible {outline:2px solid var(--sigil-color-focus,#4f46e5);outline-offset:1px;}
.sigil-alignment-guide-center {display:flex;align-items:center;gap:8px;min-block-size:44px;}
.sigil-alignment-guide-center input {accent-color:var(--sigil-color-accent,#4f46e5);}
.sigil-alignment-guide-sample {
  position:relative;min-block-size:52px;border:1px solid var(--sigil-color-border,#cbd5e1);
  border-radius:6px;overflow:hidden;background:var(--sigil-color-surface-2,#f4f6f9);
}
.sigil-alignment-guide-sample > span {border-color:var(--sigil-color-accent,#4f46e5);}
.sigil-alignment-guide-dialog footer {display:flex;flex-wrap:wrap;justify-content:end;gap:6px;}
.sigil-alignment-guide-dialog button[type=submit] {
  color:var(--alignment-guide-action-text,#fff);background:var(--sigil-color-accent,#4f46e5);border-color:transparent;
}
@media(forced-colors:active) {
  .sigil-alignment-grid > span,.sigil-alignment-grid[data-center]::after {border-color:Highlight;}
}
`

interface GridSettings {
  columns: number
  margin: number
  gap: number
  center: boolean
}

export interface AlignmentGuidePreferences {
  enabled: boolean
  layouts: Partial<Record<ResponsiveDevice, GridSettings>>
}

const devices = ['desktop', 'tablet', 'mobile'] as const
const defaults: Record<ResponsiveDevice, GridSettings> = {
  desktop: { columns: 12, margin: 24, gap: 16, center: true },
  tablet: { columns: 8, margin: 20, gap: 16, center: true },
  mobile: { columns: 4, margin: 16, gap: 12, center: true },
}

const fields = [
  { key: 'columns', min: 1, max: 24 },
  { key: 'margin', min: 0, max: 512 },
  { key: 'gap', min: 0, max: 512 },
] as const

function isGridSettings(value: unknown): value is GridSettings {
  if (
    !value ||
    typeof value !== 'object' ||
    !('center' in value) ||
    typeof value.center !== 'boolean'
  )
    return false
  const settings = value as Record<string, unknown>
  return fields.every(({ key, min, max }) => {
    const number = settings[key]
    return typeof number === 'number' && Number.isInteger(number) && number >= min && number <= max
  })
}

export function readAlignmentGuidePreferences(
  value: unknown,
): AlignmentGuidePreferences | undefined {
  if (
    !value ||
    typeof value !== 'object' ||
    !('enabled' in value) ||
    typeof value.enabled !== 'boolean' ||
    !('layouts' in value) ||
    !value.layouts ||
    typeof value.layouts !== 'object'
  )
    return
  const layouts: AlignmentGuidePreferences['layouts'] = {}
  for (const device of devices) {
    const layout = (value.layouts as Record<string, unknown>)[device]
    if (isGridSettings(layout)) {
      const { columns, margin, gap, center } = layout
      layouts[device] = { columns, margin, gap, center }
    }
  }
  return { enabled: value.enabled, layouts }
}

function columnWidth({ columns, margin, gap }: GridSettings, width: number) {
  return (width - 2 * margin - (columns - 1) * gap) / columns
}

function drawGrid(grid: HTMLElement, settings: GridSettings, margin: string, gap: string) {
  if (grid.childElementCount !== settings.columns) {
    const doc = grid.ownerDocument
    grid.replaceChildren(
      ...Array.from({ length: settings.columns }, () => doc.createElement('span')),
    )
  }
  grid.style.gridTemplateColumns = `repeat(${settings.columns},minmax(0,1fr))`
  grid.style.paddingInline = margin
  grid.style.columnGap = gap
  grid.toggleAttribute('data-center', settings.center)
}

export function createCanvasAlignmentGuides(options: {
  mount: HTMLElement
  iframe: HTMLIFrameElement
  i18n?: I18n
  device(): ResponsiveDevice
  editing(): boolean
  focus(): void
  onChange?(): void
}) {
  const { mount, iframe, i18n } = options
  const doc = mount.ownerDocument
  const win = doc.defaultView!
  const viewport = iframe.parentElement!
  const style = doc.createElement('style')
  style.textContent = css
  const grid = doc.createElement('div')
  grid.className = 'sigil-alignment-grid sigil-canvas-alignment-grid'
  grid.hidden = true
  grid.setAttribute('aria-hidden', 'true')
  iframe.after(grid)
  mount.append(style)
  let layouts: AlignmentGuidePreferences['layouts'] = {}
  let enabled = false
  let frame = 0
  let active:
    { device: ResponsiveDevice; render(): void; close(restore: boolean): void } | undefined

  function settings(device: ResponsiveDevice) {
    return layouts[device] ?? defaults[device]
  }
  function width() {
    return Math.min(
      iframe.clientWidth,
      iframe.contentDocument?.documentElement?.clientWidth || iframe.clientWidth,
    )
  }
  function refresh() {
    if (active && (!options.editing() || active.device !== options.device())) active.close(false)
    if (!enabled || !options.editing()) grid.hidden = true
    if ((!enabled || !options.editing()) && !active) return
    if (frame) return
    frame = win.requestAnimationFrame(() => {
      frame = 0
      active?.render()
      const dimensions = settings(options.device())
      const viewportWidth = width()
      grid.hidden = !enabled || !options.editing() || columnWidth(dimensions, viewportWidth) < 1
      if (grid.hidden) return
      const scale = canvasViewportScale(viewport)
      const bounds = iframe.getBoundingClientRect()
      const origin = viewport.getBoundingClientRect()
      const left = bounds.left - origin.left + viewport.scrollLeft - viewport.clientLeft
      const top = bounds.top - origin.top + viewport.scrollTop - viewport.clientTop
      grid.style.left = `${left + iframe.clientLeft * scale}px`
      grid.style.top = `${top + iframe.clientTop * scale}px`
      grid.style.width = `${viewportWidth * scale}px`
      grid.style.height = `${iframe.clientHeight * scale}px`
      drawGrid(grid, dimensions, `${dimensions.margin * scale}px`, `${dimensions.gap * scale}px`)
    })
  }

  function canChange() {
    return !active && options.editing() && mount.isConnected && !mount.closest('[hidden],[inert]')
  }
  function setEnabled(value: boolean) {
    enabled = value
    refresh()
    options.onChange?.()
  }

  function open(trigger?: HTMLElement): boolean {
    if (!canChange()) return false
    const device = options.device()
    const dialog = doc.createElement('dialog')
    dialog.className = 'sigil-alignment-guide-dialog'
    const title = doc.createElement('h2')
    title.id = 'sigil-alignment-guides-' + createId()
    dialog.setAttribute('aria-labelledby', title.id)
    const form = doc.createElement('form')
    const dimensions = doc.createElement('p')
    const inputs = doc.createElement('div')
    inputs.className = 'sigil-alignment-guide-fields'
    const controls = fields.map(({ key, min, max }) => {
      const label = doc.createElement('label')
      const caption = doc.createElement('span')
      const input = doc.createElement('input')
      input.type = 'number'
      input.inputMode = 'numeric'
      input.min = String(min)
      input.max = String(max)
      input.required = true
      label.append(caption, input)
      inputs.append(label)
      return { key, caption, input }
    })
    const center = doc.createElement('label')
    center.className = 'sigil-alignment-guide-center'
    const centerInput = doc.createElement('input')
    centerInput.type = 'checkbox'
    const centerCaption = doc.createElement('span')
    center.append(centerInput, centerCaption)
    const sample = doc.createElement('div')
    sample.className = 'sigil-alignment-grid sigil-alignment-guide-sample'
    sample.setAttribute('aria-hidden', 'true')
    const status = doc.createElement('p')
    status.setAttribute('role', 'status')
    const footer = doc.createElement('footer')
    function button(type: 'button' | 'submit') {
      const control = doc.createElement('button')
      control.type = type
      footer.append(control)
      return control
    }
    const reset = button('button')
    const hide = button('button')
    const cancel = button('button')
    const apply = button('submit')
    hide.hidden = !enabled
    form.append(title, dimensions, inputs, center, sample, status, footer)
    dialog.append(form)
    mount.append(dialog)

    function t(key: keyof typeof labels) {
      const locale =
        (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
      return uiText(
        i18n,
        'alignment_guides.' + key,
        labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
      )
    }
    function populate(settings: GridSettings) {
      for (const { key, input } of controls) input.value = String(settings[key])
      centerInput.checked = settings.center
    }
    function read(): GridSettings | undefined {
      const [columns, margin, gap] = controls.map(({ input }) => input.valueAsNumber) as [
        number,
        number,
        number,
      ]
      const layout = { columns, margin, gap, center: centerInput.checked }
      if (isGridSettings(layout)) return layout
    }
    function render() {
      const size = width()
      const layout = read()
      const track = layout ? columnWidth(layout, size) : 0
      dimensions.textContent = `${t(device)} · ${size} px`
      status.toggleAttribute('data-invalid', track < 1)
      const message = !layout
        ? t('invalid')
        : track < 1
          ? t('too_narrow')
          : t('width').replace('{width}', String(Math.round(track * 10) / 10))
      if (status.textContent !== message) status.textContent = message
      apply.disabled = sample.hidden = track < 1
      if (layout && track >= 1)
        drawGrid(
          sample,
          layout,
          `${(100 * layout.margin) / size}%`,
          `${(100 * layout.gap) / (size - 2 * layout.margin)}%`,
        )
    }
    function translate() {
      title.textContent = t('title')
      for (const { key, caption } of controls) caption.textContent = t(key)
      centerCaption.textContent = t('center')
      reset.textContent = t('defaults')
      hide.textContent = t('hide')
      cancel.textContent = t('cancel')
      apply.textContent = t('apply')
      render()
    }
    const stopLocale = subscribeLocale(i18n, translate)
    function close(restore: boolean) {
      if (active?.close !== close) return
      active = undefined
      stopLocale()
      if (dialog.open) dialog.close()
      dialog.remove()
      if (!restore || !options.editing()) return
      if (trigger?.isConnected && !trigger.closest('[hidden],[inert]'))
        trigger.focus({ preventScroll: true })
      else options.focus()
    }
    form.addEventListener('input', render)
    form.addEventListener('submit', (event) => {
      event.preventDefault()
      const next = read()
      if (
        !next ||
        !options.editing() ||
        options.device() !== device ||
        columnWidth(next, width()) < 1
      )
        return
      layouts[device] = next
      close(true)
      setEnabled(true)
    })
    reset.addEventListener('click', () => {
      populate(defaults[device])
      render()
    })
    hide.addEventListener('click', () => {
      close(true)
      setEnabled(false)
    })
    cancel.addEventListener('click', () => close(true))
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault()
      close(true)
    })
    dialog.addEventListener('close', () => close(true))
    active = { device, render, close }
    populate(settings(device))
    translate()
    try {
      dialog.showModal()
    } catch {
      close(false)
      return false
    }
    controls[0]!.input.focus()
    return true
  }

  return {
    open,
    refresh,
    toggle(trigger?: HTMLElement) {
      if (!canChange()) return false
      if (!enabled && columnWidth(settings(options.device()), width()) < 1) return open(trigger)
      setEnabled(!enabled)
      return true
    },
    snapshot(): AlignmentGuidePreferences | undefined {
      if (enabled || Object.keys(layouts).length) return { enabled, layouts }
    },
    restore(preferences: AlignmentGuidePreferences | undefined) {
      if (!preferences) return
      enabled = preferences.enabled
      layouts = { ...preferences.layouts }
      refresh()
    },
    destroy() {
      active?.close(false)
      win.cancelAnimationFrame(frame)
      grid.remove()
      style.remove()
    },
  }
}
