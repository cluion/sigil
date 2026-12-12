import {
  createId,
  findNode,
  updateNode,
  type ComponentNode,
  type ComponentUpdate,
  type Engine,
  type I18n,
  type ResponsiveDevice,
  type Style,
} from '@cluion/sigil-core'
import { hasCanvasSpacingBox, keepsInlinePriority } from './canvas-padding-draft.js'
import { inheritedStylePreview } from './canvas-style-preview.js'
import { canvasFrameViewport } from './canvas-visibility.js'

export interface CanvasLayoutEditorOptions {
  engine: Engine
  mount: HTMLElement
  element: HTMLElement
  device: ResponsiveDevice
  i18n?: I18n
  acceptsValue?: (value: string) => boolean
  canContinue(): boolean
  onClose(restoreFocus: boolean): void
  onPreview(): void
}

export interface CanvasLayoutEditor {
  form: HTMLFormElement
  readonly previewStatus?: string
  valid(): boolean
  close(restoreFocus?: boolean): void
  comparison: {
    available(): boolean
    readonly showingOriginal: boolean
    toggle(): boolean
  }
  changes?: { pending(): boolean; apply: HTMLButtonElement }
}

export function keepLayoutPreviewInFrame(element: Element) {
  const frame = element.ownerDocument
  const bottom = frame.documentElement.clientHeight
  const bounds = element.getBoundingClientRect()
  if (bounds.top >= 0 && bounds.bottom > bottom && bounds.height <= bottom) {
    frame.defaultView?.scrollBy({ top: Math.ceil(bounds.bottom - bottom), behavior: 'instant' })
  }
}

export function fitDockedLayoutPreview(
  viewport: HTMLElement,
  iframe: HTMLIFrameElement,
  guide: Element,
  selected: Element,
) {
  const frame = selected.ownerDocument
  const port = canvasFrameViewport(viewport, iframe, frame)
  const top = Math.max(0, port.top)
  const bottom = port.bottom
  const height = bottom - top
  if (height <= 0) return

  const item = selected.getBoundingClientRect()
  const context = guide === selected ? item : guide.getBoundingClientRect()
  const contextTop = Math.min(context.top, item.top)
  const contextBottom = Math.max(context.bottom, item.bottom)
  const showContext = contextBottom - contextTop <= height
  const start = showContext ? contextTop : item.top
  const end = showContext ? contextBottom : item.bottom

  let delta = 0
  if (end - start <= height) {
    if (start < top) delta = Math.floor(start - top)
    else if (end > bottom) delta = Math.ceil(end - bottom)
  } else if (end <= top || start >= bottom) {
    delta = Math.floor(start - top)
  }
  if (delta) frame.defaultView?.scrollBy({ top: delta, behavior: 'instant' })
}

// CSSOM rules used for previews don't fire DOM mutation or engine patch events.
const previewObservers = new WeakMap<HTMLElement, Set<() => void>>()

export function observeLayoutPreview(element: HTMLElement, listener: () => void) {
  const observers = previewObservers.get(element) ?? new Set<() => void>()
  observers.add(listener)
  previewObservers.set(element, observers)
  return () => observers.delete(listener)
}

