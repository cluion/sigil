import { RESPONSIVE_BREAKPOINT_WIDTHS, type SigilDoc } from '@cluion/sigil-core'
import { duplicateStylesheetRule, type StylesheetRuleBlock } from './stylesheet-search.js'
import { isViewportWidth, MAX_VIEWPORT_WIDTH, MIN_VIEWPORT_WIDTH } from './viewport-width.js'

export type StylesheetRuleTarget = {
  sheet: NonNullable<SigilDoc['stylesheets']>[number]
  source: string
  rule: StylesheetRuleBlock
}
type Copy = NonNullable<ReturnType<typeof duplicateStylesheetRule>>

export const ruleCopyLabels = {
  duplicateRule: ['複製 CSS 規則', 'Duplicate CSS rule'],
  copyCondition: ['副本的寬度條件', 'Width condition for the copy'],
  copySame: ['沿用原條件', 'Keep original conditions'],
  copyMobile: ['手機及更窄', 'Mobile and narrower'],
  copyTablet: ['平板及更窄', 'Tablet and narrower'],
  copyBelow: ['自訂最大寬度', 'Custom maximum width'],
  copyAbove: ['自訂最小寬度', 'Custom minimum width'],
  copyRange: ['自訂寬度範圍', 'Custom width range'],
  copyMin: ['最小寬度（px）', 'Minimum width (px)'],
  copyMax: ['最大寬度（px）', 'Maximum width (px)'],
  copyNested: [
    '副本會保留原本的外層範圍，並加上新的寬度條件。',
    'The copy stays in its original scope with the new width condition.',
  ],
  copyInvalidWidth: [
    '請輸入 {min} 到 {max} 之間的整數寬度。',
    'Enter a whole-pixel width from {min} to {max}.',
  ],
  copyInvalidRange: [
    '最小寬度須小於或等於最大寬度。',
    'The minimum width must not exceed the maximum.',
  ],
  copyStale: [
    '樣式表已變更。請從規則大綱或搜尋結果重新選取。',
    'The stylesheet changed. Select the rule again from the outline or search results.',
  ],
  copyFailed: ['目前無法複製這條規則。', 'This rule could not be duplicated.'],
  copyStaged: ['已將規則副本加入草稿。', 'The rule copy was added to the draft.'],
  copyStage: ['將副本加入草稿', 'Stage rule copy'],
  copyCancel: ['取消複製', 'Cancel copy'],
} as const

export const ruleCopyStyles = `
.sigil-stylesheet-rule-copy {border:1px solid var(--sheet-line);border-radius:6px;padding:8px;}
.sigil-stylesheet-rule-copy > code {overflow-wrap:anywhere;}
.sigil-stylesheet-rule-copy-context,.sigil-stylesheet-rule-copy-hint {font-size:.875em;color:var(--sheet-muted);}
.sigil-stylesheet-rule-copy-limits {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;}
.sigil-stylesheet-rule-copy-condition {padding:5px;background:var(--sheet-tint);border-radius:4px;}
.sigil-stylesheet-rule-copy button.sigil-stylesheet-rule-copy-stage:enabled {
  background:var(--sheet-accent);color:var(--sheet-on-accent);
}
.sigil-stylesheet-rule-copy button.sigil-stylesheet-rule-copy-stage:focus-visible {
  outline-color:var(--sheet-on-accent);
}
`

const conditions = [
  ['same', 'copySame'],
  ['mobile', 'copyMobile'],
  ['tablet', 'copyTablet'],
  ['max', 'copyBelow'],
  ['min', 'copyAbove'],
  ['range', 'copyRange'],
] as const

