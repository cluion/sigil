import {
  findStylesheetSyntaxProblems,
  type StylesheetSyntaxFix,
  type StylesheetSyntaxProblem,
} from './stylesheet-diagnostics.js'

export const stylesheetDiagnosticLabels = {
  cssOneIssue: ['CSS 語法 · 1 處提示', 'CSS syntax · 1 issue'],
  cssIssues: ['CSS 語法 · {count} 處提示', 'CSS syntax · {count} issues'],
  cssUnclosed: ['缺少結尾的 {token}', 'Missing closing {token}'],
  cssUnexpected: ['多出的 {token}', 'Unexpected {token}'],
  cssString: ['字串缺少結尾的 {token}', 'String is missing its closing {token}'],
  cssComment: ['註解缺少結尾的 */', 'Comment is missing its closing */'],
  cssEscape: ['反斜線後不能直接換行', 'Unexpected line break after a backslash'],
  cssProblemLine: ['第 {line} 行，第 {column} 欄', 'Line {line}, column {column}'],
  cssIssuesMore: ['顯示更多語法提示', 'Show more syntax issues'],
  cssFixInsert: ['插入 {token}', 'Insert {token}'],
  cssFixRemove: ['移除 {token}', 'Remove {token}'],
  cssFixLabel: [
    '{action}，第 {line} 行，第 {column} 欄',
    '{action} at line {line}, column {column}',
  ],
  cssFixStaged: ['已將語法修正加入草稿。', 'Added the syntax fix to the draft.'],
  cssFixUnavailable: ['目前無法套用這項語法修正。', 'This syntax fix could not be applied.'],
} as const

export const stylesheetDiagnosticStyles = `
.sigil-page-stylesheets-diagnostics {
  border:1px solid var(--sheet-line);border-inline-start:2px solid var(--sigil-color-danger,#b91c1c);
  border-radius:6px;min-inline-size:0;
}
.sigil-page-stylesheets-diagnostics > summary {padding:10px 8px;min-block-size:44px;box-sizing:border-box;cursor:pointer;font-weight:600;}
.sigil-page-stylesheets-diagnostics > summary:focus-visible {outline:2px solid var(--sheet-accent);outline-offset:-2px;}
.sigil-page-stylesheets-diagnostics > div {padding:0 8px 8px;}
.sigil-page-stylesheets-diagnostics ul {display:grid;gap:5px;padding:0;margin:0;list-style:none;}
.sigil-stylesheet-problem {display:flex;align-items:start;flex-wrap:wrap;gap:5px;}
.sigil-stylesheet-problem > button:first-child {
  flex:1 1 8.5rem;text-align:start;display:grid;gap:2px;
}
.sigil-stylesheet-problem [data-syntax-fix] {
  white-space:pre-wrap;font-family:ui-monospace,monospace;
}
.sigil-stylesheet-problem small {color:var(--sheet-muted);font-size:.875em;}
.sigil-page-stylesheets-diagnostics [data-more-issues] {margin-block-start:5px;}
.sigil-page-stylesheets-diagnostics-status {
  position:absolute;inset:0 auto auto 0;inline-size:1px;block-size:1px;
  overflow:hidden;white-space:nowrap;clip-path:inset(50%);
}
`

const pageSize = 8
export type StylesheetDiagnosticText = (key: keyof typeof stylesheetDiagnosticLabels) => string

function describeProblem(text: StylesheetDiagnosticText, problem: StylesheetSyntaxProblem) {
  switch (problem.kind) {
    case 'comment':
      return text('cssComment')
    case 'escape':
      return text('cssEscape')
    case 'string':
      return text('cssString').replace('{token}', () => problem.token)
    case 'unclosed':
      return text('cssUnclosed').replace('{token}', () => problem.token)
    case 'unexpected':
      return text('cssUnexpected').replace('{token}', () => problem.token)
  }
}

export function describeStylesheetFix(
  text: StylesheetDiagnosticText,
  source: string,
  fix: StylesheetSyntaxFix,
) {
  const label = text(fix.replacement ? 'cssFixInsert' : 'cssFixRemove').replace(
    '{token}',
    () => fix.replacement || source.slice(fix.start, fix.end),
  )
  const description = text('cssFixLabel')
    .replace('{action}', () => label)
    .replace('{line}', String(fix.line))
    .replace('{column}', String(fix.column))
  return { label, description }
}

