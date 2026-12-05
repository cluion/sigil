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
import type { SiblingBatch } from './sibling-transfer.js'

const styles = `
.sigil-layer-names-dialog {
  box-sizing:border-box; width:min(28rem,calc(100% - 24px)); max-height:calc(100dvh - 24px);
  overflow:auto; padding:16px; border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:12px;
  color:var(--sigil-color-text,#0f172a); background:var(--sigil-color-surface,#fff);
  font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif); box-shadow:0 16px 56px #0f172a35;
}
.sigil-layer-names-dialog.sigil-theme-dark {
  color-scheme:dark; background:var(--sigil-color-surface,#1e293b); color:var(--sigil-color-text,#f1f5f9);
}
.sigil-layer-names-dialog::backdrop { background:#0f172a70; }
.sigil-layer-names-dialog [hidden] { display:none; }
.sigil-layer-names-dialog form { display:grid; gap:12px; }
.sigil-layer-names-dialog :is(h2,p,ol) { margin:0; overflow-wrap:anywhere; }
.sigil-layer-names-dialog h2 { font-size:1.125rem; }
.sigil-layer-names-fields { display:grid; grid-template-columns:minmax(0,1fr) minmax(6em,8em); gap:10px; }
.sigil-layer-names-fields label { display:grid; gap:4px; font-weight:600; }
.sigil-layer-names-dialog :is(input,button) {
  box-sizing:border-box; min-width:0; min-height:36px; padding:5px 8px; color:inherit; font:inherit;
  border:1px solid var(--sigil-color-border-strong,#64748b); border-radius:6px; background:transparent;
}
.sigil-layer-names-dialog :is(input,button):focus-visible { outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:1px; }
.sigil-layer-names-dialog [aria-invalid=true] { border-color:var(--sigil-color-danger,#b42318); }
.sigil-layer-names-preview { padding-inline-start:24px; }
.sigil-layer-names-preview li { padding:4px 0; }
.sigil-layer-names-preview span { color:var(--sigil-color-muted,#475569); }
.sigil-layer-names-actions { display:flex; flex-wrap:wrap; justify-content:flex-end; gap:8px; }
.sigil-layer-names-dialog button[type=submit]:not(:disabled) {
  background:var(--sigil-color-accent,#4338ca); color:var(--sigil-color-on-accent,#fff); border-color:transparent;
}
.sigil-layer-names-dialog button:disabled { opacity:.55; }
@media (pointer:coarse),(max-width:480px) {
  .sigil-layer-names-dialog :is(input,button) { min-height:44px; }
  .sigil-layer-names-dialog input { font-size:16px; }
}
`

