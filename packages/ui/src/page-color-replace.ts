import {
  getEffectiveStyle,
  getStyleSource,
  type ComponentNode,
  type Engine,
  type ResponsiveDevice,
  type Style,
} from '@cluion/sigil-core'
import { findComponentPath } from './component-path.js'
import { reusableColorKey } from './page-colors.js'
import {
  hasStyleTransferChildren,
  visitStyleComponents,
  type StyleTreeOptions,
} from './style-transfer-targets.js'
import { declarationSlots } from './style-transfer-values.js'

export interface PageColorOptions extends StyleTreeOptions {
  acceptsColorValue?: (color: string) => boolean
  acceptsStyleDeclaration?: (property: string, value: string) => boolean
}

interface ColorRange {
  start: number
  end: number
}

export interface PageColorUse {
  key: string
  id: string
  name: string
  path: string
  property: string
  value: string
  source: ResponsiveDevice
  locked: boolean
  count: number
  ranges: readonly ColorRange[]
}

export interface PageColorGroup {
  key: string
  value: string
  uses: PageColorUse[]
  rootId: string
  device: ResponsiveDevice
}

const colorProperty =
  /^(?:color|[a-z][\w-]*-color|background(?:-image)?|border(?:-(?:top|right|bottom|left|(?:block|inline)(?:-(?:start|end))?|image(?:-source)?))?|outline|box-shadow|text-shadow|text-decoration|text-emphasis|column-rule|fill|stroke|filter|backdrop-filter)$/i
