import type { ComponentNode, RichTextResolver, TypeRegistry } from '@cluion/sigil-core'
import { readReorderPhoto } from './album-order.js'
import { isOpaqueComponent } from './component-name.js'
import { hasDocumentChildren } from './component-path.js'
import { headingTextPart } from './layer-section.js'
import { attribute } from './link-destination.js'
import { galleryImageFilename } from './page-images.js'
import { highlightSearchText, normalizeSearchText, searchExcerpt } from './search-excerpt.js'
import { summaryVisibility, type SummaryVisibility } from './template-card-summary.js'

type Options = { richText?: Pick<RichTextResolver, 'supports'>; registry?: TypeRegistry }
export interface ReorderPhotoRow {
  imageId: string
  src: string
  lines: string[]
}

const nonText = new Set('head canvas svg math object datalist audio video select'.split(' '))
const paragraphs = new Set(
  'p div section li ul ol blockquote dl dt dd h1 h2 h3 h4 h5 h6'.split(' '),
)

function figureCaptionText(caption: ComponentNode, options: Options) {
  const parts: string[] = []
  function visit(node: ComponentNode, inherited?: SummaryVisibility) {
    const visibility = summaryVisibility(node, inherited)
    if (!visibility.devices.length || isOpaqueComponent(node, options)) return
    const tag = (node.tagName ?? options.registry?.get(node.type)?.tagName ?? '').toLowerCase()
    if (nonText.has(tag) || (!hasDocumentChildren(tag) && tag !== 'br' && tag !== 'img')) return
    const block = paragraphs.has(tag)
    if (block) parts.push(' ')
    if (visibility.textDevices.length) parts.push(headingTextPart(node, tag))
    if (hasDocumentChildren(tag)) for (const child of node.children ?? []) visit(child, visibility)
    if (block) parts.push(' ')
  }
  visit(caption)
  return parts.join('').replace(/\s+/gu, ' ').trim()
}

export function describeReorderPhoto(
  figure: ComponentNode,
  options: Options,
  t: (key: 'photo') => string,
): ReorderPhotoRow | null {
  const photo = readReorderPhoto(figure, options)
  if (!photo) return null
  const { image, caption } = photo
  const src = attribute(image, 'src')?.trim() ?? ''
  const lines = [
    ...new Set(
      [
        caption && figureCaptionText(caption, options),
        attribute(image, 'alt'),
        figure.name,
        attribute(figure, 'aria-label'),
        image.name,
        galleryImageFilename(src),
      ]
        .map((value) => value?.trim())
        .filter((value): value is string => !!value),
    ),
  ]
  if (!lines.length) lines.push(t('photo'))
  return { imageId: image.id, src, lines }
}

export function renderReorderPhotoLabel(doc: Document, photo: ReorderPhotoRow, terms: string[]) {
  const copy = doc.createElement('span')
  copy.className = 'sigil-reorder-photo-copy'
  const title = doc.createElement('span')
  title.dataset.reorderPhotoTitle = ''
  highlightSearchText(title, searchExcerpt(photo.lines[0]!, terms), terms)
  copy.append(title)
  const details = photo.lines.slice(1)
  if (details.length) {
    const detail = doc.createElement('span')
    detail.className = 'sigil-reorder-photo-detail'
    const needle = terms[0]
    if (needle) {
      const match = (line: string) => Number(normalizeSearchText(line).includes(needle))
      details.sort((a, b) => match(b) - match(a))
    }
    highlightSearchText(
      detail,
      details.map((line) => searchExcerpt(line, terms)).join(' · '),
      terms,
    )
    copy.append(detail)
  }
  return copy
}