export function createStylesheetProblemRow(
  doc: Document,
  options: {
    text: StylesheetDiagnosticText
    problem: StylesheetSyntaxProblem
    source: string
    locate(): void
    applyFix(fix: StylesheetSyntaxFix): void
    disabled?: boolean
  },
) {
  const { text, problem } = options
  const row = doc.createElement('li')
  row.className = 'sigil-stylesheet-problem'
  const locate = doc.createElement('button')
  locate.type = 'button'
  const position = doc.createElement('small')
  position.textContent = text('cssProblemLine')
    .replace('{line}', String(problem.line))
    .replace('{column}', String(problem.column))
  const message = doc.createElement('span')
  message.textContent = describeProblem(text, problem)
  locate.addEventListener('click', options.locate)
  locate.append(position, message)
  row.append(locate)
  const fix = problem.fix
  if (fix) {
    const action = doc.createElement('button')
    action.type = 'button'
    action.dataset.syntaxFix = ''
    action.disabled = !!options.disabled
    const { label, description } = describeStylesheetFix(text, options.source, fix)
    action.textContent = label
    action.setAttribute('aria-label', description)
    action.addEventListener('click', () => options.applyFix(fix))
    row.append(action)
  }
  return row
}

export function createStylesheetDiagnostics(
  source: HTMLTextAreaElement,
  options: {
    text: StylesheetDiagnosticText
    locate(start: number, end: number): void
    applyFix(fix: StylesheetSyntaxFix, checked: string): boolean
  },
) {
  const doc = source.ownerDocument
  const { text } = options
  const element = doc.createElement('details')
  element.className = 'sigil-page-stylesheets-diagnostics'
  element.hidden = true
  const summary = doc.createElement('summary')
  summary.id = source.id + '-syntax'
  const body = doc.createElement('div')
  const list = doc.createElement('ul')
  list.setAttribute('role', 'list')
  const feedback = doc.createElement('p')
  feedback.setAttribute('role', 'status')
  feedback.hidden = true
  const more = doc.createElement('button')
  more.type = 'button'
  more.dataset.moreIssues = ''
  const status = doc.createElement('span')
  status.className = 'sigil-page-stylesheets-diagnostics-status'
  status.setAttribute('role', 'status')
  body.append(list, more, feedback)
  element.append(summary, body)

  let checked: string | undefined
  let problems: StylesheetSyntaxProblem[] = []
  let limit = pageSize
  let pending: ReturnType<typeof setTimeout> | undefined
  let fixesDisabled = false

  function render(start = 0) {
    const analyzed = checked
    const current = source.value === analyzed && problems.length > 0
    element.hidden = !current
    if (!current) {
      source.removeAttribute('aria-describedby')
      if (checked === source.value) status.textContent = ''
      return
    }
    const count =
      problems.length === 1
        ? text('cssOneIssue')
        : text('cssIssues').replace('{count}', String(problems.length))
    summary.textContent = count
    if (status.textContent !== count) status.textContent = count
    source.setAttribute('aria-describedby', summary.id)
    more.textContent = text('cssIssuesMore')
    more.hidden = limit >= problems.length
    if (!start) list.replaceChildren()
    for (const problem of problems.slice(start, limit)) {
      list.append(
        createStylesheetProblemRow(doc, {
          text,
          problem,
          source: analyzed,
          disabled: fixesDisabled,
          locate() {
            if (source.value === analyzed) options.locate(problem.start, problem.end)
          },
          applyFix(fix) {
            if (source.value !== analyzed || fixesDisabled) return
            feedback.hidden = options.applyFix(fix, analyzed)
            feedback.textContent = feedback.hidden ? '' : text('cssFixUnavailable')
          },
        }),
      )
    }
  }
  function cancel() {
    clearTimeout(pending)
    pending = undefined
  }
  function check() {
    cancel()
    const value = source.value
    if (value === checked && !element.hidden) return
    if (value !== checked) {
      problems = findStylesheetSyntaxProblems(value)
      checked = value
      limit = pageSize
      feedback.hidden = true
    }
    render()
  }
  function pause() {
    cancel()
    element.hidden = true
    source.removeAttribute('aria-describedby')
  }
  more.addEventListener('click', () => {
    const previous = limit
    limit += pageSize
    render(previous)
    list.children.item(previous)?.querySelector('button')?.focus()
  })
  element.addEventListener('keydown', (event) => {
    if (!element.open || event.isComposing || event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    element.open = false
    summary.focus()
  })
  return {
    element,
    status,
    check,
    pause,
    dispose: cancel,
    translate: () => render(),
    refreshFixes(disabled: boolean) {
      if (fixesDisabled === disabled) return
      fixesDisabled = disabled
      for (const action of list.querySelectorAll<HTMLButtonElement>('[data-syntax-fix]'))
        action.disabled = disabled
    },
    defer() {
      pause()
      pending = setTimeout(check, 220)
    },
  }
}
