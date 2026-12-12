import {
  createId,
  RESPONSIVE_BREAKPOINT_WIDTHS,
  type I18n,
  type ReactiveI18n,
} from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import { activatePreviewButtonOnTap } from './preview-search-navigation.js'
import { createViewportWidthPins, MAX_PINNED_WIDTHS } from './viewport-width-pins.js'
import {
  MAX_VIEWPORT_PRESET_NAME_LENGTH,
  normalizeViewportPresetName,
} from './viewport-preset-names.js'
import { createViewportSizeShortcutsControl } from './viewport-size-shortcuts-control.js'
import { createViewportSizeReview } from './viewport-size-review.js'
import {
  createViewportSizeShortcuts,
  type ViewportSize,
  type ViewportSizeShortcut,
  type ViewportSizeShortcutStore,
} from './viewport-size-shortcuts.js'
import {
  deviceForViewportWidth,
  formatViewportSize,
  isViewportDimension,
  isViewportWidth,
  MAX_VIEWPORT_WIDTH,
  MIN_VIEWPORT_WIDTH,
  parseViewportSizeText,
  CANVAS_ZOOM_CHOICES,
  canvasZoomOption,
  MAX_CANVAS_ZOOM,
  MIN_CANVAS_ZOOM,
  type CanvasZoom,
} from './viewport-width.js'

interface WidthTrialSession {
  change(width: number): void
  restore(): void
  complete(): void
}

type SizeReviewSession = Omit<WidthTrialSession, 'change'> & {
  change(width: number, height: number): void
}

export interface ViewportWidthControlOptions {
  mount: HTMLElement
  i18n?: I18n
  getTitle?(): string
  getTriggerLabel?(): string
  getReferenceWidth?(): number | null
  /** Offer whole-pixel widths from the CSS rule being previewed. */
  getRuleBreakpointWidths?(): readonly number[]
  getReferenceHeight?(): number | null | undefined
  /** Fill a size from the other comparison pane without committing it. */
  getOtherPreviewSize?(): { width: number; height?: number } | undefined
  /** Watch a viewport and show its measured width while a preset is active. */
  observeWidthOf?: Element
  /** Enable pinned widths. Use a storage namespace or false for this control's lifetime. */
  pinStorageKey?: string | false
  /** Offer shortcuts owned by the surrounding editor. */
  getPinnedWidths?(): readonly number[]
  getPinnedWidthName?(width: number): string | undefined
  /** Share full viewport sizes across previews, including session-only shortcuts. */
  viewportSizeShortcuts?: ViewportSizeShortcutStore
  getViewportWidth(): number | null
  getCurrentWidth(): number
  setViewportWidth(width: number): void
  resetViewportWidth(): void
  previewZoom?: { read(): CanvasZoom | undefined; set(zoom: CanvasZoom): void }
  previewSize?: {
    readHeight(): number | null | undefined
    set(width: number | null, height: number | null, zoom?: CanvasZoom): void
    beginWidthTrial?(): WidthTrialSession | undefined
    beginSizeReview?(): SizeReviewSession | undefined
  }
  editingZoom?: { read(): CanvasZoom | undefined; set(zoom: CanvasZoom): void }
}

const labels = {
  title: ['畫布寬度', 'Canvas width'],
  trigger: ['寬度', 'Width'],
  field: ['寬度（px）', 'Width (px)'],
  height: ['高度（px）', 'Height (px)'],
  automatic_height: ['自動', 'Automatic'],
  swap: ['互換寬高', 'Swap width and height'],
  paste_hint: ['可貼上 390 × 844，一次填入寬高。', 'Paste a size such as 390 × 844.'],
  paste_done: ['已填入 {size}。', 'Entered {size}.'],
  paste_invalid: [
    '寬高都須為 {min} 到 {max} 之間的整數。',
    'Both dimensions must be whole numbers from {min} to {max}.',
  ],
  zoom: ['預覽倍率', 'Preview zoom'],
  editing_zoom: ['編輯倍率', 'Editing zoom'],
  zoom_fit: ['符合工作區', 'Fit to workspace'],
  zoom_custom: ['自訂倍率', 'Custom zoom'],
  zoom_percentage: ['倍率（%）', 'Zoom (%)'],
  zoom_invalid: [
    '請輸入 {min}% 到 {max}% 之間的整數。',
    'Enter a whole percentage from {min}% to {max}%.',
  ],
  style: ['對應樣式 · {device}', 'Styles at this width · {device}'],
  mobile: ['手機', 'Mobile'],
  tablet: ['平板', 'Tablet'],
  desktop: ['桌面', 'Desktop'],
  invalid: ['請輸入 {min} 到 {max} 之間的整數。', 'Enter a whole number from {min} to {max}.'],
  breakpoints: ['斷點兩側', 'Breakpoint edges'],
  rule_breakpoints: ['規則斷點兩側', 'Rule breakpoint edges'],
  recent: ['最近使用的寬度', 'Recently used widths'],
  pinned: ['常用寬度', 'Pinned widths'],
  pin_empty: ['固定寬度', 'Pin width'],
  pin: ['固定 {width} px', 'Pin {width} px'],
  unpin: ['取消固定 {width} px', 'Unpin {width} px'],
  pinned_status: ['已固定 {width} px。', 'Pinned {width} px.'],
  unpinned_status: ['已取消固定 {width} px。', 'Unpinned {width} px.'],
  pin_session: ['這項變更只保留到編輯器關閉。', 'This change lasts until the editor closes.'],
  pin_limit: ['最多可固定 {limit} 個寬度。', 'You can pin up to {limit} widths.'],
  manage_pins: ['管理常用寬度', 'Manage pinned widths'],
  manage_width: ['選擇常用寬度', 'Choose a pinned width'],
  width_name: ['寬度名稱', 'Width name'],
  width_name_hint: ['留空會顯示寬度與裝置。', 'Leave blank to show the width and device.'],
  save_name: ['儲存名稱', 'Save name'],
  saved_name: ['已更新 {width} px 的名稱。', 'Updated the name for {width} px.'],
  invalid_name: ['請輸入 {limit} 字以內的名稱。', 'Enter a name up to {limit} characters.'],
  missing_pin: ['這個寬度已取消固定。', 'This width is no longer pinned.'],
  no_pins: ['目前沒有常用寬度。', 'There are no pinned widths.'],
  back_to_width: ['返回寬度設定', 'Back to width settings'],
  choice: ['{width} px · {device}', '{width} px · {device}'],
  reference: ['使用畫布 {width} px', 'Use canvas width {width} px'],
  reference_size: ['使用畫布尺寸 {width} × {height} px', 'Use canvas size {width} × {height} px'],
  other_size: ['填入另一欄 {width} × {height} px', 'Copy other preview size {width} × {height} px'],
  other_auto: [
    '填入另一欄 {width} px，自動高度',
    'Copy other preview width {width} px and automatic height',
  ],
  reset: ['使用裝置預設寬度', 'Use device preset'],
  cancel: ['取消', 'Cancel'],
  apply: ['套用', 'Apply'],
  try_width: ['即時試寬', 'Try widths live'],
  live_width: ['試看寬度', 'Live preview width'],
  jump_edge: ['跳到斷點兩側', 'Jump to a breakpoint edge'],
  keep_width: ['保留寬度', 'Keep width'],
  review_sizes: ['巡覽常用尺寸', 'Review saved sizes'],
} as const

