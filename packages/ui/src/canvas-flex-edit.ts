import { createId, findNode, type ReactiveI18n } from '@cluion/sigil-core'
import {
  createLayoutStylePreview,
  keepLayoutPreviewInFrame,
  type CanvasLayoutEditorOptions,
} from './canvas-layout-preview.js'
import {
  flexCrossAxisChoices,
  flexDirectionChoices,
  flexLineAlignmentChoices,
  flexMainAxisChoices,
  flexWrapChoices,
} from './flex-options.js'
import { uiText } from './i18n.js'

export const flexEditorCss = `
.sigil-guide-flex-form { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; pointer-events:auto; }
.sigil-guide-flex-fields { display:contents; }
.sigil-guide-flex-form label { display:grid; align-content:start; gap:4px; min-width:0; }
.sigil-guide-flex-line-alignment { grid-column:1/-1; }
.sigil-guide-flex-form :is(input,select) { width:100%; min-width:0; block-size:36px; box-sizing:border-box; }
.sigil-guide-flex-form input[aria-invalid=true] { border-color:var(--sigil-color-danger,#b91c1c); }
.sigil-guide-flex-form small { color:var(--sigil-color-muted,#475569); }
.sigil-guide-flex-form [role=note] { color:var(--sigil-color-muted,#475569); }
.sigil-guide-flex-form [role=alert] { color:var(--sigil-color-danger,#b91c1c); }
.sigil-guide-flex-form > :is(p,footer) { grid-column:1/-1; }
.sigil-guide-flex-form footer { display:flex; gap:6px; justify-content:flex-end; flex-wrap:wrap; }
.sigil-guide-flex-form footer button:first-child:not([hidden]) { margin-inline-end:auto; }
.sigil-guide-flex-form [hidden] { display:none; }
@media (pointer:coarse),(max-width:520px) {
  .sigil-layout-guides--docked:has(.sigil-guide-flex-form) { inline-size:min(100%,30rem); }
  .sigil-guide-flex-form :is(input,select) { block-size:44px; font-size:16px; }
}
`

const copy = {
  title: ['調整 Flex 排列', 'Adjust flex layout'],
  itemTitle: ['調整 Flex 項目', 'Adjust flex item'],
  'flex-direction': ['排列方向', 'Direction'],
  'flex-wrap': ['項目換行', 'Wrapping'],
  'justify-content': ['主軸對齊', 'Main axis alignment'],
  'align-items': ['交叉軸對齊', 'Cross axis alignment'],
  'align-content': ['換行分布', 'Line distribution'],
  'align-self': ['個別對齊', 'Item alignment'],
  'flex-grow': ['填補空間', 'Extra space'],
  'flex-basis': ['起始尺寸', 'Starting size'],
  'flex-shrink': ['空間不足時', 'When space is tight'],
  shrinkBelowMinimum: ['可小於下限', 'Ignore min size'],
  invalidBasis: [
    '請輸入 auto、尺寸或百分比，例如 160px 或 50%。',
    'Enter auto, a size, or a percentage such as 160px or 50%.',
  ],
  unsupportedBasis: ['此頁面不支援這個尺寸值。', 'This size value is unavailable on this page.'],
  apply: ['套用排列', 'Apply layout'],
  applyItem: ['套用項目', 'Apply item layout'],
  cancel: ['取消', 'Cancel'],
  inherit: ['預覽沿用上層', 'Preview inherited layout'],
  edit: ['返回排列編輯', 'Back to layout settings'],
  inheritNote: [
    '套用後會清除此裝置的 Flex 排列覆寫。',
    'Applying clears the Flex layout overrides for this device.',
  ],
  inheritItem: ['預覽移除個別覆寫', 'Preview without item overrides'],
  editItem: ['返回項目編輯', 'Back to item settings'],
  inheritItemNote: [
    '套用後會清除此裝置個別設定的對齊、尺寸與空間分配。',
    'Applying clears item alignment, size, and space overrides for this device.',
  ],
  current: ['目前 CSS · {value}', 'Current CSS · {value}'],
  protectedField: ['由頁面樣式控制', 'Controlled by page styles'],
  protected: ['頁面樣式已控制所選的排列值。', 'Page styles control one or more selected values.'],
  failed: ['目前無法套用排列。', 'The layout could not be applied.'],
} as const

