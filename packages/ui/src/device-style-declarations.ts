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
import { openComponentCssDialog } from './component-css-dialog.js'
import {
  openDeviceDeclarationComparison,
  type DeclarationComparisonLaunch,
  type DeclarationComparisonReturn,
  type DeclarationComparisonSession,
} from './device-declaration-comparison.js'
import {
  deviceDeclarations,
  hasDeviceDeclarations,
  openDeviceDeclarationsDialog,
  ownDeviceStyle,
} from './device-declarations-dialog.js'
import { uiText } from './i18n.js'
import { openPastedStyleDialog } from './pasted-style-dialog.js'
import { deviceLabel, updateDeviceStyle } from './style-device.js'
import type { StyleFieldLocation } from './style-search.js'

export interface StyleDeclarationSearchOrigin {
  componentId: string
  device: ResponsiveDevice
  property: string
  value: string
}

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
    canvasFrame?: HTMLIFrameElement
    onReveal?: (device: ResponsiveDevice, property: string) => void
    onFindUsage?: (origin: StyleDeclarationSearchOrigin) => boolean
    comparison: DeclarationComparisonSession
    acceptsStyleDeclaration?(property: string, value: string): boolean
  },
) {
  const { signal, i18n, onReveal, onFindUsage, comparison } = options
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
  const exportCss = doc.createElement('button')
  const paste = doc.createElement('button')
  const clearStyles = doc.createElement('button')
  batch.type = 'button'
  copy.type = 'button'
  compare.type = 'button'
  exportCss.type = 'button'
  paste.type = 'button'
  clearStyles.type = 'button'
  clearStyles.className = 'sigil-btn'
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
    english ? 'Copy to other devices' : '複製到其他裝置',
  )
  compare.textContent = uiText(
    i18n,
    'style.declaration_comparison_open',
    english ? 'Compare devices' : '對照裝置宣告',
  )
  clearStyles.textContent =
    device === 'desktop'
      ? uiText(i18n, 'style.clear_desktop', '清除桌面樣式')
      : `${uiText(i18n, 'style.clear', '清除')} ${deviceLabel(device, i18n)} ${uiText(i18n, 'style.override', '覆寫')}`
  compare.setAttribute('aria-haspopup', 'dialog')
  compare.hidden = true
  exportCss.setAttribute('aria-haspopup', 'dialog')
  exportCss.hidden = true
  exportCss.textContent = uiText(i18n, 'style.copy_css_copy', english ? 'Copy CSS' : '複製 CSS')
  paste.setAttribute('aria-haspopup', 'dialog')
  paste.textContent = uiText(
    i18n,
    'style.paste_title',
    english ? 'Paste CSS declarations' : '貼上 CSS 宣告',
  )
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
  actions.append(compare, copy, batch, exportCss, paste)
  details.append(summary, list, empty, actions, feedback)
  context.after(details)

  function savedComparison(): DeclarationComparisonReturn | undefined {
    const saved = comparison.current
    if (saved?.nodeId === node.id && saved.rootId === engine.getTree().id) return saved
  }

  function openComparison(
    trigger: HTMLButtonElement,
    returnState?: DeclarationComparisonReturn,
    launch?: DeclarationComparisonLaunch,
  ) {
    if (compare.hidden) return false
    return openDeviceDeclarationComparison({
      engine,
      nodeId: node.id,
      device,
      trigger,
      fallback: summary,
      signal,
      findField,
      canvasFrame: options.canvasFrame,
      returnState,
      launch,
      acceptsStyleDeclaration: options.acceptsStyleDeclaration,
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
  exportCss.addEventListener(
    'click',
    () => {
      if (!details.open || exportCss.hidden) return
      openComponentCssDialog({ engine, nodeId: node.id, device, trigger: exportCss, signal, i18n })
    },
    { signal },
  )
  paste.addEventListener(
    'click',
    () => {
      if (!details.open || paste.disabled) return
      openPastedStyleDialog({
        engine,
        nodeId: node.id,
        device,
        trigger: paste,
        signal,
        canvasFrame: options.canvasFrame,
        accepts: options.acceptsStyleDeclaration,
        i18n,
      })
    },
    { signal },
  )

  for (const trigger of [copy, batch, clearStyles]) {
    trigger.setAttribute('aria-haspopup', 'dialog')
    trigger.hidden = trigger !== clearStyles
    trigger.addEventListener(
      'click',
      () => {
        if (trigger.disabled || trigger.hidden || (trigger !== clearStyles && !details.open)) return
        feedback.textContent = ''
        openDeviceDeclarationsDialog({
          engine,
          nodeId: node.id,
          device,
          layerName: heading.textContent,
          trigger,
          fallback: summary,
          signal,
          canvasFrame: options.canvasFrame,
          selectAllInitially: trigger === clearStyles,
          ...(trigger === copy && {
            copy: {
              onApplied(destinations, operation) {
                const names = destinations.map((item) => deviceLabel(item, i18n))
                const moving = operation === 'move'
                const captions = moving
                  ? [
                      '已將宣告從{source}移動到{device}。',
                      'Moved declarations from {source} to {device}.',
                    ]
                  : ['已將宣告複製到{device}。', 'Copied declarations to {device}.']
                feedback.textContent = uiText(
                  i18n,
                  moving ? 'style.declarations_move_applied' : 'style.declarations_copy_applied',
                  captions[english ? 1 : 0]!,
                )
                  .replace('{source}', () => deviceLabel(device, i18n))
                  .replace('{device}', () => names.join(english ? ' and ' : '與'))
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
      const storedValue = doc.createElement('button')
      storedValue.type = 'button'
      storedValue.disabled = paste.disabled
      storedValue.className = 'sigil-device-declarations-value'
      storedValue.dataset.declaration = property
      storedValue.dataset.action = 'edit'
      const rawValue = doc.createElement('code')
      rawValue.id = 'sigil-declaration-value-' + createId()
      rawValue.textContent = value
      storedValue.append(rawValue)
      storedValue.setAttribute('aria-describedby', rawValue.id)
      storedValue.setAttribute('aria-haspopup', 'dialog')
      storedValue.setAttribute(
        'aria-label',
        uiText(
          i18n,
          'style.declarations_edit_property',
          english ? 'Edit {property} declaration' : '編輯 {property} 宣告',
        ).replace('{property}', () => property),
      )
      storedValue.addEventListener('click', () => {
        if (storedValue.disabled || !details.open) return
        openPastedStyleDialog({
          engine,
          nodeId: node.id,
          device,
          property,
          trigger: storedValue,
          signal,
          canvasFrame: options.canvasFrame,
          accepts: options.acceptsStyleDeclaration,
          fallbackFocus() {
            if (!details.open) return summary
            return (
              [
                ...list.querySelectorAll<HTMLButtonElement>('button[data-action="edit"]:enabled'),
              ].find((item) => item.dataset.declaration === property) ?? summary
            )
          },
          i18n,
        })
      })
      buttons.push(storedValue)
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
      const rowActions = doc.createElement('div')
      rowActions.className = 'sigil-device-declaration-actions'
      if (onFindUsage) {
        const find = doc.createElement('button')
        find.type = 'button'
        find.dataset.declaration = property
        find.dataset.action = 'find'
        find.textContent = uiText(
          i18n,
          'style.declarations_find_layers',
          english ? 'Find layers' : '查找圖層',
        )
        find.setAttribute(
          'aria-label',
          uiText(
            i18n,
            'style.declarations_find_property',
            english ? 'Find layers declaring {property}' : '查找宣告 {property} 的圖層',
          ).replace('{property}', () => property),
        )
        find.addEventListener('click', () => {
          if (signal.aborted || engine.getSelection() !== node.id) return
          const latest = findNode(engine.getTree(), node.id)
          const value = latest && ownDeviceStyle(latest, device)?.[property]?.trim()
          if (!value) return
          if (!onFindUsage({ componentId: node.id, device, property, value })) {
            feedback.textContent = uiText(
              i18n,
              'style.declarations_find_failed',
              english ? 'The layer search could not be opened.' : '目前無法開啟圖層搜尋。',
            )
          }
        })
        buttons.push(find)
        rowActions.append(find)
      }
      rowActions.append(remove)
      item.append(name, storedValue, rowActions)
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
    compare.hidden = exportCss.hidden = !hasDeviceDeclarations(next)
    paste.disabled =
      batch.disabled =
      copy.disabled =
        findComponentPath(engine.getTree(), node.id).some((layer) => layer.locked)
    clearStyles.disabled = copy.hidden || copy.disabled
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

  function focusUsage(origin: StyleDeclarationSearchOrigin): boolean {
    if (
      signal.aborted ||
      origin.componentId !== node.id ||
      origin.device !== device ||
      engine.getSelection() !== node.id ||
      !details.isConnected ||
      details.closest('[hidden],[inert]')
    )
      return false
    details.open = true
    render()
    const find = [...list.querySelectorAll<HTMLButtonElement>('button[data-action="find"]')].find(
      (button) => button.dataset.declaration === origin.property,
    )
    const target = find ?? summary
    target.focus()
    return doc.activeElement === target
  }

  return {
    refresh,
    reveal,
    focusUsage,
    clearStyles,
    openComparison: (trigger: HTMLButtonElement, launch?: DeclarationComparisonLaunch) =>
      openComparison(trigger, savedComparison(), launch),
  }
}
