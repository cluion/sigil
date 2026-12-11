import type { SigilDoc } from '@cluion/sigil-core'
import { acceptsClassRuleValue, classRuleProperties } from './stylesheet-class-rule.js'
import { findStylesheetValues, type StylesheetValueMatch } from './stylesheet-search.js'

type Sheet = NonNullable<SigilDoc['stylesheets']>[number]
type Edit = { sheet: Sheet; source: string; rules: string }
type Entry = StylesheetValueMatch & { selected: boolean }

export const valueReplaceLabels = {
  replaceValues: ['批次取代屬性值', 'Replace property values'],
  replaceProperty: ['CSS 屬性', 'CSS property'],
  replaceFrom: ['原值（完全相符）', 'Current value (exact match)'],
  replaceTo: ['新值', 'New value'],
  replaceFind: ['查找相符值', 'Find matches'],
  replaceCount: ['已選 {selected}／{total} 處', '{selected} of {total} selected'],
  replaceEmpty: ['找不到完全相符的屬性值。', 'No exact matches for this property value.'],
  replaceStale: [
    'CSS 草稿已更新，請重新查找相符值。',
    'The CSS draft changed. Find matches again.',
  ],
  replaceLocation: [
    '{sheet} · 第 {line} 行第 {column} 欄',
    '{sheet} · Line {line}, column {column}',
  ],
  replaceAll: ['全選', 'Select all'],
  replaceNone: ['取消全選', 'Clear selection'],
  replaceMore: ['顯示更多相符值', 'Show more matches'],
  replaceStage: ['將取代結果加入草稿', 'Stage changes'],
  replaceStaged: ['已將取代結果加入草稿。', 'The replacements were added to the draft.'],
} as const

export const valueReplaceStyles = `
.sigil-sheet-value-replace {grid-column:1/-1;min-inline-size:0;border:1px solid var(--sheet-line);border-radius:8px;}
.sigil-sheet-value-replace > summary {min-block-size:44px;box-sizing:border-box;align-content:center;cursor:pointer;padding:8px;font-weight:600;}
.sigil-sheet-value-replace > summary:focus-visible {outline:2px solid var(--sheet-accent);outline-offset:-2px;}
.sigil-sheet-value-replace-body {display:grid;gap:8px;padding:8px;border-block-start:1px solid var(--sheet-line);}
.sigil-sheet-value-replace-fields {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;align-items:end;}
.sigil-sheet-value-replace-actions {display:flex;gap:6px;flex-wrap:wrap;}
.sigil-sheet-value-replace-list {display:grid;gap:4px;max-block-size:clamp(128px,28dvh,300px);overflow:auto;overscroll-behavior:contain;}
.sigil-sheet-value-replace-list > label {display:grid;grid-template-columns:20px minmax(0,1fr);align-items:start;gap:8px;min-block-size:44px;padding:8px;box-sizing:border-box;border:1px solid var(--sheet-line);border-radius:6px;cursor:pointer;overflow-wrap:anywhere;}
.sigil-sheet-value-replace-list > label:focus-within {outline:2px solid var(--sheet-accent);outline-offset:-2px;}
.sigil-sheet-value-replace-list > label > input {inline-size:16px;block-size:16px;min-block-size:16px;margin:3px 0 0;accent-color:var(--sheet-accent);}
.sigil-sheet-value-replace-list :is(code,small) {display:block;}
.sigil-sheet-value-replace-list small {color:var(--sheet-muted);}
.sigil-sheet-value-replace [data-stage-replacements]:enabled {background:var(--sheet-accent);color:var(--sheet-on-accent);}
.sigil-sheet-value-replace [aria-invalid=true] {border-color:var(--sigil-color-danger,#dc2626);}
@media(max-width:600px) {
  .sigil-sheet-value-replace-fields,.sigil-sheet-value-replace-actions {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));}
  .sigil-sheet-value-replace-fields > label:first-child {grid-column:1/-1;}
}
`