const normal = ['normal', '預設', 'Default'] as const
type FlexChoice = readonly [value: string, zh: string, en: string]
type FlexMinimum = 'min-width' | 'min-height'
const shrinkBelowMinimum = 'below-minimum'
const containerFields = {
  'flex-direction': flexDirectionChoices,
  'flex-wrap': flexWrapChoices,
  'justify-content': [normal, ...flexMainAxisChoices],
  'align-items': [normal, ...flexCrossAxisChoices],
  'align-content': [normal, ...flexLineAlignmentChoices],
} as const

const itemFields = {
  'align-self': [['auto', '沿用容器', 'Use container alignment'], ...flexCrossAxisChoices],
  'flex-grow': [
    ['0', '不填補', 'Do not grow'],
    ['1', '分配 1 份', '1 share'],
    ['2', '分配 2 份', '2 shares'],
    ['3', '分配 3 份', '3 shares'],
  ],
  'flex-basis': 'size',
  'flex-shrink': [
    ['0', '維持尺寸', 'Keep size'],
    ['1', '允許縮小', 'Allow shrinking'],
  ],
} as const

function flexBasisValue(input: string): string {
  const value = input.trim()
  if (/^\+?(?:\d+|\d*\.\d+)$/.test(value)) return value + 'px'
  return value
}

function validBasis(value: string): boolean {
  return (
    /^(?:auto|content|min-content|max-content|fit-content|\+?(?:\d+|\d*\.\d+)(?:e[+-]?\d+)?(?:%|[a-z]+))$/i.test(
      value,
    ) && CSS.supports('flex-basis', value)
  )
}

export function openCanvasFlexEditor(options: CanvasLayoutEditorOptions) {
  return openFlexSettings(
    options,
    containerFields,
    {
      'flex-direction': ['row', 'column'],
      'flex-wrap': ['nowrap', 'wrap'],
      'justify-content': ['flex-start', 'center'],
      'align-items': ['stretch', 'center'],
      'align-content': ['flex-start', 'space-between'],
    },
    {
      'flex-direction': ['flex-direction', 'flex-flow'],
      'flex-wrap': ['flex-wrap', 'flex-flow'],
      'justify-content': ['justify-content', 'place-content'],
      'align-items': ['align-items'],
      'align-content': ['align-content', 'place-content'],
    },
  )
}

export function openCanvasFlexItemEditor(
  options: CanvasLayoutEditorOptions,
  container: Element,
  acceptsStyleDeclaration?: (property: string, value: string) => boolean,
) {
  const style = container.ownerDocument.defaultView!.getComputedStyle(container)
  const row = style.flexDirection.startsWith('row')
  const horizontalWriting = !/^(vertical|sideways)-/.test(style.writingMode)
  const minimum = row === horizontalWriting ? 'min-width' : 'min-height'
  const allowMinimum = ['0px', 'auto'].every(
    (value) => acceptsStyleDeclaration?.(minimum, value) !== false,
  )
  const { device, engine, element } = options
  const id = element.dataset.sigilId
  const local =
    id && device !== 'desktop'
      ? findNode(engine.getTree(), id)?.responsiveStyles?.[device]
      : undefined
  const resetMinimum = Object.entries(local ?? {}).some(
    ([property, value]) =>
      property.toLowerCase() === minimum && ['0px', 'auto'].includes(value.trim().toLowerCase()),
  )
  return openFlexSettings(
    options,
    itemFields,
    {
      'align-self': ['flex-start', 'flex-end'],
      'flex-grow': ['0', '1'],
      'flex-basis': ['42px', '110px'],
      'flex-shrink': ['0', '1'],
    },
    {
      'align-self': ['align-self'],
      'flex-grow': ['flex-grow'],
      'flex-basis': ['flex-basis'],
      'flex-shrink': ['flex-shrink'],
    },
    { minimum, allowMinimum, resetMinimum },
  )
}

