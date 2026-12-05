import {
  createId,
  findComponentPath,
  findNode,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import { deviceDeclarations } from './device-declarations-dialog.js'
import { createDeviceOverrideRemoval } from './device-override-removal.js'
import { uiText } from './i18n.js'
import { deviceLabel } from './style-device.js'
import type { StyleFieldLocation } from './style-search.js'

const devices = ['desktop', 'tablet', 'mobile'] as const

export interface DeclarationComparisonReturn {
  rootId: string
  nodeId: string
  query: string
  overridesOnly: boolean
  scrollTop: number
  device: ResponsiveDevice
  property: string
  value: string
}

export interface DeclarationComparisonSession {
  current?: DeclarationComparisonReturn
}

const messages = {
  title: ['裝置宣告對照', 'Compare device declarations'],
  scope: [
    '各欄顯示該裝置層儲存的值。',
    'Each column shows the values stored at that device level.',
  ],
  navigableScope: [
    '各欄顯示儲存的值。選取值可跳到該裝置的樣式欄位。',
    'Each column shows stored values. Select a value to open its style field on that device.',
  ],
  search: ['搜尋屬性或宣告值', 'Search properties or values'],
  overrides: ['只看平板或手機覆寫', 'Tablet or mobile overrides only'],
  countOne: ['1 個屬性', '1 property'],
  count: ['{count} 個屬性', '{count} properties'],
  noMatches: ['找不到符合的宣告。', 'No matching declarations.'],
  unset: ['未設定', 'Unset'],
  change: ['{device}從 {before} 改為 {after}', '{device} changed from {before} to {after}'],
  reveal: ['定位{device}的 {property}', 'Go to {property} on {device}'],
  remove: ['批次移除覆寫', 'Remove overrides'],
  removed: [
    '已移除 {count} 項覆寫，可一次復原。',
    'Removed {count} overrides. Undo restores them in one step.',
  ],
  close: ['關閉', 'Close'],
} as const

const styles = `
.sigil-declaration-comparison {
  color-scheme:light; box-sizing:border-box; inline-size:min(42rem,calc(100% - 24px));
  max-block-size:calc(100dvh - 24px); padding:0; overflow:auto;
  border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:var(--sigil-radius-md,10px);
  color:var(--sigil-color-text,#0f172a);background:var(--sigil-color-surface,#fff);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif); box-shadow:0 16px 56px #0f172a35;
  --comparison-muted:var(--sigil-color-muted,#475569);
}
.sigil-declaration-comparison.sigil-theme-dark {
  color-scheme:dark;color:var(--sigil-color-text,#f8fafc);background:var(--sigil-color-surface,#1e293b);
  --comparison-muted:var(--sigil-color-muted,#cbd5e1);
}
.sigil-declaration-comparison::backdrop {background:#0f172a70;}
:is(.sigil-app,.sigil-sdk,body):has(> .sigil-declaration-comparison[open]) .sigil-return-declaration-comparison {
  visibility:hidden;position:static;z-index:auto;
}
.sigil-declaration-comparison * {box-sizing:border-box;}
.sigil-declaration-comparison section {display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:10px;padding:14px;max-block-size:calc(100dvh - 26px);}
.sigil-declaration-comparison header {display:grid;gap:5px;}
.sigil-declaration-comparison :is(h2,h3,p,dl,dd) {margin:0;overflow-wrap:anywhere;}
.sigil-declaration-comparison h2 {font-size:1.125rem;}
.sigil-declaration-comparison h3 {font-size:inherit;display:flex;flex-wrap:wrap;gap:2px 8px;}
.sigil-declaration-comparison :is(small,p,dt,.sigil-declaration-unset) {color:var(--comparison-muted);}
.sigil-declaration-comparison h3 small {font-weight:400;}
.sigil-declaration-comparison input[type=search] {
  inline-size:100%;min-inline-size:0;min-block-size:36px;padding:6px 8px;
  color:inherit;background:transparent;border:1px solid var(--sigil-color-border-strong,#64748b);
  border-radius:6px;font:inherit;
}
.sigil-declaration-comparison header > label:last-child {display:flex;align-items:center;gap:8px;cursor:pointer;}
.sigil-declaration-comparison input[type=checkbox] {margin:0;accent-color:var(--sigil-color-accent,#4338ca);}
.sigil-declaration-comparison ul {
  min-block-size:0;max-block-size:52dvh;overflow:auto;overscroll-behavior:contain;
  margin:0;padding:0;list-style:none;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:6px;
}
.sigil-declaration-comparison li {padding:8px;}
.sigil-declaration-comparison li + li {border-block-start:1px solid var(--sigil-color-border,#cbd5e1);}
.sigil-declaration-comparison dl {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-block-start:4px;}
.sigil-declaration-comparison dt {font-size:.875em;overflow-wrap:anywhere;}
.sigil-declaration-comparison dd {display:grid;}
.sigil-declaration-comparison button {
  min-inline-size:0;min-block-size:36px;padding:4px 8px;background:transparent;color:inherit;
  border:1px solid var(--sigil-color-border-strong,#64748b);border-radius:6px;font:inherit;cursor:pointer;
}
.sigil-declaration-comparison dd button {text-align:start;overflow-wrap:anywhere;}
.sigil-declaration-comparison button:hover:not(:disabled) {background:var(--sigil-color-accent-soft,#6366f123);}
.sigil-declaration-comparison button:disabled {opacity:.6;cursor:default;}
.sigil-declaration-comparison code {font-family:var(--sigil-font-mono,monospace);}
.sigil-declaration-comparison :is(button,input,ul):focus-visible,
.sigil-declaration-comparison li:focus {outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:-2px;}
.sigil-declaration-comparison .sigil-declaration-change {font-size:.875em;margin-block-start:6px;}
.sigil-declaration-comparison footer {
  display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;
}
.sigil-comparison-actions {display:flex;flex-wrap:wrap;gap:8px;margin-inline-start:auto;}
.sigil-declaration-comparison .sigil-override-removal-choice {
  display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:10px;cursor:pointer;
  padding:8px;
}
.sigil-device-override-removal li:has(.sigil-override-removal-choice) {padding:0;}
.sigil-override-removal-choice:has(input:checked) {
  background:var(--sigil-color-accent-soft,#6366f123);
}
.sigil-override-removal-value {display:flex;flex-wrap:wrap;align-items:baseline;gap:3px 9px;overflow-wrap:anywhere;}
.sigil-override-removal-value code {flex:0 0 100%;}
.sigil-device-override-removal h2:focus {outline:none;}
.sigil-declaration-comparison button.sigil-override-remove-confirm:not(:disabled) {
  color:#fff;background:#b91c1c;border-color:#b91c1c;
}
.sigil-declaration-comparison button.sigil-override-remove-confirm:is(:hover,:active):not(:disabled) {
  background:#991b1b;border-color:#991b1b;
}
.sigil-declaration-comparison [hidden] {display:none;}
@media (pointer:coarse), (max-width:480px) {
  .sigil-declaration-comparison :is(button,header label:last-child,input[type=search],.sigil-override-removal-choice) {min-block-size:44px;min-inline-size:44px;}
}
@media (max-height:410px) {
  .sigil-declaration-comparison section {max-block-size:none;}
}
`

export function openDeviceDeclarationComparison(options: {
  engine: Engine
  nodeId: string
  trigger: HTMLButtonElement
  fallback: HTMLElement
  signal: AbortSignal
  findField(property: string): StyleFieldLocation | undefined
  returnState?: DeclarationComparisonReturn
  reveal?: (state: DeclarationComparisonReturn) => void
  i18n?: I18n
}): void {
  const { engine, nodeId, trigger, fallback, signal, findField, returnState, reveal, i18n } =
    options
  const doc = trigger.ownerDocument
  const mount = trigger.closest('.sigil-app,.sigil-sdk') ?? doc.body
  const rootId = engine.getTree().id
  const initial = currentNode()
  if (
    !initial ||
    !trigger.isConnected ||
    trigger.closest('[hidden],[inert]') ||
    mount.querySelector(
      '.sigil-declaration-comparison[open],.sigil-device-declarations-dialog[open]',
    )
  )
    return

  let returned =
    returnState?.rootId === rootId && returnState.nodeId === nodeId ? returnState : undefined

  function currentNode(): ComponentNode | undefined {
    const tree = engine.getTree()
    if (!signal.aborted && tree.id === rootId && engine.getSelection() === nodeId)
      return findNode(tree, nodeId) ?? undefined
  }

  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  function label(key: keyof typeof messages): string {
    return uiText(
      i18n,
      'style.declaration_comparison_' + key,
      messages[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }

  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-declaration-comparison'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const section = doc.createElement('section')
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-declaration-comparison-' + createId()
  title.textContent = label('title')
  title.tabIndex = -1
  dialog.setAttribute('aria-labelledby', title.id)
  const context = doc.createElement('p')
  const scope = doc.createElement('p')
  scope.textContent = label(reveal ? 'navigableScope' : 'scope')
  const searchLabel = doc.createElement('label')
  searchLabel.textContent = label('search')
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  search.spellcheck = false
  search.value = returned?.query ?? ''
  const onTouch = doc.defaultView?.matchMedia('(pointer:coarse), (max-width:480px)').matches
  const initialFocus = onTouch ? title : search
  initialFocus.autofocus = true
  searchLabel.append(search)
  const overridesLabel = doc.createElement('label')
  const overrides = doc.createElement('input')
  overrides.type = 'checkbox'
  overrides.checked = returned?.overridesOnly ?? false
  overridesLabel.append(overrides, label('overrides'))
  header.append(title, context, scope, searchLabel, overridesLabel)
  const list = doc.createElement('ul')
  list.setAttribute('role', 'list')
  list.setAttribute('aria-label', label('title'))
  list.tabIndex = 0
  const footer = doc.createElement('footer')
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const actions = doc.createElement('div')
  actions.className = 'sigil-comparison-actions'
  const remove = doc.createElement('button')
  remove.type = 'button'
  remove.textContent = label('remove')
  const close = doc.createElement('button')
  close.type = 'button'
  close.textContent = label('close')
  actions.append(remove, close)
  footer.append(status, actions)
  section.append(header, list, footer)
  dialog.append(style, section)

  let closed = false
  let node = initial
  let removal: ReturnType<typeof createDeviceOverrideRemoval> | undefined
  let removalMessage = ''

  function editableNode() {
    const tree = engine.getTree()
    if (signal.aborted || closed || tree.id !== rootId || engine.getSelection() !== nodeId) return
    const path = findComponentPath(tree, nodeId)
    if (!path.some((item) => item.locked)) return path.at(-1)
  }

  function update(): HTMLElement | undefined {
    const scrollTop = list.scrollTop
    context.textContent = componentDisplayName(node, { i18n, root: nodeId === rootId })
    const layers = devices.map((device) => new Map(deviceDeclarations(node, device)))
    remove.hidden = !layers.slice(1).some((layer) => layer.size)
    remove.disabled = !remove.hidden && !editableNode()
    const properties = new Set(layers.flatMap((layer) => [...layer.keys()]))
    if (returned) properties.add(returned.property)
    const query = search.value.trim().normalize('NFKC').toLowerCase()
    const active = doc.activeElement
    const restore =
      active instanceof HTMLElement && list.contains(active) && active !== list
        ? active.dataset
        : undefined
    let nextFocus: HTMLElement | undefined
    let returnFocus: HTMLElement | undefined
    const fragment = doc.createDocumentFragment()
    let count = 0
    for (const property of [...properties].sort()) {
      const values = layers.map((layer) => layer.get(property))
      const previous = returned?.property === property ? returned : undefined
      const field = findField(property)?.label
      if (!previous) {
        if (overrides.checked && values[1] === undefined && values[2] === undefined) continue
        if (
          query &&
          ![property, field, ...values].some((value) =>
            value?.normalize('NFKC').toLowerCase().includes(query),
          )
        )
          continue
      }
      const row = doc.createElement('li')
      if (previous) {
        row.tabIndex = -1
        row.dataset.property = property
        returnFocus = row
        if (restore?.property === property) nextFocus = row
      }
      const heading = doc.createElement('h3')
      const name = doc.createElement('code')
      name.textContent = property
      heading.append(name)
      if (field && field !== property) {
        const fieldName = doc.createElement('small')
        fieldName.textContent = field
        heading.append(fieldName)
      }
      const cells = doc.createElement('dl')
      for (const [index, device] of devices.entries()) {
        const cell = doc.createElement('div')
        const term = doc.createElement('dt')
        const destination = deviceLabel(device, i18n)
        term.textContent = destination
        const detail = doc.createElement('dd')
        const value = values[index]
        if (value === undefined) {
          detail.className = 'sigil-declaration-unset'
          detail.textContent = label('unset')
        } else {
          const code = doc.createElement('code')
          code.textContent = value
          if (reveal) {
            const go = doc.createElement('button')
            go.type = 'button'
            go.dataset.device = device
            go.dataset.property = property
            const action = label('reveal')
              .replace('{device}', destination)
              .replace('{property}', property)
            go.setAttribute('aria-label', `${value} · ${action}`)
            go.title = action
            go.append(code)
            go.addEventListener('click', () => {
              const latest = currentNode()
              if (latest !== node) return sync()
              const visit: DeclarationComparisonReturn = {
                rootId,
                nodeId,
                query: search.value,
                overridesOnly: overrides.checked,
                scrollTop: list.scrollTop,
                device,
                property,
                value,
              }
              finish(false)
              reveal(visit)
            })
            if (restore?.device === device && restore.property === property) nextFocus = go
            if (previous?.device === device) returnFocus = go
            detail.append(go)
          } else detail.append(code)
        }
        cell.append(term, detail)
        cells.append(cell)
      }
      row.append(heading, cells)
      if (previous) {
        const currentValue = values[devices.indexOf(previous.device)]
        if (currentValue !== previous.value) {
          const change = doc.createElement('p')
          change.className = 'sigil-declaration-change'
          const values: Record<string, string> = {
            device: deviceLabel(previous.device, i18n),
            before: previous.value,
            after: currentValue ?? label('unset'),
          }
          change.textContent = label('change').replace(
            /\{(device|before|after)\}/g,
            (token, key: string) => values[key] ?? token,
          )
          row.append(change)
        }
      }
      fragment.append(row)
      count++
    }
    list.hidden = count === 0
    list.replaceChildren(fragment)
    list.scrollTop = scrollTop
    const message =
      removalMessage ||
      (count
        ? label(count === 1 ? 'countOne' : 'count').replace('{count}', String(count))
        : label('noMatches'))
    if (message !== status.textContent) status.textContent = message
    if (restore) (nextFocus ?? search).focus({ preventScroll: true })
    return returnFocus
  }

  function sync() {
    const latest = currentNode()
    if (!latest) {
      finish(false)
      return
    }
    if (latest !== node) {
      node = latest
      update()
    } else if (!remove.hidden) remove.disabled = !editableNode()
    removal?.sync()
  }

  function finish(restoreFocus = true) {
    if (closed) return
    closed = true
    unsubscribe()
    signal.removeEventListener('abort', abort)
    if (dialog.open) dialog.close()
    dialog.remove()
    const focus = trigger.hidden ? fallback : trigger
    if (restoreFocus && focus.isConnected && !focus.closest('[hidden],[inert]'))
      focus.focus({ preventScroll: true })
  }

  const abort = () => finish(false)
  const unsubscribe = engine.subscribe(sync)
  signal.addEventListener('abort', abort, { once: true })
  function filter() {
    returned = undefined
    removalMessage = ''
    update()
    list.scrollTop = 0
  }
  search.addEventListener('input', filter)
  search.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !search.value || event.isComposing || event.keyCode === 229)
      return
    event.preventDefault()
    event.stopPropagation()
    search.value = ''
    filter()
  })
  overrides.addEventListener('change', filter)
  remove.addEventListener('click', () => {
    const initial = editableNode()
    if (!initial || removal) return
    const scrollTop = list.scrollTop
    removalMessage = ''
    removal = createDeviceOverrideRemoval({
      doc,
      engine,
      initial,
      editableNode,
      query: search.value,
      fieldLabel: (property) => findField(property)?.label,
      i18n,
      onClose(removed) {
        removal?.section.remove()
        removal = undefined
        if (closed) return
        section.hidden = false
        dialog.setAttribute('aria-labelledby', title.id)
        if (removed) removalMessage = label('removed').replace('{count}', String(removed))
        update()
        list.scrollTop = scrollTop
        ;(remove.hidden || remove.disabled ? close : remove).focus({ preventScroll: true })
      },
    })
    section.hidden = true
    dialog.append(removal.section)
    dialog.setAttribute('aria-labelledby', removal.title.id)
    removal.title.focus({ preventScroll: true })
  })
  close.addEventListener('click', () => finish())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (removal) removal.cancel()
    else finish()
  })
  dialog.addEventListener('close', () => finish())
  mount.append(dialog)
  const returnFocus = update()
  dialog.showModal()
  if (returned && returnFocus) {
    list.scrollTop = returned.scrollTop
    returnFocus.focus({ preventScroll: true })
    const cell = returnFocus.getBoundingClientRect()
    const viewport = list.getBoundingClientRect()
    if (cell.top < viewport.top) list.scrollTop += cell.top - viewport.top
    else if (cell.bottom > viewport.bottom) list.scrollTop += cell.bottom - viewport.bottom
  } else initialFocus.focus({ preventScroll: true })
}
