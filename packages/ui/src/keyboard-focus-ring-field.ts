import {
  KEYBOARD_FOCUS_RING_ATTRIBUTE,
  isKeyboardFocusRing,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
} from '@cluion/sigil-core'
import { findComponentPath } from './component-path.js'
import { uiText } from './i18n.js'
import { attribute, attributeKey } from './link-destination.js'

const choices = {
  '': '沿用頁面樣式',
  blue: '藍色外框',
  yellow: '黃色外框',
  dark: '深灰色外框',
}

const controls = new Set(['a', 'area', 'button', 'input', 'select', 'textarea', 'summary'])
const disableableControls = new Set(['button', 'input', 'select', 'textarea'])
const auditCopy = {
  inspect: ['從此元件檢查鍵盤焦點', 'Check focus from here'],
  unavailable: ['目前無法在預覽中聚焦這個元件。', 'Could not focus this component in preview.'],
} as const
const styles = `
.sigil-focus-audit-entry {min-block-size:44px;inline-size:100%;margin-block-end:var(--sigil-space-3,12px);}
.sigil-focus-audit-entry[hidden] {display:none;}
.sigil-focus-audit-entry + [role=status] {display:block;margin-block:4px var(--sigil-space-3,12px);}
.sigil-focus-audit-entry + [role=status]:empty {display:none;}
`

function focusTag(node: ComponentNode) {
  return node.tagName?.toLowerCase() ?? (node.type === 'button' ? 'button' : '')
}

export function supportsFocusRing(node: ComponentNode) {
  if (node.shortcode || node.type === 'shortcode') return false
  return controls.has(focusTag(node)) || attribute(node, 'tabindex') !== undefined
}

export function canInspectAuthoredFocus(node: ComponentNode) {
  if (!supportsFocusRing(node)) return false
  const tag = focusTag(node)
  const index = attribute(node, 'tabindex')
  if (index !== undefined && Number.parseInt(index, 10) < 0) return false
  if (disableableControls.has(tag) && attribute(node, 'disabled') !== undefined) return false
  if (
    (tag === 'a' || tag === 'area') &&
    attribute(node, 'href') === undefined &&
    index === undefined
  )
    return false
  return tag !== 'input' || attribute(node, 'type')?.trim().toLowerCase() !== 'hidden'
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
  inspectFocus?: (id: string) => boolean,
) {
  if (!supportsFocusRing(node)) return
  const el = doc.createElement('div')
  const field = doc.createElement('label')
  field.className = 'sigil-field'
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
  field.append(label, select)
  el.append(field)
  const inspect = inspectFocus && doc.createElement('button')
  const notice = inspect && doc.createElement('small')
  if (inspect && notice) {
    const style = doc.createElement('style')
    style.textContent = styles
    inspect.type = 'button'
    inspect.className = 'sigil-btn sigil-focus-audit-entry'
    inspect.dataset.focusAuditEntry = ''
    notice.setAttribute('role', 'status')
    el.append(style, inspect, notice)
    inspect.addEventListener('click', () => {
      if (inspect.hidden || engine.getSelection() !== node.id || el.closest('[hidden],[inert]'))
        return
      notice.textContent = inspectFocus(node.id) ? '' : translate('unavailable')
    })
  }

  function translate(key: 'inspect' | 'unavailable') {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'focus_ring.' + key, auditCopy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }

  function sync() {
    const path = findComponentPath(engine.getTree(), node.id)
    const current = path.at(-1)
    el.hidden = !current || !supportsFocusRing(current)
    el.style.display = el.hidden ? 'none' : ''
    select.disabled = el.hidden || path.some((component) => component.locked)
    const value = attribute(current, KEYBOARD_FOCUS_RING_ATTRIBUTE)
    select.value = isKeyboardFocusRing(value) ? value : ''
    if (inspect) inspect.hidden = !current || !canInspectAuthoredFocus(current)
    if (notice) notice.textContent = ''
  }

  function refreshLocale() {
    label.textContent = uiText(i18n, 'focus_ring.label', '鍵盤焦點外框')
    if (inspect) inspect.textContent = translate('inspect')
    if (notice?.textContent) notice.textContent = translate('unavailable')
    for (const { option, text } of options) {
      option.textContent = uiText(i18n, `focus_ring.${option.value || 'inherit'}`, text)
    }
  }

  select.addEventListener('change', () => {
    const value = select.value
    sync()
    if (select.disabled || engine.getSelection() !== node.id || select.value === value) return
    const current = findComponentPath(engine.getTree(), node.id).at(-1)!
    const key = attributeKey(current, KEYBOARD_FOCUS_RING_ATTRIBUTE)
    if (isKeyboardFocusRing(value)) {
      engine.update(node.id, { attributes: { [key]: value } })
    } else if (!value) {
      engine.update(node.id, { removeAttributes: [key] })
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
