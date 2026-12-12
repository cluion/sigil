import {
  createStylesheetProblemRow,
  describeStylesheetFix,
  type StylesheetDiagnosticText,
} from './stylesheet-diagnostics-panel.js'
import {
  findStylesheetSyntaxProblems,
  type StylesheetSyntaxFix,
  type StylesheetSyntaxProblem,
} from './stylesheet-diagnostics.js'
import type { Stylesheet } from './stylesheet-draft-changes.js'

export const stylesheetSyntaxReviewLabels = {
  checkCssSyntax: ['檢查 CSS 語法', 'Check CSS syntax'],
  returnToCssSyntax: ['返回語法檢查', 'Return to syntax check'],
  cssReviewTitle: ['文件 CSS 語法檢查', 'Document CSS syntax'],
  cssReviewScope: ['檢查範圍', 'Check scope'],
  cssReviewAll: ['全部樣式表', 'All stylesheets'],
  cssReviewIssues: [
    '{sheets} 份樣式表有 {count} 處語法提示',
    'Syntax issues {count} · Stylesheets affected {sheets}',
  ],
  cssReviewClear: [
    '已檢查 {count} 份樣式表，沒有結構語法提示。',
    'Stylesheets checked {count} · Structural syntax clear',
  ],
  cssReviewGroupOne: ['{name} · 1 處提示', '{name} · 1 issue'],
  cssReviewGroupCount: ['{name} · {count} 處提示', '{name} · {count} issues'],
  cssReviewFixes: ['批次修正（{count}）', 'Review fixes ({count})'],
  cssBatchTitle: ['核對語法修正', 'Review syntax fixes'],
  cssBatchCount: ['已選取 {selected}／{total} 項修正', 'Selected {selected} of {total} fixes'],
  cssBatchSelectAll: ['選取全部修正', 'Select all fixes'],
  cssBatchMore: ['顯示更多修正', 'Show more fixes'],
  cssBatchStage: ['將所選修正加入草稿', 'Stage selected fixes'],
  cssBatchCancel: ['取消批次修正', 'Cancel batch'],
  cssBatchStaged: [
    '已將所選修正加入草稿，可一次復原。',
    'Added the selected fixes to the draft. Undo reverts the whole batch.',
  ],
  cssBatchUnavailable: ['目前無法套用所選修正。', 'The selected fixes could not be applied.'],
} as const

export const stylesheetSyntaxReviewStyles = `
.sigil-page-stylesheets .sigil-stylesheet-syntax-review {
  min-block-size:0;overflow:auto;overscroll-behavior:contain;padding:12px;gap:8px;align-content:start;
  grid-template-columns:minmax(0,1fr);
}
.sigil-stylesheet-syntax-review :is(h3,h4) {margin:0;font:inherit;font-weight:700;overflow-wrap:anywhere;}
.sigil-stylesheet-syntax-review > label {max-inline-size:36rem;}
.sigil-stylesheet-syntax-review > button {justify-self:start;}
.sigil-stylesheet-syntax-groups {display:grid;gap:8px;min-inline-size:0;}
.sigil-stylesheet-syntax-groups > section {
  padding:8px;border:1px solid var(--sheet-line);border-radius:6px;
}
.sigil-stylesheet-syntax-groups ul {display:grid;gap:5px;margin:0;padding:0;list-style:none;}
.sigil-page-stylesheets .sigil-stylesheet-syntax-batch {gap:8px;align-content:start;}
.sigil-stylesheet-syntax-batch ul {display:grid;gap:4px;margin:0;padding:0;list-style:none;}
.sigil-page-stylesheets .sigil-stylesheet-syntax-batch label {
  grid-template-columns:auto minmax(0,1fr);align-items:center;gap:10px;
  min-block-size:44px;padding:0 10px;
}
.sigil-page-stylesheets .sigil-stylesheet-syntax-batch input[type=checkbox] {
  inline-size:1.125rem;block-size:1.125rem;min-block-size:0;margin:0;accent-color:var(--sheet-accent);
}
.sigil-stylesheet-syntax-batch li {border:1px solid var(--sheet-line);border-radius:6px;}
.sigil-stylesheet-syntax-batch li label {padding-block:4px;}
.sigil-stylesheet-syntax-batch li strong,.sigil-stylesheet-syntax-batch li small {
  display:block;overflow-wrap:anywhere;
}
.sigil-stylesheet-syntax-batch li small {color:var(--sheet-muted);font:inherit;font-weight:400;}
.sigil-stylesheet-syntax-batch-more {justify-self:start;}
.sigil-stylesheet-syntax-batch-actions {display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px;}
.sigil-stylesheet-syntax-batch-actions [data-stage-fixes]:enabled {
  background:var(--sheet-accent);color:var(--sheet-on-accent);
}
`

