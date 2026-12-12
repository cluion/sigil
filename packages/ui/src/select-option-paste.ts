import { readSpreadsheetRows } from './data-table-dialog-paste.js'

export const optionPasteCopy = {
  pasteOptions: ['貼上選項', 'Paste options'],
  pasteInput: ['貼上的選項', 'Pasted options'],
  pasteHint: [
    '每行一個選項。從試算表貼上兩欄時，第一欄是顯示文字，第二欄是提交值。',
    'Use one option per line. For two spreadsheet columns, paste the display label first and the submitted value second.',
  ],
  pasteDestination: ['加入「{group}」', 'Add to “{group}”'],
  pastePreview: ['預覽將加入的選項', 'Preview options to add'],
  pasteCount: ['將加入 {count} 個選項。', 'Options to add: {count}.'],
  pasteNoOptions: ['請貼上至少一個選項。', 'Paste at least one option.'],
  pasteColumns: ['第 {line} 列最多可使用兩欄。', 'Row {line} can have at most two columns.'],
  pasteQuotes: ['第 {line} 列的引號格式有誤。', 'Check the quotes on row {line}.'],
  pasteLabel: ['第 {line} 列缺少顯示文字。', 'Row {line} needs a display label.'],
  pasteCharacters: [
    '第 {line} 列有換行或控制字元。',
    'Remove line breaks or control characters from row {line}.',
  ],
  pasteSkip: ['略過同群組相同的選項', 'Skip identical options in this group'],
  pasteSkipped: ['略過 {count} 個重複選項。', 'Identical options skipped: {count}.'],
  pasteImplicit: ['沿用顯示文字', 'Uses display label'],
  pasteEmptyValue: ['空白值', 'Empty value'],
  pasteMore: ['顯示更多預覽', 'Show more in preview'],
  pasteBack: ['返回選項', 'Back to options'],
  pasteAdd: ['加入草稿', 'Add to draft'],
} as const

type PasteText = (key: keyof typeof optionPasteCopy) => string

export interface PastedChoice {
  label: string
  value?: string
}

type PastePlan =
  | { kind: 'ready'; items: PastedChoice[]; skipped: number }
  | { kind: 'empty' }
  | { kind: 'columns' | 'quotes' | 'label' | 'characters'; line: number }

export function implicitOptionValue(text: string): string {
  return text.replace(/[\t\n\f\r ]+/g, ' ').trim()
}

function choiceKey({ label, value }: PastedChoice) {
  return JSON.stringify([label, value ?? implicitOptionValue(label)])
}

export function planOptionPaste(
  source: string,
  existing: readonly PastedChoice[],
  skip: boolean,
): PastePlan {
  const parsed = readSpreadsheetRows(source)
  if (!parsed.ok) {
    return parsed.error.reason === 'quotes'
      ? { kind: 'quotes', line: parsed.error.line }
      : { kind: 'empty' }
  }
  const keys = new Set(skip ? existing.map(choiceKey) : [])
  const items: PastedChoice[] = []
  let skipped = 0
  for (const { line, cells } of parsed.rows) {
    if (cells.length > 2) return { kind: 'columns', line }
    if (cells.every((cell) => !cell.trim())) continue
    const [rawLabel = '', value] = cells
    if (cells.some((cell) => /[\p{Cc}\p{Cs}]/u.test(cell))) return { kind: 'characters', line }
    const label = rawLabel.trim()
    if (!label) return { kind: 'label', line }
    const option = value === undefined ? { label } : { label, value }
    if (skip) {
      const key = choiceKey(option)
      if (keys.has(key)) {
        skipped++
        continue
      }
      keys.add(key)
    }
    items.push(option)
  }
  return items.length || skipped ? { kind: 'ready', items, skipped } : { kind: 'empty' }
}

export const optionPasteStyles = `
.sigil-option-paste:not([hidden]) { display:grid; gap:8px; min-inline-size:0; }
.sigil-option-paste h3 { font:inherit; font-weight:650; margin:0; overflow-wrap:anywhere; }
.sigil-option-paste textarea {
  box-sizing:border-box; inline-size:100%; min-block-size:7.5rem; max-block-size:40dvh; resize:vertical;
  padding:8px; border:1px solid var(--sigil-color-border-strong,#64748b); border-radius:6px;
  background:var(--sigil-color-surface,var(--chrome-surface,#fff)); color:inherit;
  font:1rem/1.45 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-option-paste textarea:focus-visible { outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:2px; }
.sigil-option-paste ul {
  display:grid; gap:6px; max-block-size:28dvh; overflow:auto; overscroll-behavior:contain;
  margin:0; padding:8px; list-style:none;
  border:1px solid var(--sigil-color-border,var(--chrome-line,#cbd5e1)); border-radius:6px;
}
.sigil-option-paste li { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; overflow-wrap:anywhere; }
.sigil-option-paste li > small { color:var(--sigil-color-muted,var(--chrome-muted,#475569)); }
.sigil-option-paste .sigil-option-paste-apply:not(:disabled) {
  background:var(--sigil-color-accent,#4338ca); color:var(--sigil-color-on-accent,#fff); border-color:transparent;
}
`

