import { type ReactiveI18n } from '@cluion/sigil-core'
import {
  createLayoutStylePreview,
  keepLayoutPreviewInFrame,
  type CanvasLayoutEditorOptions,
} from './canvas-layout-preview.js'
import { gridColumnsProperty } from './grid-columns.js'
import { uiText } from './i18n.js'

export const gridItemEditorCss = `
.sigil-guide-item-form { display:grid; gap:8px; pointer-events:auto; min-width:0; }
.sigil-guide-item-choices { display:flex; flex-wrap:wrap; gap:4px; }
.sigil-guide-item-form button[aria-pressed=true] {
  color:var(--sigil-color-accent,#4f46e5); border-color:currentColor;
  background:var(--sigil-color-accent-soft,#eef2ff);
}
.sigil-guide-item-form footer { display:flex; flex-wrap:wrap; gap:6px; justify-content:flex-end; }
.sigil-guide-item-form [data-inherit-placement] { margin-inline-end:auto; }
.sigil-guide-item-form [role=note] { color:var(--sigil-color-muted,#475569); }
.sigil-guide-item-form [role=alert] { color:var(--sigil-color-danger,#b91c1c); }
@media (pointer:coarse),(max-width:520px) {
  .sigil-layout-guides--docked:has(.sigil-guide-item-form) { inline-size:min(100%,30rem); }
  .sigil-guide-item-choices button { padding-inline:7px; white-space:normal; }
}
`

const property = 'grid-column'
const auto = 'auto'
const full = '1 / -1'
const inherit = 'inherit'
const columnDeclarations = [property, 'grid-column-start', 'grid-column-end']
const copy = {
  title: ['調整跨欄', 'Adjust column span'],
  auto: ['自動排列', 'Auto placement'],
  span: ['跨 {count} 欄', 'Span {count} columns'],
  full: ['橫跨整列', 'Full row'],
  inherit: ['預覽沿用上層', 'Preview inherited placement'],
  restore_area: ['預覽還原區域配置', 'Preview original grid area'],
  inherit_note: [
    '套用後會清除此裝置的跨欄覆寫。',
    'Applying clears the column overrides for this device.',
  ],
  apply: ['套用跨欄', 'Apply span'],
  cancel: ['取消', 'Cancel'],
  protected: ['跨欄由頁面樣式控制。', 'Page styles control this column span.'],
  unavailable: ['目前的格線欄數已變更，請重新選擇。', 'The grid has changed. Choose a span again.'],
  failed: ['目前無法套用跨欄。', 'The column span could not be applied.'],
} as const

function fixedTracks(value: string): number {
  const tracks = value.replace(/\[[^\]]*\]/g, ' ').trim()
  if (
    !tracks ||
    /\\|\b(?:var|env|attr)\(|\b(?:auto-fill|auto-fit|subgrid|masonry)\b/i.test(tracks) ||
    /^(?:none|inherit|initial|unset|revert(?:-layer)?)$/i.test(tracks)
  )
    return 0
  let start = 0
  let depth = 0
  let count = 0
  for (let i = 0; i <= tracks.length; i++) {
    const char = tracks[i]
    if (char === '(') depth++
    if (char === ')') depth--
    if (depth || (char && !/\s/.test(char))) continue
    const track = tracks.slice(start, i)
    start = i + 1
    if (!track) continue
    const repeat = /^repeat\((\d+),(.+)\)$/is.exec(track)
    count += repeat ? Number(repeat[1]) * fixedTracks(repeat[2]!) : 1
  }
  return count
}

function spanLimit(grid: HTMLElement) {
  // A resolved track list can include implicit columns, so also check the authored track count.
  const authored = fixedTracks(grid.style.getPropertyValue(gridColumnsProperty))
  const rendered = grid.ownerDocument.defaultView?.getComputedStyle(grid).gridTemplateColumns
  return Math.min(authored, fixedTracks(rendered ?? ''))
}

function placement(value: string) {
  const [start, end = auto] = value.split('/').map((part) => part.trim())
  if (start === auto && /^span [1-9]\d*$/.test(end)) return end
  if (end === auto && (start === auto || /^span [1-9]\d*$/.test(start ?? ''))) return start
  if (start === '1' && end === '-1') return full
}

