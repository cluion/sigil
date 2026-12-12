import type {
  ComponentNode,
  ResponsiveBreakpoint,
  ResponsiveDevice,
  SigilDoc,
  Style,
} from '../model/types.js'
import type { TypeRegistry } from '../model/registry.js'
import { createTypeRegistry } from '../model/registry.js'
import { getEffectiveStyle, RESPONSIVE_BREAKPOINT_WIDTHS } from '../model/responsive-style.js'
import { DEVICES } from '../model/device-visibility.js'
import { isManagedResponsiveImageSource } from '../model/mobile-image.js'
import { VISIBILITY_DISPLAY, scopeInlineDisplay } from '../model/visibility-style.js'
import { escapeHtml } from '../policy/index.js'
import type { SanitizeFn } from '../policy/index.js'
import type { ShortcodeResolver } from '../renderer/shortcode-resolver.js'
import type { RichTextResolver } from '../renderer/rich-text-resolver.js'
import { documentStyleMarkup } from './document-styles.js'
import { DATA_TABLE_READER_CSS } from './data-table-style.js'
import {
  INTERACTION_FEEDBACK_ATTRIBUTE,
  INTERACTION_FEEDBACK_CSS,
  INTERACTION_FEEDBACK_PREVIEW_ATTRIBUTE,
  isInteractionFeedback,
} from './interaction-feedback.js'
import {
  KEYBOARD_FOCUS_RING_ATTRIBUTE,
  KEYBOARD_FOCUS_RING_CSS,
  isKeyboardFocusRing,
} from './keyboard-focus-ring.js'

export type HtmlMode = 'static' | 'hydrated'

export interface ToHtmlOptions {
  registry?: TypeRegistry
  shortcodeResolver?: ShortcodeResolver
  richTextResolver?: RichTextResolver
  sanitize?: SanitizeFn
  mode?: HtmlMode
}

const VOID = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
])

const SKIP_ATTR = new Set([
  'data-sigil-id',
  'data-sigil-r',
  'data-sigil-hide',
  'data-shortcode',
  'data-props',
  INTERACTION_FEEDBACK_PREVIEW_ATTRIBUTE,
])

const BREAKPOINTS: ResponsiveBreakpoint[] = ['tablet', 'mobile']
const CSS_PROPERTY = /^(?:--[A-Za-z0-9_-]+|-?[A-Za-z][A-Za-z0-9-]*)$/
const { mobile, tablet } = RESPONSIVE_BREAKPOINT_WIDTHS
const deviceRanges = {
  desktop: `(width > ${tablet}px)`,
  tablet: `(${mobile}px < width <= ${tablet}px)`,
  mobile: `(width <= ${mobile}px)`,
}

interface ResponsiveOutput {
  keys: Map<ComponentNode, string>
  css: string
  hasDataTable: boolean
  hasKeyboardFocusRing: boolean
  hasInteractionFeedback: boolean
}

/**
 * 把 SigilDoc 樹序列化成 HTML 字串
 *
 * static 展開 shortcode
 * hydrated 保留 hydrate host
 */
export function toHTML(doc: SigilDoc, opts: ToHtmlOptions = {}): string {
  const { styles, html } = toHTMLParts(doc, opts)
  return styles + html
}

/** Serialize head styles separately from the page content for standalone HTML documents. */
export function toHTMLParts(
  doc: SigilDoc,
  opts: ToHtmlOptions = {},
): { styles: string; html: string } {
  const registry = opts.registry ?? createTypeRegistry()
  const mode = opts.mode ?? 'static'
  const sheets = doc.stylesheets?.filter((sheet) => sheet.rules.trim())
  const responsive = createResponsiveOutput(doc.root, !!sheets?.length)
  const html = renderNode(
    doc.root,
    registry,
    opts.shortcodeResolver,
    opts.richTextResolver,
    opts.sanitize,
    mode,
    responsive.keys,
  )
  const generated = responsive.css ? `<style data-sigil-responsive>${responsive.css}</style>` : ''
  const styles =
    (responsive.hasDataTable
      ? `<style data-sigil-data-table>${DATA_TABLE_READER_CSS}</style>`
      : '') +
    (responsive.hasInteractionFeedback
      ? `<style data-sigil-interaction-feedback>${INTERACTION_FEEDBACK_CSS}</style>`
      : '') +
    generated +
    (sheets
      ?.map((sheet, index) => documentStyleMarkup(sheet, index, responsive.keys.size > 0))
      .join('') ?? '') +
    (responsive.hasKeyboardFocusRing
      ? `<style data-sigil-keyboard-focus-ring>${KEYBOARD_FOCUS_RING_CSS}</style>`
      : '')
  return { styles, html }
}

