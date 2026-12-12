import { matchShortcut } from '@cluion/sigil-core'

export type PickDirection = 'undo' | 'redo'
export type PickPreview = (direction?: PickDirection) => void

export interface LayerPickHistory {
  undo?: { count: number; retained?: ReadonlySet<string> }
  redo?: { count: number; retained?: ReadonlySet<string> }
  step(direction: PickDirection): void
  setPreview?(preview?: PickPreview): void
}

export function handlePickShortcut(event: KeyboardEvent, step?: LayerPickHistory['step']) {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return false
  const undo = matchShortcut('mod+z', event)
  if (!undo && !matchShortcut('mod+shift+z', event) && !matchShortcut('mod+y', event)) return false
  event.preventDefault()
  event.stopPropagation()
  if (!event.repeat) step?.(undo ? 'undo' : 'redo')
  return true
}

export function selectionHistoryIcon(doc: Document, redo: boolean) {
  const icon = doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
  icon.setAttribute('viewBox', '0 0 24 24')
  icon.setAttribute('width', '18')
  icon.setAttribute('height', '18')
  icon.setAttribute('aria-hidden', 'true')
  const path = doc.createElementNS(icon.namespaceURI, 'path')
  path.setAttribute('d', 'M9 4 4 9l5 5M4 9h10a6 6 0 0 1 6 6v4')
  if (redo) path.setAttribute('transform', 'translate(24 0) scale(-1 1)')
  path.setAttribute('stroke', 'currentColor')
  path.setAttribute('stroke-width', '2')
  path.setAttribute('fill', 'none')
  icon.append(path)
  return icon
}

export function createLayerPickControls(
  doc: Document,
  text: (key: string, zh: string, en: string) => string,
  preview?: PickPreview,
) {
  const element = doc.createElement('div')
  element.className = 'sigil-layer-pick-history'
  element.setAttribute('role', 'group')
  let history: LayerPickHistory | undefined
  function control(direction: PickDirection) {
    const button = doc.createElement('button')
    button.className = 'sigil-btn'
    button.type = 'button'
    button.append(selectionHistoryIcon(doc, direction === 'redo'))
    button.setAttribute(
      'aria-keyshortcuts',
      direction === 'undo' ? 'Control+Z Meta+Z' : 'Control+Shift+Z Meta+Shift+Z Control+Y Meta+Y',
    )
    button.addEventListener('click', () => {
      if (history?.[direction]) history.step(direction)
    })
    if (preview) {
      button.addEventListener('pointerenter', (event) => {
        if (event.pointerType !== 'touch' && !event.buttons) preview(direction)
      })
      button.addEventListener('pointerleave', () => preview())
      button.addEventListener('focus', () => {
        if (button.matches(':focus-visible')) preview(direction)
      })
      button.addEventListener('blur', () => preview())
    }
    element.append(button)
    return button
  }
  const undo = control('undo')
  const redo = control('redo')
  function update(next: LayerPickHistory | undefined, total: number) {
    history = next
    element.hidden = !history
    if (!history) return
    for (const [direction, button] of [
      ['undo', undo],
      ['redo', redo],
    ] as const) {
      const target = history[direction]
      const label = button.getAttribute('aria-label')!
      button.setAttribute('aria-disabled', String(!target))
      button.title = target ? label + ' · ' + target.count + ' / ' + total : label
    }
  }
  function translate() {
    element.setAttribute('aria-label', text('pick_history', '勾選紀錄', 'Selection history'))
    undo.setAttribute('aria-label', text('pick_undo', '復原勾選', 'Undo selection'))
    redo.setAttribute('aria-label', text('pick_redo', '重做勾選', 'Redo selection'))
  }
  translate()
  return { element, update, translate }
}
