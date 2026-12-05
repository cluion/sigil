import {
  createId,
  findComponentPath,
  mergeStyle,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import { subscribeLocale, uiText } from './i18n.js'
import { deviceLabel } from './style-device.js'

type Declaration = [property: string, value: string]
const devices: readonly ResponsiveDevice[] = ['desktop', 'tablet', 'mobile']

export function ownDeviceStyle(node: ComponentNode, device: ResponsiveDevice) {
  return device === 'desktop' ? node.style : node.responsiveStyles?.[device]
}

export function deviceDeclarations(node: ComponentNode, device: ResponsiveDevice): Declaration[] {
  return Object.entries(ownDeviceStyle(node, device) ?? {}).filter(([, value]) => value !== '')
}

function sameDeclarations(first: Declaration[], second: Declaration[]): boolean {
  return (
    first.length === second.length &&
    first.every(
      ([property, value], index) => second[index]?.[0] === property && second[index]?.[1] === value,
    )
  )
}

const captions = {
  title: ['批次移除樣式宣告', 'Remove style declarations'],
  all: ['全選宣告', 'Select all declarations'],
  count: ['已選 {count} 項', '{count} selected'],
  cancel: ['取消', 'Cancel'],
  apply: ['移除所選', 'Remove selected'],
  reload: ['重新載入', 'Reload declarations'],
  changed: ['樣式宣告已變更，請重新載入後確認。', 'Declarations changed. Reload them to continue.'],
  unavailable: ['目前無法編輯此元件的樣式。', 'Styles for this component are unavailable.'],
  failed: [
    '未能移除所選宣告，請核對後再試。',
    'Could not remove the selected declarations. Review them and try again.',
  ],
  empty: ['這一層沒有可移除的宣告。', 'There are no declarations to remove at this level.'],
} as const

const copyCaptions = {
  title: ['複製樣式宣告', 'Copy style declarations'],
  apply: ['複製所選', 'Copy selected'],
  failed: [
    '複製失敗，請核對宣告後再試。',
    'Could not copy the declarations. Review them and try again.',
  ],
  empty: ['這一層沒有可複製的宣告。', 'There are no declarations to copy at this level.'],
  destination: ['目標裝置', 'Destination device'],
  values: ['目標目前值 → 寫入值', 'Current destination value → Value to copy'],
  unset: ['未設定', 'Unset'],
  same: ['目標裝置已有相同的宣告。', 'The destination already has these declarations.'],
} as const

const styles = `
.sigil-device-declarations-dialog {
  color-scheme:light; box-sizing:border-box; inline-size:min(34rem,calc(100% - 24px));
  max-block-size:calc(100dvh - 24px); padding:14px; overflow:auto;
  border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:var(--sigil-radius-md,10px);
  color:var(--sigil-color-text,#0f172a); background:var(--sigil-color-surface,#fff);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif); box-shadow:0 16px 56px #0f172a35;
}
.sigil-device-declarations-dialog.sigil-theme-dark {
  color-scheme:dark; background:var(--sigil-color-surface,#1e293b); color:var(--sigil-color-text,#f8fafc);
  --declarations-muted:var(--sigil-color-muted,#cbd5e1);
  --declarations-selected:var(--sigil-color-accent-soft,#363658);
}
.sigil-device-declarations-dialog::backdrop { background:#0f172a70; }
.sigil-device-declarations-dialog [hidden] {display:none;}
.sigil-device-declarations-dialog form {display:grid;gap:8px;}
.sigil-device-declarations-dialog :is(h2,p) {margin:0;overflow-wrap:anywhere;}
.sigil-device-declarations-dialog h2 {font-size:1.125rem;}
.sigil-device-declarations-dialog :is(p,.sigil-declarations-choice code) {
  color:var(--declarations-muted,var(--sigil-color-muted,#475569));
}
.sigil-declarations-pick,.sigil-declarations-actions {display:flex;flex-wrap:wrap;align-items:center;gap:8px;}
.sigil-declarations-pick {justify-content:space-between;}
.sigil-declarations-actions {justify-content:flex-end;}
.sigil-declarations-choices {
  padding:0;margin:0;list-style:none;min-block-size:0;max-block-size:min(42dvh,20rem);overflow:auto;
  overscroll-behavior:contain;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:6px;
}
.sigil-declarations-choice {
  box-sizing:border-box;display:grid;grid-template-columns:auto minmax(0,1fr);gap:2px 8px;
  align-items:center;padding:6px 9px;overflow-wrap:anywhere;cursor:pointer;
  -webkit-tap-highlight-color:transparent;
}
.sigil-declarations-choice:has(input:checked) {
  background:var(--declarations-selected,var(--sigil-color-accent-soft,#eef2ff));
}
.sigil-declarations-choice input {grid-row:span 2;}
.sigil-declarations-choice strong {font-family:var(--sigil-font-mono,monospace);}
.sigil-declarations-choices li + li {border-block-start:1px solid var(--sigil-color-border,#cbd5e1);}
.sigil-declarations-pick label {display:inline-flex;align-items:center;gap:8px;cursor:pointer;}
.sigil-declarations-destination {display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;}
.sigil-declarations-device-control {display:inline-grid;align-items:center;position:relative;}
.sigil-declarations-device-control::after {
  content:'';position:absolute;inset-inline-end:11px;pointer-events:none;
  width:6px;height:6px;border-right:1.5px solid;border-bottom:1.5px solid;
  transform:translateY(-2px) rotate(45deg);
}
.sigil-declarations-destination select {
  appearance:none;box-sizing:border-box;min-height:36px;min-width:7.5em;
  padding-block:4px;padding-inline:8px 26px;
  color:inherit;background:transparent;font:inherit;
  border:1px solid var(--sigil-color-border-strong,#64748b);border-radius:6px;
}
.sigil-device-declarations-dialog .sigil-declarations-values {font-size:.875em;}
.sigil-declarations-comparison {display:flex;flex-wrap:wrap;gap:0 6px;min-inline-size:0;}
.sigil-device-declarations-dialog input {margin:0;accent-color:var(--sigil-color-accent,#4338ca);}
.sigil-device-declarations-dialog button {
  box-sizing:border-box;min-height:36px;padding:4px 10px;cursor:pointer;
  background:transparent;color:inherit;font:inherit;
  border:1px solid var(--sigil-color-border-strong,#64748b);border-radius:6px;
}
.sigil-device-declarations-dialog button[type=submit]:not(:disabled) {
  color:var(--sigil-color-on-accent,#fff);background:var(--sigil-color-accent,#4338ca);border-color:transparent;
}
.sigil-device-declarations-dialog.sigil-theme-dark button[type=submit]:not(:disabled) {
  color:var(--sigil-color-on-accent,#111827);background:var(--sigil-color-accent,#a5b4fc);
}
.sigil-device-declarations-dialog button:disabled {opacity:.55;cursor:default;}
.sigil-device-declarations-dialog :is(button,input,select,ul):focus-visible {
  outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:1px;
}
@media (pointer:coarse), (max-width:480px) {
  .sigil-device-declarations-dialog :is(button,select,.sigil-declarations-pick label,.sigil-declarations-choice) {min-height:44px;min-width:44px;}
}
`

export function openDeviceDeclarationsDialog(options: {
  engine: Engine
  nodeId: string
  device: ResponsiveDevice
  layerName: string
  trigger: HTMLButtonElement
  fallback: HTMLElement
  signal: AbortSignal
  copy?: { onApplied: (device: ResponsiveDevice) => void }
  i18n?: I18n
}): void {
  const { engine, nodeId, device, layerName, trigger, fallback, signal, copy, i18n } = options
  const rootId = engine.getTree().id
  const doc = trigger.ownerDocument
  const mount = trigger.closest('.sigil-app,.sigil-sdk') ?? doc.body
  function target(): ComponentNode | undefined {
    const tree = engine.getTree()
    if (signal.aborted || tree.id !== rootId || engine.getSelection() !== nodeId) return
    const path = findComponentPath(tree, nodeId)
    if (!path.some((node) => node.locked)) return path.at(-1)
  }
  const initial = target()
  if (
    !initial ||
    !trigger.isConnected ||
    trigger.closest('[hidden],[inert]') ||
    mount.querySelector('.sigil-device-declarations-dialog[open]')
  )
    return

  let rows = deviceDeclarations(initial, device)
  if (!rows.length) return
  let destination: ResponsiveDevice = device === 'tablet' ? 'mobile' : 'tablet'
  let destinationRows = copy ? deviceDeclarations(initial, destination) : []
  const checked = new Map<string, string>()
  const controls = new Map<string, HTMLInputElement>()
  const destinationValues = new Map<string, HTMLElement>()
  let stale = false
  let failed = false
  let applying = false
  let closed = false
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-device-declarations-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const form = doc.createElement('form')
  const title = doc.createElement('h2')
  title.id = 'sigil-review-declarations-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const context = doc.createElement('p')
  const destinationLabel = doc.createElement('label')
  destinationLabel.className = 'sigil-declarations-destination'
  const destinationCaption = doc.createElement('span')
  const destinationField = doc.createElement('span')
  destinationField.className = 'sigil-declarations-device-control'
  const destinationControl = doc.createElement('select')
  destinationField.append(destinationControl)
  destinationLabel.append(destinationCaption, destinationField)
  const values = doc.createElement('p')
  values.className = 'sigil-declarations-values'
  values.id = 'sigil-declarations-values-' + createId()
  const pick = doc.createElement('div')
  pick.className = 'sigil-declarations-pick'
  const allLabel = doc.createElement('label')
  const allCaption = doc.createElement('span')
  const all = doc.createElement('input')
  all.type = 'checkbox'
  allLabel.append(all, allCaption)
  const count = doc.createElement('span')
  count.setAttribute('role', 'status')
  count.setAttribute('aria-atomic', 'true')
  pick.append(allLabel, count)
  const list = doc.createElement('ul')
  list.className = 'sigil-declarations-choices'
  list.setAttribute('role', 'list')
  list.tabIndex = 0
  const notice = doc.createElement('p')
  notice.setAttribute('role', 'alert')
  const actions = doc.createElement('div')
  actions.className = 'sigil-declarations-actions'
  const reload = doc.createElement('button')
  const cancel = doc.createElement('button')
  const apply = doc.createElement('button')
  reload.type = cancel.type = 'button'
  apply.type = 'submit'
  actions.append(reload, cancel, apply)
  form.append(title, context)
  if (copy) {
    for (const optionDevice of devices.filter((option) => option !== device)) {
      const option = doc.createElement('option')
      option.value = optionDevice
      destinationControl.append(option)
    }
    destinationControl.value = destination
    list.setAttribute('aria-describedby', values.id)
    form.append(destinationLabel, values)
  }
  form.append(pick, list, notice, actions)
  dialog.append(style, form)

  function text(key: keyof typeof captions) {
    if (copy && (key === 'title' || key === 'apply' || key === 'failed' || key === 'empty'))
      return copyText(key)
    return uiText(i18n, 'style.declarations_batch_' + key, captions[key][language()])
  }

  function language() {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return /^en(?:-|$)/i.test(locale) ? 1 : 0
  }

  function copyText(key: keyof typeof copyCaptions) {
    return uiText(i18n, 'style.declarations_copy_' + key, copyCaptions[key][language()])
  }

  function selectedRows(): Declaration[] {
    return rows.filter(([property]) => checked.has(property))
  }

  function copiedRows(): Declaration[] {
    return Object.entries(
      mergeStyle(Object.fromEntries(destinationRows), Object.fromEntries(selectedRows()), true),
    )
  }

  function refresh() {
    const node = target()
    title.textContent = text('title')
    context.textContent = [
      componentDisplayName(node ?? initial!, { i18n, root: nodeId === rootId }),
      layerName,
    ].join(' · ')
    const unchanged = !!copy && checked.size > 0 && sameDeclarations(destinationRows, copiedRows())
    if (copy) {
      destinationCaption.textContent = copyText('destination')
      destinationControl.disabled = stale || !node
      for (const option of destinationControl.options)
        option.textContent = deviceLabel(option.value as ResponsiveDevice, i18n)
      values.textContent = copyText('values')
      values.hidden = !rows.length
      const current = new Map(destinationRows)
      for (const [property, display] of destinationValues)
        display.textContent = current.get(property) ?? copyText('unset')
    }
    allCaption.textContent = text('all')
    const message =
      checked.size && unchanged
        ? copyText('same')
        : text('count').replace('{count}', String(checked.size))
    if (count.textContent !== message) count.textContent = message
    all.checked = !!rows.length && checked.size === rows.length
    all.indeterminate = checked.size > 0 && !all.checked
    all.disabled = stale || !node || !rows.length
    for (const [property, control] of controls) {
      control.checked = checked.has(property)
      control.disabled = stale || !node
    }
    pick.hidden = list.hidden = !rows.length
    list.setAttribute('aria-label', layerName)
    const feedback = !node
      ? text('unavailable')
      : stale
        ? text('changed')
        : failed
          ? text('failed')
          : !rows.length
            ? text('empty')
            : ''
    if (notice.textContent !== feedback) notice.textContent = feedback
    notice.hidden = !feedback
    reload.hidden = !node || !stale
    reload.textContent = text('reload')
    cancel.textContent = text('cancel')
    apply.textContent = text('apply')
    apply.disabled = stale || !node || !checked.size || unchanged
  }

  function renderRows() {
    controls.clear()
    destinationValues.clear()
    const fragment = doc.createDocumentFragment()
    for (const [property, value] of rows) {
      const item = doc.createElement('li')
      const label = doc.createElement('label')
      label.className = 'sigil-declarations-choice'
      const checkbox = doc.createElement('input')
      checkbox.type = 'checkbox'
      const name = doc.createElement('strong')
      name.textContent = property
      const stored = doc.createElement('code')
      stored.textContent = value
      label.append(checkbox, name)
      if (copy) {
        const comparison = doc.createElement('span')
        comparison.className = 'sigil-declarations-comparison'
        const previous = doc.createElement('code')
        const arrow = doc.createElement('span')
        arrow.textContent = '→'
        comparison.append(previous, arrow, stored)
        label.append(comparison)
        destinationValues.set(property, previous)
      } else label.append(stored)
      item.append(label)
      fragment.append(item)
      controls.set(property, checkbox)
      checkbox.addEventListener('change', () => {
        if (checkbox.checked) checked.set(property, value)
        else checked.delete(property)
        failed = false
        refresh()
      })
    }
    list.replaceChildren(fragment)
    refresh()
  }

  function matches(node: ComponentNode) {
    return (
      sameDeclarations(deviceDeclarations(node, device), rows) &&
      (!copy || sameDeclarations(deviceDeclarations(node, destination), destinationRows))
    )
  }

  function reviewChanges() {
    const focused = doc.activeElement
    stale = true
    refresh()
    if (
      focused === apply ||
      focused === all ||
      focused === destinationControl ||
      list.contains(focused) ||
      (focused === reload && reload.hidden)
    )
      (reload.hidden ? cancel : reload).focus({ preventScroll: true })
  }

  function finish(restoreFocus = true) {
    if (closed) return
    closed = true
    unsubscribe()
    stopLocale()
    signal.removeEventListener('abort', abort)
    if (dialog.open) dialog.close()
    dialog.remove()
    if (!restoreFocus || signal.aborted) return
    const focus = trigger.disabled || trigger.hidden ? fallback : trigger
    if (focus.isConnected && !focus.closest('[hidden],[inert]'))
      focus.focus({ preventScroll: true })
  }

  const abort = () => finish(false)
  const unsubscribe = engine.subscribe((event) => {
    if (
      closed ||
      applying ||
      (event.type !== 'tree' && event.type !== 'patch' && event.type !== 'selection')
    )
      return
    const node = target()
    if (stale || !node || !matches(node)) reviewChanges()
  })
  const stopLocale = subscribeLocale(i18n, refresh)
  signal.addEventListener('abort', abort, { once: true })
  all.addEventListener('change', () => {
    checked.clear()
    if (all.checked) for (const [property, value] of rows) checked.set(property, value)
    failed = false
    refresh()
  })
  destinationControl.addEventListener('change', () => {
    const next = devices.find((option) => option !== device && option === destinationControl.value)
    const node = target()
    if (!node || !matches(node)) {
      destinationControl.value = destination
      reviewChanges()
      return
    }
    if (!next || stale) return
    destination = next
    destinationRows = deviceDeclarations(node, destination)
    failed = false
    refresh()
  })
  reload.addEventListener('click', () => {
    const node = target()
    if (!node) return
    rows = deviceDeclarations(node, device)
    if (copy) destinationRows = deviceDeclarations(node, destination)
    const latest = new Map(rows)
    for (const [property, value] of checked)
      if (latest.get(property) !== value) checked.delete(property)
    stale = failed = false
    renderRows()
    ;(rows.length ? all : cancel).focus({ preventScroll: true })
  })
  cancel.addEventListener('click', () => finish())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    finish()
  })
  dialog.addEventListener('close', () => finish())
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (stale || applying || closed || !checked.size) return
    const node = target()
    if (!node || !matches(node)) {
      reviewChanges()
      return
    }
    const writeDevice = copy ? destination : device
    const expected = copy ? copiedRows() : rows.filter(([property]) => !checked.has(property))
    if (copy && sameDeclarations(destinationRows, expected)) return
    const patch = Object.fromEntries(
      copy ? selectedRows() : [...checked.keys()].map((property) => [property, '']),
    )
    applying = true
    try {
      engine.update(nodeId, {
        ...(writeDevice === 'desktop'
          ? { style: patch }
          : { responsiveStyles: { [writeDevice]: patch } }),
        ...(copy ? { appendStyleDeclarations: true } : {}),
      })
    } catch {
      failed = true
    } finally {
      applying = false
    }
    const latest = target()
    if (closed) return
    if (latest && sameDeclarations(deviceDeclarations(latest, writeDevice), expected)) {
      if (!copy && expected.length < 2) trigger.disabled = true
      finish()
      copy?.onApplied(writeDevice)
      return
    }
    if (!latest || !matches(latest)) reviewChanges()
    else {
      failed = true
      refresh()
    }
  })

  mount.append(dialog)
  renderRows()
  dialog.showModal()
  ;(copy ? destinationControl : all).focus({ preventScroll: true })
}