function renderNode(
  node: ComponentNode,
  registry: TypeRegistry,
  shortcodeResolver: ShortcodeResolver | undefined,
  richTextResolver: RichTextResolver | undefined,
  sanitize: SanitizeFn | undefined,
  mode: HtmlMode,
  responsiveKeys: Map<ComponentNode, string>,
): string {
  if (node.shortcode) {
    const tmpl = shortcodeResolver?.renderStatic?.(node) ?? ''
    let inner = tmpl
    if (node.children?.length) {
      const childrenHtml = node.children
        .map((c) =>
          renderNode(
            c,
            registry,
            shortcodeResolver,
            richTextResolver,
            sanitize,
            mode,
            responsiveKeys,
          ),
        )
        .join('')
      inner = tmpl.replace(/<slot\b[^>]*>[\s\S]*?<\/slot>|<slot\b[^>]*\/>/, childrenHtml)
    }
    if (mode === 'hydrated') {
      const props = JSON.stringify(node.shortcode.props)
      const parts = [
        `<div data-sigil-id="${escapeHtml(node.id)}"`,
        ` data-shortcode="${escapeHtml(node.shortcode.name)}"`,
        ` data-props="${escapeHtml(props)}"`,
      ]
      appendPresentationAttributes(parts, node, responsiveKeys.get(node))
      parts.push('>', inner, '</div>')
      return parts.join('')
    }
    if (needsStaticShortcodeHost(node, responsiveKeys.get(node))) {
      const parts = ['<div']
      appendPresentationAttributes(parts, node, responsiveKeys.get(node))
      parts.push('>', inner, '</div>')
      return parts.join('')
    }
    return inner
  }

  const tag = node.tagName ?? registry.get(node.type)?.tagName ?? 'div'
  const parts: string[] = ['<', tag]
  appendPresentationAttributes(parts, node, responsiveKeys.get(node))
  if (isManagedResponsiveImageSource(node)) parts.push(' hidden')

  if (VOID.has(tag)) {
    parts.push('>')
    return parts.join('')
  }

  parts.push('>')
  if (richTextResolver?.supports(node)) {
    const markup = richTextResolver.read(node)
    parts.push(sanitize ? sanitize(markup) : escapeHtml(markup))
  } else if (node.content !== undefined) {
    parts.push(escapeHtml(node.content))
  }
  if (node.children) {
    for (const c of node.children) {
      parts.push(
        renderNode(
          c,
          registry,
          shortcodeResolver,
          richTextResolver,
          sanitize,
          mode,
          responsiveKeys,
        ),
      )
    }
  }
  parts.push('</', tag, '>')
  return parts.join('')
}

function appendPresentationAttributes(
  parts: string[],
  node: ComponentNode,
  responsiveKey: string | undefined,
): void {
  const devices = node.hiddenOn
  const hiddenOn = devices?.length ? DEVICES.filter((device) => devices.includes(device)) : []
  let rawStyle: string | undefined
  if (node.attributes) {
    for (const [key, value] of Object.entries(node.attributes)) {
      if (SKIP_ATTR.has(key.toLowerCase())) continue
      if (key.toLowerCase() === 'style' && (node.hidden || hiddenOn.length)) {
        rawStyle = node.hidden ? value : scopeInlineDisplay(value)
        continue
      }
      parts.push(' ', key, '="', escapeHtml(value), '"')
    }
  }
  if (responsiveKey) parts.push(' data-sigil-r="', responsiveKey, '"')
  if (hiddenOn.length) parts.push(' data-sigil-hide="', hiddenOn.join(' '), '"')
  if (node.className) parts.push(' class="', escapeHtml(node.className), '"')

  const style: Style = responsiveKey ? {} : { ...node.style }
  if (node.hidden) {
    delete style.display
    style.display = 'none!important'
  }
  const css = [
    rawStyle && escapeHtml(rawStyle),
    serializeInlineDeclarations(style, !node.hidden && !!hiddenOn.length),
  ]
    .filter(Boolean)
    .join(';')
  if (css) parts.push(' style="', css, '"')
}

function needsStaticShortcodeHost(node: ComponentNode, responsiveKey: string | undefined): boolean {
  return Boolean(
    responsiveKey ||
    node.className ||
    node.hidden ||
    node.hiddenOn?.length ||
    Object.keys(node.attributes ?? {}).some((key) => !SKIP_ATTR.has(key.toLowerCase())) ||
    Object.keys(node.style ?? {}).length,
  )
}