export function createOptionPaste({
  doc,
  id,
  t,
  back,
  addToDraft,
}: {
  doc: Document
  id: string
  t: PasteText
  back(): void
  addToDraft(choices: readonly PastedChoice[]): void
}) {
  const el = doc.createElement('section')
  el.id = id
  el.className = 'sigil-option-paste'
  el.hidden = true
  const title = doc.createElement('h3')
  title.id = id + '-title'
  el.setAttribute('aria-labelledby', title.id)
  const label = doc.createElement('label')
  const input = doc.createElement('textarea')
  input.id = label.htmlFor = id + '-input'
  input.spellcheck = false
  const hint = doc.createElement('p')
  hint.id = id + '-hint'
  const candidates = doc.createElement('ul')
  const status = doc.createElement('p')
  status.id = id + '-status'
  status.setAttribute('role', 'status')
  status.setAttribute('aria-atomic', 'true')
  input.setAttribute('aria-describedby', hint.id + ' ' + status.id)
  const skip = doc.createElement('input')
  skip.type = 'checkbox'
  skip.checked = true
  const skipLabel = doc.createElement('label')
  const skipText = doc.createTextNode('')
  skipLabel.append(skip, skipText)
  const more = doc.createElement('button')
  more.type = 'button'
  const foot = doc.createElement('footer')
  const returnToOptions = doc.createElement('button')
  returnToOptions.type = 'button'
  const add = doc.createElement('button')
  add.type = 'button'
  add.className = 'sigil-option-paste-apply'
  foot.append(returnToOptions, add)
  el.append(title, label, input, hint, skipLabel, status, candidates, more, foot)

  const pageSize = 12
  let limit = pageSize
  let known: readonly PastedChoice[] = []
  let group = ''
  let allowed = true
  let composing = false
  let plan: PastePlan = { kind: 'empty' }

  function render() {
    const next = planOptionPaste(input.value, known, skip.checked)
    plan = next
    const rows = next.kind === 'ready' ? next.items : []
    const fragment = doc.createDocumentFragment()
    for (const option of rows.slice(0, limit)) {
      const row = doc.createElement('li')
      const name = doc.createElement('span')
      name.textContent = option.label
      const value = doc.createElement('small')
      value.textContent =
        option.value === undefined ? t('pasteImplicit') : option.value || t('pasteEmptyValue')
      row.append(name, value)
      fragment.append(row)
    }
    candidates.replaceChildren(fragment)
    candidates.hidden = !rows.length
    more.hidden = rows.length <= limit
    add.disabled = !allowed || composing || !rows.length
    input.readOnly = skip.disabled = !allowed
    const errors = {
      columns: 'pasteColumns',
      quotes: 'pasteQuotes',
      label: 'pasteLabel',
      characters: 'pasteCharacters',
    } as const
    const invalid = next.kind !== 'ready' && next.kind !== 'empty'
    input.setAttribute('aria-invalid', String(invalid))
    let message = ''
    if (next.kind === 'ready') {
      message = t('pasteCount').replace('{count}', String(rows.length))
      if (next.skipped) message += ' ' + t('pasteSkipped').replace('{count}', String(next.skipped))
    } else if (next.kind === 'empty') {
      if (input.value) message = t('pasteNoOptions')
    } else {
      message = t(errors[next.kind]).replace('{line}', String(next.line))
    }
    if (status.textContent !== message) status.textContent = message
  }
  function changed() {
    limit = pageSize
    candidates.scrollTop = 0
    render()
  }
  function translate(groupName = group) {
    group = groupName
    title.textContent = t('pasteDestination').replace('{group}', () => group)
    label.textContent = t('pasteInput')
    hint.textContent = t('pasteHint')
    skipText.data = t('pasteSkip')
    candidates.setAttribute('aria-label', t('pastePreview'))
    more.textContent = t('pasteMore')
    returnToOptions.textContent = t('pasteBack')
    add.textContent = t('pasteAdd')
    if (!el.hidden) render()
  }
  input.addEventListener('input', () => {
    if (!composing) changed()
  })
  input.addEventListener('compositionstart', () => {
    composing = true
    add.disabled = true
  })
  input.addEventListener('compositionend', () => {
    composing = false
    changed()
  })
  skip.addEventListener('change', changed)
  more.addEventListener('click', () => {
    limit += pageSize
    render()
    if (more.hidden) add.focus()
  })
  returnToOptions.addEventListener('click', back)
  add.addEventListener('click', () => {
    if (!el.hidden && allowed && !composing && plan.kind === 'ready' && plan.items.length)
      addToDraft(plan.items)
  })

  return {
    el,
    translate,
    open(groupName: string, existing: readonly PastedChoice[]) {
      known = existing
      el.hidden = false
      limit = pageSize
      translate(groupName)
      input.focus({ preventScroll: true })
    },
    close(clear: boolean) {
      el.hidden = true
      composing = false
      if (clear) input.value = ''
    },
    setAvailable(value: boolean) {
      if (allowed === value) return
      allowed = value
      if (!el.hidden) render()
    },
  }
}
