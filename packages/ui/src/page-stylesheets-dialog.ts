import {
  createId,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type SigilDoc,
} from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import { createReadOnlyPagePreview } from './read-only-page-preview.js'
import { deviceLabel } from './style-device.js'
import {
  appendClassRule,
  classRuleLabels,
  classRuleStyles,
  createClassRuleBuilder,
} from './stylesheet-class-rule.js'
import {
  createStylesheetDeclarationEditor,
  declarationEditorLabels,
  declarationEditorStyles,
} from './stylesheet-declaration-editor.js'
import { readStylesheetRule } from './stylesheet-search.js'
import {
  createStylesheetValueReplace,
  valueReplaceLabels,
  valueReplaceStyles,
} from './stylesheet-value-replace.js'
import {
  createStylesheetSearch,
  revealStylesheetRange,
  stylesheetSearchStyles,
} from './stylesheet-search-panel.js'

type Sheets = NonNullable<SigilDoc['stylesheets']>

const labels = {
  ...classRuleLabels,
  ...declarationEditorLabels,
  ...valueReplaceLabels,
  title: ['文件樣式表', 'Document stylesheets'],
  order: ['樣式表順序', 'Stylesheet order'],
  add: ['新增樣式表', 'Add stylesheet'],
  up: ['上移', 'Move up'],
  down: ['下移', 'Move down'],
  remove: ['移除', 'Remove stylesheet'],
  id: ['樣式表名稱', 'Stylesheet name'],
  css: ['CSS 規則', 'CSS rules'],
  empty: ['此文件尚未設定樣式表。', 'This document has no stylesheets.'],
  unnamed: ['未命名樣式表', 'Unnamed stylesheet'],
  ordered: ['樣式表會依清單順序套用。', 'Stylesheets apply in the order listed.'],
  draft: ['變更尚未套用。', 'Changes are ready to review.'],
  invalid: ['請為每份樣式表設定不同的名稱。', 'Give each stylesheet a distinct name.'],
  stale: [
    '文件樣式表已更新。請複製需要保留的草稿，再載入目前的樣式表。',
    'The stylesheets changed. Copy any draft you want to keep before reloading the current list.',
  ],
  rejected: [
    '草稿不符合此網站允許的 CSS 規則。',
    'The draft does not match this site’s CSS rules.',
  ],
  previewFailed: ['無法開啟版面預覽。', 'The layout preview could not be opened.'],
  failed: ['無法套用樣式表。', 'The stylesheets could not be applied.'],
  reload: ['載入目前樣式表', 'Reload stylesheets'],
  before: ['套用前', 'Before'],
  after: ['草稿效果', 'Draft'],
  device: ['預覽裝置', 'Preview device'],
  preview: ['預覽版面', 'Preview layout'],
  back: ['返回 CSS 編輯', 'Back to CSS editor'],
  cancel: ['取消', 'Cancel'],
  apply: ['套用樣式表', 'Apply stylesheets'],
} as const

