import {
  createId,
  isHiddenOnDevice,
  type Engine,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { createCanvasGapHandles, gapHandleCss } from './canvas-gap-handles.js'
import {
  createLayoutStylePreview,
  keepLayoutPreviewInFrame,
  type CanvasLayoutEditorOptions,
} from './canvas-layout-preview.js'
import { findComponentPath } from './component-path.js'
import { uiText } from './i18n.js'
import {
  createLayoutGapPatch,
  isLayoutGapValue,
  layoutGapAxes,
  layoutGapDirection,
} from './layout-gap.js'

export const gapEditorCss = `
${gapHandleCss}
.sigil-guide-gap-form { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; pointer-events:auto; }
.sigil-guide-gap-form > :is(p,footer,fieldset,details) { grid-column:1/-1; }
.sigil-guide-gap-options { grid-column:1/-1; display:flex; align-items:flex-start; flex-wrap:wrap; gap:4px 8px; }
.sigil-guide-gap-options details { flex:1 1 9rem; min-inline-size:0; }
.sigil-guide-gap-options details[open] { flex-basis:100%; }
.sigil-guide-gap-options button[aria-disabled=true] { opacity:.7; cursor:default; }
.sigil-guide-gap-form p { color:var(--sigil-color-muted,#475569); }
.sigil-guide-gap-form p[role=alert] { color:inherit; }
.sigil-guide-gap-more summary {box-sizing:border-box;min-block-size:44px;padding:10px 6px;cursor:pointer;}
.sigil-guide-gap-more[open] > button {margin-block-start:6px;}
.sigil-guide-gap-presets { min-inline-size:0; border:0; margin:0; padding:0; }
.sigil-guide-gap-presets legend { position:absolute; inline-size:1px; block-size:1px; padding:0; overflow:hidden; clip-path:inset(50%); white-space:nowrap; }
.sigil-guide-gap-preset-scope { display:flex; align-items:center; gap:8px; margin-block-end:4px; }
.sigil-guide-gap-preset-scope select { flex:1; min-inline-size:0; max-inline-size:11rem; min-block-size:32px; margin-inline-start:auto; }
.sigil-guide-gap-preset-row { display:flex; flex-wrap:wrap; gap:4px; }
.sigil-guide-gap-preset-row button { flex:1 0 36px; padding-inline:4px; white-space:nowrap; }
.sigil-guide-gap-preset-row button[aria-pressed=true] {
  color:var(--sigil-color-accent,#4f46e5); border-color:currentColor;
  background:var(--sigil-color-accent-soft,#eef2ff);
}
.sigil-guide-gap-field { display:grid; gap:4px; min-width:0; align-content:start; }
.sigil-guide-gap-form input { width:100%; min-width:0; min-height:36px; box-sizing:border-box; }
.sigil-guide-gap-form small { color:var(--sigil-color-danger,#b91c1c); }
.sigil-guide-gap-form small:empty { display:none; }
.sigil-guide-gap-form footer { display:flex; flex-wrap:wrap; gap:6px; justify-content:flex-end; }
.sigil-guide-gap-form footer button:first-child:not([hidden]) { margin-inline-end:auto; }
.sigil-guide-gap-form [hidden] { display:none; }
@media (pointer:coarse),(max-width:520px) {
  .sigil-guide-gap-preset-row button { flex-basis:44px; }
  .sigil-guide-gap-form input,.sigil-guide-gap-preset-scope select { min-height:44px; font-size:16px; }
}
`

const copy = {
  title: ['調整間距', 'Adjust gaps'],
  presets: ['間距預設（px）', 'Gap presets (px)'],
  preset_scope: ['預設套用至', 'Apply presets to'],
  preset_both: ['列距與欄距', 'Both gaps'],
  preset_single: ['{axis}預設', '{axis} presets'],
  row: ['列間距', 'Row gap'],
  column: ['欄間距', 'Column gap'],
  drag_row: ['畫布列間距', 'Row gap on canvas'],
  drag_column: ['畫布欄間距', 'Column gap on canvas'],
  drag_hint: [
    '拖曳或按方向鍵微調。按住 Shift 時，每次按鍵調整 10 px。',
    'Drag or use the arrow keys. Hold Shift to adjust by 10 px.',
  ],
  apply: ['套用間距', 'Apply gaps'],
  apply_and_recheck: ['套用並重測', 'Apply and recheck'],
  cancel: ['取消', 'Cancel'],
  inherit: ['預覽沿用上層', 'Preview inherited gaps'],
  suggest: ['試排建議間距', 'Try suggested gap'],
  suggestion_failed: [
    '建議值未達間距目標。可手動調整列距或欄距。',
    'The suggestion did not reach the spacing target. Adjust the row or column gap manually.',
  ],
  more_options: ['更多間距選項', 'More gap options'],
  clear: ['預覽清除間距覆寫', 'Preview clearing gap overrides'],
  edit: ['返回間距編輯', 'Back to gap settings'],
  inherited: [
    '列距 {row} · 欄距 {column}。套用後會清除此裝置的間距覆寫。',
    'Row gap {row} · Column gap {column}. Applying clears gap overrides for this device.',
  ],
  normal: ['預設', 'default'],
  protected: [
    '此間距由較高優先順序的 CSS 宣告控制。',
    'A higher-priority CSS declaration controls this gap.',
  ],
  invalid: ['請輸入非負間距，例如 12px。', 'Enter a non-negative gap, such as 12px.'],
  unsupported: ['這個間距無法儲存。', 'This gap value cannot be saved.'],
  failed: ['目前無法套用間距。', 'The gaps could not be applied.'],
} as const

type GapProperty = 'row-gap' | 'column-gap'
type Gaps = Partial<Record<GapProperty, string>>
type TextKey = keyof typeof copy

export interface TouchGapMeasure {
  minimum: number
  readGap(): number | undefined
  returnToCheck?: () => void
}

export function editableLayoutContainer(
  engine: Engine,
  id: string,
  device: ResponsiveDevice,
): boolean {
  const path = findComponentPath(engine.getTree(), id)
  return (
    !!path.at(-1)?.children?.length &&
    path.every(
      (node) =>
        !node.locked &&
        !node.shortcode &&
        node.type !== 'shortcode' &&
        node.type !== 'rich-text' &&
        !isHiddenOnDevice(node, device),
    )
  )
}

export function openCanvasGapEditor(
  options: CanvasLayoutEditorOptions,
  iframe: HTMLIFrameElement,
  measuredDirection?: 'x' | 'y',
  touchSpacing?: TouchGapMeasure,
) {
  const { engine, mount, element, device, i18n } = options
  const id = element.dataset.sigilId
  if (!id || !editableLayoutContainer(engine, id, device)) return
  const draft = createLayoutStylePreview<GapProperty>(
    options,
    { 'row-gap': ['1px', '2px'], 'column-gap': ['1px', '2px'] },
    undefined,
    {
      'row-gap': ['row-gap', 'grid-row-gap', 'gap', 'grid-gap'],
      'column-gap': ['column-gap', 'grid-column-gap', 'gap', 'grid-gap'],
    },
  )
  if (!draft) return
  const doc = mount.ownerDocument

  function t(key: TextKey) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'layout_guides.gap_' + key, copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  const form = doc.createElement('form')
  form.className = 'sigil-guide-gap-form'
  form.setAttribute('aria-label', t('title'))
  let closed = false
  let inheriting = false
  const controls: { handles?: ReturnType<typeof createCanvasGapHandles> } = {}
  const fields = layoutGapAxes.map((axis) => {
    const property = `${axis}-gap` as const
    const field = doc.createElement('div')
    field.className = 'sigil-guide-gap-field'
    const label = doc.createElement('label')
    label.textContent = t(axis)
    const input = doc.createElement('input')
    input.id = label.htmlFor = 'sigil-guide-gap-' + createId()
    input.type = 'text'
    input.className = 'sigil-input'
    const initial = draft.initial[property] || 'normal'
    input.value = initial
    input.spellcheck = false
    input.autocapitalize = 'off'
    input.autocomplete = 'off'
    input.disabled = draft.protectedProperties.has(property)
    const error = doc.createElement('small')
    error.id = 'sigil-gap-error-' + createId()
    input.setAttribute('aria-describedby', error.id)
    if (input.disabled) error.textContent = t('protected')
    field.append(label, input, error)
    form.append(field)
    return { field, axis, property, initial, input, error }
  })
  const editable = fields.filter(({ input }) => !input.disabled)
  const writingMode =
    measuredDirection && element.ownerDocument.defaultView?.getComputedStyle(element).writingMode
  const measuredField = writingMode
    ? editable.find(({ axis }) => layoutGapDirection(axis, writingMode) === measuredDirection)
    : undefined
  const presets = doc.createElement('fieldset')
  presets.className = 'sigil-guide-gap-presets'
  const presetLabel = doc.createElement('legend')
  presetLabel.textContent = t('presets')
  const scopeLabel = doc.createElement('div')
  scopeLabel.className = 'sigil-guide-gap-preset-scope'
  const scope = editable.length > 1 ? doc.createElement('select') : undefined
  if (scope) {
    const label = doc.createElement('label')
    scope.id = label.htmlFor = 'sigil-gap-preset-scope-' + createId()
    scope.className = 'sigil-input'
    label.textContent = t('preset_scope')
    const both = doc.createElement('option')
    both.value = 'both'
    both.textContent = t('preset_both')
    scope.append(both)
    for (const { axis } of editable) {
      const option = doc.createElement('option')
      option.value = axis
      option.textContent = t(axis)
      scope.append(option)
    }
    scope.value = measuredField?.axis ?? 'both'
    scope.addEventListener('change', syncPresets)
    scopeLabel.append(label, scope)
  } else if (editable[0]) {
    scopeLabel.textContent = t('preset_single').replace('{axis}', t(editable[0].axis))
  }
  const presetRow = doc.createElement('div')
  presetRow.className = 'sigil-guide-gap-preset-row'
  presets.append(presetLabel, scopeLabel, presetRow)
  const presetButtons: { button: HTMLButtonElement; value: string }[] = []
  if (editable.length) {
    for (const size of [0, 8, 16, 24, 32]) {
      const value = size + 'px'
      if (!supported(value)) continue
      const button = doc.createElement('button')
      button.type = 'button'
      button.className = 'sigil-btn sigil-btn--ghost'
      button.textContent = size + ' px'
      button.addEventListener('click', () => {
        for (const { input } of presetFields()) input.value = value
        update()
      })
      presetRow.append(button)
      presetButtons.push({ button, value })
    }
  }
  const note = doc.createElement('p')
  note.setAttribute('role', 'note')
  note.setAttribute('aria-live', 'polite')
  const feedback = doc.createElement('p')
  feedback.setAttribute('role', 'alert')
  feedback.hidden = true
  const footer = doc.createElement('footer')
  const inherit = doc.createElement('button')
  inherit.type = 'button'
  inherit.className = 'sigil-btn sigil-btn--ghost'
  inherit.hidden = !draft.canInherit
  inherit.disabled = draft.inheritanceProtected
  const inheritLabel = t(
    Object.keys(draft.localStyle).some((name) => /^all$/i.test(name)) ? 'clear' : 'inherit',
  )
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  cancel.className = 'sigil-btn sigil-btn--ghost'
  cancel.textContent = t('cancel')
  const apply = doc.createElement('button')
  apply.type = 'submit'
  apply.className = 'sigil-btn sigil-btn--primary'
  apply.textContent = t(touchSpacing?.returnToCheck ? 'apply_and_recheck' : 'apply')
  const suggestion = recommendedGap() ? doc.createElement('button') : undefined
  if (touchSpacing) {
    const tools = doc.createElement('div')
    tools.className = 'sigil-guide-gap-options'
    if (suggestion) {
      suggestion.type = 'button'
      suggestion.className = 'sigil-btn sigil-btn--ghost'
      suggestion.textContent = t('suggest')
      suggestion.addEventListener('click', trySuggestion)
      tools.append(suggestion)
    }
    if (presetButtons.length || !inherit.hidden) {
      const more = doc.createElement('details')
      more.className = 'sigil-guide-gap-more'
      const summary = doc.createElement('summary')
      summary.textContent = t('more_options')
      more.append(summary)
      if (presetButtons.length) more.append(presets)
      more.append(inherit)
      tools.append(more)
    }
    if (tools.childElementCount) form.append(tools)
  } else {
    if (presetButtons.length) form.prepend(presets)
    footer.append(inherit)
  }
  footer.append(cancel, apply)
  form.append(note, feedback, footer)

  function close(restoreFocus = false) {
    if (closed) return
    closed = true
    controls.handles?.destroy()
    draft?.destroy()
    form.remove()
    options.onClose(restoreFocus)
  }
  function supported(value: string) {
    try {
      return options.acceptsValue?.(value) !== false
    } catch {
      return false
    }
  }
  function values() {
    const gaps: Gaps = {}
    let invalid = false
    for (const { axis, property, initial, input, error } of fields) {
      if (input.disabled) continue
      const value = input.value.trim()
      const changed = value !== initial
      let message = ''
      if (changed) {
        try {
          message = isLayoutGapValue(axis, value) ? '' : t('invalid')
          if (!message && !supported(value)) message = t('unsupported')
        } catch {
          message = t('unsupported')
        }
      }
      if (message) invalid = true
      else if (changed) gaps[property] = value
      error.textContent = message
      if (message) input.setAttribute('aria-invalid', 'true')
      else input.removeAttribute('aria-invalid')
    }
    return { gaps, invalid }
  }
  function presetFields() {
    return !scope || scope.value === 'both'
      ? editable
      : editable.filter(({ axis }) => axis === scope.value)
  }
  function syncPresets() {
    const targets = presetFields()
    for (const { button, value } of presetButtons) {
      const selected =
        targets.length > 0 && targets.every(({ input }) => input.value.trim() === value)
      button.setAttribute('aria-pressed', String(selected))
    }
  }
  function recommendedGap() {
    if (!touchSpacing || !measuredField || inheriting) return
    const distance = touchSpacing.readGap()
    if (distance === undefined || distance >= touchSpacing.minimum) return
    const css = element.ownerDocument
      .defaultView!.getComputedStyle(element)
      .getPropertyValue(measuredField.property)
    const pixels = css === 'normal' ? 0 : css.endsWith('px') ? Number(css.slice(0, -2)) : NaN
    if (!Number.isFinite(pixels)) return
    const value = Math.ceil(pixels + touchSpacing.minimum - distance) + 'px'
    return supported(value) ? value : undefined
  }
  function trySuggestion() {
    if (!touchSpacing || !measuredField || suggestion?.getAttribute('aria-disabled') !== 'false')
      return
    if (!draft?.valid()) return close()
    const value = recommendedGap()
    if (!value) return update()
    const { input } = measuredField
    const before = input.value
    input.value = value
    const { gaps } = values()
    draft.show(gaps)
    if ((touchSpacing.readGap() ?? -1) >= touchSpacing.minimum) return update()
    input.value = before
    update('suggestion_failed')
  }
  function update(error?: 'failed' | 'protected' | 'suggestion_failed') {
    if (!draft?.valid()) return close()
    for (const { field } of fields) field.hidden = inheriting
    presets.hidden = inheriting
    inherit.textContent = inheriting ? t('edit') : inheritLabel
    note.hidden = !inheriting
    feedback.textContent = error ? t(error) : ''
    feedback.hidden = !error
    if (inheriting) {
      const style = element.ownerDocument.defaultView!.getComputedStyle(element)
      const gap = (value: string) => (!value || value === 'normal' ? t('normal') : value)
      note.textContent = t('inherited')
        .replace('{row}', () => gap(style.rowGap))
        .replace('{column}', () => gap(style.columnGap))
      apply.disabled = false
      suggestion?.setAttribute('aria-disabled', 'true')
    } else {
      const { gaps, invalid } = values()
      syncPresets()
      draft.show(gaps)
      apply.disabled = invalid || Object.keys(gaps).length === 0
      if (suggestion) suggestion.setAttribute('aria-disabled', String(invalid || !recommendedGap()))
    }
    keepLayoutPreviewInFrame(element)
    controls.handles?.schedule()
    options.onPreview()
  }
  form.addEventListener('input', (event) => {
    if (event.target !== scope) update()
  })
  inherit.addEventListener('click', () => {
    if (!draft.valid()) return close()
    if (inheriting) {
      inheriting = false
      update()
    } else if (draft.previewInheritance()) {
      inheriting = true
      update()
    } else update('protected')
    inherit.focus({ preventScroll: true })
  })
  form.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    event.stopPropagation()
    close(true)
  })
  cancel.addEventListener('click', () => close(true))
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (apply.disabled) return
    if (!draft.valid()) return close()
    const { gaps, invalid } = values()
    if (!inheriting && invalid) return update()
    const result = inheriting
      ? draft.applyInheritance()
      : draft.apply(gaps, (node, at) =>
          createLayoutGapPatch(node, at, {
            row: gaps['row-gap'],
            column: gaps['column-gap'],
          }),
        )
    if (result === 'applied') {
      close(true)
      touchSpacing?.returnToCheck?.()
    } else {
      inheriting = false
      update(result)
    }
  })

  update()
  mount.append(form)
  controls.handles = createCanvasGapHandles({
    iframe,
    element,
    form,
    panel: mount,
    fields: fields.map(({ axis, input }) => ({ axis, input, name: t(`drag_${axis}`) })),
    hint: t('drag_hint'),
    canInteract: () =>
      !closed &&
      !inheriting &&
      !draft.comparison.showingOriginal &&
      !mount.hidden &&
      !mount.hasAttribute('data-guide-switching') &&
      draft.valid(),
    acceptsValue: supported,
    onChange: update,
    onClose: () => close(true),
  })
  keepLayoutPreviewInFrame(element)
  const preferPresetFocus = doc.defaultView?.matchMedia?.(
    '(pointer:coarse),(max-width:520px)',
  ).matches
  const firstPreset =
    presetButtons.find(({ button }) => button.getAttribute('aria-pressed') === 'true')?.button ??
    presetButtons[0]?.button
  const first =
    measuredField?.input ??
    (!touchSpacing && preferPresetFocus ? firstPreset : undefined) ??
    editable[0]?.input ??
    cancel
  first.focus({ preventScroll: true })
  return {
    form,
    valid: draft.valid,
    close,
    comparison: draft.comparison,
    changes: {
      pending: () =>
        inheriting ||
        fields.some(({ input, initial }) => !input.disabled && input.value.trim() !== initial),
      apply,
    },
  }
}
