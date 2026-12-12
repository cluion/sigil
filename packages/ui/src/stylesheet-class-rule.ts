import {
  RESPONSIVE_BREAKPOINT_WIDTHS,
  type ResponsiveBreakpoint,
  type SigilDoc,
} from '@cluion/sigil-core'

type Sheet = NonNullable<SigilDoc['stylesheets']>[number]

export const classRuleProperties = [
  ['color', '文字顏色', 'Text color', '#1d4ed8'],
  ['background-color', '背景顏色', 'Background color', '#eff6ff'],
  ['font-size', '文字大小', 'Font size', '1.25rem'],
  ['font-weight', '字重', 'Font weight', '600'],
  ['line-height', '行高', 'Line height', '1.5'],
  ['text-align', '文字對齊', 'Text alignment', 'center'],
  ['padding', '內距', 'Padding', '12px 16px'],
  ['margin', '外距', 'Margin', '0 auto'],
  ['gap', '間距', 'Gap', '16px'],
  ['width', '寬度', 'Width', '100%'],
  ['max-width', '最大寬度', 'Maximum width', '40rem'],
  ['border-radius', '圓角', 'Corner radius', '12px'],
  ['opacity', '不透明度', 'Opacity', '0.85'],
  ['display', '顯示方式', 'Display', 'block'],
  ['visibility', '可見性', 'Visibility', 'visible'],
  ['content-visibility', '內容可見性', 'Content visibility', 'auto'],
] as const

const states = [
  ['', '一般', 'Normal'],
  [':hover', '滑鼠停留', 'Hover'],
  [':focus-visible', '鍵盤焦點', 'Keyboard focus'],
  [':active', '按下', 'Pressed'],
] as const

const conditions = [
  ['', '所有裝置', 'All devices'],
  ['tablet', '平板及更窄', 'Tablet and narrower'],
  ['mobile', '手機', 'Mobile'],
] as const

export const classRuleLabels = {
  classRuleTitle: ['建立類別規則', 'Build a class rule'],
  ruleClass: ['類別名稱', 'Class name for rule'],
  ruleTarget: ['加入樣式表', 'Rule destination'],
  ruleNewSheet: ['新增樣式表', 'New stylesheet'],
  ruleDevice: ['寬度條件', 'Rule viewport'],
  ruleState: ['互動狀態', 'Interaction state'],
  ruleProperty: ['屬性', 'Property'],
  ruleValue: ['值', 'Value'],
  ruleMore: ['新增屬性', 'Add property'],
  ruleRemove: ['移除 {property}', 'Remove {property}'],
  ruleInsert: ['加入草稿', 'Insert rule into draft'],
  ruleInvalidName: ['請輸入單一類別名稱。', 'Enter one class name.'],
  ruleInvalidValue: ['請確認屬性值。', 'Check the highlighted property values.'],
  ruleAppendFailed: [
    '無法在這份樣式表末尾加入規則。請補完 CSS 或選擇「新增樣式表」。',
    'The rule could not be appended to this stylesheet. Complete its CSS or choose New stylesheet.',
  ],
  ruleInserted: ['已將類別規則加入草稿。', 'The class rule was added to the draft.'],
} as const

export const classRuleStyles = `
.sigil-sheet-class-rule {grid-column:1/-1;min-inline-size:0;border:1px solid var(--sheet-line);border-radius:8px;}
.sigil-sheet-class-rule > summary {min-block-size:44px;box-sizing:border-box;align-content:center;cursor:pointer;padding:8px;font-weight:600;}
.sigil-sheet-class-rule > summary:focus-visible {outline:2px solid var(--sheet-accent);outline-offset:-2px;}
.sigil-sheet-class-rule-body {display:grid;gap:8px;padding:8px;border-block-start:1px solid var(--sheet-line);}
.sigil-sheet-class-rule-meta {display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;}
.sigil-sheet-class-rule-row {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.65fr) 44px;gap:8px;align-items:end;}
.sigil-sheet-class-rule-rows {display:grid;gap:8px;}
.sigil-sheet-class-rule-actions {display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between;}
.sigil-sheet-class-rule pre {min-inline-size:0;white-space:pre-wrap;overflow-wrap:anywhere;background:var(--sheet-tint);padding:8px;border-radius:6px;margin:0;}
.sigil-sheet-class-rule [aria-invalid=true] {border-color:var(--sigil-color-danger,#dc2626);}
@media(max-width:640px) {
  .sigil-sheet-class-rule-meta {grid-template-columns:repeat(2,minmax(0,1fr));}
  .sigil-sheet-class-rule-row {grid-template-columns:minmax(0,1fr) minmax(0,1fr) 44px;}
  .sigil-sheet-class-rule-actions {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.35fr);}
}
@media(max-width:420px) {
  .sigil-sheet-class-rule-row {grid-template-columns:minmax(0,1fr) 44px;}
  .sigil-sheet-class-rule-row > label:first-child {grid-column:1/-1;}
}
`

type RuleDevice = '' | ResponsiveBreakpoint

function hasControl(value: string) {
  return [...value].some((character) => character < ' ' || character === '\u007f')
}

