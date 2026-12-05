import { getEffectiveStyle, type ComponentNode, type ResponsiveDevice } from '@cluion/sigil-core'
import { attribute } from './link-destination.js'

function sameProperty(a: CSSStyleDeclaration, b: CSSStyleDeclaration, key: string) {
  return (
    a.getPropertyValue(key) === b.getPropertyValue(key) &&
    a.getPropertyPriority(key) === b.getPropertyPriority(key)
  )
}

function mountedStyle(el: HTMLElement, node: ComponentNode, device: ResponsiveDevice) {
  const expected = el.ownerDocument.createElement('div').style
  expected.cssText = attribute(node, 'style') ?? ''
  const effective = getEffectiveStyle(node, device)
  for (const [key, value] of Object.entries(effective)) expected.setProperty(key, value)
  if (!('opacity' in effective)) expected.removeProperty('opacity')
  return expected
}

/** A paired link/image patch replaces the subtree; check any styles supplied only by its host. */
export function keepsStylesOnReplace(
  el: HTMLElement,
  node: ComponentNode,
  device: ResponsiveDevice,
) {
  return (
    el.style.cssText === mountedStyle(el, node, device).cssText &&
    el.className === (node.className || attribute(node, 'class') || '')
  )
}

/** Reproduce renderer declaration order so logical sizes, host CSS and intrinsic sizing still participate. */
export function inheritedStylePreview(
  el: HTMLElement,
  node: ComponentNode,
  next: ComponentNode,
  device: ResponsiveDevice,
  replacing = false,
) {
  const raw = el.getAttribute('style')
  const originalClass = el.className
  const snapshot = () => {
    const style = el.ownerDocument.createElement('div').style
    style.cssText = raw ?? ''
    return style
  }
  const original = snapshot()
  const current = getEffectiveStyle(node, device)
  const authored = el.ownerDocument.createElement('div').style
  function rendered(model: ComponentNode) {
    if (replacing) return mountedStyle(el, model, device)
    const scratch = snapshot()
    authored.cssText = attribute(model, 'style') ?? ''
    for (const key of Object.keys(current)) {
      const value = authored.getPropertyValue(key)
      if (value) scratch.setProperty(key, value, authored.getPropertyPriority(key))
      else scratch.removeProperty(key)
    }
    for (const [key, value] of Object.entries(getEffectiveStyle(model, device)))
      scratch.setProperty(key, value)
    return scratch
  }
  const replay = rendered(node)
  if (
    Array.from(new Set([...Array.from(original), ...Array.from(replay)])).some(
      (key) => !sameProperty(original, replay, key),
    )
  )
    return
  const projected = rendered(next)
  const projectedText = projected.cssText
  return {
    show() {
      el.style.cssText = projectedText
    },
    intact() {
      return el.style.cssText === projectedText && el.className === originalClass
    },
    atBaseline() {
      return el.getAttribute('style') === raw && el.className === originalClass
    },
    restore(live: ComponentNode | null) {
      const unchanged =
        !live || (live.style === node.style && live.responsiveStyles === node.responsiveStyles)
      if (unchanged && el.style.cssText === projectedText) {
        if (raw === null) el.removeAttribute('style')
        else el.setAttribute('style', raw)
        return
      }
      // Retain model updates and inline changes made by the host while the draft was open.
      const result = unchanged ? original : rendered(live!)
      for (const key of new Set([...Array.from(projected), ...Array.from(el.style)])) {
        if (!sameProperty(el.style, projected, key) && !sameProperty(el.style, result, key)) {
          result.removeProperty(key)
          result.setProperty(key, el.style.getPropertyValue(key), el.style.getPropertyPriority(key))
        }
      }
      el.style.cssText = result.cssText
    },
  }
}