export function openLayerNamesDialog(options: {
  engine: Engine
  batch: SiblingBatch
  members: readonly ComponentNode[]
  trigger: HTMLElement
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  onClose(count: number): void
}): () => void {
  const { engine, batch, members, trigger, i18n, richText } = options
  const expected = engine.getTree()
  const doc = trigger.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-layer-names-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const form = doc.createElement('form')
  form.noValidate = true
  const title = doc.createElement('h2')
  title.id = 'sigil-layer-names-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const help = doc.createElement('p')
  const fields = doc.createElement('div')
  fields.className = 'sigil-layer-names-fields'
  const prefix = doc.createElement('input')
  prefix.type = 'text'
  prefix.autocomplete = 'off'
  const start = doc.createElement('input')
  start.type = 'number'
  start.min = '0'
  start.max = String(Number.MAX_SAFE_INTEGER - members.length + 1)
  start.step = '1'
  start.value = '1'

  function addField(input: HTMLInputElement): HTMLSpanElement {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    label.append(caption, input)
    fields.append(label)
    return caption
  }
  const prefixLabel = addField(prefix)
  const startLabel = addField(start)
  const preview = doc.createElement('ol')
  preview.className = 'sigil-layer-names-preview'
  const status = doc.createElement('p')
  status.id = title.id + '-status'
  status.setAttribute('role', 'status')
  prefix.setAttribute('aria-describedby', status.id)
  start.setAttribute('aria-describedby', status.id)
  const actions = doc.createElement('div')
  actions.className = 'sigil-layer-names-actions'
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const apply = doc.createElement('button')
  apply.type = 'submit'
  actions.append(cancel, apply)
  form.append(title, help, fields, preview, status, actions)
  dialog.append(style, form)

  const previewRows = members.slice(0, 5).map((node) => {
    const row = doc.createElement('li')
    const before = doc.createElement('span')
    const after = doc.createElement('strong')
    row.append(before, doc.createTextNode(' → '), after)
    preview.append(row)
    return { node, before, after }
  })
  let closed = false
  let stale = false
  let applying = false
  let failed = false

  function text(key: string, zh: string, en: string): string {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'layers.batch_names_' + key, /^en(?:-|$)/i.test(locale) ? en : zh)
  }

  function review(): Map<string, string> {
    const names = new Map<string, string>()
    const label = prefix.value.trim()
    const number = start.valueAsNumber
    const last = number + (members.length - 1)
    const invalidNumber = !Number.isSafeInteger(number) || number < 0 || !Number.isSafeInteger(last)
    const invalidName = !!label && !isValidComponentName(label + ' ' + (invalidNumber ? 0 : last))
    const canPreview = !stale && !!label && !invalidNumber && !invalidName
    prefix.setAttribute('aria-invalid', String(invalidName))
    start.setAttribute('aria-invalid', String(invalidNumber))
    prefix.disabled = start.disabled = stale
    preview.hidden = !canPreview
    if (canPreview) {
      members.forEach((node, index) => {
        const name = label + ' ' + (number + index)
        if (node.name !== name) names.set(node.id, name)
      })
      previewRows.forEach(({ after }, index) => {
        after.textContent = label + ' ' + (number + index)
      })
    }
    let message = ''
    const extra = members.length - previewRows.length
    if (stale)
      message = text(
        'changed',
        '頁面或選取已變更。請關閉後重新檢查。',
        'The page or selection changed. Close and review again.',
      )
    else if (failed)
      message = text('failure', '無法套用名稱，請重試。', 'Could not apply the names. Try again.')
    else if (invalidNumber)
      message = text(
        'number_invalid',
        '請輸入非負整數，並保留足夠的編號範圍。',
        'Enter a nonnegative whole number with room for all layers.',
      )
    else if (invalidName)
      message = text(
        'name_invalid',
        '每個新名稱最多 500 個 UTF-8 位元組，請縮短前綴或移除控制字元。',
        'Use up to 500 UTF-8 bytes per name and remove control characters.',
      )
    else if (names.size) {
      message = text(
        'count',
        '將更新 {count} 個圖層名稱。',
        '{count} layer names will change.',
      ).replace('{count}', String(names.size))
      if (extra)
        message +=
          ' ' +
          text(
            'extra',
            '預覽前 5 個，另有 {count} 個圖層。',
            'Previewing the first 5 of the selection, plus {count} more layers.',
          ).replace('{count}', String(extra))
    } else if (label)
      message = text(
        'unchanged',
        '所選圖層已使用這些名稱。',
        'The selected layers already have these names.',
      )
    if (status.textContent !== message) status.textContent = message
    apply.disabled = !names.size
    return names
  }

  function translate(): void {
    title.textContent = text('title', '批次命名', 'Rename layers')
    help.textContent = text(
      'help',
      '按圖層順序加上連續編號。',
      'Number the selected layers in document order.',
    )
    prefixLabel.textContent = text('prefix', '名稱前綴', 'Name prefix')
    prefix.placeholder = text('example', '例如：場次卡', 'For example, Session card')
    startLabel.textContent = text('start', '起始編號', 'Start number')
    preview.setAttribute('aria-label', text('preview', '名稱預覽', 'Name preview'))
    for (const { node, before } of previewRows)
      before.textContent = componentDisplayName(node, { i18n, richText })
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
      engine.getSelection() === batch.anchorId &&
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

  fields.addEventListener('input', () => {
    failed = false
    review()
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
    const names = review()
    if (!names.size) return
    applying = true
    let count = 0
    try {
      count = engine.renameChildren?.(expected, batch.parentId, names) ?? 0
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
  prefix.focus()
  return () => finish()
}
