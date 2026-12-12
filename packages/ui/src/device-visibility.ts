import {
  createId,
  getEffectiveStyle,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { findComponentPath, pageDevices as devices } from './component-path.js'
import { uiText } from './i18n.js'
import { attribute } from './link-destination.js'

const captions = {
  title: ['裝置顯示', 'Device visibility'],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
  locked: ['元件或上層已鎖定。', 'This component or its parent is locked.'],
  blocked: [
    '其他顯示設定或上層元件也會隱藏此元件（{devices}）。',
    'Other settings or an ancestor also hide this component on {devices}.',
  ],
} as const

let styleProbe: CSSStyleDeclaration | undefined
function parseInlineStyle(raw?: string) {
  const style = (styleProbe ??= document.createElement('span').style)
  style.cssText = raw ?? ''
  return style
}

/** Resolve the authored declarations that affect visibility on one device. */
export function componentVisibilityStyle(
  node: ComponentNode,
  device: ResponsiveDevice,
  raw: string | undefined,
) {
  const style = parseInlineStyle(raw)
  for (const [key, value] of Object.entries(getEffectiveStyle(node, device))) {
    const name = key.toLowerCase()
    if (name === 'display' || name === 'visibility' || name === 'content-visibility') {
      const important = /\s*!\s*important\s*$/i
      const priority = important.test(value)
      const inlinePriority = style.getPropertyPriority(name) === 'important'
      if (inlinePriority && !priority) continue
      if (
        raw &&
        node.responsiveStyles &&
        style.getPropertyValue(name) &&
        (inlinePriority || !priority)
      )
        continue
      style.setProperty(name, value.replace(important, ''), priority ? 'important' : '')
    }
  }
  return style
}

export const visibilityStyleProperties = ['display', 'visibility', 'content-visibility'] as const
export type VisibilityStyleProperty = (typeof visibilityStyleProperties)[number]
type VisibilityEffect =
  VisibilityStyleProperty | 'layer' | 'device' | 'attribute' | 'show' | undefined
export type AncestorVisibility = { blocked?: ComponentNode; hidden?: ComponentNode }

export function hasInlineVisibilityStyle(node: ComponentNode, property: VisibilityStyleProperty) {
  const raw = attribute(node, 'style')
  return !!raw && !!parseInlineStyle(raw).getPropertyValue(property)
}

export function visibilityEffect(
  node: ComponentNode,
  device: ResponsiveDevice,
  ignoreDeviceFlag = false,
): VisibilityEffect {
  if (node.hidden) return 'layer'
  if (attribute(node, 'hidden') !== undefined) return 'attribute'
  if (!ignoreDeviceFlag && Array.isArray(node.hiddenOn) && node.hiddenOn.includes(device))
    return 'device'
  const raw = attribute(node, 'style')
  if (!raw && !node.style && !node.responsiveStyles) return
  const style = componentVisibilityStyle(node, device, raw)
  if (style.display === 'none') return 'display'
  if (style.getPropertyValue('content-visibility') === 'hidden') return 'content-visibility'
  if (style.visibility === 'hidden' || style.visibility === 'collapse') return 'visibility'
  if (style.visibility === 'visible' || style.visibility === 'initial') return 'show'
}

export function visibilityForChildren(
  ancestors: AncestorVisibility,
  node: ComponentNode,
  effect: VisibilityEffect,
): AncestorVisibility {
  if (ancestors.blocked) return ancestors
  if (effect === 'show') return {}
  if (!effect) return ancestors
  return effect === 'visibility' ? { hidden: node } : { blocked: node }
}

export function inheritedVisibilitySource(ancestors: AncestorVisibility, effect: VisibilityEffect) {
  return ancestors.blocked ?? (effect === 'show' ? undefined : ancestors.hidden)
}

export function visibilityAlong(
  path: readonly ComponentNode[],
  device: ResponsiveDevice,
  ignoreTargetDeviceFlag = false,
): AncestorVisibility {
  let visibility: AncestorVisibility = {}
  const target = path.at(-1)
  for (const node of path) {
    const effect = visibilityEffect(node, device, ignoreTargetDeviceFlag && node === target)
    visibility = visibilityForChildren(visibility, node, effect)
    if (visibility.blocked) break
  }
  return visibility
}

/** Find the setting that keeps a component hidden even with its device flag enabled. */
export function deviceVisibilityBlocker(path: readonly ComponentNode[], device: ResponsiveDevice) {
  const { blocked, hidden } = visibilityAlong(path, device, true)
  return blocked ?? hidden
}

export function blockedBySettings(
  path: readonly ComponentNode[],
  device: ResponsiveDevice,
): boolean {
  return !!deviceVisibilityBlocker(path, device)
}

export function preserveDeviceVisibilityFocus(container: HTMLElement, id: string | null) {
  const active = container.ownerDocument.activeElement
  if (!(active instanceof HTMLInputElement) || !container.contains(active)) return
  if (active.closest<HTMLElement>('[data-visibility-node]')?.dataset.visibilityNode !== id) return
  const device = devices.find((key) => key === active.dataset.visibilityDevice)
  if (!device) return
  return () => focusDeviceVisibility(container, device, { preventScroll: true })
}

export function focusDeviceVisibility(
  container: HTMLElement,
  device: ResponsiveDevice,
  options?: FocusOptions,
): boolean {
  const field = container.querySelector<HTMLInputElement>(`[data-visibility-device="${device}"]`)
  if (!field || field.disabled || field.closest('[hidden],[inert]')) return false
  field.focus(options)
  return true
}

export function createDeviceVisibilityField(engine: Engine, node: ComponentNode, i18n?: I18n) {
  const english = (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() === 'en'
  function caption(key: keyof typeof captions): string {
    const catalogKey = devices.some((device) => device === key) ? 'device.' : 'visibility.'
    return uiText(i18n, catalogKey + key, captions[key][english ? 1 : 0])
  }

  const el = document.createElement('fieldset')
  el.dataset.visibilityNode = node.id
  el.className = 'sigil-device-visibility'
  el.style.cssText = 'margin:0 0 10px;min-inline-size:0;padding:0;border:0'
  const legend = document.createElement('legend')
  legend.className = 'sigil-field-label'
  legend.style.cssText = 'margin:0 0 6px;padding:0;font-weight:600'
  legend.textContent = caption('title')
  const options = document.createElement('div')
  options.className = 'sigil-device-visibility-options'
  options.style.cssText =
    'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,5em),1fr));gap:6px'
  const status = document.createElement('p')
  status.id = 'sigil-device-visibility-' + createId()
  status.className = 'sigil-muted'
  status.setAttribute('role', 'status')
  el.setAttribute('aria-describedby', status.id)
  el.append(legend, options, status)

  const events = new AbortController()
  const inputs = new Map<ResponsiveDevice, HTMLInputElement>()
  let affecting = new Set<string>()
  function refresh(path = findComponentPath(engine.getTree(), node.id)): void {
    affecting = new Set(path.map((part) => part.id))
    const current = path.at(-1)
    const locked = !current || path.some((part) => part.locked)
    for (const [device, input] of inputs) {
      input.checked = !!current && !current.hiddenOn?.includes(device)
      input.disabled = locked
      const label = input.parentElement!
      label.style.background = input.checked
        ? 'var(--sigil-color-accent-soft,rgba(79,70,229,.08))'
        : 'transparent'
      label.style.cursor = locked ? 'default' : 'pointer'
    }
    const blocked = devices.filter((device) => blockedBySettings(path, device))
    status.textContent = [
      locked ? caption('locked') : '',
      blocked.length
        ? caption('blocked').replace('{devices}', blocked.map(caption).join(english ? ', ' : '、'))
        : '',
    ]
      .filter(Boolean)
      .join(' ')
    status.hidden = !status.textContent
  }
  for (const device of devices) {
    const label = document.createElement('label')
    label.style.cssText =
      'display:flex;align-items:center;justify-content:center;gap:5px;box-sizing:border-box;' +
      'min-height:44px;min-width:0;padding:4px;overflow-wrap:anywhere;' +
      'border:1px solid var(--sigil-color-border-strong,#cbd5e1);border-radius:var(--sigil-radius-sm,6px)'
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.style.cssText = 'flex:none;margin:0;accent-color:var(--sigil-color-accent,#4f46e5)'
    input.dataset.visibilityDevice = device
    input.addEventListener(
      'change',
      () => {
        if (engine.getSelection() !== node.id || el.closest('[hidden],[inert]')) return
        const path = findComponentPath(engine.getTree(), node.id)
        const current = path.at(-1)
        if (!current || path.some((part) => part.locked)) return refresh(path)
        if (input.checked === !current.hiddenOn?.includes(device)) return
        const hiddenOn = devices.filter((key) =>
          key === device ? !input.checked : current.hiddenOn?.includes(key),
        )
        engine.update(node.id, { hiddenOn })
      },
      { signal: events.signal },
    )
    label.append(input, caption(device))
    options.append(label)
    inputs.set(device, input)
  }
  refresh()
  const unsubscribe = engine.subscribe((event) => {
    if (event.type !== 'patch' || event.patch.type === 'insert') return
    const patch = event.patch
    if (!affecting.has(patch.id)) return
    if (
      patch.type === 'update' &&
      !(
        'hiddenOn' in patch ||
        'locked' in patch ||
        'hidden' in patch ||
        patch.attrs ||
        patch.removeAttributes ||
        patch.style ||
        patch.responsiveStyles
      )
    )
      return
    refresh()
  })
  return {
    el,
    destroy() {
      events.abort()
      unsubscribe()
    },
  }
}