export function createStylesheetValueReplace(
  doc: Document,
  options: {
    text(key: keyof typeof valueReplaceLabels | 'unnamed' | 'ruleInvalidValue'): string
    english(): boolean
    read(): readonly Sheet[]
    stage(edits: readonly Edit[]): boolean
    focusPreview(): void
  },
) {
  const { text } = options
  const element = doc.createElement('details')
  element.className = 'sigil-sheet-value-replace'
  const summary = doc.createElement('summary')
  const body = doc.createElement('div')
  body.className = 'sigil-sheet-value-replace-body'
  const fields = doc.createElement('div')
  fields.className = 'sigil-sheet-value-replace-fields'
  function field(control: HTMLElement) {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    label.append(caption, control)
    fields.append(label)
    return caption
  }
  const property = doc.createElement('select')
  const propertyCaption = field(property)
  const propertyOptions = classRuleProperties.map(([key]) => {
    const option = doc.createElement('option')
    option.value = key
    property.append(option)
    return option
  })
  function input() {
    const control = doc.createElement('input')
    control.spellcheck = false
    control.autocapitalize = 'none'
    control.autocomplete = 'off'
    return control
  }
  const from = input()
  const to = input()
  const fromCaption = field(from)
  const toCaption = field(to)
  function button() {
    const control = doc.createElement('button')
    control.type = 'button'
    return control
  }
  const find = button()
  const stage = button()
  stage.dataset.stageReplacements = ''
  const actions = doc.createElement('div')
  actions.className = 'sigil-sheet-value-replace-actions'
  actions.append(find, stage)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const selection = doc.createElement('div')
  selection.className = 'sigil-sheet-value-replace-actions'
  const all = button()
  const none = button()
  selection.append(all, none)
  const list = doc.createElement('div')
  list.className = 'sigil-sheet-value-replace-list'
  const more = button()
  body.append(fields, actions, status, selection, list, more)
  element.append(summary, body)

  const css = doc.defaultView?.CSS
  const pageSize = 16
  let limit = pageSize
  let blocked = false
  let stale = false
  let scope: { sheet: Sheet; id: string; source: string; entries: Entry[] }[] | undefined
  let results: { id: string; entry: Entry }[] = []
  let staleResults = false
  const fromValue = () => from.value.trim()
  const toValue = () => to.value.trim()
  const accepts = (value: string) => acceptsClassRuleValue(property.value, value, css)

  function refreshControls() {
    const sourceValid = accepts(fromValue())
    const destinationValid = accepts(toValue())
    const count = results.reduce((total, { entry }) => total + Number(entry.selected), 0)
    property.disabled = from.disabled = to.disabled = stale
    from.setAttribute('aria-invalid', String(!!fromValue() && !sourceValid))
    to.setAttribute('aria-invalid', String(!!toValue() && !destinationValid))
    find.disabled = stale || !sourceValid
    stage.disabled = stale || blocked || !count || !destinationValid || fromValue() === toValue()
    all.disabled = stale || count === results.length
    none.disabled = stale || count === 0
    selection.hidden = list.hidden = results.length === 0
    more.hidden = limit >= results.length
    let feedback = ''
    if (staleResults) feedback = text('replaceStale')
    else if ((fromValue() && !sourceValid) || (toValue() && !destinationValid))
      feedback = text('ruleInvalidValue')
    else if (results.length)
      feedback = text('replaceCount')
        .replace('{selected}', String(count))
        .replace('{total}', String(results.length))
    else if (scope) feedback = text('replaceEmpty')
    if (status.textContent !== feedback) status.textContent = feedback
  }

  function renderList() {
    list.replaceChildren(
      ...results.slice(0, limit).map(({ id, entry }) => {
        const row = doc.createElement('label')
        const check = doc.createElement('input')
        check.type = 'checkbox'
        check.checked = entry.selected
        check.addEventListener('change', () => {
          entry.selected = check.checked
          refreshControls()
        })
        const details = doc.createElement('span')
        const location = doc.createElement('small')
        location.textContent = text('replaceLocation')
          .replace('{sheet}', () => id || text('unnamed'))
          .replace('{line}', String(entry.line))
          .replace('{column}', String(entry.column))
        const selector = doc.createElement('code')
        selector.textContent = entry.selector
        details.append(location, selector)
        if (entry.context) {
          const context = doc.createElement('small')
          context.textContent = entry.context
          details.append(context)
        }
        row.append(check, details)
        return row
      }),
    )
    refreshControls()
  }

  function invalidate() {
    scope = undefined
    results = []
    limit = pageSize
    renderList()
  }

  function sourceIsCurrent() {
    const current = options.read()
    return (
      scope?.length === current.length &&
      scope.every(
        ({ sheet, id, source }, index) =>
          sheet === current[index] && sheet.id === id && sheet.rules === source,
      )
    )
  }

  function findMatches() {
    if (find.disabled) return
    staleResults = false
    scope = options.read().map((sheet) => ({
      sheet,
      id: sheet.id,
      source: sheet.rules,
      entries: findStylesheetValues(sheet.rules, property.value, fromValue()).map((entry) => ({
        ...entry,
        selected: true,
      })),
    }))
    results = scope.flatMap(({ id, entries }) => entries.map((entry) => ({ id, entry })))
    limit = pageSize
    list.scrollTop = 0
    renderList()
  }

  function stageMatches() {
    if (!scope || stage.disabled) return
    if (!sourceIsCurrent()) {
      staleResults = true
      invalidate()
      return
    }
    const edits: Edit[] = []
    const value = toValue()
    for (const { sheet, source, entries } of scope) {
      let cursor = 0
      let rules = ''
      for (const { start, end, selected } of entries) {
        if (!selected) continue
        rules += source.slice(cursor, start) + value
        cursor = end
      }
      if (cursor) edits.push({ sheet, source, rules: rules + source.slice(cursor) })
    }
    if (edits.length && options.stage(edits)) {
      element.open = false
      staleResults = false
      invalidate()
      options.focusPreview()
    }
  }

  function changeSource() {
    staleResults = false
    invalidate()
  }
  property.addEventListener('change', changeSource)
  from.addEventListener('input', changeSource)
  to.addEventListener('input', refreshControls)
  fields.addEventListener('keydown', (event) => {
    if (event.isComposing || event.key !== 'Enter' || event.target === property) return
    event.preventDefault()
    if (event.target === from) findMatches()
    else if (!stage.disabled) stage.focus()
  })
  find.addEventListener('click', findMatches)
  stage.addEventListener('click', stageMatches)
  for (const [control, selected] of [
    [all, true],
    [none, false],
  ] as const)
    control.addEventListener('click', () => {
      for (const { entry } of results) entry.selected = selected
      renderList()
      ;(selected ? none : all).focus()
    })
  more.addEventListener('click', () => {
    const first = limit
    limit += pageSize
    renderList()
    list.querySelectorAll('input')[first]?.focus()
  })
  element.addEventListener('keydown', (event) => {
    if (event.isComposing || event.key !== 'Escape' || !element.open) return
    event.preventDefault()
    event.stopPropagation()
    element.open = false
    summary.focus()
  })

  return {
    element,
    translate() {
      summary.textContent = text('replaceValues')
      propertyCaption.textContent = text('replaceProperty')
      fromCaption.textContent = text('replaceFrom')
      toCaption.textContent = text('replaceTo')
      const language = options.english() ? 2 : 1
      propertyOptions.forEach((option, index) => {
        const item = classRuleProperties[index]!
        option.textContent = `${item[language]} · ${item[0]}`
      })
      find.textContent = text('replaceFind')
      stage.textContent = text('replaceStage')
      all.textContent = text('replaceAll')
      none.textContent = text('replaceNone')
      more.textContent = text('replaceMore')
      renderList()
    },
    refresh(nextStale: boolean, rulePending: boolean) {
      stale = nextStale
      blocked = rulePending
      if (scope && (stale || !sourceIsCurrent())) {
        staleResults = true
        invalidate()
      } else refreshControls()
    },
  }
}
