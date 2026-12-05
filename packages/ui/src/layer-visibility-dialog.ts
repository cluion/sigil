import {
  createId,
  findComponentPath,
  isHiddenOnDevice,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { pageDevices } from './component-path.js'
import { blockedBySettings } from './device-visibility.js'
import { subscribeLocale, uiText } from './i18n.js'
import type { SiblingBatch } from './sibling-transfer.js'

const styles = `
.sigil-layer-visibility-dialog {
  box-sizing:border-box; width:min(29rem,calc(100% - 24px)); max-height:calc(100dvh - 24px);
  padding:16px; border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:12px;
  color:var(--sigil-color-text,#0f172a); background:var(--sigil-color-surface,#fff);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif); box-shadow:0 16px 56px #0f172a35;
}
.sigil-layer-visibility-dialog.sigil-theme-dark {
  color-scheme:dark; background:var(--sigil-color-surface,#1e293b); color:var(--sigil-color-text,#f1f5f9);
}
.sigil-layer-visibility-dialog::backdrop { background:#0f172a70; }
.sigil-layer-visibility-dialog [hidden] { display:none; }
.sigil-layer-visibility-dialog form { display:grid; gap:12px; }
.sigil-layer-visibility-dialog :is(h2,p) { margin:0; overflow-wrap:anywhere; }
.sigil-layer-visibility-dialog h2 { font-size:1.125rem; }
.sigil-layer-visibility-fields { display:grid; gap:8px; }
.sigil-layer-visibility-row {
  display:grid; grid-template-columns:minmax(0,1fr) minmax(7em,1fr);
  gap:8px; align-items:center; padding:8px 10px;
  border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:6px;
}
.sigil-layer-visibility-row label { display:block; font-weight:600; }
.sigil-layer-visibility-row p { color:var(--sigil-color-muted,#475569); font-size:.875em; }
.sigil-layer-visibility-row [data-blocked] { grid-column:1/-1; }
.sigil-layer-visibility-dialog :is(select,button) {
  box-sizing:border-box; min-width:0; min-height:36px; padding:4px 8px; font:inherit; color:inherit;
  background:var(--sigil-color-surface,#fff); border:1px solid var(--sigil-color-border-strong,#64748b); border-radius:6px;
}
.sigil-layer-visibility-row > select {
  appearance:none; grid-area:1/2; inline-size:100%; padding-inline-end:1.8em;
}
.sigil-layer-visibility-row::after {
  content:''; grid-area:1/2; place-self:center end; inline-size:.4em; block-size:.4em;
  margin-inline-end:.85em; border:solid currentColor; border-width:0 1.5px 1.5px 0;
  transform:translateY(-.15em) rotate(45deg); pointer-events:none;
}
.sigil-layer-visibility-dialog.sigil-theme-dark :is(select,button) { background:var(--sigil-color-surface,#1e293b); }
.sigil-layer-visibility-dialog :is(select,button):focus-visible { outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:1px; }
.sigil-layer-visibility-actions { display:flex; flex-wrap:wrap; justify-content:flex-end; gap:8px; }
.sigil-layer-visibility-dialog button[type=submit]:not(:disabled) {
  background:var(--sigil-color-accent,#4338ca); color:var(--sigil-color-on-accent,#fff); border-color:transparent;
}
.sigil-layer-visibility-dialog.sigil-theme-dark button[type=submit]:not(:disabled) { color:var(--sigil-color-on-accent,#111827); }
.sigil-layer-visibility-dialog button:disabled { opacity:.55; }
@media (pointer:coarse),(max-width:480px) {
  .sigil-layer-visibility-dialog :is(select,button) { min-height:44px; }
}
`

const deviceNames = {
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
} as const

export function openLayerVisibilityDialog(options: {
  engine: Engine
  batch: SiblingBatch
  members: readonly ComponentNode[]
  trigger: HTMLElement
  i18n?: I18n
  onClose(count: number): void
}): () => void {
  const { engine, batch, members, trigger, i18n } = options
  const expected = engine.getTree()
  const parentPath = findComponentPath(expected, batch.parentId)
  const doc = trigger.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-layer-visibility-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const form = doc.createElement('form')
  const title = doc.createElement('h2')
  title.id = 'sigil-layer-visibility-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const summary = doc.createElement('p')
  const fields = doc.createElement('div')
  fields.className = 'sigil-layer-visibility-fields'
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const actions = doc.createElement('div')
  actions.className = 'sigil-layer-visibility-actions'
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const apply = doc.createElement('button')
  apply.type = 'submit'
  actions.append(cancel, apply)
  form.append(title, summary, fields, status, actions)
  dialog.append(style, form)

  let closed = false
  let stale = false
  let applying = false
  function text(key: string, zh: string, en: string) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'visibility.batch_' + key, /^en(?:-|$)/i.test(locale) ? en : zh)
  }
  const controls = pageDevices.map((device) => {
    const row = doc.createElement('div')
    row.className = 'sigil-layer-visibility-row'
    const description = doc.createElement('div')
    const label = doc.createElement('label')
    const count = doc.createElement('p')
    const select = doc.createElement('select')
    select.id = title.id + '-' + device
    count.id = select.id + '-count'
    select.setAttribute('aria-describedby', count.id)
    label.htmlFor = select.id
    const blocked = doc.createElement('p')
    blocked.dataset.blocked = ''
    blocked.id = select.id + '-blocked'
    const choices = ['keep', 'show', 'hide'].map((value) => {
      const option = doc.createElement('option')
      option.value = value
      return option
    })
    select.append(...choices)
    description.append(label, count)
    row.append(description, select, blocked)
    fields.append(row)
    const visible = members.filter((node) => !isHiddenOnDevice(node, device)).length
    const blockedCount = members.filter((node) =>
      blockedBySettings([...parentPath, { ...node, hidden: false }], device),
    ).length
    select.addEventListener('change', paint)
    return { device, select, label, count, choices, visible, blockedCount, blocked }
  })
  function draft() {
    const choices: Partial<Record<ResponsiveDevice, boolean>> = {}
    for (const { device, select } of controls) {
      if (select.value !== 'keep') choices[device] = select.value === 'show'
    }
    return choices
  }
  function paint() {
    const choices = draft()
    const applies = members.filter((node) =>
      pageDevices.some((device) => choices[device] === isHiddenOnDevice(node, device)),
    ).length
    for (const control of controls) {
      const { device, select, count, visible, blocked, blockedCount } = control
      const choice = choices[device]
      const shown = choice === undefined ? visible : choice ? members.length : 0
      count.textContent = text(
        'counts',
        '顯示 {show} · 隱藏 {hide}',
        '{show} shown · {hide} hidden',
      )
        .replace('{show}', String(shown))
        .replace('{hide}', String(members.length - shown))
      blocked.hidden = !choice || blockedCount === 0
      if (!blocked.hidden)
        blocked.textContent = text(
          'blocked',
          '其中 {count} 個仍受上層或樣式隱藏。',
          '{count} still hidden by a parent or style.',
        ).replace('{count}', String(blockedCount))
      select.setAttribute(
        'aria-describedby',
        blocked.hidden ? count.id : count.id + ' ' + blocked.id,
      )
      select.disabled = stale
    }
    status.textContent = stale
      ? text(
          'stale',
          '頁面或選取已變更，請關閉後重新檢查。',
          'The page or selection changed. Close the dialog and review the selection again.',
        )
      : applies
        ? text('changes', '將更新 {count} 個圖層', '{count} layers will change').replace(
            '{count}',
            String(applies),
          )
        : Object.keys(choices).length
          ? text(
              'unchanged',
              '所選圖層已符合這些設定。',
              'The selected layers already match these settings.',
            )
          : ''
    status.hidden = !status.textContent
    apply.disabled = stale || !applies
  }
  function translate() {
    title.textContent = uiText(
      i18n,
      'visibility.title',
      text('title', '裝置顯示', 'Device visibility'),
    )
    summary.textContent = text(
      'summary',
      '為 {count} 個圖層設定各裝置的顯示方式。',
      'Set visibility for {count} selected layers.',
    ).replace('{count}', String(members.length))
    for (const { device, label, choices } of controls) {
      const [zh, en] = deviceNames[device]
      label.textContent = uiText(i18n, 'device.' + device, text(device, zh, en))
      choices[0]!.textContent = text('keep', '保留原設定', 'Keep individual settings')
      choices[1]!.textContent = text('show', '全部顯示', 'Show all')
      choices[2]!.textContent = text('hide', '全部隱藏', 'Hide all')
    }
    cancel.textContent = text('cancel', '取消', 'Cancel')
    apply.textContent = text('apply', '套用', 'Apply')
    paint()
  }
  function invalidate() {
    stale = true
    paint()
    cancel.focus({ preventScroll: true })
  }
  const unsubscribe = engine.subscribe(() => {
    if (applying || stale) return
    if (engine.getTree() !== expected || engine.getSelection() !== batch.anchorId) invalidate()
  })
  const stopLocale = subscribeLocale(i18n, translate)
  function finish(count = 0) {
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
  cancel.addEventListener('click', () => finish())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    finish()
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (apply.disabled || applying) return
    if (engine.getSelection() !== batch.anchorId) return invalidate()
    applying = true
    let count = 0
    try {
      count = engine.updateDeviceVisibility?.(expected, batch.parentId, batch.ids, draft()) ?? 0
    } catch {
      // A host callback may change the page before returning control to the dialog.
    } finally {
      applying = false
    }
    if (count) finish(count)
    else invalidate()
  })
  translate()
  doc.body.append(dialog)
  dialog.showModal()
  controls[0]?.select.focus()
  return () => finish()
}