type FixSource = { sheet: Stylesheet; raw: string; source: string }
type Entry = FixSource & { problems: StylesheetSyntaxProblem[] }
type ReviewFix = { entry: Entry; fix: StylesheetSyntaxFix }
export type ReviewedStylesheetFixes = FixSource & { fixes: StylesheetSyntaxFix[] }
type ReviewText = (
  key:
    Parameters<StylesheetDiagnosticText>[0] | keyof typeof stylesheetSyntaxReviewLabels | 'unnamed',
) => string
const pageSize = 24

export function createStylesheetSyntaxReview(
  doc: Document,
  options: {
    id: string
    text: ReviewText
    read(): readonly Stylesheet[]
    locate(sheet: Stylesheet, raw: string, problem: StylesheetSyntaxProblem): void
    applyFix(sheet: Stylesheet, raw: string, source: string, fix: StylesheetSyntaxFix): boolean
    applyBatch(changes: readonly ReviewedStylesheetFixes[]): boolean
    batchModeChanged(): void
  },
) {
  const { text } = options
  const element = doc.createElement('section')
  element.className = 'sigil-stylesheet-syntax-review'
  element.hidden = true
  const heading = doc.createElement('h3')
  heading.id = options.id + '-syntax-review'
  heading.tabIndex = -1
  element.setAttribute('aria-labelledby', heading.id)
  const field = doc.createElement('label')
  const caption = doc.createElement('span')
  const scopePicker = doc.createElement('select')
  field.append(caption, scopePicker)
  const summary = doc.createElement('p')
  summary.setAttribute('role', 'status')
  const groups = doc.createElement('div')
  groups.className = 'sigil-stylesheet-syntax-groups'
  const more = doc.createElement('button')
  more.type = 'button'
  const reviewFixes = doc.createElement('button')
  reviewFixes.type = 'button'
  const batch = doc.createElement('section')
  batch.className = 'sigil-stylesheet-syntax-batch'
  batch.hidden = true
  const batchHeading = doc.createElement('h4')
  batchHeading.id = heading.id + '-batch'
  batchHeading.tabIndex = -1
  batch.setAttribute('aria-labelledby', batchHeading.id)
  const count = doc.createElement('p')
  count.setAttribute('role', 'status')
  const selectAllLabel = doc.createElement('label')
  const selectAll = doc.createElement('input')
  selectAll.type = 'checkbox'
  const selectAllText = doc.createElement('span')
  selectAllLabel.append(selectAll, selectAllText)
  const fixList = doc.createElement('ul')
  fixList.setAttribute('role', 'list')
  const moreFixes = doc.createElement('button')
  moreFixes.type = 'button'
  moreFixes.className = 'sigil-stylesheet-syntax-batch-more'
  const batchActions = doc.createElement('div')
  batchActions.className = 'sigil-stylesheet-syntax-batch-actions'
  batchActions.hidden = true
  const cancelFixes = doc.createElement('button')
  cancelFixes.type = 'button'
  const stageFixes = doc.createElement('button')
  stageFixes.type = 'button'
  stageFixes.dataset.stageFixes = ''
  batchActions.append(cancelFixes, stageFixes)
  batch.append(batchHeading, count, selectAllLabel, fixList, moreFixes)
  const feedback = doc.createElement('p')
  feedback.setAttribute('role', 'status')
  feedback.hidden = true
  element.append(heading, field, summary, reviewFixes, groups, more, batch, feedback)

  const cache = new WeakMap<Stylesheet, Entry>()
  let entries: Entry[] = []
  let scope: Stylesheet | undefined
  let limit = pageSize
  let visibleRows: { sheet: Stylesheet; index: number; row: HTMLLIElement }[] = []
  let reviewedFixes: ReviewFix[] = []
  let selectedFixes = new Set<ReviewFix>()

  function read() {
    entries = options.read().map((sheet) => {
      const cached = cache.get(sheet)
      if (cached?.raw === sheet.rules) return cached
      const source = sheet.rules.replace(/\r\n?/gu, '\n')
      const entry = {
        sheet,
        raw: sheet.rules,
        source,
        problems: findStylesheetSyntaxProblems(source),
      }
      cache.set(sheet, entry)
      return entry
    })
    if (scope && !entries.some(({ sheet }) => sheet === scope)) scope = undefined
  }

  function renderPicker() {
    field.hidden = !batch.hidden || entries.length < 2
    const choices = doc.createDocumentFragment()
    function addChoice(label: string, value: string) {
      const choice = doc.createElement('option')
      choice.textContent = label
      choice.value = value
      choices.append(choice)
    }
    addChoice(text('cssReviewAll'), '')
    for (const [index, entry] of entries.entries())
      addChoice(entry.sheet.id || text('unnamed'), String(index))
    scopePicker.replaceChildren(choices)
    scopePicker.value = scope ? String(entries.findIndex(({ sheet }) => sheet === scope)) : ''
  }

  function isCurrent(entry: Entry) {
    return (
      !element.hidden && entry.sheet.rules === entry.raw && options.read().includes(entry.sheet)
    )
  }

  function focusRow(row?: HTMLLIElement) {
    ;(row?.querySelector('button') ?? heading).focus()
  }

  function inScope() {
    return scope ? entries.filter(({ sheet }) => sheet === scope) : entries
  }

  function updateBatchCount() {
    const selected = selectedFixes.size
    const total = reviewedFixes.length
    selectAll.checked = selected === total
    selectAll.indeterminate = selected > 0 && selected < total
    stageFixes.disabled = selected === 0
    count.textContent = text('cssBatchCount')
      .replace('{selected}', String(selected))
      .replace('{total}', String(total))
  }

  function attachFixRows(end: number, start = fixList.children.length) {
    for (const item of reviewedFixes.slice(start, end)) {
      const { entry, fix } = item
      const row = doc.createElement('li')
      const label = doc.createElement('label')
      const input = doc.createElement('input')
      input.type = 'checkbox'
      input.checked = selectedFixes.has(item)
      const copy = doc.createElement('span')
      const name = doc.createElement('strong')
      name.textContent = entry.sheet.id || text('unnamed')
      const description = doc.createElement('small')
      description.textContent = describeStylesheetFix(text, entry.source, fix).description
      input.addEventListener('change', () => {
        if (input.checked) selectedFixes.add(item)
        else selectedFixes.delete(item)
        feedback.hidden = true
        updateBatchCount()
      })
      copy.append(name, description)
      label.append(input, copy)
      row.append(label)
      fixList.append(row)
    }
    moreFixes.hidden = fixList.children.length >= reviewedFixes.length
  }

  function closeBatch() {
    if (batch.hidden) return false
    batch.hidden = batchActions.hidden = true
    reviewedFixes = []
    selectedFixes.clear()
    fixList.replaceChildren()
    return true
  }

  function cancelBatch() {
    if (!closeBatch()) return false
    refresh()
    options.batchModeChanged()
    reviewFixes.focus()
    return true
  }

  function applyFix(entry: Entry, index: number, fix: StylesheetSyntaxFix) {
    if (!isCurrent(entry) || !options.applyFix(entry.sheet, entry.raw, entry.source, fix)) {
      feedback.textContent = text('cssFixUnavailable')
      feedback.hidden = false
      return
    }
    refresh()
    const next =
      visibleRows.find((item) => item.sheet === entry.sheet && item.index >= index) ??
      visibleRows.find((item) => item.sheet === entry.sheet) ??
      visibleRows[0]
    focusRow(next?.row)
  }

  function render() {
    const visible = inScope()
    const affected = visible.filter(({ problems }) => problems.length)
    const total = affected.reduce((sum, { problems }) => sum + problems.length, 0)
    const fixCount = affected.reduce(
      (sum, { problems }) => sum + problems.filter(({ fix }) => fix).length,
      0,
    )
    summary.hidden = groups.hidden = false
    reviewFixes.hidden = fixCount === 0
    reviewFixes.textContent = text('cssReviewFixes').replace('{count}', String(fixCount))
    const message = total
      ? text('cssReviewIssues')
          .replace('{count}', String(total))
          .replace('{sheets}', String(affected.length))
      : text('cssReviewClear').replace('{count}', String(visible.length))
    if (summary.textContent !== message) summary.textContent = message
    const rendered = doc.createDocumentFragment()
    visibleRows = []
    for (const [index, entry] of affected.entries()) {
      const remaining = limit - visibleRows.length
      if (remaining <= 0) break
      const group = doc.createElement('section')
      const name = doc.createElement('h4')
      name.id = `${heading.id}-${index}`
      name.textContent = text(
        entry.problems.length === 1 ? 'cssReviewGroupOne' : 'cssReviewGroupCount',
      )
        .replace('{name}', () => entry.sheet.id || text('unnamed'))
        .replace('{count}', String(entry.problems.length))
      group.setAttribute('aria-labelledby', name.id)
      const list = doc.createElement('ul')
      list.setAttribute('role', 'list')
      for (const [at, problem] of entry.problems.slice(0, remaining).entries()) {
        const row = createStylesheetProblemRow(doc, {
          text,
          problem,
          source: entry.source,
          locate() {
            if (isCurrent(entry)) options.locate(entry.sheet, entry.raw, problem)
          },
          applyFix: (fix) => applyFix(entry, at, fix),
        })
        visibleRows.push({ sheet: entry.sheet, index: at, row })
        list.append(row)
      }
      group.append(name, list)
      rendered.append(group)
    }
    groups.replaceChildren(rendered)
    more.hidden = total <= visibleRows.length
  }

  function refresh() {
    if (element.hidden) return
    const hadBatch = closeBatch()
    feedback.hidden = true
    read()
    renderPicker()
    render()
    if (hadBatch) options.batchModeChanged()
  }
  function translate() {
    heading.textContent = text('cssReviewTitle')
    caption.textContent = text('cssReviewScope')
    more.textContent = text('cssIssuesMore')
    batchHeading.textContent = text('cssBatchTitle')
    selectAllText.textContent = text('cssBatchSelectAll')
    moreFixes.textContent = text('cssBatchMore')
    cancelFixes.textContent = text('cssBatchCancel')
    stageFixes.textContent = text('cssBatchStage')
    if (!batch.hidden) {
      const end = fixList.children.length
      const focusIndex = [...fixList.querySelectorAll('input')].indexOf(
        doc.activeElement as HTMLInputElement,
      )
      fixList.replaceChildren()
      attachFixRows(end)
      fixList.children[focusIndex]?.querySelector('input')?.focus({ preventScroll: true })
      updateBatchCount()
    } else if (!element.hidden) {
      renderPicker()
      render()
    }
  }
  scopePicker.addEventListener('change', () => {
    scope = scopePicker.value ? entries[Number(scopePicker.value)]?.sheet : undefined
    limit = pageSize
    feedback.hidden = true
    render()
  })
  more.addEventListener('click', () => {
    const previous = visibleRows.length
    limit += pageSize
    render()
    focusRow(visibleRows[previous]?.row)
  })
  reviewFixes.addEventListener('click', () => {
    reviewedFixes = inScope().flatMap((entry) =>
      entry.problems.flatMap(({ fix }) => (fix ? [{ entry, fix }] : [])),
    )
    if (!reviewedFixes.length) return
    selectedFixes = new Set(reviewedFixes)
    field.hidden = summary.hidden = reviewFixes.hidden = groups.hidden = more.hidden = true
    feedback.hidden = true
    batch.hidden = batchActions.hidden = false
    updateBatchCount()
    attachFixRows(pageSize)
    options.batchModeChanged()
    element.scrollTop = 0
    batchHeading.focus({ preventScroll: true })
  })
  selectAll.addEventListener('change', () => {
    const checked = selectAll.checked
    selectedFixes = new Set(checked ? reviewedFixes : [])
    for (const input of fixList.querySelectorAll('input')) input.checked = checked
    feedback.hidden = true
    updateBatchCount()
  })
  moreFixes.addEventListener('click', () => {
    const from = fixList.children.length
    attachFixRows(from + pageSize)
    fixList.children[from]?.querySelector('input')?.focus()
  })
  cancelFixes.addEventListener('click', cancelBatch)
  stageFixes.addEventListener('click', () => {
    const byEntry = new Map<Entry, StylesheetSyntaxFix[]>()
    for (const { entry, fix } of selectedFixes) {
      const fixes = byEntry.get(entry)
      if (fixes) fixes.push(fix)
      else byEntry.set(entry, [fix])
    }
    const changes = [...byEntry].map(([{ sheet, raw, source }, fixes]) => ({
      sheet,
      raw,
      source,
      fixes,
    }))
    if (!changes.length || !options.applyBatch(changes)) {
      feedback.textContent = text('cssBatchUnavailable')
      feedback.hidden = false
      return
    }
    refresh()
    focusRow()
  })
  return {
    element,
    batchActions,
    translate,
    refresh,
    cancelBatch,
    batchOpen: () => !batch.hidden,
    activeStylesheet: () => scope,
    focus: () => heading.focus({ preventScroll: true }),
    open(resume = false) {
      if (!resume) {
        scope = undefined
        limit = pageSize
      }
      element.hidden = false
      refresh()
      element.scrollTop = 0
      heading.focus({ preventScroll: true })
    },
    close() {
      closeBatch()
      element.hidden = true
      entries = []
      visibleRows = []
      groups.replaceChildren()
      scopePicker.replaceChildren()
    },
  }
}