const css = `
.sigil-page-stylesheets {
  --sheet-surface:var(--sigil-color-surface,#fff);--sheet-text:var(--sigil-color-text,#172033);
  --sheet-line:var(--sigil-color-border,#cbd5e1);--sheet-tint:var(--sigil-color-surface-2,#f1f5f9);
  --sheet-muted:var(--sigil-color-muted,#475569);
  --sheet-accent:var(--sigil-color-accent,#4338ca);--sheet-on-accent:var(--sigil-color-on-accent,#fff);
  box-sizing:border-box;inline-size:min(55rem,calc(100% - 16px));max-block-size:calc(100dvh - 16px);
  padding:0;overflow:hidden;border:1px solid var(--sheet-line);border-radius:12px;
  background:var(--sheet-surface);color:var(--sheet-text);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-page-stylesheets.sigil-theme-dark {
  --sheet-surface:var(--sigil-color-surface,#1e293b);--sheet-text:var(--sigil-color-text,#f1f5f9);
  --sheet-line:var(--sigil-color-border,#475569);--sheet-tint:var(--sigil-color-surface-2,#28354a);
  --sheet-muted:var(--sigil-color-muted,#cbd5e1);
  --sheet-accent:var(--sigil-color-accent,#a5b4fc);--sheet-on-accent:var(--sigil-color-on-accent,#172033);
  color-scheme:dark;
}
.sigil-page-stylesheets[open],.sigil-page-stylesheets form {display:flex;flex-direction:column;min-block-size:0;}
.sigil-page-stylesheets [hidden] {display:none;}
.sigil-page-stylesheets::backdrop {background:#0f172a70;}
.sigil-page-stylesheets :is(h2,p) {margin:0;overflow-wrap:anywhere;}
.sigil-page-stylesheets h2 {padding:12px;border-block-end:1px solid var(--sheet-line);font-size:1.125rem;}
.sigil-page-stylesheets :is(button,input,select,textarea) {
  box-sizing:border-box;min-block-size:44px;max-inline-size:100%;min-inline-size:0;
  padding:6px 8px;border:1px solid var(--sheet-line);border-radius:6px;
  font:inherit;color:inherit;background:var(--sheet-surface);
}
.sigil-page-stylesheets :is(input,select,textarea) {font-size:16px;inline-size:100%;}
.sigil-page-stylesheets button {white-space:normal;overflow-wrap:anywhere;}
.sigil-page-stylesheets button:disabled {opacity:.55;}
.sigil-page-stylesheets :is(button,input,select,textarea):focus-visible {outline:2px solid var(--sheet-accent);outline-offset:-2px;}
.sigil-page-stylesheets button[type=submit]:enabled {background:var(--sheet-accent);color:var(--sheet-on-accent);}
.sigil-page-stylesheets-workspace {
  padding:12px;display:grid;grid-template-columns:minmax(10rem,.65fr) minmax(0,2fr);align-items:start;
  gap:12px;min-block-size:0;overflow:auto;overscroll-behavior:contain;
}
.sigil-page-stylesheets :is(aside,section,label) {display:grid;gap:5px;min-inline-size:0;}
.sigil-page-stylesheets label > span {font-weight:600;}
.sigil-page-stylesheets textarea {resize:vertical;min-block-size:9em;font:14px/1.45 ui-monospace,monospace;tab-size:2;background:var(--sheet-tint);}
.sigil-page-stylesheets-controls,.sigil-page-stylesheets-actions,.sigil-page-stylesheets-preview-tools {
  display:flex;align-items:center;gap:6px;flex-wrap:wrap;
}
.sigil-page-stylesheets-actions {padding:8px 12px;justify-content:flex-end;border-block-start:1px solid var(--sheet-line);}
.sigil-page-stylesheets-status {padding:0 12px 8px;}
.sigil-page-stylesheets-preview {overflow:auto;overscroll-behavior:contain;padding:8px 12px;min-block-size:0;}
.sigil-page-stylesheets-preview-tools label {flex:1;}
.sigil-page-stylesheets-preview-tools button[aria-pressed=true] {background:var(--sheet-tint);border-color:var(--sheet-accent);}
@media(max-width:520px) {
  .sigil-page-stylesheets-workspace {grid-template-columns:minmax(0,1fr);padding:8px;}
  .sigil-page-stylesheets textarea {font-size:16px;}
  .sigil-page-stylesheets-actions {padding-inline:8px;}
}
${stylesheetSearchStyles}
${classRuleStyles}
${declarationEditorStyles}
${valueReplaceStyles}
`

