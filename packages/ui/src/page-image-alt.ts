import {
  createTypeRegistry,
  findNode,
  getEffectiveStyle,
  type ResponsiveDevice,
  type ComponentNode,
  type Engine,
  type I18n,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { hasDocumentChildren, pageDevices as devices, visibleOnDevices } from './component-path.js'
import { uiText } from './i18n.js'
import { imageLinkLabel } from './image-link-label.js'
import { attribute, attributeKey } from './link-destination.js'

export interface PageImageAltOptions {
  i18n?: I18n
  registry?: TypeRegistry
  richText?: Pick<RichTextResolver, 'supports'>
  acceptsImageAttribute?: (name: 'src' | 'alt', value: string) => boolean
}

export type PageImageAltStatus =
  'missing' | 'blank' | 'decorative' | 'described' | 'needs-name' | 'other-name'
export type PageImageAltResult = 'updated' | 'unchanged' | 'stale' | 'locked' | 'invalid'

interface PictureSource {
  srcset: string
  media?: string
  sizes?: string
  type?: string
}

export interface PageImageAlt {
  id: string
  name: string
  path: string
  sourceLabel: string
  src: string | undefined
  srcset: string | undefined
  sizes: string | undefined
  pictureSources: readonly PictureSource[]
  alt: string | undefined
  status: PageImageAltStatus
  locked: boolean
  /** Removing this image's description would leave its native link or button without a known name. */
  nameRequired: boolean
  /** An authored ARIA name or title would still expose the image if its alt were empty. */
  hasOtherName: boolean
}

const defaultRegistry = createTypeRegistry()
const noSources: readonly PictureSource[] = []

function nativeTag(node: ComponentNode, options: PageImageAltOptions): string {
  return (
    node.tagName ??
    (options.registry ?? defaultRegistry).get(node.type)?.tagName ??
    'div'
  ).toLowerCase()
}

function managed(node: ComponentNode, options: PageImageAltOptions): boolean {
  return !!(
    node.shortcode ||
    node.type === 'shortcode' ||
    node.type === 'rich-text' ||
    options.richText?.supports(node)
  )
}

function sourceName(src: string | undefined, responsive: boolean, i18n?: I18n): string {
  const value = src?.trim()
  if (!value)
    return responsive
      ? uiText(i18n, 'page_image_alt.srcset', '響應式圖片來源')
      : uiText(i18n, 'page_image_alt.no_source', '未提供圖片來源')
  if (/^data:/i.test(value)) return uiText(i18n, 'inspector.embedded_image', '已嵌入圖片')
  if (/^blob:/i.test(value)) return uiText(i18n, 'page_image_alt.blob', '暫存圖片')
  let file: string
  try {
    const url = new URL(value, 'https://example.invalid/')
    file =
      url.pathname.split('/').at(-1) || (url.hostname === 'example.invalid' ? '/' : url.hostname)
  } catch {
    file = value.split(/[?#]/, 1)[0]!.split('/').at(-1) || '/'
  }
  try {
    file = decodeURIComponent(file)
  } catch {
    // Keep malformed percent escapes as they were authored.
  }
  return Array.from(file).slice(0, 96).join('')
}

function layerName(node: ComponentNode, tag: string, root: boolean, i18n?: I18n): string {
  const name =
    node.name?.trim() || attribute(node, 'aria-label')?.trim() || attribute(node, 'id')?.trim()
  if (name) return name
  if (tag === 'img') return uiText(i18n, 'inspector.image', '圖片')
  if (root) return uiText(i18n, 'path.page', '頁面')
  if (node.type === 'section')
    return imageLinkLabel(node, i18n) ?? uiText(i18n, 'move.section', '區段')
  if (node.type === 'column') return uiText(i18n, 'move.column', '欄')
  return tag
}

function status(alt: string | undefined): PageImageAltStatus {
  if (alt === undefined) return 'missing'
  if (alt === '') return 'decorative'
  return alt.trim() ? 'described' : 'blank'
}

function visibleDevices(
  node: ComponentNode,
  inherited: readonly ResponsiveDevice[],
): readonly ResponsiveDevice[] {
  if (
    !inherited.length ||
    node.hidden ||
    attribute(node, 'hidden') !== undefined ||
    attribute(node, 'inert') !== undefined ||
    attribute(node, 'aria-hidden')?.trim().toLowerCase() === 'true'
  )
    return []
  const inline = attribute(node, 'style')
  if (
    inline &&
    /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse)|content-visibility\s*:\s*hidden)\s*(?:!\s*important\s*)?(?:;|$)/i.test(
      inline,
    )
  )
    return []
  const visible = visibleOnDevices(node, inherited)
  if (!node.style && !node.responsiveStyles) return visible
  return visible.filter(
    (device) =>
      !Object.entries(getEffectiveStyle(node, device)).some(([key, value]) =>
        /^(?:display:none|visibility:(?:hidden|collapse)|content-visibility:hidden)$/i.test(
          key + ':' + value.replace(/\s*!\s*important\s*$/i, '').trim(),
        ),
      ),
  )
}

// A referenced label may itself depend entirely on the alt being reviewed.
type NameEvidence = boolean | string

function combine(a: NameEvidence, b: NameEvidence): NameEvidence {
  if (a === false) return b
  if (b === false || a === b) return a
  return true
}

function independentName(node: ComponentNode): boolean {
  return !!(attribute(node, 'aria-label')?.trim() || attribute(node, 'title')?.trim())
}

interface ControlName {
  text: Set<ResponsiveDevice>
  references: { ids: string[]; visible: readonly ResponsiveDevice[] }[]
  describedImages: Record<ResponsiveDevice, number>
  images: { row: PageImageAlt; visible: readonly ResponsiveDevice[] }[]
}

/** Visit every exported native image in document order, including hidden authored components. */
function inspect(
  root: ComponentNode,
  options: PageImageAltOptions,
  onlyId?: string,
): PageImageAlt[] {
  const result: PageImageAlt[] = []
  const trail: string[] = []
  const imageLabels = new Map<PageImageAlt, string[]>()
  const byId = new Map<string, PageImageAlt>()
  const controls: ControlName[] = []
  const targets = new Map<string, ComponentNode | null>()
  const labels = new Map<ComponentNode, Map<ResponsiveDevice, NameEvidence>>()

  function referencedName(target: ComponentNode, device: ResponsiveDevice): NameEvidence {
    const cached = labels.get(target)?.get(device)
    if (cached !== undefined) return cached
    // Explicitly referenced hidden labels can still supply their text.
    const includeHidden = !visibleDevices(target, [device]).length
    function read(node: ComponentNode): NameEvidence {
      if (managed(node, options) || (!includeHidden && !visibleDevices(node, [device]).length))
        return false
      if (independentName(node)) return true
      const tag = nativeTag(node, options)
      if (tag === 'img') return attribute(node, 'alt')?.trim() ? node.id : false
      if (!hasDocumentChildren(tag)) return false
      if (node.content?.trim()) return true
      let evidence: NameEvidence = false
      for (const child of node.children ?? []) {
        evidence = combine(evidence, read(child))
        if (evidence === true) break
      }
      return evidence
    }
    const evidence = read(target)
    if (!labels.has(target)) labels.set(target, new Map())
    labels.get(target)!.set(device, evidence)
    return evidence
  }

  function visit(
    node: ComponentNode,
    locked: boolean,
    control?: ControlName,
    visible = devices,
    picture = noSources,
  ): void {
    const owned = managed(node, options)
    const htmlId = attribute(node, 'id')
    if (htmlId && !targets.has(htmlId)) targets.set(htmlId, owned ? null : node)
    if (owned) return
    const tag = nativeTag(node, options)
    const isControl = tag === 'button' || (tag === 'a' && attribute(node, 'href') !== undefined)
    if (isControl) {
      control = {
        text: new Set(independentName(node) ? devices : []),
        references: [],
        describedImages: { desktop: 0, tablet: 0, mobile: 0 },
        images: [],
      }
      // Assess descendants relative to their own action, including one hidden for later use.
      visible = devices
    } else if (control) visible = visibleDevices(node, visible)
    const refs =
      isControl || tag === 'img'
        ? attribute(node, 'aria-labelledby')?.trim().split(/\s+/u).filter(Boolean)
        : undefined
    if (control && refs?.length) control.references.push({ ids: refs, visible })
    const name = layerName(node, tag, node === root, options.i18n)
    locked ||= !!node.locked
    trail.push(name)
    if (tag === 'img') {
      const alt = attribute(node, 'alt')
      if (control) {
        for (const device of visible) {
          if (independentName(node)) control.text.add(device)
          if (alt?.trim()) control.describedImages[device]++
        }
      }
      if (onlyId === undefined || onlyId === node.id) {
        const src = attribute(node, 'src')
        const srcset = attribute(node, 'srcset')
        const row: PageImageAlt = {
          id: node.id,
          name,
          path: trail.join(' › '),
          src,
          srcset,
          sizes: attribute(node, 'sizes'),
          pictureSources: picture,
          sourceLabel: sourceName(src, !!srcset?.trim() || picture.length > 0, options.i18n),
          alt,
          status: status(alt),
          locked,
          nameRequired: false,
          hasOtherName: independentName(node),
        }
        result.push(row)
        byId.set(row.id, row)
        if (refs?.length) imageLabels.set(row, refs)
        if (visible.length && control) control.images.push({ row, visible })
      }
    } else if (hasDocumentChildren(tag)) {
      if (control && node.content?.trim()) for (const device of visible) control.text.add(device)
      const sources: PictureSource[] = []
      for (const child of node.children ?? []) {
        if (tag === 'picture' && nativeTag(child, options) === 'source') {
          const srcset = attribute(child, 'srcset')
          if (srcset?.trim() && !managed(child, options))
            sources.push({
              srcset,
              sizes: attribute(child, 'sizes'),
              type: attribute(child, 'type'),
              media: attribute(child, 'media'),
            })
        } else visit(child, locked, control, visible, sources.length ? sources.slice() : noSources)
      }
    }
    trail.pop()
    if (isControl && control && (control.images.length || control.references.length))
      controls.push(control)
  }
  visit(root, false)
  for (const [row, ids] of imageLabels) {
    row.hasOtherName ||= ids.some((id) => {
      const target = targets.get(id)
      return (
        !!target &&
        devices.some((device) => {
          const evidence = referencedName(target, device)
          return evidence !== false && evidence !== row.id
        })
      )
    })
  }
  for (const { text, describedImages, images, references } of controls) {
    const label: Record<ResponsiveDevice, NameEvidence> = {
      desktop: false,
      tablet: false,
      mobile: false,
    }
    for (const { ids, visible } of references) {
      for (const id of ids) {
        const target = targets.get(id)
        if (!target) continue
        for (const device of visible)
          label[device] = combine(label[device], referencedName(target, device))
      }
    }
    for (const { row, visible } of images) {
      row.nameRequired ||= visible.some(
        (device) =>
          !text.has(device) &&
          (!label[device] || label[device] === row.id) &&
          describedImages[device] === (row.status === 'described' ? 1 : 0),
      )
    }
    for (const device of devices) {
      const source = label[device]
      if (typeof source === 'string' && !text.has(device) && !describedImages[device]) {
        const external = byId.get(source)
        if (external) external.nameRequired = true
      }
    }
  }
  for (const row of result) {
    if (row.status !== 'decorative') continue
    if (row.hasOtherName) row.status = 'other-name'
    else if (row.nameRequired) row.status = 'needs-name'
  }
  return result
}

export function collectPageImageAlts(
  root: ComponentNode,
  options: PageImageAltOptions = {},
): PageImageAlt[] {
  return inspect(root, options)
}

export function pageImageAltGroup(row: PageImageAlt): 'missing' | 'described' | 'decorative' {
  if (row.status === 'other-name') return 'described'
  return row.status === 'described' || row.status === 'decorative' ? row.status : 'missing'
}

export function samePageImageSource(a: PageImageAlt, b: PageImageAlt): boolean {
  return (
    a.src === b.src &&
    a.srcset === b.srcset &&
    a.sizes === b.sizes &&
    a.pictureSources.length === b.pictureSources.length &&
    a.pictureSources.every((source, i) => {
      const other = b.pictureSources[i]!
      return (
        source.srcset === other.srcset &&
        source.media === other.media &&
        source.sizes === other.sizes &&
        source.type === other.type
      )
    })
  )
}

/** Apply a description to the reviewed occurrence; an empty value explicitly marks it decorative. */
export function setPageImageAlt(
  engine: Engine,
  expected: PageImageAlt,
  value: string,
  options: PageImageAltOptions = {},
): PageImageAltResult {
  const tree = engine.getTree()
  const [current] = inspect(tree, options, expected.id)
  if (!current || current.alt !== expected.alt || !samePageImageSource(current, expected))
    return 'stale'
  if (current.locked) return 'locked'
  if (
    typeof value !== 'string' ||
    (value ? !value.trim() : current.nameRequired || current.hasOtherName)
  )
    return 'invalid'
  try {
    if (options.acceptsImageAttribute?.('alt', value) === false) return 'invalid'
  } catch {
    return 'invalid'
  }
  if (engine.getTree() !== tree) return 'stale'
  const node = findNode(tree, expected.id)!
  const altKeys = Object.keys(node.attributes ?? {}).filter((key) => key.toLowerCase() === 'alt')
  if (current.alt === value && altKeys.length === 1) return 'unchanged'
  engine.update(node.id, { attributes: { [attributeKey(node, 'alt')]: value } })
  const [updated] = inspect(engine.getTree(), options, expected.id)
  return updated && updated.alt === value && samePageImageSource(updated, expected)
    ? 'updated'
    : 'stale'
}
