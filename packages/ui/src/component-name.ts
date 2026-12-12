import {
  readResponsiveImageSource,
  type ComponentNode,
  type I18n,
  type ResponsiveDevice,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { hasDocumentChildren, pageDevices, visibleOnDevices } from './component-path.js'
import { uiText } from './i18n.js'
import { imageLinkLabel } from './image-link-label.js'
import { attribute } from './link-destination.js'

export { isValidComponentName } from '@cluion/sigil-core'

export interface ComponentDisplayNameOptions {
  root?: boolean
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
}

const textTags = new Set(
  'a button h1 h2 h3 h4 h5 h6 label li p summary figcaption legend'.split(' '),
)
export const inlineTextTags: ReadonlySet<string> = new Set(
  'a abbr b bdi bdo br cite code data del dfn em i img ins kbd mark q rp rt ruby s samp small span strong sub sup time u var wbr'.split(
    ' ',
  ),
)
const excerptLimit = 64
let graphemes: Intl.Segmenter | undefined

export function isOpaqueComponent(
  node: ComponentNode,
  options: ComponentDisplayNameOptions,
): boolean {
  return (
    !!node.shortcode ||
    node.type === 'shortcode' ||
    node.type === 'rich-text' ||
    !!options.richText?.supports(node)
  )
}

/** Whether inline descendants can contribute to the author's label for this component. */
export function componentNameUsesChildren(node: ComponentNode): boolean {
  if (node.name?.trim() || attribute(node, 'aria-label')?.trim()) return false
  const tag = node.tagName?.toLowerCase() ?? ''
  return (
    hasDocumentChildren(tag) &&
    (node.type === 'text' || node.type === 'button' || textTags.has(tag) || inlineTextTags.has(tag))
  )
}

function shorten(clean: string): string | undefined {
  if (clean.length <= excerptLimit) return
  let count = 0
  let end = 0
  const segments =
    typeof Intl.Segmenter === 'function'
      ? (graphemes ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' })).segment(clean)
      : clean
  for (const item of segments) {
    if (count++ === excerptLimit) return clean.slice(0, end).trimEnd() + '…'
    end += typeof item === 'string' ? item.length : item.segment.length
  }
}

export function componentContentExcerpt(
  node: ComponentNode,
  options: ComponentDisplayNameOptions = {},
): string {
  let text = ''
  let shortened: string | undefined
  function add(value: string | undefined): void {
    if (!value) return
    text = (text + value).replace(/\s+/gu, ' ').trimStart()
    shortened = shorten(text.trimEnd())
  }
  add(node.content)
  function append(child: ComponentNode, inherited: readonly ResponsiveDevice[]): void {
    const visible = visibleOnDevices(child, inherited)
    if (
      !visible.length ||
      attribute(child, 'hidden') !== undefined ||
      attribute(child, 'aria-hidden')?.trim().toLowerCase() === 'true' ||
      isOpaqueComponent(child, options)
    )
      return
    const tag = child.tagName?.toLowerCase() ?? (child.type === 'image' ? 'img' : '')
    if (tag === 'img') {
      const alt = attribute(child, 'alt')?.trim()
      if (alt) add(' ' + alt + ' ')
    } else if (tag === 'br') add(' ')
    else if (inlineTextTags.has(tag) || (!tag && child.type === 'text')) {
      add(child.content)
      appendChildren(child, visible)
    }
  }
  function appendChildren(parent: ComponentNode, visible: readonly ResponsiveDevice[]): void {
    for (const child of parent.children ?? []) {
      // Once the excerpt overflows, remaining descendants cannot contribute to its label.
      if (shortened !== undefined) break
      append(child, visible)
    }
  }
  const visible = visibleOnDevices(node)
  // A hidden layer still needs an identifiable name in the editor.
  appendChildren(node, visible.length ? visible : pageDevices)
  return shortened ?? text.trimEnd()
}

/** A display-only name shared by the canvas, component settings and document navigation. */
export function componentDisplayName(
  node: ComponentNode,
  options: ComponentDisplayNameOptions = {},
): string {
  const explicit = node.name?.trim() || attribute(node, 'aria-label')?.trim()
  if (explicit) return explicit
  const tag = node.tagName?.toLowerCase()
  const rich = isOpaqueComponent(node, options)
  if (!rich) {
    const image = tag === 'img' || (!tag && node.type === 'image')
    const alt = image ? attribute(node, 'alt')?.trim().replace(/\s+/gu, ' ') : undefined
    if (alt) return shorten(alt) ?? alt
    const text = componentNameUsesChildren(node) ? componentContentExcerpt(node, options) : ''
    if (text) return text
    const link = imageLinkLabel(node, options.i18n)
    if (link) return link
  }
  const id = attribute(node, 'id')?.trim()
  if (id) return id
  if (options.root) return uiText(options.i18n, 'path.page', '頁面')
  if (node.shortcode?.name) return 'sc:' + node.shortcode.name
  if (rich && !node.shortcode && node.type !== 'shortcode')
    return uiText(options.i18n, 'component.rich_text', '富文字')
  if (!rich && tag === 'picture' && node.attributes?.['data-mobile-picture'] === 'v1')
    return uiText(options.i18n, 'image.responsive_picture', '響應式圖片')
  if (!rich && tag === 'source' && node.attributes?.['data-mobile-image'] === 'v1')
    return readResponsiveImageSource(node)?.device === 'tablet'
      ? uiText(options.i18n, 'image.tablet_source', '平板圖源')
      : uiText(options.i18n, 'image.mobile_source', '手機圖源')
  if (tag === 'a') return uiText(options.i18n, 'component.link', '連結')
  if (tag === 'hr') return uiText(options.i18n, 'component.divider', '分隔線')
  if (tag === 'button' || node.type === 'button')
    return uiText(options.i18n, 'component.button', '按鈕')
  if (tag === 'img' || node.type === 'image') return uiText(options.i18n, 'inspector.image', '圖片')
  if (node.type === 'section') return uiText(options.i18n, 'move.section', '區段')
  if (node.type === 'column') return uiText(options.i18n, 'move.column', '欄')
  if (!tag && node.type === 'text') return uiText(options.i18n, 'component.text', '文字')
  return tag || node.type
}