const { mobile, tablet } = RESPONSIVE_BREAKPOINT_WIDTHS
const breakpointWidths = [mobile, mobile + 1, tablet, tablet + 1]
const recentLimit = 4

const css = `
.sigil-viewport-width-dialog {
  --vw-paper:var(--sigil-color-surface,#fff);--vw-text:var(--sigil-color-text,#172033);
  --vw-muted:var(--sigil-color-muted,#475569);--vw-line:var(--sigil-color-border-strong,#94a3b8);
  --vw-accent:var(--sigil-color-accent,#4f46e5);--vw-on-accent:white;--vw-error:#b91c1c;
  position:fixed;inset:0 auto 0 var(--vw-center,50%);transform:translateX(-50%);
  box-sizing:border-box;width:min(22rem,calc(100% - 24px),var(--vw-host,100%));max-height:calc(100dvh - 24px);
  margin:auto 0;padding:16px;overflow:auto;overscroll-behavior:contain;color-scheme:light;
  background:var(--vw-paper);color:var(--vw-text);border:1px solid var(--vw-line);
  border-radius:var(--sigil-radius-md,10px);box-shadow:0 16px 48px #0f172a32;
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);container:sigil-width-dialog / inline-size;
}
.sigil-theme-dark .sigil-viewport-width-dialog {
  color-scheme:dark;--vw-paper:var(--sigil-color-surface,#1e293b);--vw-text:var(--sigil-color-text,#f1f5f9);
  --vw-muted:var(--sigil-color-muted,#bdcadd);--vw-line:var(--sigil-color-border-strong,#64748b);
  --vw-accent:var(--sigil-color-accent,#a5b4fc);--vw-on-accent:#0f172a;--vw-error:#fca5a5;
}
.sigil-viewport-width-dialog::backdrop {background:#0f172a70;}
.sigil-viewport-width-dialog[data-width-trial] {inset-block:auto 12px;padding:12px;}
.sigil-viewport-width-dialog[data-width-trial]::backdrop {background:transparent;}
.sigil-viewport-width-dialog[data-width-trial] h2 {margin-block-end:4px;}
.sigil-viewport-width-dialog .sigil-viewport-width-trial input[type=range] {padding:0;border:0;margin:0;accent-color:var(--vw-accent);}
.sigil-viewport-width-trial [data-breakpoint] {width:100%;height:44px;font-size:16px;}
.sigil-viewport-width-trial footer {margin-block-start:8px;}
.sigil-viewport-size-review select {inline-size:100%;font-size:16px;text-overflow:ellipsis;}
.sigil-viewport-size-review-navigation {
  display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:8px;align-items:center;
  margin-block-start:8px;
}
.sigil-viewport-size-review-navigation p {font-size:.875em;text-align:center;}
.sigil-viewport-size-review-navigation button[aria-disabled=true] {opacity:.55;cursor:default;}
.sigil-viewport-width-dialog h2 {margin:0 0 16px;font-size:1.125rem;line-height:1.3;}
.sigil-viewport-width-dialog label {display:block;font-weight:600;}
.sigil-viewport-width-dialog :is(input,button,select) {box-sizing:border-box;min-height:44px;max-width:100%;
  padding:6px 12px;border:1px solid var(--vw-line);border-radius:6px;background:var(--vw-paper);color:inherit;font:inherit;}
.sigil-viewport-width-dialog input {width:100%;margin:4px 0;font-size:16px;font-variant-numeric:tabular-nums;}
.sigil-viewport-width-dialog :is(input,button,select):focus-visible {outline:2px solid var(--sigil-color-focus,var(--vw-accent));outline-offset:1px;}
.sigil-viewport-width-dialog .sigil-viewport-width-zoom {display:grid; gap:4px; margin-block:12px;}
.sigil-viewport-width-zoom > label {display:grid;gap:4px;}
.sigil-viewport-width-dimensions {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}
.sigil-viewport-width-size-actions {display:flex;align-items:center;flex-wrap:wrap;gap:6px 8px;margin-block-start:6px;}
.sigil-viewport-width-size-actions p {flex:1 1 8rem;}
.sigil-viewport-width-size-actions p[data-invalid] {color:var(--vw-error);}
.sigil-viewport-width-size-actions button:disabled {opacity:.55; cursor:default;}
.sigil-viewport-width-zoom select {width:100%; font-size:16px;}
.sigil-viewport-width-dialog input[aria-invalid=true] {border-color:var(--vw-error);}
.sigil-viewport-width-dialog p {margin:2px 0;color:var(--vw-muted);}
.sigil-viewport-width-dialog [role=alert] {color:var(--vw-error);}
.sigil-viewport-width-dialog p:empty {display:none;}
.sigil-viewport-width-dialog button {cursor:pointer;font-weight:550;overflow-wrap:anywhere;}
.sigil-viewport-width-choices {margin-block:12px;}
.sigil-viewport-width-choices h3 {margin:0 0 6px;font-size:.875rem;}
.sigil-viewport-width-choices-grid {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;}
.sigil-viewport-width-dialog .sigil-viewport-width-choices button {
  display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;column-gap:8px;
  min-width:0;padding:5px 8px;font-variant-numeric:tabular-nums;
}
.sigil-viewport-width-choices button:only-child {grid-column:1/-1;}
.sigil-viewport-width-choices button span {font-size:.875em;color:var(--vw-muted);}
.sigil-viewport-width-dialog .sigil-viewport-width-choices button[aria-pressed=true] {
  border-color:var(--vw-accent);box-shadow:inset 0 0 0 1px var(--vw-accent);
}
.sigil-viewport-width-dialog button[data-reset] {border-color:transparent;color:var(--vw-accent);padding-inline:2px;}
.sigil-viewport-width-references {display:flex;flex-wrap:wrap;gap:6px;}
.sigil-viewport-width-pin {display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;margin-top:6px;}
.sigil-viewport-width-pin button {min-width:44px;}
.sigil-viewport-width-pin button:disabled {opacity:.5;cursor:default;}
.sigil-viewport-width-pin p {flex:1 1 8rem;font-size:.875em;}
.sigil-viewport-width-manager select {width:100%;margin-block:4px 12px;font-size:16px;text-overflow:ellipsis;}
.sigil-viewport-width-manager [role=status] {min-height:1.25em;margin-block-start:8px;}
.sigil-viewport-width-manager button:disabled {opacity:.5;cursor:default;}
.sigil-viewport-width-manager .sigil-width-unpin {color:var(--vw-error);justify-self:start;margin-block-start:10px;}
.sigil-viewport-width-dialog footer {display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:12px;}
.sigil-viewport-width-dialog:has(.sigil-viewport-width-form:not([hidden])) {scroll-padding-block-end:78px;}
.sigil-viewport-width-form > footer {
  position:sticky;bottom:-16px;z-index:1;margin-inline:-16px;margin-block-end:-16px;
  padding:8px 16px 16px;border-block-start:1px solid var(--vw-line);background:var(--vw-paper);
}
.sigil-viewport-width-dialog button[type=submit] {border-color:var(--vw-accent);background:var(--vw-accent);color:var(--vw-on-accent);}
.sigil-viewport-width-dialog button[hidden] {display:none;}
@container sigil-width-dialog (max-width:275px) {
  .sigil-viewport-width-dialog .sigil-viewport-width-choices button:not(:only-child) {
    flex-direction:column;align-items:flex-start;justify-content:center;row-gap:2px;
  }
}
@media (hover:hover) { .sigil-viewport-width-dialog button:hover {text-decoration:underline;text-underline-offset:3px;} }
`

