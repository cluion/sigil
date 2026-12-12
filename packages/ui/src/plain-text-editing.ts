import { createId, type ComponentNode, type Style } from '@cluion/sigil-core'
import { attribute } from './link-destination.js'

export type PlainEditingMode = 'single' | 'list' | 'multiline'

const multilineTags = new Set(['blockquote', 'dd', 'div', 'figcaption', 'p', 'pre'])

const textContinuationAttributes = ['class', 'style', 'lang', 'dir']

export function continuePlainText(
  node: ComponentNode,
  tagName: 'li' | 'p',
  content: string,
): ComponentNode {
  const next: ComponentNode = { id: createId(), type: 'text', tagName, content }
  if (node.className !== undefined) next.className = node.className
  if (node.style) next.style = node.style
  if (node.responsiveStyles) next.responsiveStyles = node.responsiveStyles
  if (node.hiddenOn?.length) next.hiddenOn = [...node.hiddenOn]
  for (const [key, value] of Object.entries(node.attributes ?? {})) {
    if (textContinuationAttributes.includes(key.toLowerCase()))
      (next.attributes ??= {})[key] = value
  }
  return next
}

function sameDeclarations(left?: Style, right?: Style): boolean {
  if (left === right) return true
  const keys = Object.keys(left ?? {})
  const other = Object.keys(right ?? {})
  // Order is significant for overlapping shorthand and longhand declarations.
  return (
    keys.length === other.length &&
    keys.every((key, i) => key === other[i] && left![key] === right![key])
  )
}

function compatibleAttributes(left: ComponentNode, right: ComponentNode): boolean {
  if (!left.attributes && !right.attributes) return true
  const leftValues = new Map<string, string>()
  for (const [name, value] of Object.entries(left.attributes ?? {})) {
    const key = name.toLowerCase()
    if (!textContinuationAttributes.includes(key)) continue
    if (leftValues.has(key) && leftValues.get(key) !== value) return false
    leftValues.set(key, value)
  }
  const matching = new Set<string>()
  for (const [name, value] of Object.entries(right.attributes ?? {})) {
    const key = name.toLowerCase()
    if (!leftValues.has(key) || leftValues.get(key) !== value) return false
    matching.add(key)
  }
  return matching.size === leftValues.size
}

/** The continuation can be removed without losing authored attributes or presentation. */
export function canAbsorbPlainText(left: ComponentNode, right: ComponentNode): boolean {
  return (
    compatibleAttributes(left, right) &&
    (left.className ?? '') === (right.className ?? '') &&
    (left.hiddenOn ?? []).every((device) => right.hiddenOn?.includes(device)) &&
    (right.hiddenOn ?? []).every((device) => left.hiddenOn?.includes(device)) &&
    sameDeclarations(left.style, right.style) &&
    sameDeclarations(left.responsiveStyles?.tablet, right.responsiveStyles?.tablet) &&
    sameDeclarations(left.responsiveStyles?.mobile, right.responsiveStyles?.mobile)
  )
}

export function supportsMultilineDraft(element: HTMLElement, node: ComponentNode): boolean {
  if (node.type === 'button' || node.children?.length || !multilineTags.has(element.localName))
    return false
  if (element.localName === 'p' && element.parentElement?.localName === 'blockquote') return true
  const style = element.ownerDocument.defaultView?.getComputedStyle(element)
  const collapse = style?.getPropertyValue('white-space-collapse')
  if (collapse) return /^(preserve|preserve-breaks|break-spaces)$/.test(collapse)
  return /^(pre|pre-wrap|pre-line|break-spaces)$/.test(style?.whiteSpace ?? '')
}

