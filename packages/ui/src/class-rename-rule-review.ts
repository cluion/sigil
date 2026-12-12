import type { ClassRenameStylesheet } from './class-rename.js'
import type { StylesheetSelectorChange } from './stylesheet-search.js'

export const ruleReviewLabels = {
  stylesheets: ['選擇器會變更的樣式表', 'Stylesheets with selector changes'],
  ruleLine: ['第 {line} 行', 'Line {line}'],
  ruleBefore: ['改名前', 'Before rename'],
  ruleAfter: ['改名後', 'After rename'],
  moreRules: ['顯示更多選擇器', 'Show more selectors'],
} as const

export const ruleReviewCss = `
.sigil-class-rename-rules .sigil-class-rename-sheet-list,.sigil-class-rename-rules .sigil-class-rename-rule-list {
  list-style:none;padding:0;display:grid;gap:8px;min-inline-size:0;
}
.sigil-class-rename-rules li + li {margin-block-start:0;}
.sigil-class-rename-sheet {border:1px solid var(--rename-line);border-radius:8px;padding-inline:8px;}
.sigil-class-rename-sheet > summary {padding-block:4px;overflow-wrap:anywhere;}
.sigil-class-rename-rule {border-block-start:1px solid var(--rename-line);padding-block:8px;min-inline-size:0;}
.sigil-class-rename-rule:focus {outline:2px solid var(--rename-accent);outline-offset:-2px;}
.sigil-class-rename-rule p {font-size:.875em;}
.sigil-class-rename-rule dl {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:6px 0 0;}
.sigil-class-rename-rule dt {font-weight:600;font-size:.875em;}
.sigil-class-rename-rule dd {margin:0;min-inline-size:0;}
.sigil-class-rename-rule code {display:block;white-space:pre-wrap;overflow-wrap:anywhere;font-size:.9375em;}
.sigil-class-rename-rule del {
  background:var(--rename-remove-bg,#fee2e2);color:var(--rename-remove-fg,#7f1d1d);
}
.sigil-class-rename-rule ins {
  background:var(--rename-add-bg,#dcfce7);color:var(--rename-add-fg,#14532d);text-underline-offset:.12em;
}
.sigil-class-rename.sigil-theme-dark {
  --rename-remove-bg:#5f2930;--rename-remove-fg:#fecdd3;--rename-add-bg:#1a4b3b;--rename-add-fg:#bbf7d0;
}
.sigil-class-rename-sheet > button {margin-block:0 8px;}
@media(max-width:520px) {
  .sigil-class-rename-rule dl {grid-template-columns:minmax(0,1fr);}
}
`

const pageSize = 6

export function createClassRenameRuleReview(
  doc: Document,
  text: (key: keyof typeof ruleReviewLabels) => string,
) {
  const element = doc.createElement('details')
  element.className = 'sigil-class-rename-rules'
  const summary = doc.createElement('summary')
  const sheets = doc.createElement('ul')
  sheets.className = 'sigil-class-rename-sheet-list'
  sheets.setAttribute('role', 'list')
  element.append(summary, sheets)
  let current: readonly ClassRenameStylesheet[] | undefined
  let views = new Map<string, { details: HTMLDetailsElement; limit: number }>()

  function selectorRow(source: string, selector: StylesheetSelectorChange) {
    const row = doc.createElement('li')
    row.className = 'sigil-class-rename-rule'
    row.tabIndex = -1
    const title = doc.createElement('p')
    const line = doc.createElement('strong')
    line.textContent = text('ruleLine').replace('{line}', String(selector.line))
    title.append(line)
    if (selector.context) title.append(' · ', selector.context)
    const comparison = doc.createElement('dl')
    for (const phase of ['ruleBefore', 'ruleAfter'] as const) {
      const before = phase === 'ruleBefore'
      const side = doc.createElement('div')
      const label = doc.createElement('dt')
      const value = doc.createElement('dd')
      const code = doc.createElement('code')
      label.textContent = text(phase)
      let cursor = selector.start
      for (const change of selector.replacements) {
        const mark = before ? doc.createElement('del') : doc.createElement('ins')
        mark.textContent = before ? source.slice(change.start, change.end) : change.text
        code.append(source.slice(cursor, change.start), mark)
        cursor = change.end
      }
      code.append(source.slice(cursor, selector.end).trimEnd())
      value.append(code)
      side.append(label, value)
      comparison.append(side)
    }
    row.append(title, comparison)
    return row
  }

  function render() {
    summary.textContent = text('stylesheets')
    if (!current?.length) return
    const previous = views
    views = new Map()
    const fragment = doc.createDocumentFragment()
    for (const sheet of current) {
      const item = doc.createElement('li')
      const details = doc.createElement('details')
      details.className = 'sigil-class-rename-sheet'
      const title = doc.createElement('summary')
      title.textContent = sheet.id + ' · ' + sheet.count
      const selectors = doc.createElement('ol')
      selectors.className = 'sigil-class-rename-rule-list'
      selectors.setAttribute('role', 'list')
      const more = doc.createElement('button')
      more.type = 'button'
      more.hidden = true
      more.textContent = text('moreRules')
      const prior = previous.get(sheet.id)
      const view = { details, limit: prior?.limit ?? pageSize }
      function showSelectors() {
        const count = selectors.children.length
        const rows = sheet.selectors
          .slice(count, view.limit)
          .map((selector) => selectorRow(sheet.source, selector))
        selectors.append(...rows)
        more.hidden = selectors.children.length === sheet.selectors.length
        return rows[0]
      }
      details.open = prior?.details.open ?? false
      if (details.open) showSelectors()
      details.addEventListener('toggle', () => {
        if (details.open) showSelectors()
      })
      more.addEventListener('click', () => {
        view.limit += pageSize
        showSelectors()?.focus()
      })
      views.set(sheet.id, view)
      details.append(title, selectors, more)
      item.append(details)
      fragment.append(item)
    }
    sheets.replaceChildren(fragment)
  }

  return {
    element,
    translate: render,
    update(next: readonly ClassRenameStylesheet[] | undefined) {
      element.hidden = !next?.length
      if (current === next) return
      current = next
      render()
    },
  }
}