export function createStylesheetRuleCopy(
  doc: Document,
  options: {
    text(key: keyof typeof ruleCopyLabels): string
    current(target: StylesheetRuleTarget): boolean
    stage(target: StylesheetRuleTarget, copy: Copy): boolean
  },
) {
  const { text } = options
  function button() {
    const control = doc.createElement('button')
    control.type = 'button'
    return control
  }
  function field(control: HTMLElement) {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    label.append(caption, control)
    return { label, caption }
  }
  function widthInput(value: number) {
    const input = doc.createElement('input')
    input.inputMode = 'numeric'
    input.defaultValue = String(value)
    return input
  }
  function readWidth(input: HTMLInputElement) {
    const value = input.value.trim()
    return /^\d+$/u.test(value) ? Number(value) : NaN
  }
  const trigger = button()
  const element = doc.createElement('section')
  element.className = 'sigil-stylesheet-rule-copy'
  const selector = doc.createElement('code')
  const context = doc.createElement('code')
  context.className = 'sigil-stylesheet-rule-copy-context'
  const condition = doc.createElement('select')
  const conditionField = field(condition)
  const choices = conditions.map(([name, label]) => {
    const option = doc.createElement('option')
    option.value = name
    condition.append(option)
    return { option, label }
  })
  const minimum = widthInput(320)
  const maximum = widthInput(RESPONSIVE_BREAKPOINT_WIDTHS.mobile)
  const minimumField = field(minimum)
  const maximumField = field(maximum)
  const limits = doc.createElement('div')
  limits.className = 'sigil-stylesheet-rule-copy-limits'
  limits.append(minimumField.label, maximumField.label)
  const media = doc.createElement('code')
  media.className = 'sigil-stylesheet-rule-copy-condition'
  const hint = doc.createElement('p')
  hint.className = 'sigil-stylesheet-rule-copy-hint'
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const actions = doc.createElement('div')
  actions.className = 'sigil-page-stylesheets-controls'
  const cancel = button()
  const stage = button()
  stage.className = 'sigil-stylesheet-rule-copy-stage'
  actions.append(cancel, stage)
  element.append(selector, context, conditionField.label, limits, media, hint, status, actions)
  let selection: StylesheetRuleTarget | undefined
  let opened = false
  let blocked = false
  let generated: string | undefined

  function refresh(nextBlocked = blocked) {
    blocked = nextBlocked
    const current = !!selection && options.current(selection)
    trigger.hidden = !selection || opened
    trigger.disabled = !current || blocked
    element.hidden = !opened
    if (!opened || !selection) return
    const mode = condition.value
    const showMin = mode === 'min' || mode === 'range'
    const showMax = mode === 'max' || mode === 'range'
    limits.hidden = !showMin && !showMax
    minimumField.label.hidden = !showMin
    maximumField.label.hidden = !showMax
    minimum.disabled = maximum.disabled = condition.disabled = !current || blocked
    const min = readWidth(minimum)
    const max = readWidth(maximum)
    const minInvalid = showMin && !isViewportWidth(min)
    const maxInvalid = showMax && !isViewportWidth(max)
    const invalidRange = mode === 'range' && !minInvalid && !maxInvalid && min > max
    const invalid = minInvalid || maxInvalid || invalidRange
    minimum.setAttribute('aria-invalid', String(minInvalid || invalidRange))
    maximum.setAttribute('aria-invalid', String(maxInvalid || invalidRange))
    generated =
      mode === 'mobile' || mode === 'tablet'
        ? `(max-width: ${RESPONSIVE_BREAKPOINT_WIDTHS[mode]}px)`
        : [
            showMin && !minInvalid ? `(min-width: ${min}px)` : '',
            showMax && !maxInvalid ? `(max-width: ${max}px)` : '',
          ]
            .filter(Boolean)
            .join(' and ') || undefined
    stage.disabled = !current || blocked || invalid
    media.hidden = !generated || invalid
    media.textContent = generated ? '@media ' + generated : ''
    hint.hidden = media.hidden || !selection.rule.context
    let message = ''
    if (!current) message = text('copyStale')
    else if (invalidRange) message = text('copyInvalidRange')
    else if (invalid)
      message = text('copyInvalidWidth')
        .replace('{min}', String(MIN_VIEWPORT_WIDTH))
        .replace('{max}', String(MAX_VIEWPORT_WIDTH))
    if (status.textContent !== message) status.textContent = message
    status.hidden = !message
  }

  function close(restoreFocus: boolean) {
    opened = false
    refresh()
    if (restoreFocus) trigger.focus({ preventScroll: true })
  }
  trigger.addEventListener('click', () => {
    if (!selection || !options.current(selection) || blocked) return
    opened = true
    condition.value = 'same'
    minimum.value = minimum.defaultValue
    maximum.value = maximum.defaultValue
    selector.textContent = selection.rule.selector
    context.textContent = selection.rule.context ?? ''
    context.hidden = !context.textContent
    refresh()
    condition.focus({ preventScroll: true })
    element.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  })
  cancel.addEventListener('click', () => close(true))
  condition.addEventListener('change', () => refresh())
  limits.addEventListener('input', () => refresh())
  element.addEventListener('keydown', (event) => {
    if (event.isComposing) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close(true)
    } else if (event.key === 'Enter' && (event.target === minimum || event.target === maximum)) {
      event.preventDefault()
      stage.click()
    }
  })
  stage.addEventListener('click', () => {
    if (!selection || stage.disabled || !options.current(selection)) return
    const copy = duplicateStylesheetRule(selection.source, selection.rule, generated)
    if (copy && options.stage(selection, copy)) close(false)
    else {
      status.textContent = text('copyFailed')
      status.hidden = false
    }
  })

  return {
    element,
    trigger,
    refresh,
    currentSelection() {
      return selection && options.current(selection) ? selection : undefined
    },
    select(target?: StylesheetRuleTarget) {
      selection = target
      close(false)
    },
    translate() {
      trigger.textContent = text('duplicateRule')
      element.setAttribute('aria-label', text('duplicateRule'))
      conditionField.caption.textContent = text('copyCondition')
      for (const { option, label } of choices) option.textContent = text(label)
      minimumField.caption.textContent = text('copyMin')
      maximumField.caption.textContent = text('copyMax')
      hint.textContent = text('copyNested')
      cancel.textContent = text('copyCancel')
      stage.textContent = text('copyStage')
      refresh()
    },
  }
}
