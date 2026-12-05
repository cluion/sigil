import {
  findComponentPath,
  findNode,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import {
  openDeviceDeclarationComparison,
  type DeclarationComparisonReturn,
  type DeclarationComparisonSession,
} from './device-declaration-comparison.js'
import {
  deviceDeclarations,
  openDeviceDeclarationsDialog,
  ownDeviceStyle,
} from './device-declarations-dialog.js'
import { uiText } from './i18n.js'
import { deviceLabel, updateDeviceStyle } from './style-device.js'
import type { StyleFieldLocation } from './style-search.js'

export function mountDeviceStyleDeclarations(
  context: HTMLElement,
  engine: Engine,
  node: ComponentNode,
  device: ResponsiveDevice,
  expanded: Set<string>,
  findField: (property: string) => StyleFieldLocation | undefined,
  options: {
    signal: AbortSignal
    i18n?: I18n
    onReveal?: (device: ResponsiveDevice, property: string) => void
    comparison: DeclarationComparisonSession
  },
) {
  const { signal, i18n, onReveal, comparison } = options
  const doc = context.ownerDocument
  const details = doc.createElement('details')
  details.className = 'sigil-device-declarations'
  const key = 'style-declarations'
  details.open = expanded.has(key)
  const summary = doc.createElement('summary')
  const heading = doc.createElement('span')
  heading.textContent = (
    device === 'desktop'
      ? uiText(i18n, 'style.declarations_base', '{device}樣式宣告')
      : uiText(i18n, 'style.declarations_overrides', '{device}覆寫')
  ).replace('{device}', deviceLabel(device, i18n))
  const count = doc.createElement('span')
  count.className = 'sigil-device-declarations-count'
  summary.append(heading, count)
  const list = doc.createElement('ul')
  list.className = 'sigil-device-declarations-list'
  list.setAttribute('aria-label', heading.textContent)
  const empty = doc.createElement('p')
  empty.className = 'sigil-device-declarations-empty'
  empty.textContent = uiText(i18n, 'style.declarations_empty', '這個元件在此層沒有樣式宣告。')
  const batch = doc.createElement('button')
  const copy = doc.createElement('button')
  const compare = doc.createElement('button')
  batch.type = 'button'
  copy.type = 'button'
  compare.type = 'button'
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  const english = /^en(?:-|$)/i.test(locale)
  batch.textContent = uiText(
    i18n,
    'style.declarations_batch_open',
    english ? 'Remove several' : '批次移除',
  )
  copy.textContent = uiText(
    i18n,
    'style.declarations_copy_open',
    english ? 'Copy to another device' : '複製到其他裝置',
  )
  compare.textContent = uiText(
    i18n,
    'style.declaration_comparison_open',
    english ? 'Compare devices' : '對照裝置宣告',
  )
  compare.setAttribute('aria-haspopup', 'dialog')
  compare.hidden = true
  const resume = doc.createElement('button')
  resume.type = 'button'
  resume.className = 'sigil-btn sigil-return-declaration-comparison'
  resume.textContent = uiText(
    i18n,
    'style.declaration_comparison_return',
    english ? 'Return to declaration comparison' : '返回宣告對照',
  )
  resume.setAttribute('aria-haspopup', 'dialog')
  context.before(resume)
  const actions = doc.createElement('div')
  actions.className = 'sigil-device-declarations-actions'
  const feedback = doc.createElement('p')
  feedback.className = 'sigil-device-declarations-feedback'
  feedback.setAttribute('role', 'status')
  actions.append(compare, copy, batch)
  details.append(summary, list, empty, actions, feedback)
  context.after(details)

  function savedComparison(): DeclarationComparisonReturn | undefined {
    const saved = comparison.current
    if (saved?.nodeId === node.id && saved.rootId === engine.getTree().id) return saved
  }

  function openComparison(trigger: HTMLButtonElement, returnState?: DeclarationComparisonReturn) {
    openDeviceDeclarationComparison({
      engine,
      nodeId: node.id,
      trigger,
      fallback: summary,
      signal,
      findField,
      returnState,
      reveal:
        onReveal &&
        ((visit) => {
          comparison.current = visit
          resume.hidden = false
          onReveal(visit.device, visit.property)
        }),
      i18n,
    })
  }

  resume.hidden = !savedComparison()
  resume.addEventListener(
    'click',
    () => {
      const saved = savedComparison()
      if (saved) openComparison(resume, saved)
    },
    { signal },
  )
  compare.addEventListener(
    'click',
    () => {
      if (!compare.hidden && details.open) openComparison(compare)
    },
    { signal },
  )

  for (const trigger of [copy, batch]) {
    trigger.setAttribute('aria-haspopup', 'dialog')
    trigger.hidden = true
    trigger.addEventListener(
      'click',
      () => {
        if (trigger.disabled || trigger.hidden || !details.open) return
        feedback.textContent = ''
        openDeviceDeclarationsDialog({
          engine,
          nodeId: node.id,
          device,
          layerName: heading.textContent,
          trigger,
          fallback: summary,
          signal,
          ...(trigger === copy && {
            copy: {
              onApplied(destination) {
                feedback.textContent = uiText(
                  i18n,
                  'style.declarations_copy_applied',
                  english ? 'Copied declarations to {device}.' : '已將宣告複製到{device}。',
                ).replace('{device}', deviceLabel(destination, i18n))
              },
            },
          }),
          i18n,
        })
      },
      { signal },
    )
  }

  let current = node
  let declarations: [string, string][] = []
  let pending = false

  function render(): void {
    if (!details.open || signal.aborted) return
    const active = doc.activeElement
    const restore = active instanceof HTMLButtonElement && list.contains(active) ? active : null
    const focusedProperty =
      active instanceof HTMLLIElement && list.contains(active)
        ? active.dataset.declaration
        : undefined
    const buttons: HTMLButtonElement[] = []
    const rows = declarations.map(([property, value]) => {
      const item = doc.createElement('li')
      item.dataset.declaration = property
      const field = findField(property)
      const target = field?.focus
      const name = target ? doc.createElement('button') : doc.createElement('div')
      name.className = 'sigil-device-declarations-name'
      const code = doc.createElement('code')
      code.textContent = property
      if (field && field.label !== property) {
        const label = doc.createElement('span')
        label.textContent = field.label
        name.append(label)
      }
      name.append(code)
      if (name instanceof HTMLButtonElement && target) {
        name.type = 'button'
        name.dataset.declaration = property
        name.dataset.action = 'locate'
        name.addEventListener('click', () => {
          if (!target() && !signal.aborted) render()
        })
        buttons.push(name)
      }
      const storedValue = doc.createElement('code')
      storedValue.className = 'sigil-device-declarations-value'
      storedValue.textContent = value
      const remove = doc.createElement('button')
      remove.type = 'button'
      remove.disabled = !!current.locked
      remove.className = 'sigil-device-declarations-remove'
      remove.dataset.declaration = property
      remove.dataset.action = 'remove'
      remove.textContent = uiText(i18n, 'style.declarations_remove', '移除')
      remove.setAttribute(
        'aria-label',
        uiText(i18n, 'style.declarations_remove_property', '移除 {property} 宣告').replace(
          '{property}',
          property,
        ),
      )
      remove.addEventListener('click', () => {
        if (signal.aborted || engine.getSelection() !== node.id) return
        const latest = findNode(engine.getTree(), node.id)
        if (!latest || latest.locked || ownDeviceStyle(latest, device)?.[property] !== value) return
        updateDeviceStyle(engine, node.id, device, property, '')
        summary.focus({ preventScroll: true })
      })
      buttons.push(remove)
      item.append(name, storedValue, remove)
      return item
    })
    empty.hidden = !!rows.length
    list.hidden = !rows.length
    list.replaceChildren(...rows)
    if (focusedProperty) focusRow(focusedProperty, true)
    else if (restore) {
      const next = buttons.find(
        (button) =>
          !button.disabled &&
          button.dataset.declaration === restore.dataset.declaration &&
          button.dataset.action === restore.dataset.action,
      )
      ;(next ?? summary).focus({ preventScroll: true })
    }
  }

  details.addEventListener(
    'toggle',
    () => {
      if (details.open) {
        expanded.add(key)
        render()
      } else {
        expanded.delete(key)
      }
    },
    { signal },
  )

  function refresh(next: ComponentNode) {
    current = next
    declarations = deviceDeclarations(next, device)
    batch.hidden = declarations.length < 2
    copy.hidden = !declarations.length
    actions.hidden = compare.hidden = !(['desktop', 'tablet', 'mobile'] as const).some(
      (item) => deviceDeclarations(next, item).length,
    )
    batch.disabled = copy.disabled =
      !copy.hidden && findComponentPath(engine.getTree(), node.id).some((layer) => layer.locked)
    count.textContent = String(declarations.length)
    if (!details.open || pending) return
    pending = true
    queueMicrotask(() => {
      pending = false
      render()
    })
  }

  function reveal(property: string) {
    if (signal.aborted || details.closest('[hidden],[inert]')) return
    if (findField(property)?.focus?.()) return
    details.open = true
    render()
    focusRow(property)
  }

  function focusRow(property: string, preventScroll = false) {
    const row = [...list.querySelectorAll('li')].find(
      (item) => item.dataset.declaration === property,
    )
    if (row) row.tabIndex = -1
    ;(row ?? summary).focus({ preventScroll })
  }

  return { refresh, reveal }
}