export function acceptsClassRuleValue(
  property: string,
  value: string,
  css: typeof CSS | undefined,
) {
  return (
    !!value &&
    !hasControl(value) &&
    !/[{};\\]|\/\*/u.test(value) &&
    (css?.supports(property, value) ?? false)
  )
}

function buildClassRule(
  name: string,
  device: RuleDevice,
  state: (typeof states)[number][0],
  declarations: readonly (readonly [string, string])[],
  escape: (value: string) => string,
) {
  const indent = device ? '  ' : ''
  const rules = [
    `${indent}.${escape(name)}${state} {`,
    ...declarations.map(([property, value]) => `${indent}  ${property}: ${value};`),
    `${indent}}`,
  ].join('\n')
  return device
    ? `@media (max-width: ${RESPONSIVE_BREAKPOINT_WIDTHS[device]}px) {\n${rules}\n}`
    : rules
}

export function appendClassRule(source: string, rule: string) {
  function parse(css: string) {
    // WebKit can retain CSS rules when a constructed sheet is reused.
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(css)
    return sheet.cssRules
  }
  const newline = source.includes('\r\n') ? '\r\n' : '\n'
  const separator = source && newline + newline
  const start = source.length + separator.length
  const rules = source + separator + rule.replaceAll('\n', newline)
  const added = parse(rule)[0]?.cssText
  if (!added) return
  const previous = parse(source).length
  const appended = parse(rules)
  if (appended.length === previous + 1 && appended[previous]?.cssText === added)
    return { rules, start }
}