export function openCanvasGridItemEditor(options: CanvasLayoutEditorOptions, grid: HTMLElement) {
  const { mount, element, i18n } = options
  const draft = createLayoutStylePreview(
    options,
    { [property]: ['auto', '1 / -1', 'span 2'] },
    { [property]: columnDeclarations.slice(1) },
    { [property]: columnDeclarations },
  )
  if (!draft) return
  const doc = mount.ownerDocument
  const english = /^en(?:-|$)/i.test(
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang,
  )
  const t = (key: keyof typeof copy) =>
    uiText(i18n, 'layout_guides.item_' + key, copy[key][english ? 1 : 0])
  const limit = spanLimit(grid)
  const initial = placement(draft.initial[property])
  const protectedAtStart = draft.protectedProperties.has(property)
  let proposed = initial
  let closed = false
  const form = doc.createElement('form')
  form.className = 'sigil-guide-item-form'
  form.setAttribute('aria-label', t('title'))
  const choices = doc.createElement('div')
  choices.className = 'sigil-guide-item-choices'
  const note = doc.createElement('p')
  note.setAttribute('role', 'note')
  note.textContent = t('inherit_note')
  const feedback = doc.createElement('p')
  feedback.setAttribute('role', 'alert')
  const footer = doc.createElement('footer')
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  cancel.className = 'sigil-btn sigil-btn--ghost'
  cancel.textContent = t('cancel')
  const apply = doc.createElement('button')
  apply.type = 'submit'
  apply.className = 'sigil-btn sigil-btn--primary'
  apply.textContent = t('apply')
  footer.append(cancel, apply)
  form.append(choices, note, feedback, footer)

  const buttons = new Map<string, HTMLButtonElement>()
  function addChoice(value: string, label: string) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = 'sigil-btn sigil-btn--ghost'
    button.textContent = label
    button.disabled = protectedAtStart
    button.addEventListener('click', () => {
      if (!draft?.valid()) return close()
      if (value === inherit) {
        if (!draft.previewInheritance()) return report('protected')
      } else {
        draft.show({})
        if (!available(value)) return report('unavailable')
        draft.show({ [property]: value === initial ? undefined : value })
      }
      proposed = value
      report()
      keepLayoutPreviewInFrame(element)
      options.onPreview()
    })
    buttons.set(value, button)
    choices.append(button)
    return button
  }
  addChoice(auto, t('auto'))
  for (let count = 2; count < limit && count <= 6; count++) {
    addChoice('span ' + count, t('span').replace('{count}', String(count)))
  }
  addChoice(full, t('full'))
  if (draft.canInherit) {
    const hasArea = Object.keys(draft.localStyle).some((name) => name.toLowerCase() === 'grid-area')
    const previewInherit = addChoice(inherit, t(hasArea ? 'restore_area' : 'inherit'))
    previewInherit.dataset.inheritPlacement = ''
    footer.prepend(previewInherit)
  }

  function available(value: string) {
    return value === auto || value === full || Number(value.slice(5)) < spanLimit(grid)
  }
  function report(error?: 'protected' | 'failed' | 'unavailable') {
    if (error) proposed = initial
    feedback.hidden = !error
    feedback.textContent = error ? t(error) : ''
    note.hidden = proposed !== inherit
    apply.disabled = !!error || proposed === initial
    for (const [value, button] of buttons) {
      button.setAttribute('aria-pressed', String(value === proposed))
    }
  }
  function close(restoreFocus = false) {
    if (closed) return
    closed = true
    draft?.destroy()
    form.remove()
    options.onClose(restoreFocus)
  }
  form.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    event.stopPropagation()
    close(true)
  })
  cancel.addEventListener('click', () => close(true))
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (apply.disabled || !proposed) return
    if (!draft.valid()) return close()
    draft.show({})
    if (proposed !== inherit && !available(proposed)) return report('unavailable')
    const result =
      proposed === inherit ? draft.applyInheritance() : draft.apply({ [property]: proposed })
    if (result === 'applied') close(true)
    else report(result)
  })
  report(protectedAtStart ? 'protected' : undefined)
  mount.append(form)
  keepLayoutPreviewInFrame(element)
  const focus = protectedAtStart ? cancel : (buttons.get(initial ?? '') ?? buttons.get(auto))
  focus?.focus({ preventScroll: true })
  return { form, valid: draft.valid, close, comparison: draft.comparison }
}