function createZoomDraft(
  doc: Document,
  initial: CanvasZoom,
  label: 'zoom' | 'editing_zoom',
  t: (key: keyof typeof labels) => string,
  onInput: () => void,
) {
  const element = doc.createElement('div')
  element.className = 'sigil-viewport-width-zoom'
  const choiceLabel = doc.createElement('label')
  const caption = doc.createElement('span')
  const choices = doc.createElement('select')
  const fit = doc.createElement('option')
  const custom = doc.createElement('option')
  for (const choice of CANVAS_ZOOM_CHOICES) {
    const item = choice === 'fit' ? fit : doc.createElement('option')
    item.value = String(choice)
    if (typeof choice === 'number') item.textContent = `${Math.round(choice * 100)}%`
    choices.append(item)
  }
  if (typeof initial === 'number' && !CANVAS_ZOOM_CHOICES.some((choice) => choice === initial)) {
    const item = doc.createElement('option')
    item.value = String(initial)
    item.textContent = `${Math.round(initial * 100)}%`
    choices.append(item)
  }
  custom.value = 'custom'
  choices.append(custom)
  choices.value = String(initial)
  choiceLabel.append(caption, choices)

  const customField = doc.createElement('div')
  const customLabel = doc.createElement('label')
  const percentage = doc.createElement('input')
  percentage.id = 'sigil-viewport-zoom-' + createId()
  percentage.type = 'number'
  percentage.inputMode = 'numeric'
  percentage.min = String(MIN_CANVAS_ZOOM * 100)
  percentage.max = String(MAX_CANVAS_ZOOM * 100)
  percentage.step = '1'
  percentage.value = initial === 'fit' ? percentage.min : String(Math.round(initial * 100))
  customLabel.htmlFor = percentage.id
  const error = doc.createElement('p')
  error.id = percentage.id + '-error'
  error.setAttribute('role', 'alert')
  percentage.setAttribute('aria-describedby', error.id)
  customField.append(customLabel, percentage, error)
  element.append(choiceLabel, customField)

  let adjusted = false
  function read() {
    if (choices.value !== 'custom') return canvasZoomOption(choices.value)
    const percent = percentage.valueAsNumber
    if (Number.isInteger(percent)) return canvasZoomOption(String(percent / 100))
  }

  choices.addEventListener('change', () => {
    adjusted = true
    onInput()
    if (choices.value === 'custom') {
      percentage.focus()
      percentage.select()
    }
  })
  percentage.addEventListener('input', onInput)

  return {
    element,
    adjusted: () => adjusted,
    setDefault(value: CanvasZoom) {
      if (!adjusted) choices.value = String(value)
    },
    read,
    render(submitted: boolean) {
      caption.textContent = t(label)
      fit.textContent = t('zoom_fit')
      custom.textContent = t('zoom_custom')
      customLabel.textContent = t('zoom_percentage')
      const isCustom = choices.value === 'custom'
      customField.hidden = !isCustom
      const invalid = submitted && isCustom && read() === undefined
      percentage.setAttribute('aria-invalid', String(invalid))
      error.textContent = invalid
        ? t('zoom_invalid').replace('{min}', percentage.min).replace('{max}', percentage.max)
        : ''
    },
    focus: () => percentage.focus(),
  }
}