const colorFunction = /^(?:rgba?|hsla?|hwb|(?:ok)?l(?:ab|ch)|color(?:-mix)?|device-cmyk)$/i
const containerFunction = /^(?:(?:repeating-)?(?:linear|radial|conic)-gradient|drop-shadow)$/i
const cssToken =
  /\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\])*(?:"|$)|'(?:\\[\s\S]|[^'\\])*(?:'|$)|#?(?:[-\w\u0080-\uFFFF]|\\(?:[0-9a-f]{1,6}\s?|[\s\S]))+|[()]/gi

interface ColorToken extends ColorRange {
  key: string
  value: string
}

function colorTokens(
  value: string,
  keyFor: (candidate: string) => string | undefined,
): ColorToken[] {
  const tokens: ColorToken[] = []
  const scanner = new RegExp(cssToken)
  // Scan a flat stream so strings, comments and nested dynamic functions remain opaque.
  const stack: { name: string; start: number; scan: boolean }[] = []
  function add(start: number, end: number) {
    const color = value.slice(start, end)
    const key = keyFor(color)
    if (key) tokens.push({ key, value: color, start, end })
  }
  for (let match = scanner.exec(value); match; match = scanner.exec(value)) {
    const word = match[0]
    const scan = stack.at(-1)?.scan ?? true
    if (word === ')') {
      const parent = stack.pop()
      if (!parent) return []
      if ((stack.at(-1)?.scan ?? true) && colorFunction.test(parent.name))
        add(parent.start, scanner.lastIndex)
    } else if (word === '(') {
      stack.push({ name: '', start: match.index, scan: false })
    } else if (value[scanner.lastIndex] === '(' && /^[-\w\\]/.test(word)) {
      scanner.lastIndex++
      stack.push({ name: word, start: match.index, scan: scan && containerFunction.test(word) })
    } else if (scan && /^(?:#[\da-f]+|[a-z]+)$/i.test(word)) {
      add(match.index, scanner.lastIndex)
    }
  }
  return stack.length ? [] : tokens
}

function propertyName(property: string): string {
  return property.toLowerCase().replace(/^-(?:webkit|moz)-/, '')
}

const important = /!\s*important\s*$/i

function maskedByReset(node: ComponentNode, device: ResponsiveDevice, style: Style): Set<string> {
  const masked = new Set<string>()
  let reset = false
  let masksImportant = false
  for (const [property, value] of Object.entries(style).reverse()) {
    if (property.toLowerCase() === 'all') {
      reset = true
      // A narrower layer cannot insert a declaration before an inherited CSSOM reset.
      masksImportant ||= important.test(value) || getStyleSource(node, device, property) !== device
    } else if (reset && (masksImportant || !important.test(value))) masked.add(property)
  }
  return masked
}

export function collectPageColorUses(
  root: ComponentNode,
  device: ResponsiveDevice,
  options: PageColorOptions = {},
): PageColorGroup[] {
  const groups = new Map<string, PageColorGroup>()
  const colors = new Map<string, string | undefined>()
  const values = new Map<string, ColorToken[]>()
  function keyFor(value: string) {
    if (!colors.has(value)) colors.set(value, reusableColorKey(value))
    return colors.get(value)
  }

  visitStyleComponents(root, options, (node, name, path, locked) => {
    const style = getEffectiveStyle(node, device)
    const masked = maskedByReset(node, device, style)
    for (const [property, value] of Object.entries(style)) {
      if (masked.has(property) || !colorProperty.test(propertyName(property))) continue
      const source = getStyleSource(node, device, property)
      if (!source) continue
      if (!values.has(value)) values.set(value, colorTokens(value, keyFor))
      const byColor = new Map<string, ColorToken[]>()
      for (const token of values.get(value)!) {
        const ranges = byColor.get(token.key)
        if (ranges) ranges.push(token)
        else byColor.set(token.key, [token])
      }
      for (const [key, ranges] of byColor) {
        let group = groups.get(key)
        if (!group) {
          group = { key, value: ranges[0]!.value, rootId: root.id, device, uses: [] }
          groups.set(key, group)
        }
        group.uses.push({
          key: JSON.stringify([node.id, property]),
          id: node.id,
          name,
          path,
          property,
          value,
          source,
          locked,
          count: ranges.length,
          ranges,
        })
      }
    }
  })
  return [...groups.values()]
}

export function previewPageColorValue(use: PageColorUse, replacement: string): string {
  let result = ''
  let offset = 0
  const color = replacement.trim()
  for (const range of use.ranges) {
    result += use.value.slice(offset, range.start) + color
    offset = range.end
  }
  return result + use.value.slice(offset)
}

export function validPageColorReplacement(
  group: PageColorGroup,
  replacement: string,
  options: PageColorOptions = {},
): boolean {
  const value = replacement.trim()
  const key = reusableColorKey(value)
  return !!key && key !== group.key && options.acceptsColorValue?.(value) !== false
}

export function firstRejectedPageColorDeclaration(
  group: PageColorGroup,
  selected: ReadonlySet<string>,
  replacement: string,
  options: PageColorOptions = {},
): PageColorUse | undefined {
  if (!options.acceptsStyleDeclaration) return
  const checked = new Map<string, Set<string>>()
  for (const use of group.uses) {
    if (use.locked || !selected.has(use.key)) continue
    const values = checked.get(use.property)
    if (values?.has(use.value)) continue
    if (!options.acceptsStyleDeclaration(use.property, previewPageColorValue(use, replacement)))
      return use
    if (values) values.add(use.value)
    else checked.set(use.property, new Set([use.value]))
  }
}

export function acceptsPageColorDeclarations(
  group: PageColorGroup,
  selected: ReadonlySet<string>,
  replacement: string,
  options: PageColorOptions = {},
): boolean {
  return !firstRejectedPageColorDeclaration(group, selected, replacement, options)
}

function overlaps(a: string, b: string) {
  const left = propertyName(a)
  const right = propertyName(b)
  const logicalBorder = /^border-(?:block|inline)(?:-|$)/
  const borderEdge = /^border(?:$|-(?:block|inline|top|right|bottom|left|width|style|color)(?:-|$))/
  if (
    (logicalBorder.test(left) || logicalBorder.test(right)) &&
    borderEdge.test(left) &&
    borderEdge.test(right)
  )
    return true
  if (
    ['column-rule', 'text-emphasis'].some(
      (base) =>
        (left === base && right.startsWith(base + '-')) ||
        (right === base && left.startsWith(base + '-')),
    )
  )
    return true
  const slots = declarationSlots(left)
  return declarationSlots(right).some((slot) => slots.includes(slot))
}

function replacementPatch(
  node: ComponentNode,
  device: ResponsiveDevice,
  uses: PageColorUse[],
  replacement: string,
): Style {
  const effective = getEffectiveStyle(node, device)
  const local = (device === 'desktop' ? node.style : node.responsiveStyles?.[device]) ?? {}
  const entries = Object.entries(effective)
  const masked = maskedByReset(node, device, effective)
  const edits = new Map<string, string>()
  for (const use of uses) {
    if (
      use.value === effective[use.property] &&
      use.source === getStyleSource(node, device, use.property) &&
      !masked.has(use.property)
    )
      edits.set(use.property, previewPageColorValue(use, replacement))
  }
  if (!edits.size) return {}
  const patch: Style = {}
  const lifted: string[] = []
  // A narrower override comes after its source. Replay later competing declarations
  // in order, including priorities, for both CSS output and CSSOM canvas writes.
  for (const [property, value] of entries) {
    if (Object.hasOwn(local, property)) continue
    if (edits.has(property) || lifted.some((prior) => overlaps(prior, property))) {
      patch[property] = edits.get(property) ?? value
      lifted.push(property)
    }
  }
  // The engine appends patches. Replaying the authored suffix retains its exact order.
  let replay = lifted.length > 0
  for (const [property, value] of Object.entries(local)) {
    if (edits.has(property)) replay = true
    if (replay) patch[property] = edits.get(property) ?? value
  }
  return patch
}

function selectedPageColorUses(
  root: ComponentNode,
  device: ResponsiveDevice,
  group: PageColorGroup,
  selected: ReadonlySet<string>,
  replacement: string,
  options: PageColorOptions,
): Map<string, PageColorUse[]> {
  const byId = new Map<string, PageColorUse[]>()
  if (
    !selected.size ||
    group.rootId !== root.id ||
    group.device !== device ||
    !validPageColorReplacement(group, replacement, options) ||
    !acceptsPageColorDeclarations(group, selected, replacement, options)
  )
    return byId
  for (const use of group.uses) {
    if (use.locked || !selected.has(use.key)) continue
    const uses = byId.get(use.id)
    if (uses) uses.push(use)
    else byId.set(use.id, [use])
  }
  return byId
}

/** Ordered declarations shared by the canvas preview and the batch write. */
export function collectPageColorReplacementUpdates(
  root: ComponentNode,
  device: ResponsiveDevice,
  group: PageColorGroup,
  selected: ReadonlySet<string>,
  replacement: string,
  options: PageColorOptions = {},
): Map<string, Style> {
  const byId = selectedPageColorUses(root, device, group, selected, replacement, options)
  const updates = new Map<string, Style>()
  if (!byId.size) return updates
  function visit(node: ComponentNode) {
    if (node.locked) return
    const uses = byId.get(node.id)
    if (uses) {
      const patch = replacementPatch(node, device, uses, replacement)
      if (Object.keys(patch).length) updates.set(node.id, patch)
    }
    if (hasStyleTransferChildren(node, options)) node.children!.forEach(visit)
  }
  visit(root)
  return updates
}

export function applyPageColorReplacement(
  engine: Engine,
  device: ResponsiveDevice,
  group: PageColorGroup,
  selected: ReadonlySet<string>,
  replacement: string,
  options: PageColorOptions = {},
): number {
  const root = engine.getTree()
  if (engine.updateStyles) {
    const updates = collectPageColorReplacementUpdates(
      root,
      device,
      group,
      selected,
      replacement,
      options,
    )
    return updates.size && engine.getTree() === root ? engine.updateStyles(updates, device) : 0
  }

  // Older hosts notify listeners after every write. Look up the current branch again.
  const byId = selectedPageColorUses(root, device, group, selected, replacement, options)
  if (!byId.size || engine.getTree() !== root) return 0
  const updates = new Map<string, Style>()
  engine.batch(() => {
    for (const [id, uses] of byId) {
      const current = engine.getTree()
      if (current.id !== group.rootId) break
      const path = findComponentPath(current, id)
      const node = path.at(-1)
      if (
        !node ||
        path.some((item) => item.locked) ||
        path.slice(0, -1).some((item) => !hasStyleTransferChildren(item, options))
      )
        continue
      const patch = replacementPatch(node, device, uses, replacement)
      if (!Object.keys(patch).length || engine.getTree() !== current) continue
      engine.update(id, {
        ...(device === 'desktop' ? { style: patch } : { responsiveStyles: { [device]: patch } }),
        appendStyleDeclarations: true,
      })
      updates.set(id, patch)
    }
  })
  let retained = 0
  function check(node: ComponentNode) {
    const patch = updates.get(node.id)
    const layer = device === 'desktop' ? node.style : node.responsiveStyles?.[device]
    if (patch && Object.entries(patch).every(([key, value]) => layer?.[key] === value)) retained++
    node.children?.forEach(check)
  }
  if (updates.size) check(engine.getTree())
  return retained
}