export function openPageStylesheetsDialog(options: {
  engine: Engine
  mount: HTMLElement
  trigger: HTMLElement
  canvasFrame?: HTMLIFrameElement
  findClass?: string
  i18n?: I18n
  device: ResponsiveDevice
  accepts?: (sheets: readonly Sheets[number][]) => boolean
  onClose(applied: boolean): void
}): () => void {
  const { engine, mount, trigger, i18n } = options
  const doc = mount.ownerDocument
  function english() {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return /^en(?:-|$)/i.test(locale)
  }
  const t = (key: keyof typeof labels) =>
    uiText(i18n, 'page_stylesheets.' + key, labels[key][english() ? 1 : 0])
  let expected = engine.toJSON().stylesheets
  let sheets = (expected ?? []).map((sheet) => ({ ...sheet }))
  let selected = 0
  let preview: ReturnType<typeof createReadOnlyPagePreview> | undefined
  let previewSource: SigilDoc | undefined
  let previewDevice = options.device
  let showingDraft = true
  let applying = false
  let closed = false
  let message:
    | 'rejected'
    | 'failed'
    | 'previewFailed'
    | 'ruleInserted'
    | 'ruleValuesUpdated'
    | 'replaceStaged'
    | undefined
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-page-stylesheets'
  dialog.classList.toggle('sigil-theme-dark', !!mount.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = css
  const title = doc.createElement('h2')
  title.id = 'sigil-page-stylesheets-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const form = doc.createElement('form')
  const workspace = doc.createElement('div')
  workspace.className = 'sigil-page-stylesheets-workspace'
  function field(control: HTMLElement) {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    label.append(caption, control)
    return { label, caption }
  }
  const order = doc.createElement('select')
  const orderField = field(order)
  const list = doc.createElement('aside')
  const controls = doc.createElement('div')
  controls.className = 'sigil-page-stylesheets-controls'
  const button = () => {
    const result = doc.createElement('button')
    result.type = 'button'
    return result
  }
  const add = button()
  const up = button()
  const down = button()
  const remove = button()
  controls.append(add, up, down, remove)
  const empty = doc.createElement('p')
  list.append(orderField.label, empty, controls)
  const editor = doc.createElement('section')
  const id = doc.createElement('input')
  id.spellcheck = false
  id.autocapitalize = 'none'
  id.autocomplete = 'off'
  const nameField = field(id)
  const rules = doc.createElement('textarea')
  rules.rows = 14
  rules.spellcheck = false
  rules.autocapitalize = 'none'
  rules.wrap = 'soft'
  rules.placeholder = '.workshop-card { border-radius: 12px; }'
  const rulesField = field(rules)
  const search = createStylesheetSearch(doc, {
    i18n,
    className: options.findClass,
    read: () => sheets,
    locate({ sheet, start, end }, classMatch) {
      const target = sheets[sheet]
      if (!target) return
      if (sheet !== selected) {
        selected = sheet
        loadSelection()
      }
      const rule = classMatch && readStylesheetRule(target.rules, start)
      declarations.select(rule ? { sheet: target, source: target.rules, rule } : undefined)
      revealStylesheetRange(rules, start, end)
    },
  })
  const classRule = createClassRuleBuilder(doc, {
    className: options.findClass,
    text: t,
    english,
    read: () => sheets,
    insert(target, rule, device) {
      if (isStale() || (target && !sheets.includes(target))) return
      let appended: ReturnType<typeof appendClassRule>
      try {
        appended = appendClassRule(target?.rules ?? '', rule)
      } catch {
        return
      }
      if (!appended) return
      let sheet = target
      if (!sheet) {
        let id = 'class-rules'
        let next = 2
        while (sheets.some((entry) => entry.id === id)) id = 'class-rules-' + next++
        sheet = { id, rules: '' }
        sheets.push(sheet)
      }
      sheet.rules = appended.rules
      selected = sheets.indexOf(sheet)
      if (device) previewDevice = device
      message = 'ruleInserted'
      loadSelection()
      const offset = textareaOffset(appended.rules, appended.start)
      revealStylesheetRange(rules, offset, rules.value.length)
      return sheet
    },
  })
  const declarations = createStylesheetDeclarationEditor(doc, {
    text: t,
    english,
    changed: render,
    focusSource: () => rules.focus(),
    isCurrent: ({ sheet, source }) =>
      !isStale() && sheets.includes(sheet) && sheet.rules === source,
    stage({ sheet, rule, source: expectedSource }, source, end) {
      if (isStale() || !sheets.includes(sheet) || sheet.rules !== expectedSource) return false
      sheet.rules = source
      selected = sheets.indexOf(sheet)
      message = 'ruleValuesUpdated'
      loadSelection()
      const start = textareaOffset(source, rule.start)
      const updated = readStylesheetRule(source, start)
      if (updated) declarations.select({ sheet, source, rule: updated })
      revealStylesheetRange(rules, start, textareaOffset(source, end))
      return true
    },
  })
  const valueReplace = createStylesheetValueReplace(doc, {
    text: t,
    english,
    read: () => sheets,
    stage(edits) {
      if (
        isStale() ||
        declarations.pending() ||
        edits.some(({ sheet, source }) => !sheets.includes(sheet) || sheet.rules !== source)
      )
        return false
      for (const edit of edits) edit.sheet.rules = edit.rules
      message = 'replaceStaged'
      loadSelection()
      return true
    },
    focusPreview() {
      ;(openPreview.disabled ? rules : openPreview).focus()
    },
  })
  editor.append(nameField.label, declarations.trigger, declarations.element, rulesField.label)
  function textareaOffset(source: string, offset: number) {
    return source.slice(0, offset).replace(/\r\n?/gu, '\n').length
  }
  workspace.append(search.element, classRule.element, valueReplace.element, list, editor)
  const previewArea = doc.createElement('section')
  previewArea.className = 'sigil-page-stylesheets-preview'
  previewArea.hidden = true
  const previewTools = doc.createElement('div')
  previewTools.className = 'sigil-page-stylesheets-preview-tools'
  const before = button()
  const after = button()
  const device = doc.createElement('select')
  const deviceField = field(device)
  const devices = ['desktop', 'tablet', 'mobile'] as const
  const deviceOptions = devices.map((key) => {
    const item = doc.createElement('option')
    item.value = key
    device.append(item)
    return { item, key }
  })
  previewTools.append(before, after, deviceField.label)
  const viewport = doc.createElement('div')
  previewArea.append(previewTools, viewport)
  const status = doc.createElement('p')
  status.className = 'sigil-page-stylesheets-status'
  status.setAttribute('role', 'status')
  const actions = doc.createElement('div')
  actions.className = 'sigil-page-stylesheets-actions'
  const cancel = button()
  const reload = button()
  const openPreview = button()
  const back = button()
  const apply = button()
  apply.type = 'submit'
  actions.append(cancel, reload, openPreview, back, apply)
  form.append(workspace, previewArea, status, actions)
  dialog.append(style, title, form)

  function isStale() {
    return engine.toJSON().stylesheets !== expected
  }
  function dirty() {
    const previous = expected ?? []
    return (
      previous.length !== sheets.length ||
      sheets.some(
        ({ id, rules }, index) => previous[index]?.id !== id || previous[index]?.rules !== rules,
      )
    )
  }
  function invalidNames() {
    const ids = sheets.map((sheet) => sheet.id)
    return ids.some((name) => !name.trim()) || new Set(ids).size !== ids.length
  }
  function render() {
    const stale = isStale()
    const invalid = invalidNames()
    const changed = dirty()
    id.readOnly = rules.readOnly = stale
    add.disabled = order.disabled = stale
    remove.disabled = stale || !sheets.length
    up.disabled = stale || selected === 0
    down.disabled = stale || selected >= sheets.length - 1
    const pendingRule = declarations.pending()
    apply.disabled = openPreview.disabled = stale || invalid || !changed || pendingRule
    editor.hidden = orderField.label.hidden = !sheets.length
    empty.hidden = !!sheets.length
    valueReplace.element.hidden = !sheets.length
    id.setAttribute('aria-invalid', String(invalid))
    reload.hidden = !stale
    back.hidden = !previewSource
    openPreview.hidden = !!previewSource
    const text = t(
      stale
        ? 'stale'
        : invalid
          ? 'invalid'
          : pendingRule
            ? 'ruleValuesPending'
            : (message ?? (changed ? 'draft' : 'ordered')),
    )
    if (status.textContent !== text) status.textContent = text
    search.refresh()
    classRule.refresh(stale)
    declarations.refresh()
    valueReplace.refresh(stale, pendingRule)
  }
  function syncOrder() {
    const rows = sheets.map(({ id }, index) => {
      const row = doc.createElement('option')
      row.value = String(index)
      row.textContent = id || t('unnamed')
      return row
    })
    order.replaceChildren(...rows)
    order.size = Math.min(5, Math.max(2, rows.length))
    order.value = String(selected)
  }
  function loadSelection() {
    const current = sheets[selected]
    id.value = current?.id ?? ''
    rules.value = current?.rules ?? ''
    declarations.select()
    syncOrder()
    render()
  }
  function acceptsDraft() {
    try {
      if (options.accepts?.(sheets.map((sheet) => ({ ...sheet }))) === false) {
        message = 'rejected'
        render()
        return false
      }
    } catch {
      message = 'rejected'
      render()
      return false
    }
    return !isStale()
  }
  function paintPreview() {
    if (!previewSource) return
    const anchor = preview?.readAnchor()
    preview?.destroy()
    viewport.replaceChildren()
    try {
      preview = createReadOnlyPagePreview(
        viewport,
        {
          ...previewSource,
          stylesheets: showingDraft ? sheets : expected,
        },
        { device: previewDevice, canvasFrame: options.canvasFrame },
      )
      if (anchor) preview.followAnchor(anchor)
      before.setAttribute('aria-pressed', String(!showingDraft))
      after.setAttribute('aria-pressed', String(showingDraft))
    } catch {
      closePreview(false)
      message = 'previewFailed'
    }
    render()
  }
  function closePreview(restoreFocus = true) {
    preview?.destroy()
    preview = undefined
    previewSource = undefined
    viewport.replaceChildren()
    previewArea.hidden = true
    workspace.hidden = false
    if (restoreFocus) {
      render()
      openPreview.focus({ preventScroll: true })
    }
  }
  function translate() {
    title.textContent = t('title')
    orderField.caption.textContent = t('order')
    nameField.caption.textContent = t('id')
    rulesField.caption.textContent = t('css')
    classRule.translate()
    declarations.translate()
    valueReplace.translate()
    empty.textContent = t('empty')
    before.textContent = t('before')
    after.textContent = t('after')
    deviceField.caption.textContent = t('device')
    for (const { item, key } of deviceOptions) item.textContent = deviceLabel(key, i18n)
    for (const [control, key] of [
      [add, 'add'],
      [up, 'up'],
      [down, 'down'],
      [remove, 'remove'],
      [cancel, 'cancel'],
      [reload, 'reload'],
      [openPreview, 'preview'],
      [back, 'back'],
      [apply, 'apply'],
    ] as const)
      control.textContent = t(key)
    syncOrder()
    render()
  }
  order.addEventListener('change', () => {
    selected = Number(order.value)
    loadSelection()
  })
  for (const [control, key] of [
    [id, 'id'],
    [rules, 'rules'],
  ] as const)
    control.addEventListener('input', () => {
      const changed = sheets[selected]
      if (!changed || isStale()) return
      changed[key] = control.value
      message = undefined
      if (key === 'id' && order.options[selected])
        order.options[selected]!.textContent = id.value || t('unnamed')
      render()
    })
  add.addEventListener('click', () => {
    let number = sheets.length + 1
    while (sheets.some(({ id }) => id === 'stylesheet-' + number)) number++
    selected = sheets.length
    sheets.push({ id: 'stylesheet-' + number, rules: '' })
    message = undefined
    loadSelection()
    id.focus()
    id.select()
  })
  for (const [control, step] of [
    [up, -1],
    [down, 1],
  ] as const)
    control.addEventListener('click', () => {
      const next = selected + step
      const [entry] = sheets.splice(selected, 1)
      sheets.splice(next, 0, entry!)
      selected = next
      message = undefined
      loadSelection()
      if (control.disabled) order.focus({ preventScroll: true })
    })
  remove.addEventListener('click', () => {
    sheets.splice(selected, 1)
    selected = Math.max(0, Math.min(selected, sheets.length - 1))
    message = undefined
    loadSelection()
    ;(sheets.length ? order : add).focus()
  })
  reload.addEventListener('click', () => {
    closePreview(false)
    expected = engine.toJSON().stylesheets
    sheets = (expected ?? []).map((sheet) => ({ ...sheet }))
    selected = 0
    message = undefined
    loadSelection()
    ;(sheets.length ? order : add).focus()
  })
  openPreview.addEventListener('click', () => {
    if (!acceptsDraft()) return
    message = undefined
    previewSource = engine.toJSON()
    showingDraft = true
    workspace.hidden = true
    previewArea.hidden = false
    device.value = previewDevice
    paintPreview()
    if (preview) after.focus()
  })
  for (const [control, draft] of [
    [before, false],
    [after, true],
  ] as const)
    control.addEventListener('click', () => {
      if (showingDraft === draft) return
      showingDraft = draft
      paintPreview()
    })
  device.addEventListener('change', () => {
    previewDevice = devices.find((key) => key === device.value) ?? options.device
    preview?.setDevice(previewDevice)
  })
  back.addEventListener('click', () => closePreview())

  const stopLocale = subscribeLocale(i18n, translate)
  const unsubscribe = engine.subscribe((event) => {
    if (applying || event.type !== 'stylesheets') return
    closePreview(false)
    render()
  })
  function finish(applied = false) {
    if (closed) return
    closed = true
    stopLocale()
    unsubscribe()
    preview?.destroy()
    dialog.close()
    dialog.remove()
    if (trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
    options.onClose(applied)
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (apply.disabled || !acceptsDraft()) return
    applying = true
    let applied = false
    try {
      applied = engine.updateStylesheets?.(expected, sheets) ?? false
    } catch {
      message = 'failed'
    } finally {
      applying = false
    }
    if (applied) finish(true)
    else {
      message = 'failed'
      render()
    }
  })
  cancel.addEventListener('click', () => finish())
  dialog.addEventListener('keydown', (event) => {
    if (
      previewSource ||
      event.isComposing ||
      event.altKey ||
      event.shiftKey ||
      !(event.ctrlKey || event.metaKey) ||
      event.key.toLowerCase() !== 'f'
    )
      return
    event.preventDefault()
    search.focus()
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (previewSource) closePreview()
    else finish()
  })
  dialog.addEventListener('close', () => finish())
  mount.append(dialog)
  translate()
  loadSelection()
  try {
    dialog.showModal()
    if (options.findClass) search.focus()
    else (sheets.length ? order : add).focus({ preventScroll: true })
  } catch (error) {
    finish()
    throw error
  }
  return () => finish()
}
