import {
  createId,
  createTypeRegistry,
  findNode,
  getEffectiveStyle,
  isHiddenOnDevice,
  updateNode,
  type ComponentNode,
  type Engine,
  type ResponsiveDevice,
  type RichTextResolver,
  type Style,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { boxSides, isBoxSpacingDeclaration, type BoxProperty, type BoxSide } from './box-spacing.js'
import { inheritedStylePreview } from './canvas-style-preview.js'
import { findComponentPath, hasDocumentChildren } from './component-path.js'
import { acceptsFlowComponents } from './flow-container.js'
import { attribute } from './link-destination.js'

type RichText = Pick<RichTextResolver, 'supports'>
type SpacingValues = Record<BoxSide, number>
export const canvasSpacingSides = {
  top: ['top'],
  right: ['right'],
  bottom: ['bottom'],
  left: ['left'],
  vertical: ['top', 'bottom'],
  horizontal: ['right', 'left'],
  all: boxSides,
} as const satisfies Record<string, readonly BoxSide[]>
export type CanvasSpacingScope = keyof typeof canvasSpacingSides
const defaultRegistry = createTypeRegistry()
const noSpacingBox = new Set([
  'none',
  'contents',
  'table-row',
  'table-row-group',
  'table-column',
  'table-column-group',
  'table-header-group',
  'table-footer-group',
])

const inlineMarginBoxes = new Set(['img', 'input', 'button'])

export interface CanvasSpacingDraft {
  canInherit: boolean
  inheriting(): boolean
  inherit(enabled: boolean): boolean
  changed(): boolean
  comparing(): boolean
  compare(enabled: boolean): boolean
  checkpoint(): () => boolean
  values(): SpacingValues
  isProtected(side: BoxSide): boolean
  set(scope: CanvasSpacingScope, px: number): boolean
  valid(): boolean
  apply(): boolean
  destroy(): void
}

function tagOf(node: ComponentNode, registry: TypeRegistry): string {
  return (node.tagName ?? registry.get(node.type)?.tagName ?? 'div').toLowerCase()
}

function eligiblePath(
  path: ComponentNode[],
  device: ResponsiveDevice,
  richText: RichText | undefined,
  registry: TypeRegistry,
  property: BoxProperty,
): boolean {
  const target = path.at(-1)
  if (!target) return false
  const divider = tagOf(target, registry) === 'hr'
  if (property === 'padding' && !divider && !acceptsFlowComponents(target, richText, registry))
    return false
  for (const node of path) {
    const tag = tagOf(node, registry)
    if (
      node.locked ||
      isHiddenOnDevice(node, device) ||
      node.shortcode ||
      node.type === 'shortcode' ||
      node.type === 'rich-text' ||
      richText?.supports(node) ||
      attribute(node, 'hidden') !== undefined ||
      attribute(node, 'inert') !== undefined ||
      attribute(node, 'aria-hidden')?.trim().toLowerCase() === 'true' ||
      (!hasDocumentChildren(tag) &&
        !(node === target && (divider || (property === 'margin' && inlineMarginBoxes.has(tag)))))
    )
      return false
    if (!node.style && !node.responsiveStyles) continue
    const style = getEffectiveStyle(node, device)
    let display = ''
    let visibility = ''
    let contentVisibility = ''
    for (const [key, raw] of Object.entries(style)) {
      const name = key.toLowerCase()
      const value = raw.trim().toLowerCase()
      if (name === 'display') display = value
      if (name === 'visibility') visibility = value
      if (name === 'content-visibility') contentVisibility = value
    }
    if (
      display === 'none' ||
      (node === target && !supportsSpacingDisplay(display, property)) ||
      visibility === 'hidden' ||
      visibility === 'collapse' ||
      contentVisibility === 'hidden'
    )
      return false
  }
  return true
}

function supportsSpacingDisplay(display: string, property: BoxProperty) {
  return !noSpacingBox.has(display) && (property !== 'margin' || display !== 'table-cell')
}

export function canEditCanvasSpacing(
  root: ComponentNode,
  id: string,
  richText?: RichText,
  registry = defaultRegistry,
  device: ResponsiveDevice = 'desktop',
  property: BoxProperty = 'padding',
): boolean {
  return eligiblePath(findComponentPath(root, id), device, richText, registry, property)
}

/** Also check the actual frame, including host styles and ancestor visibility. */
export function hasCanvasSpacingBox(
  element: HTMLElement,
  property: BoxProperty = 'padding',
): boolean {
  const view = element.ownerDocument.defaultView
  if (!view || !element.isConnected || element.closest('[hidden], [inert]')) return false
  for (let parent: HTMLElement | null = element; parent; parent = parent.parentElement) {
    const style = view.getComputedStyle(parent)
    if (
      style.display === 'none' ||
      (parent === element &&
        (!supportsSpacingDisplay(style.display, property) ||
          (property === 'margin' &&
            style.display === 'inline' &&
            !inlineMarginBoxes.has(parent.localName)))) ||
      style.visibility === 'hidden' ||
      style.visibility === 'collapse' ||
      style.getPropertyValue('content-visibility') === 'hidden'
    )
      return false
    if (
      parent.localName === 'details' &&
      !parent.hasAttribute('open') &&
      parent !== element &&
      !Array.from(parent.children)
        .find((child) => child.localName === 'summary')
        ?.contains(element)
    )
      return false
  }
  return true
}

function samePresentation(node: ComponentNode, before: ComponentNode): boolean {
  return (
    node.id === before.id &&
    node.type === before.type &&
    node.tagName === before.tagName &&
    node.attributes === before.attributes &&
    node.className === before.className &&
    node.style === before.style &&
    node.responsiveStyles === before.responsiveStyles
  )
}

function readSpacing(element: HTMLElement, property: BoxProperty): SpacingValues | undefined {
  const computed = element.ownerDocument.defaultView!.getComputedStyle(element)
  const values: SpacingValues = { top: 0, right: 0, bottom: 0, left: 0 }
  for (const side of boxSides) {
    const raw = computed.getPropertyValue(property + '-' + side)
    if (!raw || raw === '0') continue
    const px = Number(raw.slice(0, -2))
    if (!raw.endsWith('px') || !Number.isFinite(px) || (property === 'padding' && px < 0)) return
    values[side] = px
  }
  return values
}

/** The first, zero-specificity important rule yields to all authored important rules. */
function protectedSides(
  element: HTMLElement,
  rule: CSSStyleRule,
  initial: SpacingValues,
  property: BoxProperty,
): Set<BoxSide> {
  const before = rule.style.cssText
  const signal = '--' + element.dataset.sigilAdjustingPadding
  try {
    rule.style.setProperty(signal, 'ready')
    for (const side of boxSides) {
      rule.style.setProperty(
        property + '-' + side,
        initial[side] === 1 ? '2px' : '1px',
        'important',
      )
    }
    const measured = readSpacing(element, property)
    // A DOM without CSSOM layout can only report inline declaration priorities.
    if (
      element.ownerDocument
        .defaultView!.getComputedStyle(element)
        .getPropertyValue(signal)
        .trim() !== 'ready'
    ) {
      const box = element.getBoundingClientRect()
      if (box.width || box.height) return new Set(boxSides)
      return new Set(
        boxSides.filter((side) =>
          ['all', property, property + '-' + side].some(
            (name) => element.style.getPropertyPriority(name) === 'important',
          ),
        ),
      )
    }
    return new Set(boxSides.filter((side) => measured?.[side] !== (initial[side] === 1 ? 2 : 1)))
  } finally {
    rule.style.cssText = before
  }
}

/** Reapplying model styles must preserve host overrides on untouched properties. */
export function keepsInlinePriority(
  element: HTMLElement,
  target: ComponentNode,
  device: ResponsiveDevice,
): boolean {
  const inline = element.style
  const important = Array.from(inline).filter(
    (key) => inline.getPropertyPriority(key) === 'important',
  )
  if (!important.length) return true
  const scratch = element.ownerDocument.createElement('div').style
  scratch.cssText = inline.cssText
  const model = getEffectiveStyle(target, device)
  for (const key of Object.keys(model)) scratch.removeProperty(key)
  for (const [key, value] of Object.entries(model)) scratch.setProperty(key, value)
  return important.every(
    (key) =>
      scratch.getPropertyPriority(key) === 'important' &&
      scratch.getPropertyValue(key) === inline.getPropertyValue(key),
  )
}

export function createCanvasSpacingDraft(
  engine: Engine,
  id: string,
  device: ResponsiveDevice,
  element: HTMLElement,
  options: {
    acceptsValue?: (value: string) => boolean
    richText?: RichText
    registry?: TypeRegistry
    property?: BoxProperty
  } = {},
): CanvasSpacingDraft | undefined {
  const registry = options.registry ?? defaultRegistry
  const property = options.property ?? 'padding'
  let checkedTree = engine.getTree()
  const path = findComponentPath(checkedTree, id)
  const target = path.at(-1)
  if (
    !target ||
    engine.getSelection() !== id ||
    element.dataset.sigilId !== id ||
    element.localName !== tagOf(target, registry) ||
    !eligiblePath(path, device, options.richText, registry, property) ||
    !hasCanvasSpacingBox(element, property)
  )
    return
  const doc = element.ownerDocument
  const frame = doc.defaultView!.frameElement
  const parent = element.parentElement
  const preview = doc.createElement('style')
  const marker = createId()
  const previousMarker = element.dataset.sigilAdjustingPadding
  function removePreview(): void {
    preview.remove()
    if (element.dataset.sigilAdjustingPadding !== marker) return
    if (previousMarker === undefined) delete element.dataset.sigilAdjustingPadding
    else element.dataset.sigilAdjustingPadding = previousMarker
  }
  element.dataset.sigilAdjustingPadding = marker
  let initial: SpacingValues
  let protectedAtStart: Set<BoxSide>
  let sheet: CSSStyleSheet
  let rule: CSSStyleRule
  try {
    const measured = readSpacing(element, property)
    if (!measured) {
      removePreview()
      return
    }
    initial = measured
    doc.head.prepend(preview)
    const mountedSheet = preview.sheet
    if (!mountedSheet) {
      removePreview()
      return
    }
    sheet = mountedSheet
    rule = sheet.cssRules[
      sheet.insertRule(':where([data-sigil-adjusting-padding="' + marker + '"]) {}')
    ] as CSSStyleRule
    protectedAtStart = protectedSides(element, rule, initial, property)
  } catch {
    removePreview()
    return
  }
  const values = { ...initial }
  const changed = () => boxSides.some((side) => initial[side] !== values[side])
  let comparing = false
  type Projection = NonNullable<ReturnType<typeof inheritedStylePreview>>
  let inherited: Projection | undefined
  const layer = (node: ComponentNode) =>
    device === 'desktop' ? node.style : node.responsiveStyles?.[device]
  const declarations = device === 'desktop' ? [] : Object.keys(layer(target) ?? {})
  const removable = declarations.filter((key) => isBoxSpacingDeclaration(key, property))
  const inheritUpdate =
    removable.length &&
    !protectedAtStart.size &&
    !declarations.some((key) => key.toLowerCase() === 'all')
      ? { responsiveStyles: { [device]: Object.fromEntries(removable.map((key) => [key, ''])) } }
      : undefined
  let active = true
  let applying = false
  const unsubscribe = engine.subscribe((event) => {
    if (!applying && event.type !== 'history' && !valid()) destroy()
  })

  function destroy(): void {
    if (!active) return
    active = false
    unsubscribe()
    restoreInheritance()
    removePreview()
  }

  function valid(): boolean {
    if (
      !active ||
      engine.getSelection() !== id ||
      !element.isConnected ||
      element.parentElement !== parent ||
      element.dataset.sigilId !== id ||
      element.dataset.sigilAdjustingPadding !== marker ||
      (inherited && !inherited.intact()) ||
      (frame && !frame.isConnected) ||
      !preview.isConnected ||
      !hasCanvasSpacingBox(element, property)
    )
      return false
    const root = engine.getTree()
    if (root !== checkedTree) {
      const live = findComponentPath(root, id)
      if (
        live.length !== path.length ||
        !eligiblePath(live, device, options.richText, registry, property) ||
        !live.every((node, index) => samePresentation(node, path[index]!))
      )
        return false
      checkedTree = root
    }
    return true
  }

  function accepts(css: string): boolean {
    try {
      return options.acceptsValue?.(css) ?? true
    } catch {
      return false
    }
  }

  function restoreInheritance() {
    if (!inherited) return
    const projection = inherited
    inherited = undefined
    projection.restore(findNode(engine.getTree(), id))
    sheet.disabled = false
  }

  function inherit(enabled: boolean): boolean {
    if (!valid() || comparing || !inheritUpdate) return false
    if (!enabled) {
      restoreInheritance()
      return true
    }
    if (inherited) return true
    const next = updateNode(target!, id, inheritUpdate)
    const projection = inheritedStylePreview(element, target!, next, device)
    if (!projection) return false
    sheet.disabled = true
    projection.show()
    if (readSpacing(element, property)) {
      inherited = projection
      return true
    }
    projection.restore(target!)
    sheet.disabled = false
    return false
  }

  function applyInheritance(): boolean {
    if (!inheritUpdate) return false
    restoreInheritance()
    try {
      if (!valid() || protectedSides(element, rule, initial, property).size) {
        inherit(true)
        return false
      }
      applying = true
      engine.update(id, inheritUpdate)
    } catch {
      inherit(true)
      return false
    } finally {
      applying = false
    }
    const live = findNode(engine.getTree(), id)
    if (!live || removable.some((key) => Object.hasOwn(layer(live) ?? {}, key))) {
      inherit(true)
      return false
    }
    destroy()
    return true
  }

  return {
    canInherit: !!inheritUpdate,
    inheriting: () => !!inherited,
    inherit,
    changed,
    comparing: () => comparing,
    compare(enabled) {
      if (!valid() || inherited || (enabled && !changed())) return false
      comparing = enabled
      sheet.disabled = enabled
      return true
    },
    checkpoint() {
      const saved = { ...values }
      const declarations = rule.style.cssText
      return () => {
        if (!valid() || inherited || comparing) return false
        rule.style.cssText = declarations
        Object.assign(values, saved)
        return true
      }
    },
    values: () =>
      (inherited && readSpacing(element, property)) || { ...(comparing ? initial : values) },
    isProtected: (side) => protectedAtStart.has(side),
    valid,
    destroy,
    set(scope, px) {
      if (
        !valid() ||
        inherited ||
        comparing ||
        !Object.hasOwn(canvasSpacingSides, scope) ||
        !Number.isFinite(px) ||
        (property === 'padding' && px < 0)
      )
        return false
      const sides: readonly BoxSide[] = canvasSpacingSides[scope]
      const changed = sides.filter((side) => px !== initial[side])
      const css = px + 'px'
      if (changed.some((side) => protectedAtStart.has(side)) || (changed.length && !accepts(css)))
        return false
      for (const side of sides) {
        const name = property + '-' + side
        if (px === initial[side]) rule.style.removeProperty(name)
        else rule.style.setProperty(name, css, 'important')
        values[side] = px
      }
      return true
    },
    apply() {
      if (!valid() || comparing) return false
      if (inherited) return applyInheritance()
      const changed = boxSides.filter((side) => initial[side] !== values[side])
      const patch: Style = {}
      for (const side of changed) {
        const name = property + '-' + side
        const css = values[side] + 'px'
        if (!accepts(css)) return false
        for (const old of Object.keys(layer(target) ?? {})) {
          if (old !== name && old.toLowerCase() === name) patch[old] = ''
        }
        patch[name] = css
      }
      if (changed.length) {
        if (!valid() || !keepsInlinePriority(element, target, device)) return false
        const sheet = preview.sheet
        if (!sheet) return false
        sheet.disabled = true
        try {
          const current = readSpacing(element, property)
          if (changed.some((side) => current?.[side] !== initial[side])) return false
          sheet.disabled = false
          const protectedNow = protectedSides(element, rule, initial, property)
          if (changed.some((side) => protectedNow.has(side))) return false
        } catch {
          return false
        } finally {
          sheet.disabled = false
        }
        applying = true
        try {
          engine.update(id, {
            ...(device === 'desktop'
              ? { style: patch }
              : { responsiveStyles: { [device]: patch } }),
            appendStyleDeclarations: true,
          })
        } catch {
          return false
        } finally {
          applying = false
        }
        const live = findComponentPath(engine.getTree(), id).at(-1)
        if (
          !live ||
          !changed.every((side) => layer(live)?.[property + '-' + side] === values[side] + 'px')
        )
          return false
      }
      destroy()
      return true
    },
  }
}