function createWidthTrial(
  doc: Document,
  initial: number,
  session: WidthTrialSession,
  t: (key: keyof typeof labels) => string,
  describe: (width: number) => string,
  actions: { cancel(): void; keep(width: number): void },
) {
  const win = doc.defaultView!
  const form = doc.createElement('form')
  form.className = 'sigil-viewport-width-trial'
  const value = doc.createElement('p')
  const range = doc.createElement('input')
  range.type = 'range'
  range.dir = 'ltr'
  range.min = String(Math.min(280, initial))
  range.max = String(Math.max(1440, initial))
  range.step = '1'
  range.value = String(initial)
  const jump = doc.createElement('select')
  jump.dataset.breakpoint = ''
  const choices = ['', ...breakpointWidths.map(String)].map((width) => {
    const option = doc.createElement('option')
    option.value = width
    return option
  })
  jump.append(...choices)
  const footer = doc.createElement('footer')
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const keep = doc.createElement('button')
  keep.type = 'submit'
  footer.append(cancel, keep)
  form.append(value, range, jump, footer)
  let pending: number | undefined
  let applied: number | undefined

  function describeValue() {
    value.textContent = describe(range.valueAsNumber)
    range.setAttribute('aria-valuetext', value.textContent)
  }
  function render() {
    range.setAttribute('aria-label', t('live_width'))
    jump.setAttribute('aria-label', t('jump_edge'))
    for (const option of choices)
      option.textContent = option.value ? describe(Number(option.value)) : t('jump_edge')
    cancel.textContent = t('cancel')
    keep.textContent = t('keep_width')
    describeValue()
  }
  function flush() {
    if (pending !== undefined) win.cancelAnimationFrame(pending)
    pending = undefined
    const width = range.valueAsNumber
    if (width === applied) return
    applied = width
    session.change(width)
  }
  range.addEventListener('input', () => {
    describeValue()
    pending ??= win.requestAnimationFrame(flush)
  })
  range.addEventListener('keydown', (event) => {
    if (!event.shiftKey || event.altKey || event.ctrlKey || event.metaKey || event.isComposing)
      return
    const direction = ['ArrowLeft', 'ArrowDown'].includes(event.key)
      ? -1
      : ['ArrowRight', 'ArrowUp'].includes(event.key)
        ? 1
        : 0
    if (!direction) return
    event.preventDefault()
    range.valueAsNumber += 10 * direction
    describeValue()
    flush()
  })
  jump.addEventListener('change', () => {
    if (!jump.value) return
    range.value = jump.value
    jump.value = ''
    describeValue()
    flush()
  })
  cancel.addEventListener('click', actions.cancel)
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    flush()
    session.complete()
    actions.keep(range.valueAsNumber)
  })
  return {
    form,
    first: range,
    last: keep,
    render,
    start() {
      render()
      flush()
      range.focus({ preventScroll: true })
    },
    restore() {
      if (pending !== undefined) win.cancelAnimationFrame(pending)
      session.restore()
    },
  }
}

function createWidthManager(
  doc: Document,
  pins: ReturnType<typeof createViewportWidthPins>,
  t: (key: keyof typeof labels) => string,
  describe: (width: number) => string,
  goBack: () => void,
) {
  const form = doc.createElement('form')
  form.className = 'sigil-viewport-width-manager'
  form.hidden = true
  const fields = doc.createElement('div')
  const widthLabel = doc.createElement('label')
  const select = doc.createElement('select')
  select.id = 'sigil-pinned-width-' + createId()
  widthLabel.htmlFor = select.id
  const nameLabel = doc.createElement('label')
  const nameInput = doc.createElement('input')
  nameInput.type = 'text'
  nameInput.autocomplete = 'off'
  nameInput.maxLength = MAX_VIEWPORT_PRESET_NAME_LENGTH
  nameInput.id = select.id + '-name'
  nameLabel.htmlFor = nameInput.id
  const hint = doc.createElement('p')
  hint.id = nameInput.id + '-hint'
  const status = doc.createElement('p')
  status.id = nameInput.id + '-status'
  status.setAttribute('role', 'status')
  nameInput.setAttribute('aria-describedby', `${hint.id} ${status.id}`)
  const remove = doc.createElement('button')
  remove.type = 'button'
  remove.className = 'sigil-width-unpin'
  const empty = doc.createElement('p')
  const footer = doc.createElement('footer')
  const back = doc.createElement('button')
  back.type = 'button'
  const save = doc.createElement('button')
  save.type = 'submit'
  fields.append(widthLabel, select, nameLabel, nameInput, hint, remove)
  footer.append(back, save)
  form.append(fields, empty, status, footer)
  let widths: number[] = []
  let selected: number | undefined
  let message: { key: keyof typeof labels; width?: number; persisted?: boolean } | undefined

  function render() {
    widthLabel.textContent = t('manage_width')
    nameLabel.textContent = t('width_name')
    hint.textContent = t('width_name_hint')
    back.textContent = t('back_to_width')
    save.textContent = t('save_name')
    empty.textContent = t('no_pins')
    remove.textContent = t('unpin').replace('{width}', String(selected ?? ''))
    select.replaceChildren(
      ...widths.map((width) => {
        const option = doc.createElement('option')
        option.value = String(width)
        const name = pins.readName(width)
        option.textContent = name ? `${name} · ${describe(width)}` : describe(width)
        return option
      }),
    )
    select.value = selected === undefined ? '' : String(selected)
    fields.hidden = save.hidden = !widths.length
    empty.hidden = !!widths.length
    status.textContent = message
      ? t(message.key)
          .replace('{width}', String(message.width ?? ''))
          .replace('{limit}', String(MAX_VIEWPORT_PRESET_NAME_LENGTH)) +
        (message.persisted === false ? ' ' + t('pin_session') : '')
      : ''
  }

  function selectWidth(prefer?: number) {
    widths = pins.list()
    selected = prefer !== undefined && widths.includes(prefer) ? prefer : widths[0]
    nameInput.value = selected === undefined ? '' : (pins.readName(selected) ?? '')
    nameInput.removeAttribute('aria-invalid')
    render()
  }

  select.addEventListener('change', () => {
    message = undefined
    selectWidth(Number(select.value))
  })
  nameInput.addEventListener('input', () => {
    nameInput.removeAttribute('aria-invalid')
    status.textContent = ''
    message = undefined
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (form.hidden || selected === undefined) return
    if (normalizeViewportPresetName(nameInput.value) === undefined) {
      nameInput.setAttribute('aria-invalid', 'true')
      message = { key: 'invalid_name' }
      render()
      nameInput.focus()
      return
    }
    const result = pins.setName(selected, nameInput.value)
    message = result ? { key: 'saved_name', width: selected, ...result } : { key: 'missing_pin' }
    selectWidth(selected)
    if (!widths.length) back.focus()
  })
  remove.addEventListener('click', () => {
    if (form.hidden || selected === undefined) return
    const result = pins.setPinned(selected, false)
    message = result ? { key: 'unpinned_status', width: selected, ...result } : undefined
    selectWidth()
    ;(widths.length ? select : back).focus()
  })
  back.addEventListener('click', goBack)
  return {
    form,
    open(width: number) {
      message = undefined
      selectWidth(width)
      form.hidden = false
      ;(widths.length ? nameInput : back).focus()
    },
    render,
    first: () => (widths.length ? select : back),
    last: () => (widths.length ? save : back),
  }
}

