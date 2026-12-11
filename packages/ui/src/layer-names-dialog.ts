import {
  createId,
  isValidComponentName,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import { subscribeLocale, uiText } from './i18n.js'
import { attribute } from './link-destination.js'
import type { SiblingBatch } from './sibling-transfer.js'
import { createTransferSourceContext } from './transfer-source-context.js'

const PREVIEW_PAGE_SIZE = 10
const styles = `
.sigil-layer-names-dialog {
  --names-bg:var(--sigil-color-surface,#fff); --names-muted:var(--sigil-color-muted,#475569); --names-danger:var(--sigil-color-danger,#b42318);
  box-sizing:border-box; width:min(28rem,calc(100% - 24px)); max-height:calc(100dvh - 24px);
  overflow:hidden; padding:0; border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:12px;
  color:var(--sigil-color-text,#0f172a); background:var(--names-bg);
  font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif); box-shadow:0 16px 56px #0f172a35;
}
.sigil-layer-names-dialog[open] {display:flex;flex-direction:column;}
.sigil-layer-names-dialog[data-pasting] {width:min(34rem,calc(100% - 24px));}
.sigil-layer-names-dialog.sigil-theme-dark {
  --names-bg:var(--sigil-color-surface,#1e293b);
  --names-muted:var(--sigil-color-muted,#cbd5e1); --names-danger:var(--sigil-color-danger,#fca5a5);
  color-scheme:dark; color:var(--sigil-color-text,#f1f5f9);
}
.sigil-layer-names-dialog::backdrop { background:#0f172a70; }
.sigil-layer-names-dialog [hidden] { display:none; }
.sigil-layer-names-dialog form {display:flex;flex-direction:column;min-block-size:0;}
.sigil-layer-names-body {
  display:flex;flex-direction:column;gap:12px;min-block-size:0;padding:12px 16px;
  overflow:auto;overscroll-behavior:contain;scroll-padding-block:8px;
}
.sigil-layer-names-body > * {flex:none;}
.sigil-layer-names-dialog :is(h2,p,ol) { margin:0; overflow-wrap:anywhere; }
.sigil-layer-names-dialog h2 {
  flex:none;padding:12px 16px;border-block-end:1px solid var(--sigil-color-border,#cbd5e1);font-size:1.125rem;
}
.sigil-layer-names-fields { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
.sigil-layer-names-dialog label { display:grid; gap:4px; font-weight:600; }
.sigil-layer-names-dialog :is(input,select,textarea,button) {
  box-sizing:border-box; min-width:0; min-height:36px; padding:5px 8px; color:inherit; font:inherit;
  border:1px solid var(--sigil-color-border-strong,#64748b); border-radius:6px; background:transparent;
}
.sigil-layer-names-dialog label > select { appearance:none; grid-area:2 / 1; padding-inline-end:1.75rem; }
.sigil-layer-names-dialog label:has(> select)::after {
  content:''; grid-area:2 / 1; place-self:center end; inline-size:.4rem; block-size:.4rem; margin-inline-end:.75rem;
  border:solid currentColor; border-width:0 1.5px 1.5px 0; transform:translateY(-.1rem) rotate(45deg); pointer-events:none;
}
.sigil-layer-names-dialog :is(input,select,textarea,button,ol):focus-visible { outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:1px; }
.sigil-layer-names-dialog textarea {resize:vertical;}
.sigil-layer-names-dialog [aria-invalid=true] { border-color:var(--names-danger); }
.sigil-layer-names-preview {padding-inline-start:24px;max-block-size:min(36dvh,17rem);
  overflow:auto;overscroll-behavior:contain;}
.sigil-layer-names-preview li { padding:4px 0; }
.sigil-layer-names-preview :is(span,small) { color:var(--names-muted); }
.sigil-layer-names-preview small {display:block;}
.sigil-layer-names-review {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:4px 8px;}
.sigil-layer-names-review [aria-pressed=true] {
  background:var(--sigil-color-accent-soft,#eef2ff); color:var(--sigil-color-accent-hover,#4338ca);
}
.sigil-layer-names-dialog .sigil-layer-name-option {
  display:flex;align-items:center;gap:8px;min-inline-size:0;font-weight:400;
}
.sigil-layer-name-option:has(input:not([hidden])) {cursor:pointer;}
.sigil-layer-name-option input[type=checkbox] {
  flex:none;inline-size:1.125rem;block-size:1.125rem;min-block-size:0;margin:0;accent-color:var(--sigil-color-accent,#4338ca);
}
.sigil-layer-name-option > span {min-inline-size:0;color:inherit;}
.sigil-layer-names-preview [data-keep-name] strong {color:var(--names-muted);font-weight:400;text-decoration:line-through;}
.sigil-layer-names-pages {display:flex;align-items:center;justify-content:space-between;gap:8px;}
.sigil-layer-names-pages p {text-align:center;font-variant-numeric:tabular-nums;}
.sigil-layer-names-actions {
  display:flex;flex:none;flex-wrap:wrap;justify-content:flex-end;gap:8px;
  padding:10px 16px;border-block-start:1px solid var(--sigil-color-border,#cbd5e1);
}
.sigil-layer-names-dialog button[type=submit]:not(:disabled) {
  background:var(--sigil-color-accent,#4338ca); color:var(--sigil-color-on-accent,#fff); border-color:transparent;
}
.sigil-layer-names-dialog button:disabled { opacity:.55; }
@media (pointer:coarse),(max-width:480px) {
  .sigil-layer-names-dialog :is(input,select,textarea,button) { min-height:44px; }
  .sigil-layer-names-dialog :is(input,select,textarea) { font-size:16px; }
  .sigil-layer-name-option:has(input:not([hidden])) {min-block-size:44px;}
}
`

export function openLayerNamesDialog(
  options: {
    engine: Engine
    members: readonly ComponentNode[]
    trigger: HTMLElement
    i18n?: I18n
    richText?: Pick<RichTextResolver, 'supports'>
    onClose(count: number): void
  } & (
    | { batch: SiblingBatch; search?: undefined }
    | {
        batch?: undefined
        search: { paths: ReadonlyMap<string, string>; lockedCount: number; isCurrent(): boolean }
      }
  ),
): () => void {
  const { engine, batch, members, trigger, i18n, richText, search } = options
  const expected = engine.getTree()
  const doc = trigger.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-layer-names-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const form = doc.createElement('form')
  form.noValidate = true
  const body = doc.createElement('div')
  body.className = 'sigil-layer-names-body'
  const title = doc.createElement('h2')
  title.id = 'sigil-layer-names-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const method = doc.createElement('select')
  const numbering = doc.createElement('option')
  numbering.value = 'number'
  const replacement = doc.createElement('option')
  replacement.value = 'replace'
  const pasted = doc.createElement('option')
  pasted.value = 'paste'
  method.append(numbering, replacement, pasted)
  if (search) method.value = 'replace'
  const scope = doc.createElement('p')
  scope.hidden = !search
  const help = doc.createElement('p')
  help.id = title.id + '-help'
  const numberingFields = doc.createElement('div')
  numberingFields.className = 'sigil-layer-names-fields'
  const replacementFields = doc.createElement('div')
  replacementFields.className = 'sigil-layer-names-fields'
  const numberFormat = doc.createElement('select')
  const sharedPrefix = addChoice(numberFormat, 'shared')
  const beforeName = addChoice(numberFormat, 'before')
  const afterName = addChoice(numberFormat, 'after')
  const padding = doc.createElement('select')
  const widths = [1, 2, 3, 4].map((width) => addChoice(padding, String(width)))
  const prefix = doc.createElement('input')
  prefix.type = 'text'
  prefix.autocomplete = 'off'
  const start = doc.createElement('input')
  start.type = 'number'
  start.min = '0'
  start.max = String(Number.MAX_SAFE_INTEGER - members.length + 1)
  start.step = '1'
  start.value = '1'
  const find = doc.createElement('input')
  const replace = doc.createElement('input')
  for (const input of [find, replace]) {
    input.type = 'text'
    input.autocomplete = 'off'
    input.spellcheck = false
  }
  const names = doc.createElement('textarea')
  names.rows = 4
  names.spellcheck = false
  const methodField = field(method)
  const formatField = field(numberFormat)
  const paddingField = field(padding)
  const prefixField = field(prefix)
  const startField = field(start)
  const findField = field(find)
  const replaceField = field(replace)
  const pasteField = field(names)
  numberingFields.append(formatField.label, paddingField.label, prefixField.label, startField.label)
  replacementFields.append(findField.label, replaceField.label)

  function addChoice(select: HTMLSelectElement, value: string) {
    const option = doc.createElement('option')
    option.value = value
    select.append(option)
    return option
  }
  function field(control: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement) {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    label.append(caption, control)
    return { label, caption }
  }
  const preview = doc.createElement('ol')
  preview.id = title.id + '-preview'
  preview.className = 'sigil-layer-names-preview'
  preview.tabIndex = 0
  const reviewTools = doc.createElement('div')
  reviewTools.className = 'sigil-layer-names-review'
  const reviewHint = doc.createElement('p')
  const showKept = doc.createElement('button')
  showKept.type = 'button'
  showKept.setAttribute('aria-controls', preview.id)
  reviewTools.append(reviewHint, showKept)
  const pages = doc.createElement('div')
  pages.className = 'sigil-layer-names-pages'
  const previousPage = doc.createElement('button')
  const nextPage = doc.createElement('button')
  previousPage.type = nextPage.type = 'button'
  const pageRange = doc.createElement('p')
  pageRange.setAttribute('aria-live', 'polite')
  pages.append(previousPage, pageRange, nextPage)
  const status = doc.createElement('p')
  status.id = title.id + '-status'
  status.setAttribute('role', 'status')
  const controls = [method, numberFormat, padding, prefix, start, find, replace, names]
  for (const control of controls) control.setAttribute('aria-describedby', status.id)
  names.setAttribute('aria-describedby', help.id + ' ' + status.id)
  const actions = doc.createElement('div')
  actions.className = 'sigil-layer-names-actions'
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const apply = doc.createElement('button')
  apply.type = 'submit'
  actions.append(cancel, apply)
  body.append(
    scope,
    methodField.label,
    help,
    numberingFields,
    replacementFields,
    pasteField.label,
    reviewTools,
    preview,
    pages,
    status,
  )
  form.append(title, body, actions)
  dialog.append(style, form)

  const memberOrder = new Map(members.map(({ id }, index) => [id, index + 1]))
  const previewRows = members.slice(0, PREVIEW_PAGE_SIZE).map((_, index) => {
    const row = doc.createElement('li')
    const option = doc.createElement('label')
    option.className = 'sigil-layer-name-option'
    const include = doc.createElement('input')
    include.type = 'checkbox'
    const summary = doc.createElement('span')
    const before = doc.createElement('span')
    const arrow = doc.createElement('span')
    arrow.textContent = ' → '
    const after = doc.createElement('strong')
    const detail = doc.createElement('small')
    detail.id = preview.id + '-context-' + index
    summary.append(before, arrow, after, detail)
    option.append(include, summary)
    row.append(option)
    preview.append(row)
    return { row, include, before, arrow, after, detail }
  })
  const keepNames = new Set<string>()
  let keptOnly = false
  let page = 0
  const sourceContext = createTransferSourceContext(richText)
  const displayNames = new Map<string, string>()
  let closed = false
  let stale = false
  let applying = false
  let failed = false

  function text(key: string, zh: string, en: string): string {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'layers.batch_names_' + key, /^en(?:-|$)/i.test(locale) ? en : zh)
  }

  function displayName(node: ComponentNode): string {
    let name = displayNames.get(node.id)
    if (name === undefined) {
      name = componentDisplayName(node, { i18n, richText })
      displayNames.set(node.id, name)
    }
    return name
  }

  function reviewNumbering(changes: Map<ComponentNode, string>): string {
    const shared = numberFormat.value === 'shared'
    const before = numberFormat.value === 'before'
    const label = prefix.value.trim()
    const number = start.valueAsNumber
    const last = number + (members.length - 1)
    const width = Number(padding.value)
    const invalidNumber = !Number.isSafeInteger(number) || number < 0 || !Number.isSafeInteger(last)
    const finalNumber = String(invalidNumber ? 0 : last).padStart(width, '0')
    const invalidName = shared && !!label && !isValidComponentName(label + ' ' + finalNumber)
    prefix.setAttribute('aria-invalid', String(invalidName))
    start.setAttribute('aria-invalid', String(invalidNumber))
    if (invalidNumber)
      return text(
        'number_invalid',
        '請輸入非負整數，並保留足夠的編號範圍。',
        'Enter a nonnegative whole number with room for all layers.',
      )
    if (invalidName)
      return text(
        'name_invalid',
        '每個新名稱最多 500 個 UTF-8 位元組，請縮短前綴或移除控制字元。',
        'Use up to 500 UTF-8 bytes per name and remove control characters.',
      )
    if (shared && !label) return ''
    for (const [index, node] of members.entries()) {
      const digits = String(number + index).padStart(width, '0')
      const base = shared ? label : displayName(node)
      const name = before ? digits + ' ' + base : base + ' ' + digits
      if (!shared && !isValidComponentName(name)) {
        changes.clear()
        return text(
          'numbered_name_invalid',
          '第 {row} 個圖層加上編號後的名稱無法使用。請縮短原名或改用共用前綴。',
          'The numbered name for layer {row} is invalid. Shorten its name or use a shared prefix.',
        ).replace('{row}', String(index + 1))
      }
      if (node.name !== name) changes.set(node, name)
    }
    return changes.size
      ? ''
      : text(
          'unchanged',
          '所選圖層已使用這些名稱。',
          'The selected layers already have these names.',
        )
  }

  function reviewReplacement(changes: Map<ComponentNode, string>): string {
    replace.removeAttribute('aria-invalid')
    const query = find.value
    if (!query) return ''
    const value = replace.value
    let matched = false
    for (const node of members) {
      const before = displayName(node)
      if (!before.includes(query)) continue
      matched = true
      if (value.length <= 500) {
        const name = before.replaceAll(query, () => value).trim()
        if (name === before) continue
        if (name && isValidComponentName(name)) {
          changes.set(node, name)
          continue
        }
      }
      changes.clear()
      replace.setAttribute('aria-invalid', 'true')
      return text(
        'replacement_invalid',
        '取代後的名稱須包含文字，最多 500 個 UTF-8 位元組，且不得含有不支援的控制字元。',
        'Each resulting name must contain text, use up to 500 UTF-8 bytes, and avoid control characters.',
      )
    }
    if (!matched)
      return text('no_matches', '所選圖層沒有相符的名稱。', 'No selected layer names match.')
    return changes.size
      ? ''
      : text('no_changes', '取代後的名稱相同。', 'The replacement does not change any names.')
  }

  function reviewPastedNames(changes: Map<ComponentNode, string>): string {
    names.removeAttribute('aria-invalid')
    if (!names.value) return ''
    const lines = names.value.split('\n')
    // Spreadsheet clipboard text may end with a newline after the final row.
    if (lines.length === members.length + 1 && lines.at(-1) === '') lines.pop()
    if (lines.length !== members.length) {
      names.setAttribute('aria-invalid', 'true')
      return text(
        'paste_count_mismatch',
        '目前有 {actual} 行，需要 {expected} 行才會與選取的圖層對齊。',
        'There are {actual} lines. Enter {expected} to match the selected layers.',
      )
        .replace('{actual}', String(lines.length))
        .replace('{expected}', String(members.length))
    }
    const invalid = lines.findIndex((line) => line.includes('\t') || !isValidComponentName(line))
    if (invalid >= 0) {
      names.setAttribute('aria-invalid', 'true')
      return text(
        'paste_line_invalid',
        '第 {line} 行無法使用。每行請貼上一個名稱，最多 500 個 UTF-8 位元組，並移除 Tab 或控制字元。',
        'Line {line} is invalid. Use one name per line, up to 500 UTF-8 bytes without tabs or control characters.',
      ).replace('{line}', String(invalid + 1))
    }
    members.forEach((node, index) => {
      const name = lines[index]!.trim()
      if (name && name !== displayName(node)) changes.set(node, name)
    })
    return changes.size
      ? ''
      : text(
          'unchanged',
          '所選圖層已使用這些名稱。',
          'The selected layers already have these names.',
        )
  }

  function renderPreview(
    changes: Map<ComponentNode, string>,
    kept: ComponentNode[],
    pasting: boolean,
  ) {
    if (!changes.size) keptOnly = false
    reviewTools.hidden = !changes.size
    reviewHint.textContent =
      keptOnly && !kept.length
        ? text('no_kept', '目前沒有保留原名的圖層', 'No layers are keeping their names')
        : text('include_help', '勾選要更名的圖層', 'Select the layers to rename')
    showKept.hidden = !kept.length && !keptOnly
    showKept.setAttribute('aria-pressed', String(keptOnly))
    showKept.textContent = text(
      'only_kept',
      '只看保留原名（{count}）',
      'Only kept names ({count})',
    ).replace('{count}', String(kept.length))
    const showAll = !stale && (pasting || (search && !changes.size))
    const items = keptOnly ? kept : showAll ? members : [...changes.keys()]
    const lastPage = Math.max(0, Math.ceil(items.length / PREVIEW_PAGE_SIZE) - 1)
    page = Math.min(page, lastPage)
    const offset = page * PREVIEW_PAGE_SIZE
    preview.hidden = !items.length
    for (const [index, { row, include, before, arrow, after, detail }] of previewRows.entries()) {
      const node = items[offset + index]
      row.hidden = !node
      if (!node) continue
      row.value = memberOrder.get(node.id)!
      const oldName = displayName(node)
      const newName = changes.get(node)
      const excerpt = pasting || search ? sourceContext(node, oldName)[0] : undefined
      const htmlId = search && attribute(node, 'id')
      const location = [search?.paths.get(node.id), htmlId && '#' + htmlId, excerpt]
        .filter(Boolean)
        .join(' · ')
      include.value = node.id
      include.hidden = newName === undefined
      include.checked = !keepNames.has(node.id)
      row.toggleAttribute('data-keep-name', newName !== undefined && !include.checked)
      include.setAttribute(
        'aria-label',
        text('include_name', '更名「{name}」', 'Rename “{name}”').replace('{name}', () => oldName),
      )
      if (location) include.setAttribute('aria-describedby', detail.id)
      else include.removeAttribute('aria-describedby')
      before.textContent = oldName
      arrow.hidden = after.hidden = newName === undefined
      after.textContent = newName ?? ''
      detail.hidden = !location
      detail.textContent = location
    }
    pages.hidden = lastPage === 0
    previousPage.disabled = page === 0
    nextPage.disabled = page >= lastPage
    const range = items.length
      ? `${offset + 1}–${Math.min(offset + PREVIEW_PAGE_SIZE, items.length)} / ${items.length}`
      : ''
    if (pageRange.textContent !== range) pageRange.textContent = range
  }

  function review(): Map<ComponentNode, string> {
    const changes = new Map<ComponentNode, string>()
    const replacing = method.value === 'replace'
    const pasting = method.value === 'paste'
    dialog.toggleAttribute('data-pasting', pasting)
    numberingFields.hidden = replacing || pasting
    const sharedPrefixSelected = numberFormat.value === 'shared'
    prefixField.label.hidden = !sharedPrefixSelected
    replacementFields.hidden = !replacing
    pasteField.label.hidden = !pasting
    for (const control of controls) control.disabled = stale
    const instructions = replacing
      ? text(
          'replace_help',
          '區分大小寫。將取代文字留空即可移除相符文字。',
          'Matches are case-sensitive. Leave the replacement blank to remove matching text.',
        )
      : pasting
        ? text(
            'paste_help',
            '依圖層順序貼上 {count} 行名稱。空白行會保留該圖層的原名。',
            'Paste {count} lines in document order. A blank line keeps the current name.',
          ).replace('{count}', String(members.length))
        : sharedPrefixSelected
          ? text(
              'help',
              '按圖層順序加上連續編號。',
              'Number the selected layers in document order.',
            )
          : text(
              'keep_name_help',
              '沿用每個圖層目前顯示的名稱，編號後會儲存為自訂名稱。',
              'Use each displayed layer name and save the numbered result as a custom name.',
            )
    if (help.textContent !== instructions) help.textContent = instructions
    let message = stale
      ? text(
          'changed',
          '頁面或選取已變更。請關閉後重新檢查。',
          'The page or selection changed. Close and review again.',
        )
      : replacing
        ? reviewReplacement(changes)
        : pasting
          ? reviewPastedNames(changes)
          : reviewNumbering(changes)
    const kept = [...changes.keys()].filter(({ id }) => keepNames.has(id))
    renderPreview(changes, kept, pasting)
    for (const node of kept) changes.delete(node)
    if (failed && !stale)
      message = text('failure', '無法套用名稱，請重試。', 'Could not apply the names. Try again.')
    else if (changes.size) {
      message =
        changes.size === 1
          ? text('count_one', '將更新 1 個圖層名稱。', '1 layer name will change.')
          : text(
              'count',
              '將更新 {count} 個圖層名稱。',
              '{count} layer names will change.',
            ).replace('{count}', String(changes.size))
    }
    if (kept.length) {
      const keptSummary =
        kept.length === 1
          ? text('kept_one', '1 個圖層保留原名。', '1 layer will keep its name.')
          : text(
              'kept_count',
              '{count} 個圖層保留原名。',
              '{count} layers will keep their names.',
            ).replace('{count}', String(kept.length))
      message = [message, keptSummary].filter(Boolean).join(' ')
    }
    if (status.textContent !== message) status.textContent = message
    apply.disabled = !changes.size
    return changes
  }

  function translate(): void {
    displayNames.clear()
    title.textContent = search
      ? text('search_title', '命名相符圖層', 'Rename matching layers')
      : text('title', '批次命名', 'Rename layers')
    if (search) {
      scope.textContent = text(
        'search_scope',
        '目前的搜尋包含 {count} 個可命名圖層。',
        '{count} matching layers can be renamed.',
      ).replace('{count}', String(members.length))
      if (search.lockedCount)
        scope.textContent +=
          ' ' +
          text(
            'search_locked',
            '略過 {count} 個已鎖定的圖層。',
            'Skipped locked layers: {count}.',
          ).replace('{count}', String(search.lockedCount))
    }
    methodField.caption.textContent = text('method', '命名方式', 'Rename method')
    numbering.textContent = text('numbering', '依序編號', 'Number in order')
    replacement.textContent = text('replacement', '尋找與取代', 'Find and replace')
    pasted.textContent = text('paste', '貼上名稱清單', 'Paste names')
    formatField.caption.textContent = text('number_format', '編號格式', 'Number format')
    sharedPrefix.textContent = text('shared_prefix', '共用前綴', 'Shared prefix')
    beforeName.textContent = text('number_before', '編號在原名前', 'Before name')
    afterName.textContent = text('number_after', '編號在原名後', 'After name')
    paddingField.caption.textContent = text('number_width', '最少位數', 'Minimum digits')
    for (const option of widths)
      option.textContent =
        option.value === '1'
          ? text('no_padding', '不補零', 'No padding')
          : '1'.padStart(Number(option.value), '0')
    pasteField.caption.textContent = text('pasted_names', '新名稱', 'New names')
    prefixField.caption.textContent = text('prefix', '名稱前綴', 'Name prefix')
    prefix.placeholder = text('example', '例如：場次卡', 'For example, Session card')
    startField.caption.textContent = text('start', '起始編號', 'Start number')
    findField.caption.textContent = text('find', '尋找文字', 'Find text')
    replaceField.caption.textContent = text('replace', '取代為', 'Replace with')
    preview.setAttribute('aria-label', text('preview', '名稱預覽', 'Name preview'))
    const previousLabel = text('preview_previous', '上一頁', 'Previous page')
    const nextLabel = text('preview_next', '下一頁', 'Next page')
    previousPage.textContent = search ? text('previous_short', '上一頁', 'Previous') : previousLabel
    nextPage.textContent = search ? text('next_short', '下一頁', 'Next') : nextLabel
    previousPage.setAttribute('aria-label', previousLabel)
    nextPage.setAttribute('aria-label', nextLabel)
    cancel.textContent = text('cancel', '取消', 'Cancel')
    apply.textContent = text('apply', '套用名稱', 'Apply names')
    review()
  }

  function invalidate(): void {
    stale = true
    review()
    cancel.focus({ preventScroll: true })
  }

  function current(): boolean {
    return (
      engine.getTree() === expected &&
      (search ? search.isCurrent() : engine.getSelection() === batch.anchorId) &&
      trigger.isConnected &&
      !trigger.closest('[hidden],[inert]')
    )
  }

  const unsubscribe = engine.subscribe(() => {
    if (!applying && !stale && !current()) invalidate()
  })
  const stopLocale = subscribeLocale(i18n, translate)
  function finish(count = 0): void {
    if (closed) return
    closed = true
    unsubscribe()
    stopLocale()
    dialog.close()
    dialog.remove()
    if (trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
    options.onClose(count)
  }

  form.addEventListener('input', (event) => {
    if (event.target === method) {
      keptOnly = false
      page = 0
    }
    const toggled = previewRows.find(({ include }) => include === event.target)
    if (toggled) {
      const { include } = toggled
      if (include.checked) keepNames.delete(include.value)
      else keepNames.add(include.value)
    }
    failed = false
    review()
    if (toggled?.row.hidden) showKept.focus({ preventScroll: true })
  })
  showKept.addEventListener('click', () => {
    keptOnly = !keptOnly
    page = 0
    review()
    preview.scrollTop = 0
    if (showKept.hidden) preview.focus()
  })
  for (const [button, step] of [
    [previousPage, -1],
    [nextPage, 1],
  ] as const)
    button.addEventListener('click', () => {
      page += step
      review()
      preview.scrollTop = 0
      if (button.disabled) (step > 0 ? previousPage : nextPage).focus()
    })
  cancel.addEventListener('click', () => finish())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    finish()
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (applying || stale) return
    if (!current()) return invalidate()
    const changes = review()
    if (!changes.size) return
    const namesById = new Map(Array.from(changes, ([node, name]) => [node.id, name]))
    applying = true
    let count = 0
    try {
      count = batch
        ? (engine.renameChildren?.(expected, batch.parentId, namesById) ?? 0)
        : (engine.renameLayers?.(expected, namesById) ?? 0)
    } catch {
      failed = true
    } finally {
      applying = false
    }
    if (count) finish(count)
    else if (!current()) invalidate()
    else {
      failed = true
      review()
    }
  })

  translate()
  doc.body.append(dialog)
  dialog.showModal()
  ;(search ? find : prefix).focus()
  return () => finish()
}
