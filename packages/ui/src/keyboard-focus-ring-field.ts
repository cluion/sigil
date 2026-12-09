import {
  KEYBOARD_FOCUS_RING_ATTRIBUTE,
  isKeyboardFocusRing,
  type ComponentNode,
  type Engine,
  type I18n,
} from '@cluion/sigil-core'
import { findComponentPath } from './component-path.js'
import { uiText } from './i18n.js'
import { attribute } from './link-destination.js'

const choices = {
  '': '沿用頁面樣式',
  blue: '藍色外框',
  yellow: '黃色外框',
  dark: '深灰色外框',
}

const controls = new Set(['a', 'area', 'button', 'input', 'select', 'textarea', 'summary'])

function supportsFocusRing(node: ComponentNode) {
  if (node.shortcode) return false
  const tag = node.tagName?.toLowerCase() ?? (node.type === 'button' ? 'button' : '')
  return controls.has(tag) || attribute(node, 'tabindex') !== undefined
}

export function preserveKeyboardFocusRingField(container: HTMLElement, id: string | null) {
  const active = container.ownerDocument.activeElement as HTMLElement | null
  if (!active || active.dataset.keyboardFocusRingFor !== id || !container.contains(active)) return
  return () => {
    container
      .querySelector<HTMLSelectElement>('[data-keyboard-focus-ring-for]:enabled')
      ?.focus({ preventScroll: true })
  }
}

export function createKeyboardFocusRingField(
  engine: Engine,
  node: ComponentNode,
  doc: Document,
  i18n?: I18n,
) {
  if (!supportsFocusRing(node)) return
  const el = doc.createElement('label')
  el.className = 'sigil-field'
  const label = doc.createElement('span')
  label.className = 'sigil-field-label'
  const select = doc.createElement('select')
  select.className = 'sigil-input'
  select.dataset.keyboardFocusRingFor = node.id
  const options = Object.entries(choices).map(([value, text]) => {
    const option = doc.createElement('option')
    option.value = value
    select.append(option)
    return { option, text }
  })
  el.append(label, select)

  function sync() {
    const path = findComponentPath(engine.getTree(), node.id)
    const current = path.at(-1)
    el.hidden = !current || !supportsFocusRing(current)
    el.style.display = el.hidden ? 'none' : ''
    select.disabled = el.hidden || path.some((component) => component.locked)
    const value = attribute(current, KEYBOARD_FOCUS_RING_ATTRIBUTE)
    select.value = isKeyboardFocusRing(value) ? value : ''
  }

  function refreshLocale() {
    label.textContent = uiText(i18n, 'focus_ring.label', '鍵盤焦點外框')
    for (const { option, text } of options) {
      option.textContent = uiText(i18n, `focus_ring.${option.value || 'inherit'}`, text)
    }
  }

  select.addEventListener('change', () => {
    const value = select.value
    sync()
    if (select.disabled || engine.getSelection() !== node.id || select.value === value) return
    if (isKeyboardFocusRing(value)) {
      engine.update(node.id, { attributes: { [KEYBOARD_FOCUS_RING_ATTRIBUTE]: value } })
    } else if (!value) {
      engine.update(node.id, { removeAttributes: [KEYBOARD_FOCUS_RING_ATTRIBUTE] })
    }
    sync()
  })
  const destroy = engine.subscribe((event) => {
    if (
      event.type === 'patch' &&
      event.patch.type === 'update' &&
      (event.patch.id === node.id || event.patch.locked !== undefined)
    )
      sync()
  })
  refreshLocale()
  sync()
  return { el, destroy, refreshLocale }
}