/** Host the dialog in the editor theme and place the returned button in its toolbar. */
export function createViewportWidthControl(options: ViewportWidthControlOptions) {
  const { mount, i18n, observeWidthOf } = options
  const doc = mount.ownerDocument
  const pins =
    options.pinStorageKey === undefined
      ? undefined
      : createViewportWidthPins(doc.defaultView, options.pinStorageKey)
  const sizes = options.previewSize
    ? (options.viewportSizeShortcuts ??
      (options.pinStorageKey === undefined
        ? undefined
        : createViewportSizeShortcuts(doc.defaultView, options.pinStorageKey)))
    : undefined
  const button = doc.createElement('button')
  button.type = 'button'
  button.className = 'sigil-btn sigil-btn--ghost sigil-viewport-width-trigger'
  button.setAttribute('aria-haspopup', 'dialog')
  button.style.fontVariantNumeric = 'tabular-nums'
  let active: { render(): void; close(restoreFocus: boolean): void } | undefined
  let destroyed = false
  let recent: number[] = []

  function t(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const namespace = ['mobile', 'tablet', 'desktop'].includes(key) ? 'device' : 'viewport_width'
    return uiText(i18n, namespace + '.' + key, labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }

  function renderButton() {
    const height = options.previewSize?.readHeight()
    const width = Math.round(
      options.getViewportWidth() ??
        (observeWidthOf || height != null ? options.getCurrentWidth() : 0),
    )
    const size =
      width > 0 && Number.isSafeInteger(width)
        ? height == null
          ? `${width} px`
          : `${width} × ${height} px`
        : null
    const title = options.getTitle?.() ?? t('title')
    const label =
      size && height != null
        ? `${width}×${height}`
        : (size ?? options.getTriggerLabel?.() ?? t('trigger'))
    const name = size ? `${title} (${size})` : title
    if (button.textContent !== label) button.textContent = label
    if (button.title !== name) {
      button.title = name
      button.setAttribute('aria-label', name)
    }
  }

  function refresh() {
    renderButton()
    button.setAttribute('aria-expanded', String(!!active))
    active?.render()
  }

  function getPinnedWidths(): readonly number[] {
    const supplied = pins?.list() ?? options.getPinnedWidths?.() ?? []
    return Array.isArray(supplied) ? [...new Set(supplied.filter(isViewportWidth))] : []
  }

  function getPinnedWidthName(width: number): string | undefined {
    const name = pins ? pins.readName(width) : options.getPinnedWidthName?.(width)
    return typeof name === 'string' ? normalizeViewportPresetName(name) || undefined : undefined
  }

  function describe(width: number) {
    return t('choice')
      .replace('{width}', String(width))
      .replace('{device}', () => t(deviceForViewportWidth(width)))
  }

  function open(trigger: HTMLElement = button) {
    if (destroyed || active || !mount.isConnected || mount.closest('[hidden],[inert]')) return
    const dialog = doc.createElement('dialog')
    dialog.className = 'sigil-viewport-width-dialog'
    const style = doc.createElement('style')
    style.textContent = css
    const title = doc.createElement('h2')
    title.id = 'sigil-viewport-title-' + createId()
    dialog.setAttribute('aria-labelledby', title.id)
    const form = doc.createElement('form')
    form.className = 'sigil-viewport-width-form'
    form.noValidate = true
    const label = doc.createElement('label')
    const input = doc.createElement('input')
    input.type = 'number'
    input.inputMode = 'numeric'
    input.min = String(MIN_VIEWPORT_WIDTH)
    input.max = String(MAX_VIEWPORT_WIDTH)
    input.step = '1'
    input.required = true
    const initial = options.getViewportWidth() ?? Math.round(options.getCurrentWidth())
    if (isViewportWidth(initial)) input.value = String(initial)
    input.id = 'sigil-viewport-field-' + createId()
    label.htmlFor = input.id
    const device = doc.createElement('p')
    device.id = input.id + '-device'
    const error = doc.createElement('p')
    error.id = input.id + '-error'
    error.setAttribute('role', 'alert')
    input.setAttribute('aria-describedby', device.id + ' ' + error.id)
    const reset = doc.createElement('button')
    reset.type = 'button'
    reset.dataset.reset = ''
    const cancel = doc.createElement('button')
    cancel.type = 'button'
    const apply = doc.createElement('button')
    apply.type = 'submit'
    const footer = doc.createElement('footer')
    footer.append(cancel, apply)
    const ruleWidths = [...new Set(options.getRuleBreakpointWidths?.().filter(isViewportWidth))]
    const edgeWidths = ruleWidths.length ? ruleWidths : breakpointWidths
    const breakpoints = createChoices(
      ruleWidths.length ? 'rule_breakpoints' : 'breakpoints',
      edgeWidths,
    )
    const initialEditingZoom = options.editingZoom?.read()
    const initialZoom = initialEditingZoom ?? options.previewZoom?.read()
    type TrialPanel =
      ReturnType<typeof createWidthTrial> | ReturnType<typeof createViewportSizeReview>
    let trial: { title: 'try_width' | 'review_sizes'; panel: TrialPanel } | undefined
    function openTrial(titleKey: 'try_width' | 'review_sizes', panel: TrialPanel) {
      trial = { title: titleKey, panel }
      dialog.setAttribute('data-width-trial', '')
      form.hidden = true
      dialog.append(panel.form)
      title.textContent = t(titleKey)
      panel.start()
    }
    function keepTrial(width: number) {
      trial = undefined
      remember(width)
      close(true)
    }
    function reviewSizes(
      saved: readonly ViewportSizeShortcut[],
      current: ViewportSize | undefined,
    ) {
      if (active?.close !== close || !dialog.open || trial) return
      const session = options.previewSize?.beginSizeReview?.()
      if (!session) return
      openTrial(
        'review_sizes',
        createViewportSizeReview(doc, i18n, saved, current, {
          change: ({ width, height }) => session.change(width, height),
          cancel: () => close(true),
          restore: () => session.restore(),
          keep: ({ width }) => {
            session.complete()
            keepTrial(width)
          },
        }),
      )
    }
    const tryWidth =
      initialEditingZoom === undefined &&
      initialZoom !== undefined &&
      options.previewSize?.beginWidthTrial
        ? doc.createElement('button')
        : undefined
    if (tryWidth) {
      tryWidth.type = 'button'
      tryWidth.addEventListener('click', () => {
        if (active?.close !== close || !dialog.open || trial) return
        const width = isViewportWidth(input.valueAsNumber) ? input.valueAsNumber : initial
        if (!isViewportWidth(width)) return
        const session = options.previewSize?.beginWidthTrial?.()
        if (!session) return
        openTrial(
          'try_width',
          createWidthTrial(doc, width, session, t, describe, {
            cancel: () => close(true),
            keep: keepTrial,
          }),
        )
      })
    }
    const zoomDraft =
      initialZoom === undefined
        ? undefined
        : createZoomDraft(
            doc,
            initialZoom,
            initialEditingZoom === undefined ? 'zoom' : 'editing_zoom',
            t,
            render,
          )
    const initialHeight = options.previewSize?.readHeight()
    const heightRow = initialHeight !== undefined ? doc.createElement('div') : undefined
    const heightLabel = heightRow && doc.createElement('label')
    const heightCaption = heightRow && doc.createElement('span')
    const height = heightRow && doc.createElement('input')
    const heightError = heightRow && doc.createElement('p')
    const swap = heightRow && doc.createElement('button')
    const pasteStatus = heightRow && doc.createElement('p')
    let pastedSize: ViewportSize | 'invalid' | undefined
    if (heightRow && heightLabel && heightCaption && height && heightError && swap && pasteStatus) {
      height.type = 'number'
      height.inputMode = 'numeric'
      height.min = input.min
      height.max = input.max
      height.step = '1'
      height.value = initialHeight == null ? '' : String(initialHeight)
      heightError.id = input.id + '-height-error'
      heightError.setAttribute('role', 'alert')
      height.setAttribute('aria-describedby', heightError.id)
      heightLabel.append(heightCaption, height)
      swap.type = 'button'
      swap.addEventListener('click', () => {
        const width = input.valueAsNumber
        const value = height.valueAsNumber
        if (!isViewportWidth(width) || !isViewportDimension(value)) return
        fillSizeDraft(value, width)
      })
      height.addEventListener('input', () => {
        pastedSize = undefined
        updateDraftHeight()
      })
      pasteStatus.id = input.id + '-paste'
      pasteStatus.setAttribute('role', 'status')
      input.setAttribute('aria-describedby', `${device.id} ${error.id} ${pasteStatus.id}`)
      input.addEventListener('paste', pasteSize)
      height.addEventListener('paste', pasteSize)
      heightRow.append(heightLabel, heightError)
    }
    const sizeShortcuts =
      height && sizes && initialEditingZoom === undefined
        ? createViewportSizeShortcutsControl({
            doc,
            i18n,
            store: sizes,
            readDraft: () => {
              const width = input.valueAsNumber
              const draft = draftHeight()
              if (isViewportWidth(width) && typeof draft === 'number')
                return { width, height: draft }
            },
            readCurrent: () => {
              const width = options.getViewportWidth() ?? Math.round(options.getCurrentWidth())
              const visibleHeight = options.previewSize?.readHeight()
              if (
                isViewportWidth(width) &&
                typeof visibleHeight === 'number' &&
                isViewportDimension(visibleHeight)
              )
                return { width, height: visibleHeight }
            },
            choose: chooseSize,
            review:
              options.previewSize?.beginSizeReview && initialZoom !== undefined
                ? reviewSizes
                : undefined,
          })
        : undefined
    const pinPanel = pins && doc.createElement('div')
    const pin = pins && doc.createElement('button')
    const manage = pins && doc.createElement('button')
    const pinStatus = pins && doc.createElement('p')
    const manager = pins && createWidthManager(doc, pins, t, describe, backToWidth)
    if (pinPanel && pin && manage && pinStatus && manager) {
      pinPanel.className = 'sigil-viewport-width-pin'
      pin.type = manage.type = 'button'
      manage.addEventListener('click', () => {
        if (!dialog.open || form.hidden) return
        form.hidden = true
        title.textContent = t('manage_pins')
        manager.open(input.valueAsNumber)
      })
      pinStatus.setAttribute('role', 'status')
      pinPanel.append(pin, manage, pinStatus)
    }
    let pinnedWidths: readonly number[] = []
    let pinnedChoices: ReturnType<typeof createChoices> | undefined
    let recentChoices: ReturnType<typeof createChoices> | undefined
    let pinResult: { width: number; pinned: boolean; persisted: boolean } | undefined
    let pinLimitReached = false
    const referenceWidth = options.getReferenceWidth?.() ?? null
    const referenceHeight = height ? options.getReferenceHeight?.() : undefined
    const referenceSize =
      referenceWidth !== null &&
      isViewportWidth(referenceWidth) &&
      typeof referenceHeight === 'number' &&
      isViewportDimension(referenceHeight)
        ? { width: referenceWidth, height: referenceHeight }
        : undefined
    const reference =
      referenceWidth !== null && isViewportWidth(referenceWidth)
        ? doc.createElement('button')
        : undefined
    if (reference && referenceWidth !== null) {
      reference.type = 'button'
      reference.addEventListener('click', () => {
        if (referenceSize) chooseSize(referenceSize)
        else choose(referenceWidth)
      })
    }
    const otherSize = height ? options.getOtherPreviewSize?.() : undefined
    const copyOther =
      otherSize &&
      isViewportWidth(otherSize.width) &&
      (otherSize.height === undefined || isViewportDimension(otherSize.height))
        ? doc.createElement('button')
        : undefined
    if (copyOther && otherSize && height) {
      copyOther.type = 'button'
      copyOther.addEventListener('click', () => {
        if (!dialog.open || form.hidden) return
        fillSizeDraft(otherSize.width, otherSize.height)
        input.focus()
        input.select()
      })
    }
    if (heightRow && pasteStatus && swap) {
      const dimensions = doc.createElement('div')
      dimensions.className = 'sigil-viewport-width-dimensions'
      const widthField = doc.createElement('div')
      widthField.append(label, input, error)
      dimensions.append(widthField, heightRow)
      const sizeActions = doc.createElement('div')
      sizeActions.className = 'sigil-viewport-width-size-actions'
      sizeActions.append(pasteStatus, swap)
      form.append(dimensions, device, sizeActions)
    } else form.append(label, input, device, error)
    if (zoomDraft) form.append(zoomDraft.element)
    if (tryWidth) form.append(tryWidth)
    if (sizeShortcuts) form.append(sizeShortcuts.element)
    if (pinPanel) form.append(pinPanel)
    if (reference && copyOther) {
      const references = doc.createElement('div')
      references.className = 'sigil-viewport-width-references'
      references.append(reference, copyOther)
      form.append(references)
    } else if (reference) form.append(reference)
    else if (copyOther) form.append(copyOther)
    form.append(breakpoints.group, reset, footer)
    updateShortcuts()
    dialog.append(style, title, form)
    if (manager) dialog.append(manager.form)
    mount.append(dialog)
    let submitted = false
    function fit() {
      const rect = mount.getBoundingClientRect()
      const left = Math.max(0, rect.left)
      const right = Math.min(
        rect.right,
        doc.documentElement.clientWidth || doc.defaultView!.innerWidth,
      )
      if (right <= left) return
      dialog.style.setProperty('--vw-center', (left + right) / 2 + 'px')
      dialog.style.setProperty('--vw-host', Math.max(1, right - left - 16) + 'px')
    }
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(fit)
    observer?.observe(mount)
    doc.defaultView?.addEventListener('resize', fit)
    doc.addEventListener('scroll', fit, { capture: true, passive: true })

    function createChoices(
      key: 'breakpoints' | 'rule_breakpoints' | 'recent' | 'pinned',
      widths: readonly number[],
    ) {
      const group = doc.createElement('section')
      group.className = 'sigil-viewport-width-choices'
      const heading = doc.createElement('h3')
      heading.id = title.id + '-' + key
      group.setAttribute('aria-labelledby', heading.id)
      const grid = doc.createElement('div')
      grid.className = 'sigil-viewport-width-choices-grid'
      group.append(heading, grid)
      const choices = widths.map((width) => {
        const item = doc.createElement('button')
        item.type = 'button'
        const name = doc.createElement('strong')
        const label = doc.createElement('span')
        item.append(name, label)
        item.addEventListener('click', () => choose(width))
        grid.append(item)
        return { item, name, label, width }
      })
      function render(current: number | null) {
        heading.textContent = t(key)
        for (const { item, name, label, width } of choices) {
          const named = key === 'pinned' ? getPinnedWidthName(width) : undefined
          const description = describe(width)
          name.textContent = named ?? `${width} px`
          label.textContent = named ? description : t(deviceForViewportWidth(width))
          item.setAttribute('aria-label', named ? `${named} · ${description}` : description)
          item.setAttribute('aria-pressed', String(current === width))
        }
      }
      return { group, render }
    }
    function updateShortcuts() {
      pinnedWidths = getPinnedWidths()
      pinnedChoices?.group.remove()
      recentChoices?.group.remove()
      const recentShortcuts = recent.filter(
        (width) =>
          width !== referenceWidth && !pinnedWidths.includes(width) && !edgeWidths.includes(width),
      )
      pinnedChoices = pinnedWidths.length ? createChoices('pinned', pinnedWidths) : undefined
      recentChoices = recentShortcuts.length ? createChoices('recent', recentShortcuts) : undefined
      if (pinnedChoices) form.insertBefore(pinnedChoices.group, breakpoints.group)
      if (recentChoices) form.insertBefore(recentChoices.group, breakpoints.group)
    }
    function render() {
      if (trial) {
        title.textContent = t(trial.title)
        trial.panel.render()
        return
      }
      if (form.hidden && manager) {
        title.textContent = t('manage_pins')
        manager.render()
        return
      }
      title.textContent = options.getTitle?.() ?? t('title')
      label.textContent = t('field')
      zoomDraft?.render(submitted)
      if (height && heightCaption && heightError && swap) {
        heightCaption.textContent = t('height')
        height.placeholder = t('automatic_height')
        const invalid = submitted && draftHeight() === undefined
        height.setAttribute('aria-invalid', String(invalid))
        heightError.textContent = invalid
          ? t('invalid').replace('{min}', height.min).replace('{max}', height.max)
          : ''
        swap.textContent = t('swap')
        swap.disabled =
          !isViewportWidth(input.valueAsNumber) || !isViewportDimension(height.valueAsNumber)
      }
      if (pasteStatus) {
        let message = t('paste_hint')
        if (pastedSize === 'invalid')
          message = t('paste_invalid').replace('{min}', input.min).replace('{max}', input.max)
        else if (pastedSize)
          message = t('paste_done').replace(
            '{size}',
            formatViewportSize(pastedSize.width, pastedSize.height),
          )
        if (pasteStatus.textContent !== message) pasteStatus.textContent = message
        pasteStatus.toggleAttribute('data-invalid', pastedSize === 'invalid')
      }
      reset.textContent = t('reset')
      const current = options.getViewportWidth()
      reset.hidden = current === null
      cancel.textContent = t('cancel')
      apply.textContent = t('apply')
      if (tryWidth) tryWidth.textContent = t('try_width')
      if (reference && referenceWidth !== null)
        reference.textContent = t(referenceSize ? 'reference_size' : 'reference')
          .replace('{width}', String(referenceWidth))
          .replace('{height}', String(referenceSize?.height ?? ''))
      if (copyOther && otherSize)
        copyOther.textContent = t(otherSize.height === undefined ? 'other_auto' : 'other_size')
          .replace('{width}', String(otherSize.width))
          .replace('{height}', String(otherSize.height ?? ''))
      pinnedChoices?.render(current)
      recentChoices?.render(current)
      breakpoints.render(current)
      const width = input.valueAsNumber
      const valid = isViewportWidth(width)
      device.textContent = valid
        ? t('style').replace('{device}', t(deviceForViewportWidth(width)))
        : ''
      const invalid = submitted && !valid
      input.setAttribute('aria-invalid', String(invalid))
      error.textContent = invalid
        ? t('invalid').replace('{min}', input.min).replace('{max}', input.max)
        : ''
      sizeShortcuts?.render()
      if (pin && pinStatus) {
        if (manage) {
          manage.textContent = t('manage_pins')
          manage.hidden = !pinnedWidths.length
        }
        pin.disabled = !valid
        pin.textContent = valid
          ? t(pinnedWidths.includes(width) ? 'unpin' : 'pin').replace('{width}', String(width))
          : t('pin_empty')
        pinStatus.textContent = pinResult
          ? t(pinResult.pinned ? 'pinned_status' : 'unpinned_status').replace(
              '{width}',
              String(pinResult.width),
            ) + (pinResult.persisted ? '' : ' ' + t('pin_session'))
          : pinLimitReached
            ? t('pin_limit').replace('{limit}', String(MAX_PINNED_WIDTHS))
            : ''
      }
    }

    function backToWidth() {
      if (!manager || manager.form.hidden) return
      manager.form.hidden = true
      form.hidden = false
      updateShortcuts()
      render()
      ;(manage && !manage.hidden ? manage : input).focus()
    }

    function close(restoreFocus: boolean) {
      if (active?.close !== close) return
      active = undefined
      trial?.panel.restore()
      trial = undefined
      observer?.disconnect()
      doc.defaultView?.removeEventListener('resize', fit)
      doc.removeEventListener('scroll', fit, true)
      if (dialog.open) dialog.close()
      dialog.remove()
      refresh()
      if (restoreFocus && trigger.isConnected && !trigger.closest('[hidden],[inert]'))
        trigger.focus({ preventScroll: true })
    }
    function validateZoom() {
      if (!zoomDraft || zoomDraft.read() !== undefined) return true
      submitted = true
      render()
      zoomDraft.focus()
      return false
    }
    function updateDraftHeight() {
      if (initialHeight === null && initialZoom !== undefined)
        zoomDraft?.setDefault(height?.value ? 'fit' : initialZoom)
      render()
    }
    function fillSizeDraft(width: number, value?: number, fromPaste = false) {
      if (!height) return
      input.value = String(width)
      height.value = value === undefined ? '' : String(value)
      pastedSize = fromPaste && value !== undefined ? { width, height: value } : undefined
      pinResult = undefined
      pinLimitReached = false
      updateDraftHeight()
    }
    function pasteSize(event: ClipboardEvent) {
      if (event.defaultPrevented || !dialog.open || form.hidden) return
      const size = parseViewportSizeText(event.clipboardData?.getData('text/plain') ?? '')
      if (size?.height == null) return
      event.preventDefault()
      const { width, height } = size
      if (!isViewportWidth(width) || !isViewportDimension(height)) {
        pastedSize = 'invalid'
        render()
        return
      }
      fillSizeDraft(width, height, true)
    }
    function draftHeight(): number | null | undefined {
      if (!height || (!height.value && !height.validity.badInput)) return null
      const value = height.valueAsNumber
      if (isViewportDimension(value)) return value
    }
    function applyPreviewSize(width: number | null, trackWidth = false): boolean {
      if (!height || !options.previewSize) return false
      const value = draftHeight()
      if (value === undefined) {
        submitted = true
        render()
        height.focus()
        return true
      }
      if (value === initialHeight) return false
      options.previewSize.set(width, value, zoomDraft?.read())
      if (trackWidth && width !== null) remember(width)
      close(true)
      return true
    }
    function remember(width: number): void {
      if (options.getViewportWidth() === width && !edgeWidths.includes(width))
        recent = [width, ...recent.filter((past) => past !== width)].slice(0, recentLimit)
    }
    function applyZoom() {
      const choice = zoomDraft?.read()
      if (choice === undefined || choice === initialZoom) return
      if (initialEditingZoom === undefined) options.previewZoom?.set(choice)
      else options.editingZoom?.set(choice)
    }
    function chooseSize(size: ViewportSize) {
      if (
        active?.close !== close ||
        !dialog.open ||
        !dialog.isConnected ||
        options.editingZoom?.read() !== undefined
      )
        return
      if (!validateZoom()) return
      const zoom = initialHeight === null && !zoomDraft?.adjusted() ? 'fit' : zoomDraft?.read()
      options.previewSize?.set(size.width, size.height, zoom)
      remember(size.width)
      close(true)
    }
    function choose(width: number, keepWidth = false) {
      if (active?.close !== close || !dialog.open || !dialog.isConnected || !validateZoom()) return
      if (applyPreviewSize(keepWidth ? options.getViewportWidth() : width, !keepWidth)) return
      if (!keepWidth) {
        options.setViewportWidth(width)
        remember(width)
      }
      applyZoom()
      close(true)
    }
    input.addEventListener('input', () => {
      pastedSize = undefined
      pinResult = undefined
      pinLimitReached = false
      render()
    })
    pin?.addEventListener('click', () => {
      const width = input.valueAsNumber
      if (active?.close !== close || !dialog.open || !pins || !isViewportWidth(width)) return
      const result = pins.setPinned(width, !pinnedWidths.includes(width))
      pinResult = result && { width, ...result }
      pinLimitReached = !result
      updateShortcuts()
      render()
    })
    form.addEventListener('submit', (event) => {
      event.preventDefault()
      if (!dialog.open || !dialog.isConnected) return
      submitted = true
      const width = input.valueAsNumber
      if (!isViewportWidth(width)) {
        render()
        input.focus()
        return
      }
      const viewChanged =
        zoomDraft?.read() !== initialZoom || draftHeight() !== (initialHeight ?? null)
      choose(width, width === initial && viewChanged)
    })
    reset.addEventListener('click', () => {
      if (!dialog.open || !dialog.isConnected || options.getViewportWidth() === null) return
      if (!validateZoom()) return
      if (applyPreviewSize(null)) return
      options.resetViewportWidth()
      applyZoom()
      close(true)
    })
    cancel.addEventListener('click', () => close(true))
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault()
      if (form.hidden && !trial) backToWidth()
      else close(true)
    })
    dialog.addEventListener('close', () => close(true))
    dialog.addEventListener('keydown', (event) => {
      if (event.isComposing || event.keyCode === 229 || event.defaultPrevented) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        if (form.hidden && !trial) backToWidth()
        else close(true)
      } else if (event.key === 'Tab') {
        const first = trial?.panel.first ?? (form.hidden ? manager?.first() : input)
        const last = trial?.panel.last ?? (form.hidden ? manager?.last() : apply)
        if (doc.activeElement === (event.shiftKey ? first : last)) {
          event.preventDefault()
          ;(event.shiftKey ? last : first)?.focus()
        }
      }
    })
    active = { render, close }
    refresh()
    fit()
    dialog.showModal()
    input.focus({ preventScroll: true })
    input.select()
  }
  const onClick = () => open()
  activatePreviewButtonOnTap(button)
  button.addEventListener('click', onClick)
  const widthObserver =
    observeWidthOf && typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(renderButton)
      : null
  if (observeWidthOf) widthObserver?.observe(observeWidthOf)
  const stopLocale = subscribeLocale(i18n, refresh)
  refresh()
  return {
    button,
    open,
    close(restoreFocus = false) {
      active?.close(restoreFocus)
    },
    refresh,
    getPinnedWidths,
    getPinnedWidthName,
    viewportSizeShortcuts: sizes,
    destroy() {
      destroyed = true
      active?.close(false)
      stopLocale()
      widthObserver?.disconnect()
      button.removeEventListener('click', onClick)
      button.remove()
    },
  }
}
