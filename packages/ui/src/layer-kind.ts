import {
  createTypeRegistry,
  type ComponentNode,
  type I18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { attribute } from './link-destination.js'

export const layerKinds = [
  'heading',
  'link',
  'button',
  'image',
  'text',
  'layout',
  'list',
  'embed',
  'other',
] as const
export type LayerKind = (typeof layerKinds)[number]

const labels: Record<LayerKind, string> = {
  heading: '標題',
  link: '連結',
  button: '按鈕',
  image: '圖片',
  text: '文字',
  layout: '版面',
  list: '清單',
  embed: '嵌入內容',
  other: '其他',
}

const native = createTypeRegistry()
const layouts = new Set(
  'address article aside body col colgroup details dialog div fieldset figure footer form header hgroup hr main nav section table tbody td tfoot th thead tr'.split(
    ' ',
  ),
)
const texts = new Set(
  'abbr b bdi bdo blockquote caption cite code data del dfn em figcaption i ins kbd label legend mark p pre q rp rt ruby s samp small span strong sub summary sup time u var'.split(
    ' ',
  ),
)
const lists = new Set('dl dt dd li menu ol ul'.split(' '))
const embeds = new Set('audio embed iframe object video'.split(' '))
const inputButtons = new Set(['button', 'submit', 'reset', 'image'])
const headingTag = /^h([1-6])$/
const roleKinds = new Map<string, LayerKind>([
  ['heading', 'heading'],
  ['link', 'link'],
  ['button', 'button'],
  ['img', 'image'],
  ['list', 'list'],
  ['listitem', 'list'],
])

export function layerKind(
  node: ComponentNode,
  richText?: Pick<RichTextResolver, 'supports'>,
): LayerKind {
  if (node.shortcode || node.type === 'shortcode') return 'embed'
  if (node.type === 'rich-text' || richText?.supports(node)) return 'text'
  const tag = (node.tagName ?? native.get(node.type)?.tagName ?? '').toLowerCase()
  return layerKindForTag(node, tag)
}

export function layerKindForTag(node: ComponentNode, tag: string): LayerKind {
  if (headingTag.test(tag)) return 'heading'
  if ((tag === 'a' || tag === 'area') && attribute(node, 'href') !== undefined) return 'link'
  if (
    tag === 'button' ||
    (tag === 'input' && inputButtons.has(attribute(node, 'type')?.toLowerCase() ?? ''))
  )
    return 'button'
  if (tag === 'img' || tag === 'picture') return 'image'
  if (lists.has(tag)) return 'list'
  if (embeds.has(tag)) return 'embed'
  // A generic host can declare a role even when its type has no built-in rendering entry.
  if (tag === 'div' || tag === 'span' || tag === 'a' || !tag || tag.includes('-')) {
    const role = roleKinds.get(attribute(node, 'role')?.trim().toLowerCase() ?? '')
    if (role) return role
  }
  if (layouts.has(tag)) return 'layout'
  if (texts.has(tag) || tag === 'a') return 'text'
  return 'other'
}

export function layerKindLabel(kind: LayerKind, i18n?: I18n): string {
  return uiText(i18n, 'layers.kind_' + kind, labels[kind])
}

export function layerResultKindLabel(node: ComponentNode, kind: LayerKind, i18n?: I18n): string {
  if (kind === 'heading') {
    const level = node.tagName?.toLowerCase().match(headingTag)?.[1]
    if (level)
      return uiText(i18n, 'layers.kind_heading_level', '標題 H{level}').replace('{level}', level)
    const rank = attribute(node, 'aria-level')?.trim()
    if (rank && /^\d+$/.test(rank)) {
      const value = Number(rank)
      if (value > 0 && Number.isSafeInteger(value)) {
        return uiText(i18n, 'layers.kind_aria_heading_level', '第 {level} 級標題').replace(
          '{level}',
          String(value),
        )
      }
    }
  }
  return layerKindLabel(kind, i18n)
}
