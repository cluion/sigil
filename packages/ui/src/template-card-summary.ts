import {
  createTypeRegistry,
  getEffectiveStyle,
  mobileImageFallback,
  findResponsivePictureSource,
  readResponsiveImageSource,
  type ComponentNode,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { isOpaqueComponent } from './component-name.js'
import { hasDocumentChildren, pageDevices } from './component-path.js'
import { hiddenHeadingContent, visibleSectionDevices } from './layer-section.js'
import { attribute } from './link-destination.js'
import { galleryImageFilename } from './page-images.js'

export interface TemplateCardSummary {
  title: string
  detail: string
  image?: { desktop: string; tablet?: string; mobile?: string; alt: string }
}

const defaultRegistry = createTypeRegistry()
const nodeLimit = 160
const textBudget = 512
const nonPageTags = new Set('head canvas svg math object datalist audio video select'.split(' '))
const bodyTags = new Set('p figcaption blockquote li dt dd caption'.split(' '))
type Copy = { kind: 'heading' | 'body' | 'other'; text: string }

export interface SummaryVisibility {
  devices: typeof pageDevices
  textDevices: typeof pageDevices
}
const pageVisibility: SummaryVisibility = { devices: pageDevices, textDevices: pageDevices }
const hiddenVisibility: SummaryVisibility = { devices: [], textDevices: [] }

function visibleTextDevices(
  node: ComponentNode,
  devices: typeof pageDevices,
  inherited: typeof pageDevices,
) {
  if (
    !node.style?.visibility &&
    !node.responsiveStyles?.tablet?.visibility &&
    !node.responsiveStyles?.mobile?.visibility
  )
    return devices === inherited ? devices : devices.filter((device) => inherited.includes(device))
  return devices.filter((device) => {
    const value = getEffectiveStyle(node, device)
      .visibility?.replace(/\s*!\s*important\s*$/i, '')
      .trim()
      .toLowerCase()
    if (value === 'hidden' || value === 'collapse') return false
    if (value === 'visible' || value === 'initial') return true
    return inherited.includes(device)
  })
}

/** Display suppresses the entire branch. Descendants may override inherited text visibility. */
export function summaryVisibility(node: ComponentNode, parent = pageVisibility): SummaryVisibility {
  if (!parent.devices.length || hiddenHeadingContent(node)) return hiddenVisibility
  const devices = visibleSectionDevices(node, parent.devices)
  if (!devices.length) return hiddenVisibility
  const textDevices = visibleTextDevices(node, devices, parent.textDevices)
  return devices === parent.devices && textDevices === parent.textDevices
    ? parent
    : { devices, textDevices }
}

function excerpt(value: string, length: number): string {
  const clean = value.slice(0, textBudget).replace(/\s+/gu, ' ').trim()
  const points = [...clean]
  return points.length <= length
    ? clean
    : points
        .slice(0, length - 1)
        .join('')
        .trimEnd() + '…'
}

/** Read a bounded sample of the authored contents without invoking a block or image factory. */
export function templateCardSummary(
  root: ComponentNode,
  richText?: Pick<RichTextResolver, 'supports'>,
  registry: Pick<TypeRegistry, 'get'> = defaultRegistry,
  includeChild?: (child: ComponentNode, parent: ComponentNode) => boolean,
  parentVisibility = pageVisibility,
): TemplateCardSummary {
  return readTemplateCard(root, richText, registry, includeChild, parentVisibility)
}

export function templateCardContent(
  root: ComponentNode,
  richText?: Pick<RichTextResolver, 'supports'>,
  registry: Pick<TypeRegistry, 'get'> = defaultRegistry,
): { summary: TemplateCardSummary; terms: string[] } {
  const terms = new Set<string>()
  const summary = readTemplateCard(root, richText, registry, undefined, pageVisibility, terms)
  return { summary, terms: [...terms] }
}

function readTemplateCard(
  root: ComponentNode,
  richText: Pick<RichTextResolver, 'supports'> | undefined,
  registry: Pick<TypeRegistry, 'get'>,
  includeChild: ((child: ComponentNode, parent: ComponentNode) => boolean) | undefined,
  parentVisibility: SummaryVisibility,
  terms?: Set<string>,
): TemplateCardSummary {
  const copies: Copy[] = []
  let image: TemplateCardSummary['image']
  let remaining = nodeLimit
  function visit(
    node: ComponentNode,
    inherited: SummaryVisibility,
    group?: Copy,
    responsivePicture?: ComponentNode,
  ): void {
    remaining--
    const visibility = summaryVisibility(node, inherited)
    if (!visibility.devices.length || isOpaqueComponent(node, { richText })) return
    const tag = (node.tagName ?? registry.get(node.type)?.tagName ?? 'div').toLowerCase()
    const visible = visibility.textDevices
    if (tag === 'br') {
      if (visible.length && group && group.text.length < textBudget) group.text += ' '
      return
    }
    if (tag === 'img') {
      if (!visible.length) return
      const description = attribute(node, 'alt') ?? ''
      const alt = excerpt(description, 120)
      const desktop = attribute(node, 'src')?.trim()
      if (desktop && (!image || terms)) {
        const photo: NonNullable<TemplateCardSummary['image']> = { desktop, alt }
        for (const device of ['tablet', 'mobile'] as const) {
          const source = responsivePicture && findResponsivePictureSource(responsivePicture, device)
          const url = readResponsiveImageSource(source)?.url
          if (
            source &&
            visible.includes(device) &&
            url &&
            url !== desktop &&
            !richText?.supports(source)
          )
            photo[device] = url
        }
        image ??= photo
        if (terms) {
          if (alt) terms.add(excerpt(description, textBudget))
          for (const url of [photo.desktop, photo.tablet, photo.mobile]) {
            const filename = galleryImageFilename(url)
            if (filename) terms.add(filename)
          }
        }
      }
      if (group && alt && group.text.length < textBudget) group.text += ' ' + alt + ' '
      return
    }
    if (
      !hasDocumentChildren(tag) ||
      nonPageTags.has(tag) ||
      (tag === 'dialog' && attribute(node, 'open') === undefined)
    )
      return
    const closedDetails = tag === 'details' && attribute(node, 'open') === undefined
    const heading = /^h[1-6]$/.test(tag)
    const body = bodyTags.has(tag)
    const textElement =
      heading ||
      body ||
      tag === 'summary' ||
      tag === 'button' ||
      tag === 'a' ||
      node.type === 'text'
    const inheritedGroup = group
    if (heading || body || (!group && (textElement || (node.content && !closedDetails)))) {
      group = { kind: heading ? 'heading' : body ? 'body' : 'other', text: '' }
      copies.push(group)
    }
    if (visible.length && !closedDetails && group && node.content && group.text.length < textBudget)
      group.text += node.content.slice(0, textBudget - group.text.length)
    const picture = tag === 'picture' ? mobileImageFallback(node) : undefined
    for (const child of node.children ?? []) {
      if (remaining <= 0) break
      if (closedDetails && child.tagName?.toLowerCase() !== 'summary') {
        remaining--
        continue
      }
      if (!includeChild || includeChild(child, node))
        visit(
          child,
          visibility,
          textElement ? group : inheritedGroup,
          child === picture ? node : undefined,
        )
      if (closedDetails) break
    }
  }
  visit(root, parentVisibility)
  if (terms) {
    for (const { text } of copies) {
      const clean = text.replace(/\s+/gu, ' ').trim()
      if (clean) terms.add(clean)
    }
  }
  const snippets = copies
    .map(({ kind, text }) => ({ kind, text: excerpt(text, 120) }))
    .filter(({ text }) => text)
  const heading = snippets.find(({ kind }) => kind === 'heading')
  const first = heading ?? snippets.find(({ kind }) => kind === 'body') ?? snippets[0]
  const sourceTitle = first?.text || image?.alt || ''
  const title = excerpt(sourceTitle, 80)
  const distinct = snippets.filter(({ text }) => text !== sourceTitle && text !== title)
  const detail = distinct.find(({ kind }) => kind === 'body') ?? distinct[0]
  const caption = image?.alt ?? ''
  return {
    title,
    detail: detail?.text || (caption === sourceTitle || caption === title ? '' : caption),
    ...(image && { image }),
  }
}
