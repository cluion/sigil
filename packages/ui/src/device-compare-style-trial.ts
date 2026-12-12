import {
  findNode,
  getEffectiveStyle,
  mergeResponsiveStyles,
  mergeStyle,
  type ComponentNode,
  type Engine,
  type ResponsiveDevice,
  type Style,
} from '@cluion/sigil-core'
import { canEditComponentOnDevice } from './device-compare-target.js'

type StyleLayers = Pick<ComponentNode, 'style' | 'responsiveStyles'>
export type CompareStyleTrialResult = 'ok' | 'stale' | 'rejected' | 'overridden'

export interface CompareStyleTrialOptions {
  engine: Engine
  id: string
  expectedRoot: ComponentNode
  existingPreview?: StyleLayers
  accepts?(property: string, value: string): boolean
  preview(styles: StyleLayers | undefined): void
  onApplied(tree: ComponentNode, styles: StyleLayers): void
}

export function createComparedStyleTrial(
  options: CompareStyleTrialOptions & {
    property: string
    supports(node: ComponentNode): boolean
  },
) {
  const draft = createComparedStyleDeclarationsTrial(options)
  return {
    ...draft,
    stage: (device: ResponsiveDevice, value: string, read: () => string | undefined) =>
      draft.stage(device, options.property, value, read),
  }
}

export function createComparedStyleDeclarationsTrial(
  options: CompareStyleTrialOptions & {
    supports(node: ComponentNode): boolean
    appendDeclarations?: boolean
  },
) {
  const { engine, id } = options
  let expectedRoot = options.expectedRoot
  let node = findNode(expectedRoot, id)
  let existingPreview = options.existingPreview
  let pending = new Map<ResponsiveDevice, Style>()
  let original = false

  function editable(device: ResponsiveDevice): boolean {
    return (
      !!node &&
      engine.getTree() === expectedRoot &&
      options.supports(node) &&
      canEditComponentOnDevice(expectedRoot, id, device)
    )
  }

  function accepted(property: string, value: string): boolean {
    try {
      return options.accepts?.(property, value) !== false
    } catch {
      return false
    }
  }

  function makePatch(values: ReadonlyMap<ResponsiveDevice, Style>): StyleLayers {
    const patch: StyleLayers = {}
    for (const [device, style] of values) {
      if (device === 'desktop') patch.style = style
      else (patch.responsiveStyles ??= {})[device] = style
    }
    return patch
  }

  function layers(values?: ReadonlyMap<ResponsiveDevice, Style>): StyleLayers {
    if (!values?.size) return { style: node?.style, responsiveStyles: node?.responsiveStyles }
    const patch = makePatch(values)
    return {
      style: patch.style
        ? mergeStyle(node?.style, patch.style, options.appendDeclarations)
        : node?.style,
      responsiveStyles: patch.responsiveStyles
        ? mergeResponsiveStyles(
            node?.responsiveStyles,
            patch.responsiveStyles,
            options.appendDeclarations,
          )
        : node?.responsiveStyles,
    }
  }

  function project(values: ReadonlyMap<ResponsiveDevice, Style>) {
    options.preview(values.size ? layers(values) : existingPreview)
  }

  function valueFor(device: ResponsiveDevice, property: string) {
    return getEffectiveStyle(layers(original ? undefined : pending), device)[property]
  }

  function stage(
    device: ResponsiveDevice,
    property: string,
    value: string,
    read?: () => string | undefined,
  ): CompareStyleTrialResult {
    if (original) return 'rejected'
    if (!editable(device)) return 'stale'
    if (!accepted(property, value)) return 'rejected'
    if (engine.getTree() !== expectedRoot) return 'stale'
    if ((read ? read() : valueFor(device, property)) === value) return 'ok'
    const next = new Map(pending)
    const style = { ...next.get(device) }
    if (Object.hasOwn(style, property)) {
      delete style[property]
      if (Object.keys(style).length) next.set(device, style)
      else next.delete(device)
      if (read) project(next)
    }
    const inherited = read ? read() : getEffectiveStyle(layers(next), device)[property]
    if (inherited !== value) {
      next.set(device, { ...style, [property]: value })
      project(next)
    } else if (!read) project(next)
    if (read && read() !== value) {
      project(pending)
      return 'overridden'
    }
    pending = next
    return 'ok'
  }

  function stageDeclarations(
    device: ResponsiveDevice,
    values: Style,
    matches: () => boolean,
  ): CompareStyleTrialResult {
    const entries = Object.entries(values)
    if (original || !entries.length) return 'rejected'
    if (!editable(device)) return 'stale'
    if (entries.some(([property, value]) => !accepted(property, value))) return 'rejected'
    if (engine.getTree() !== expectedRoot) return 'stale'

    const next = new Map(pending)
    next.set(device, { ...next.get(device), ...values })
    let matched = false
    try {
      project(next)
      matched = matches()
    } finally {
      if (!matched) project(pending)
    }
    if (!matched) return 'overridden'
    pending = next
    return 'ok'
  }

  function apply(): CompareStyleTrialResult {
    if (original) return 'rejected'
    if (!pending.size || [...pending.keys()].some((device) => !editable(device))) return 'stale'
    for (const style of pending.values()) {
      if (Object.entries(style).some(([property, value]) => !accepted(property, value)))
        return 'rejected'
    }
    if (engine.getTree() !== expectedRoot) return 'stale'
    const patch = makePatch(pending)
    engine.batch(() =>
      engine.update(
        id,
        options.appendDeclarations ? { ...patch, appendStyleDeclarations: true } : patch,
      ),
    )
    const latest = engine.getTree()
    const current = findNode(latest, id)
    if (!current || latest === expectedRoot) return 'stale'
    node = current
    expectedRoot = latest
    existingPreview = { style: current.style, responsiveStyles: current.responsiveStyles }
    pending.clear()
    options.preview(existingPreview)
    options.onApplied(latest, existingPreview)
    return 'ok'
  }

  return {
    editable,
    refreshBaseline(tree: ComponentNode, styles: StyleLayers) {
      if (pending.size) return
      node = findNode(tree, id)
      expectedRoot = tree
      existingPreview = styles
    },
    valueFor,
    stage,
    stageDeclarations,
    apply,
    hasChanges: () => pending.size > 0,
    showingOriginal: () => original,
    showOriginal(show: boolean) {
      if (!pending.size || original === show) return
      original = show
      if (show) options.preview(existingPreview)
      else project(pending)
    },
    reset() {
      if (!pending.size) return
      pending.clear()
      original = false
      project(pending)
    },
  }
}