export function createLayoutStylePreview<Property extends string>(
  options: Pick<CanvasLayoutEditorOptions, 'engine' | 'element' | 'device' | 'canContinue'>,
  probes: Record<Property, readonly string[]>,
  affected?: Partial<Record<Property, readonly string[]>>,
  inheritance?: Partial<Record<Property, readonly string[]>>,
) {
  const { engine, element, device } = options
  const id = element.dataset.sigilId
  const tree = engine.getTree()
  const target = id ? findNode(tree, id) : null
  if (!target || !options.canContinue() || !hasCanvasSpacingBox(element)) return
  const node = target
  const layer = (target: ComponentNode) =>
    device === 'desktop' ? target.style : target.responsiveStyles?.[device]
  const localStyle = layer(node) ?? {}
  const properties = Object.keys(probes) as Property[]
  const localNames = Object.keys(localStyle)
  const resetFields =
    device === 'desktop' || !inheritance
      ? []
      : properties.flatMap((property) => {
          const declarations = inheritance[property]
          if (!declarations) return []
          const names = localNames.filter((name) => declarations.includes(name.toLowerCase()))
          return names.length ? [{ property, names }] : []
        })
  let projected:
    (NonNullable<ReturnType<typeof inheritedStylePreview>> & { node: ComponentNode }) | undefined
  let suspendedRule: string | undefined

  const frame = element.ownerDocument
  const view = frame.defaultView!
  const css = frame.createElement('style')
  const token = createId()
  const previous = element.dataset.sigilLayoutPreview
  frame.head.prepend(css)
  let rule: CSSStyleRule
  try {
    const sheet = css.sheet
    if (!sheet) return
    rule = sheet.cssRules[
      sheet.insertRule(':where([data-sigil-layout-preview="' + token + '"]) {}')
    ] as CSSStyleRule
    element.dataset.sigilLayoutPreview = token
  } catch {
    return
  } finally {
    if (element.dataset.sigilLayoutPreview !== token) css.remove()
  }

  const read = (property: string) => view.getComputedStyle(element).getPropertyValue(property)
  function canPreview(property: Property) {
    const unchanged = new Map(
      (affected?.[property] ?? [property]).map((name) => [name, read(name)]),
    )
    try {
      return probes[property].some((value) => {
        rule.style.setProperty(property, value, 'important')
        for (const [name, before] of unchanged) {
          if (read(name) !== before) unchanged.delete(name)
        }
        return unchanged.size === 0
      })
    } finally {
      rule.style.removeProperty(property)
    }
  }

  const initial = Object.fromEntries(
    properties.map((property) => [property, read(property)]),
  ) as Record<Property, string>
  const protectedProperties = new Set(properties.filter((property) => !canPreview(property)))
  function valid() {
    return (
      engine.getTree() === tree &&
      element.isConnected &&
      element.dataset.sigilLayoutPreview === token &&
      css.isConnected &&
      (!projected || (suspendedRule === undefined ? projected.intact() : projected.atBaseline())) &&
      options.canContinue()
    )
  }
  function destroy() {
    restoreInheritance()
    css.remove()
    if (element.dataset.sigilLayoutPreview !== token) return
    if (previous === undefined) delete element.dataset.sigilLayoutPreview
    else element.dataset.sigilLayoutPreview = previous
  }
  function restoreInheritance() {
    if (!projected) return
    if (suspendedRule === undefined) projected.restore(findNode(engine.getTree(), node.id))
    projected = undefined
  }
  function show(values: Partial<Record<Property, string>>) {
    if (suspendedRule !== undefined) return
    restoreInheritance()
    // Clear the previous declarations before combining shorthand and longhand values.
    rule.style.cssText = ''
    for (const property of properties) {
      const value = values[property]
      if (value && !protectedProperties.has(property))
        rule.style.setProperty(property, value, 'important')
    }
    previewObservers.get(element)?.forEach((listener) => listener())
  }
  function applyPatch(patch: ComponentUpdate, matches: (style: Style) => boolean) {
    if (!keepsInlinePriority(element, updateNode(node, node.id, patch), device)) return 'protected'
    try {
      engine.update(node.id, patch)
    } catch {
      return 'failed'
    }
    const saved = findNode(engine.getTree(), node.id)
    return saved && matches(layer(saved) ?? {}) ? 'applied' : 'failed'
  }
  function editValues(changes: Partial<Record<Property, string>>, changed: readonly Property[]) {
    const values: Style = {}
    for (const name of changed) {
      for (const old of localNames) {
        if (old !== name && old.toLowerCase() === name) values[old] = ''
      }
      values[name] = changes[name]!
    }
    return values
  }
  function stylePatch(values: Style): ComponentUpdate {
    return {
      ...(device === 'desktop' ? { style: values } : { responsiveStyles: { [device]: values } }),
      appendStyleDeclarations: true,
    }
  }
  function apply(
    changes: Partial<Record<Property, string>>,
    createPatch?: (node: ComponentNode, device: ResponsiveDevice) => ComponentUpdate | undefined,
  ) {
    if (suspendedRule !== undefined || !valid()) return 'failed'
    show({})
    const changed = properties.filter((name) => !!changes[name])
    if (!changed.length) return 'failed'
    if (changed.some((name) => !canPreview(name))) return 'protected'
    const matches = (style: Style) => changed.every((name) => style[name] === changes[name])
    if (createPatch) {
      const patch = createPatch(node, device)
      return patch ? applyPatch(patch, matches) : 'failed'
    }
    return applyPatch(stylePatch(editValues(changes, changed)), matches)
  }

  function scopedReset(scope?: Property) {
    return scope === undefined
      ? resetFields
      : resetFields.filter(({ property }) => property === scope)
  }
  function inheritancePlan(scope?: Property, changes: Partial<Record<Property, string>> = {}) {
    const fields = scopedReset(scope)
    if (!fields.length || fields.some(({ property }) => !canPreview(property))) return
    const changed = properties.filter((name) => !!changes[name])
    if (changed.some((name) => !canPreview(name))) return
    const removed = [...new Set(fields.flatMap(({ names }) => names))]
    if (changed.some((name) => removed.some((old) => old.toLowerCase() === name))) return
    const cleared: Style = Object.fromEntries(removed.map((name) => [name, '']))
    const patch = stylePatch({ ...cleared, ...editValues(changes, changed) })
    return { patch, removed, changed }
  }
  function previewInheritance(scope?: Property, changes: Partial<Record<Property, string>> = {}) {
    if (suspendedRule !== undefined || !valid()) return false
    show({})
    const plan = inheritancePlan(scope, changes)
    if (!plan) return false
    const next = updateNode(node, node.id, plan.patch)
    const inheritance = inheritedStylePreview(element, node, next, device)
    if (!inheritance) return false
    projected = { ...inheritance, node: next }
    projected.show()
    return true
  }
  function applyInheritance(scope?: Property, changes: Partial<Record<Property, string>> = {}) {
    if (suspendedRule !== undefined || !valid()) return 'failed'
    show({})
    const plan = inheritancePlan(scope, changes)
    if (
      !plan ||
      !inheritedStylePreview(element, node, updateNode(node, node.id, plan.patch), device)
    )
      return 'protected'
    return applyPatch(
      plan.patch,
      (style) =>
        plan.removed.every((name) => !Object.hasOwn(style, name)) &&
        plan.changed.every((name) => style[name] === changes[name]),
    )
  }

  function projectStyles(changes: Partial<Record<Property, string>>) {
    const changed = properties.filter((name) => !!changes[name])
    const next =
      projected?.node ??
      (changed.length
        ? updateNode(node, node.id, stylePatch(editValues(changes, changed)))
        : undefined)
    if (next) return { style: next.style, responsiveStyles: next.responsiveStyles }
  }

  const comparison = {
    get showingOriginal() {
      return suspendedRule !== undefined
    },
    available() {
      return suspendedRule !== undefined || !!projected || rule.style.length > 0
    },
    toggle() {
      if (!valid() || !comparison.available()) return false
      if (suspendedRule === undefined) {
        suspendedRule = rule.style.cssText
        rule.style.cssText = ''
        projected?.restore(node)
      } else {
        rule.style.cssText = suspendedRule
        suspendedRule = undefined
        projected?.show()
      }
      keepLayoutPreviewInFrame(element)
      previewObservers.get(element)?.forEach((listener) => listener())
      return true
    },
  }

  return {
    initial,
    protectedProperties,
    localStyle,
    canInherit: resetFields.length > 0,
    inheritanceProtected: resetFields.some(({ property }) => protectedProperties.has(property)),
    canInheritScope(scope?: Property) {
      const fields = scopedReset(scope)
      return fields.length > 0 && fields.every(({ property }) => !protectedProperties.has(property))
    },
    valid,
    comparison,
    show,
    apply,
    previewInheritance,
    applyInheritance,
    projectStyles,
    destroy,
  }
}