/** Restore the canvas leaf's authored attributes when editing ends. */
function setPlainEditingAttributes(
  element: HTMLElement,
  node: ComponentNode,
  label: string,
  mode: PlainEditingMode = 'single',
) {
  function temporary(key: string, value: string, set: (value: string) => void) {
    const original = element.getAttribute(key)
    set(value)
    return (latest: ComponentNode | undefined) => {
      const current = attribute(latest, key)
      const restored = current === attribute(node, key) ? original : current
      if (restored == null) element.removeAttribute(key)
      else set(restored)
    }
  }
  const restore = [
    temporary('contenteditable', mode === 'single' ? 'true' : 'plaintext-only', (v) =>
      element.setAttribute('contenteditable', v),
    ),
    temporary('role', 'textbox', (v) => element.setAttribute('role', v)),
    temporary('aria-multiline', String(mode === 'multiline'), (v) =>
      element.setAttribute('aria-multiline', v),
    ),
    temporary(
      'enterkeyhint',
      mode === 'list' ? 'next' : mode === 'multiline' ? 'enter' : 'done',
      (v) => element.setAttribute('enterkeyhint', v),
    ),
  ]
  if (!element.hasAttribute('aria-label') && !element.hasAttribute('aria-labelledby'))
    restore.push(temporary('aria-label', label, (v) => element.setAttribute('aria-label', v)))
  return (latest: ComponentNode | undefined) => {
    for (const finish of restore) finish(latest)
  }
}

// Native buttons consume Space and cannot host a text caret consistently across browsers.
export function createPlainEditingSurface(
  original: HTMLElement,
  node: ComponentNode,
  label: string,
  mode: PlainEditingMode = 'single',
) {
  if (node.children?.length) {
    const text = original.firstChild!
    const element = original.ownerDocument.createElement('span')
    element.textContent = text.textContent
    element.setAttribute('contenteditable', 'plaintext-only')
    element.setAttribute('role', 'textbox')
    element.setAttribute('aria-label', label)
    element.setAttribute('aria-multiline', 'false')
    element.setAttribute('enterkeyhint', 'done')
    text.replaceWith(element)
    return {
      element,
      restore() {
        element.replaceWith(text)
      },
    }
  }
  if (original.localName !== 'button') {
    return {
      element: original,
      restore: setPlainEditingAttributes(original, node, label, mode),
    }
  }
  const surface = original.ownerDocument.createElement('span')
  surface.className = original.className
  surface.dataset.sigilId = node.id
  if (original.dataset.sigilSelected) surface.dataset.sigilSelected = original.dataset.sigilSelected
  surface.textContent = original.textContent
  surface.id = original.id
  surface.lang = original.lang
  if (original.dir) surface.dir = original.dir
  const computed = original.ownerDocument.defaultView?.getComputedStyle(original)
  if (computed) {
    for (const property of [
      'display',
      'box-sizing',
      'vertical-align',
      'margin',
      'padding',
      'border',
      'border-radius',
      'background',
      'color',
      'box-shadow',
      'font-family',
      'font-size',
      'font-weight',
      'font-style',
      'line-height',
      'letter-spacing',
      'text-align',
      'white-space',
      'text-wrap-mode',
      'text-wrap-style',
      'align-items',
      'align-content',
      'justify-content',
    ]) {
      surface.style.setProperty(property, computed.getPropertyValue(property))
    }
  }
  for (const property of Array.from(original.style)) {
    surface.style.setProperty(
      property,
      original.style.getPropertyValue(property),
      original.style.getPropertyPriority(property),
    )
  }
  if (computed && /^(block|inline|inline-block|flow-root)$/.test(computed.display)) {
    // A native button vertically centers its label inside the available content box.
    if (computed.display === 'inline') surface.style.display = 'inline-block'
    if (!computed.alignContent || computed.alignContent === 'normal')
      surface.style.alignContent = 'center'
  }
  const labelledBy = original.getAttribute('aria-labelledby')
  if (labelledBy) surface.setAttribute('aria-labelledby', labelledBy)
  setPlainEditingAttributes(surface, node, original.getAttribute('aria-label') || label)
  original.replaceWith(surface)
  return {
    element: surface,
    restore() {
      surface.replaceWith(original)
    },
  }
}