export function createClassRuleBuilder(
  doc: Document,
  options: {
    className?: string
    text(key: keyof typeof classRuleLabels): string
    english(): boolean
    read(): readonly Sheet[]
    insert(target: Sheet | null, rules: string, device: RuleDevice): Sheet | undefined
  },
) {
  const { text, english } = options
  const element = doc.createElement('details')
  element.className = 'sigil-sheet-class-rule'
  const summary = doc.createElement('summary')
  const body = doc.createElement('div')
  body.className = 'sigil-sheet-class-rule-body'
  const metadata = doc.createElement('div')
  metadata.className = 'sigil-sheet-class-rule-meta'
  const rows = doc.createElement('div')
  rows.className = 'sigil-sheet-class-rule-rows'
  const button = () => {
    const control = doc.createElement('button')
    control.type = 'button'
    return control
  }
  function field(parent: HTMLElement, control: HTMLElement) {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    label.append(caption, control)
    parent.append(label)
    return caption
  }
  function choices(values: readonly (readonly [string, string, string, ...string[]])[]) {
    const select = doc.createElement('select')
    const available = values.map(([value, zh, en]) => {
      const item = doc.createElement('option')
      item.value = value
      select.append(item)
      return { item, en, zh }
    })
    return {
      select,
      translate() {
        for (const { item, en, zh } of available) item.textContent = english() ? en : zh
      },
    }
  }
  const name = doc.createElement('input')
  name.spellcheck = false
  name.autocapitalize = 'none'
  name.autocomplete = 'off'
  name.value = options.className ?? ''
  const nameLabel = field(metadata, name)
  const target = doc.createElement('select')
  const targetLabel = field(metadata, target)
  const device = choices(conditions)
  const deviceLabel = field(metadata, device.select)
  const state = choices(states)
  const stateLabel = field(metadata, state.select)
  const draft = doc.createElement('pre')
  const code = doc.createElement('code')
  draft.append(code)
  const feedback = doc.createElement('p')
  feedback.setAttribute('role', 'status')
  const add = button()
  const insert = button()
  const actions = doc.createElement('div')
  actions.className = 'sigil-sheet-class-rule-actions'
  actions.append(add, insert)
  body.append(metadata, rows, draft, feedback, actions)
  element.append(summary, body)
  const declarations: ReturnType<typeof createRow>[] = []
  let selected: Sheet | null | undefined
  let destinationOptions: { sheet: Sheet; label: string }[] = []
  let stale = false
  let rejectedSource: string | undefined
  let generated = ''

  function createRow() {
    const element = doc.createElement('div')
    element.className = 'sigil-sheet-class-rule-row'
    const property = choices(classRuleProperties)
    const propertyLabel = field(element, property.select)
    const value = doc.createElement('input')
    value.spellcheck = false
    value.autocomplete = 'off'
    const valueLabel = field(element, value)
    const remove = button()
    remove.textContent = '×'
    element.append(remove)
    return { element, property, propertyLabel, value, valueLabel, remove }
  }

  function addRow() {
    const used = new Set(declarations.map(({ property }) => property.select.value))
    const available = classRuleProperties.find(([property]) => !used.has(property))
    if (!available) return
    const row = createRow()
    row.property.select.value = available[0]
    declarations.push(row)
    rows.append(row.element)
    row.remove.addEventListener('click', () => {
      if (stale || declarations.length <= 1) return
      const index = declarations.indexOf(row)
      declarations.splice(index, 1)
      row.element.remove()
      rejectedSource = undefined
      render()
      ;(declarations[index]?.property.select ?? add).focus()
    })
    return row
  }

  function refreshTargets() {
    const sheets = options.read()
    if (selected === undefined || (selected && !sheets.includes(selected)))
      selected = sheets.at(-1) ?? null
    if (
      destinationOptions.length !== sheets.length ||
      sheets.some((sheet, index) => {
        const old = destinationOptions[index]
        return old?.sheet !== sheet || old.label !== sheet.id
      }) ||
      !target.options.length
    ) {
      destinationOptions = sheets.map((sheet) => ({ sheet, label: sheet.id }))
      const rows = destinationOptions.map(({ label }, index) => {
        const item = doc.createElement('option')
        item.value = String(index)
        item.textContent = label || '—'
        return item
      })
      const create = doc.createElement('option')
      create.value = 'new'
      target.replaceChildren(...rows, create)
    }
    target.options[target.options.length - 1]!.textContent = text('ruleNewSheet')
    target.value = selected ? String(sheets.indexOf(selected)) : 'new'
  }

  function render() {
    refreshTargets()
    if (rejectedSource !== (selected?.rules ?? '')) rejectedSource = undefined
    const validName = !!name.value && !name.value.includes(' ') && !hasControl(name.value)
    const css = doc.defaultView?.CSS
    const values: [string, string][] = []
    let invalidValue = false
    const chosen = new Set(declarations.map(({ property }) => property.select.value))
    for (const row of declarations) {
      const property = row.property.select.value
      for (const option of row.property.select.options)
        option.disabled = option.value !== property && chosen.has(option.value)
      const current = classRuleProperties.find(([key]) => key === property)
      row.property.translate()
      row.propertyLabel.textContent = text('ruleProperty')
      row.valueLabel.textContent = text('ruleValue')
      row.value.placeholder = current?.[3] ?? ''
      row.remove.setAttribute('aria-label', text('ruleRemove').replace('{property}', property))
      row.remove.disabled = stale || declarations.length === 1
      row.property.select.disabled = row.value.disabled = stale
      const value = row.value.value.trim()
      const valid = !!current && acceptsClassRuleValue(property, value, css)
      row.value.setAttribute('aria-invalid', String(!!value && !valid))
      if (valid) values.push([property, value])
      else if (value) invalidValue = true
    }
    generated =
      css && validName && values.length === declarations.length
        ? buildClassRule(
            name.value,
            device.select.value as RuleDevice,
            state.select.value as (typeof states)[number][0],
            values,
            (value) => css.escape(value),
          )
        : ''
    name.setAttribute('aria-invalid', String(!!name.value && !validName))
    name.disabled = target.disabled = device.select.disabled = state.select.disabled = stale
    add.disabled = stale || declarations.length === classRuleProperties.length
    insert.disabled = stale || !generated
    draft.hidden = !generated
    if (code.textContent !== generated) code.textContent = generated
    const key =
      rejectedSource !== undefined
        ? 'ruleAppendFailed'
        : name.value && !validName
          ? 'ruleInvalidName'
          : invalidValue
            ? 'ruleInvalidValue'
            : undefined
    const result = key ? text(key) : ''
    if (feedback.textContent !== result) feedback.textContent = result
    feedback.hidden = !result
  }

  function insertRule() {
    if (stale || !generated) return
    const updated = options.insert(selected ?? null, generated, device.select.value as RuleDevice)
    if (!updated) {
      rejectedSource = selected?.rules ?? ''
      render()
      return
    }
    selected = updated
    for (const row of declarations) row.value.value = ''
    rejectedSource = undefined
    element.open = false
    render()
  }
  addRow()
  add.addEventListener('click', () => {
    const row = addRow()
    rejectedSource = undefined
    render()
    row?.property.select.focus()
  })
  insert.addEventListener('click', insertRule)
  body.addEventListener('compositionend', () => {
    rejectedSource = undefined
    render()
  })
  body.addEventListener('input', (event) => {
    if (!(event.target instanceof HTMLInputElement) || (event as InputEvent).isComposing) return
    rejectedSource = undefined
    render()
  })
  body.addEventListener('change', (event) => {
    if (!(event.target instanceof HTMLSelectElement)) return
    if (event.target === target) selected = destinationOptions[Number(target.value)]?.sheet ?? null
    rejectedSource = undefined
    render()
  })
  body.addEventListener('keydown', (event) => {
    if (event.isComposing || event.key !== 'Enter' || !(event.target instanceof HTMLInputElement))
      return
    event.preventDefault()
    insertRule()
  })
  element.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing || !element.open) return
    event.preventDefault()
    event.stopPropagation()
    element.open = false
    summary.focus()
  })
  element.addEventListener('toggle', () => {
    if (element.open) render()
  })
  return {
    element,
    refresh(nextStale: boolean) {
      stale = nextStale
      if (element.open) render()
    },
    translate() {
      summary.textContent = text('classRuleTitle')
      nameLabel.textContent = text('ruleClass')
      targetLabel.textContent = text('ruleTarget')
      deviceLabel.textContent = text('ruleDevice')
      stateLabel.textContent = text('ruleState')
      add.textContent = text('ruleMore')
      insert.textContent = text('ruleInsert')
      device.translate()
      state.translate()
      render()
    },
  }
}