function createResponsiveOutput(root: ComponentNode, hasDocumentStyles: boolean): ResponsiveOutput {
  const keys = new Map<ComponentNode, string>()
  let hasDataTable = false
  let hasKeyboardFocusRing = false
  let hasInteractionFeedback = false
  const selectors = new Map<string, string>()
  const cssRules: string[] = []
  const mediaRules: Record<ResponsiveBreakpoint, string[]> = { tablet: [], mobile: [] }
  const hiddenDevices = new Set<ResponsiveDevice>()
  const componentRules = new Map<string, string[]>()
  walk(root, (node) => {
    if (node.attributes && !(hasKeyboardFocusRing && hasInteractionFeedback)) {
      for (const [name, value] of Object.entries(node.attributes)) {
        const key = name.toLowerCase()
        hasKeyboardFocusRing ||= key === KEYBOARD_FOCUS_RING_ATTRIBUTE && isKeyboardFocusRing(value)
        hasInteractionFeedback ||=
          key === INTERACTION_FEEDBACK_ATTRIBUTE && isInteractionFeedback(value)
      }
    }
    if (
      !hasDataTable &&
      node.attributes?.['data-table-block'] === 'v1' &&
      node.tagName?.toLowerCase() === 'div' &&
      node.children?.some((child) => child.tagName?.toLowerCase() === 'table')
    )
      hasDataTable = true
    for (const device of node.hiddenOn ?? []) hiddenDevices.add(device)
    if (!node.responsiveStyles) return
    const tablet = serializeDeclarations(node.responsiveStyles.tablet)
    const mobile = serializeDeclarations(node.responsiveStyles.mobile)
    if (!tablet && !mobile) return
    const desktop = serializeDeclarations(node.style)
    const signature = JSON.stringify([desktop, tablet, mobile])
    let key = selectors.get(signature)
    if (!key) {
      key = responsiveKey(signature)
      selectors.set(signature, key)
      const selector = `[data-sigil-r="${key}"]`
      if (hasDocumentStyles) {
        for (const device of DEVICES) {
          const declarations = serializeDeclarations(getEffectiveStyle(node, device))
          if (!declarations) continue
          const rules = componentRules.get(device) ?? []
          rules.push(`${selector}{${declarations}}`)
          componentRules.set(device, rules)
        }
      } else {
        if (desktop) cssRules.push(`${selector}{${desktop}}`)
        if (tablet) mediaRules.tablet.push(`${selector}{${tablet}}`)
        if (mobile) mediaRules.mobile.push(`${selector}{${mobile}}`)
      }
    }
    keys.set(node, key)
  })

  for (const breakpoint of BREAKPOINTS) {
    const rules = mediaRules[breakpoint]
    if (rules.length) {
      cssRules.push(
        `@media (max-width:${RESPONSIVE_BREAKPOINT_WIDTHS[breakpoint]}px){${rules.join('')}}`,
      )
    }
  }

  const visibilityRules = DEVICES.filter((device) => hiddenDevices.has(device)).map(
    (device) =>
      `@media ${deviceRanges[device]}{[data-sigil-hide~="${device}"]{display:none!important;${VISIBILITY_DISPLAY}:none!important}}`,
  )
  if (visibilityRules.length)
    cssRules.push(`@layer sigil-device-visibility{${visibilityRules.join('')}}`)
  if (componentRules.size) {
    const componentCSS = DEVICES.flatMap((device) => {
      const rules = componentRules.get(device)
      return rules ? [`@media ${deviceRanges[device]}{${rules.join('')}}`] : []
    }).join('')
    // Normal component declarations win outside the document layer. Important ones win in its preceding layer.
    if (/!\s*important\b/i.test(componentCSS))
      cssRules.push(`@layer sigil-component-important{${componentCSS}}`)
    cssRules.push(componentCSS)
  }

  return {
    keys,
    css: cssRules.join(''),
    hasDataTable,
    hasKeyboardFocusRing,
    hasInteractionFeedback,
  }
}

// 用樣式內容產生穩定的 64 位識別碼，供多份匯出片段共用同一頁。
function responsiveKey(signature: string): string {
  let hash = 0xcbf29ce484222325n
  for (let i = 0; i < signature.length; i++) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(signature.charCodeAt(i))) * 0x100000001b3n)
  }
  return `r${hash.toString(36)}`
}

function serializeDeclarations(style: Style | undefined): string {
  if (!style) return ''
  const declarations: string[] = []
  for (const [property, value] of Object.entries(style)) {
    if (!CSS_PROPERTY.test(property) || value === '') continue
    declarations.push(`${property}:${escapeCssValue(value)}`)
  }
  return declarations.join(';')
}

function serializeInlineDeclarations(style: Style, deviceVisibility: boolean): string {
  const declarations: string[] = []
  for (const [property, value] of Object.entries(style)) {
    if (!CSS_PROPERTY.test(property) || value === '') continue
    const declaration = `${property}:${value}`
    declarations.push(escapeHtml(deviceVisibility ? scopeInlineDisplay(declaration) : declaration))
  }
  return declarations.join(';')
}

function escapeCssValue(value: string): string {
  return value.replace(/[\\<>{};]/g, (char) => `\\${char.codePointAt(0)!.toString(16)} `)
}

function walk(node: ComponentNode, visit: (node: ComponentNode) => void): void {
  visit(node)
  for (const child of node.children ?? []) walk(child, visit)
}