function openFlexSettings<Property extends keyof typeof copy>(
  options: CanvasLayoutEditorOptions,
  fields: Record<Property, 'size' | readonly FlexChoice[]>,
  probes: Record<Property, readonly string[]>,
  inheritance: Record<Property, readonly string[]>,
  item?: { minimum: FlexMinimum; allowMinimum: boolean; resetMinimum: boolean },
) {
  const { mount, element, i18n } = options
  const previewProbes: Record<string, readonly string[]> = { ...probes }
  const resetFields: Record<string, readonly string[]> = { ...inheritance }
  if (item?.allowMinimum) {
    previewProbes[item.minimum] = ['0px', '48px']
    if (item.resetMinimum) resetFields[item.minimum] = [item.minimum]
  }
  const draft = createLayoutStylePreview(options, previewProbes, undefined, resetFields)
  if (!draft) return
  const doc = mount.ownerDocument
  const english = /^en(?:-|$)/i.test(
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang,
  )
  const t = (key: keyof typeof copy) =>
    uiText(i18n, 'layout_guides.flex_' + key, copy[key][english ? 1 : 0])
  const form = doc.createElement('form')
  form.className = 'sigil-guide-flex-form'
  form.setAttribute('aria-label', t(item ? 'itemTitle' : 'title'))
  const fieldGroup = doc.createElement('div')
  fieldGroup.className = 'sigil-guide-flex-fields'
  const feedback = doc.createElement('p')
  feedback.id = 'sigil-flex-feedback-' + createId()
  feedback.setAttribute('role', 'alert')
  const values: Record<string, string> = {}
  let closed = false
  let inheriting = false
  let sizeError: 'invalidBasis' | 'unsupportedBasis' | undefined
  const controls = (Object.keys(fields) as Property[]).map((property) => {
    const label = doc.createElement('label')
    if (property === 'align-content') label.className = 'sigil-guide-flex-line-alignment'
    const caption = doc.createElement('span')
    caption.textContent = t(property)
    const choices: 'size' | readonly FlexChoice[] = fields[property]
    const control = choices === 'size' ? doc.createElement('input') : doc.createElement('select')
    control.className = 'sigil-input'
    control.setAttribute('aria-label', t(property))
    const current = draft.initial[property]!.trim()
    const minimum =
      property === 'flex-shrink' &&
      item?.allowMinimum &&
      !draft.protectedProperties.has(item.minimum)
        ? item.minimum
        : undefined
    const unrestricted = minimum && current === '1' && draft.initial[minimum] === '0px'
    if (choices === 'size') {
      control.setAttribute('spellcheck', 'false')
      control.setAttribute('autocapitalize', 'off')
      control.setAttribute('aria-describedby', feedback.id)
    } else {
      function add(value: string, text: string) {
        const option = doc.createElement('option')
        option.value = value
        option.textContent = text
        control.append(option)
      }
      if (!choices.some(([value]) => value === current)) {
        add(
          current,
          t('current').replace('{value}', () => current),
        )
      }
      for (const [value, zh, en] of choices) add(value, english ? en : zh)
      if (minimum) add(shrinkBelowMinimum, t('shrinkBelowMinimum'))
    }
    control.value = unrestricted ? shrinkBelowMinimum : current
    control.disabled = draft.protectedProperties.has(property)
    label.append(caption, control)
    if (control.disabled) {
      const message = doc.createElement('small')
      message.textContent = t('protectedField')
      label.append(message)
    }
    control.addEventListener(choices === 'size' ? 'input' : 'change', () => {
      if (!draft.valid()) return close()
      if (control.disabled) return
      let value = control.value
      if (minimum) {
        delete values[minimum]
        if (value === shrinkBelowMinimum) {
          if (draft.initial[minimum] !== '0px') values[minimum] = '0px'
          value = '1'
        } else if (unrestricted && value === '1') {
          values[minimum] = 'auto'
        }
      }
      if (choices === 'size') {
        value = flexBasisValue(value)
        sizeError = undefined
        if (value !== current) {
          if (!validBasis(value)) sizeError = 'invalidBasis'
          else if (options.acceptsValue?.(value) === false) sizeError = 'unsupportedBasis'
        }
        control.setAttribute('aria-invalid', String(!!sizeError))
        if (sizeError) return report()
      }
      if (value === current) delete values[property]
      else if (choices === 'size' || choices.some(([choice]) => choice === value))
        values[property] = value
      if (property === 'flex-wrap') syncLineAlignment()
      draft.show(values)
      report()
      keepLayoutPreviewInFrame(element)
      options.onPreview()
    })
    fieldGroup.append(label)
    return { property, control, label, current }
  })
  const wrapping = controls.find(({ property }) => property === 'flex-wrap')
  const lineAlignment = controls.find(({ property }) => property === 'align-content')
  function syncLineAlignment() {
    if (!wrapping || !lineAlignment) return
    const wrapped = wrapping.control.value !== 'nowrap'
    lineAlignment.label.hidden = !wrapped
    if (!wrapped) delete values['align-content']
    else if (lineAlignment.control.value !== lineAlignment.current)
      values['align-content'] = lineAlignment.control.value
  }
  syncLineAlignment()
  const note = doc.createElement('p')
  note.setAttribute('role', 'note')
  note.textContent = t(item ? 'inheritItemNote' : 'inheritNote')
  const footer = doc.createElement('footer')
  const inherit = doc.createElement('button')
  inherit.type = 'button'
  inherit.className = 'sigil-btn sigil-btn--ghost'
  inherit.hidden = !draft.canInherit
  inherit.disabled = draft.inheritanceProtected
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  cancel.className = 'sigil-btn sigil-btn--ghost'
  cancel.textContent = t('cancel')
  const apply = doc.createElement('button')
  apply.type = 'submit'
  apply.className = 'sigil-btn sigil-btn--primary'
  apply.textContent = t(item ? 'applyItem' : 'apply')
  footer.append(inherit, cancel, apply)
  form.append(fieldGroup, note, feedback, footer)

  function report(error?: 'protected' | 'failed') {
    const issue = error ?? (inheriting ? undefined : sizeError)
    feedback.textContent = issue ? t(issue) : ''
    feedback.hidden = !issue
    fieldGroup.hidden = inheriting
    note.hidden = !inheriting
    inherit.textContent = t(
      item ? (inheriting ? 'editItem' : 'inheritItem') : inheriting ? 'edit' : 'inherit',
    )
    apply.disabled = !!issue || (!inheriting && Object.keys(values).length === 0)
  }
  inherit.addEventListener('click', () => {
    if (!draft.valid()) return close()
    if (inheriting) {
      inheriting = false
      draft.show(values)
      report()
    } else if (draft.previewInheritance()) {
      inheriting = true
      report()
    } else {
      draft.show(values)
      report('protected')
    }
    inherit.focus({ preventScroll: true })
    keepLayoutPreviewInFrame(element)
    options.onPreview()
  })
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
    if (apply.disabled) return
    if (!draft.valid()) return close()
    const result = inheriting ? draft.applyInheritance() : draft.apply(values)
    if (result === 'applied') close(true)
    else {
      if (!draft.valid()) return close()
      if (inheriting) {
        inheriting = false
        draft.show(values)
      }
      report(result)
    }
  })
  report()
  mount.append(form)
  keepLayoutPreviewInFrame(element)
  ;(
    controls.find(({ label, control }) => !label.hidden && !control.disabled)?.control ?? cancel
  ).focus({
    preventScroll: true,
  })
  return {
    form,
    valid: draft.valid,
    close,
    comparison: draft.comparison,
    changes: { pending: () => inheriting || !!sizeError || Object.keys(values).length > 0, apply },
  }
}
