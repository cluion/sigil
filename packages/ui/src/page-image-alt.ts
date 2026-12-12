import {
  createTypeRegistry,
  findNode,
  findResponsivePictureSource,
  getEffectiveStyle,
  type ResponsiveDevice,
  type ImageSourceDevice,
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
  device?: ImageSourceDevice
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
  /** Devices where the image and its ancestors are authored to appear. */
  visibleOn?: readonly ResponsiveDevice[]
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

export function pageImageSourceLabel(
  src: string | undefined,
  responsive: boolean,
  i18n?: I18n,
): string {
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
  id: string
  text: Set<ResponsiveDevice>
  references: { ids: string[]; visible: readonly ResponsiveDevice[] }[]
  describedImages: Record<ResponsiveDevice, number>
  images: { row: PageImageAlt; visible: readonly ResponsiveDevice[] }[]
}

interface LabelEvidence {
  name: NameEvidence
  photos?: Set<string>
}

interface ReviewedName {
  named: boolean
  photos: ReadonlySet<string>
}

type ReviewedControls = Map<string, Map<ResponsiveDevice, ReviewedName>>

interface ImageAltInspection {
  onlyId?: string
  values?: ReadonlyMap<string, string>
  watch?: ReadonlySet<string>
  controls?: ReviewedControls
}

/** Visit every exported native image in document order, including hidden authored components. */
function inspect(
  root: ComponentNode,
  options: PageImageAltOptions,
  inspection: ImageAltInspection = {},
): PageImageAlt[] {
  const { onlyId, values, watch } = inspection
  const result: PageImageAlt[] = []
  const trail: string[] = []
  const imageLabels = new Map<PageImageAlt, string[]>()
  const byId = new Map<string, PageImageAlt>()
  const controls: ControlName[] = []
  const targets = new Map<string, ComponentNode | null>()
  const labels = new Map<ComponentNode, Map<ResponsiveDevice, LabelEvidence>>()
  const altOf = (node: ComponentNode) => values?.get(node.id) ?? attribute(node, 'alt')

  function referencedName(target: ComponentNode, device: ResponsiveDevice): LabelEvidence {
    const cached = labels.get(target)?.get(device)
    if (cached !== undefined) return cached
    // Explicitly referenced hidden labels can still supply their text.
    const includeHidden = !visibleDevices(target, [device]).length
    const photos = watch && new Set<string>()
    function read(node: ComponentNode): NameEvidence {
      if (managed(node, options) || (!includeHidden && !visibleDevices(node, [device]).length))
        return false
      if (independentName(node)) return true
      const tag = nativeTag(node, options)
      if (tag === 'img') {
        if (!altOf(node)?.trim()) return false
        if (watch?.has(node.id)) photos?.add(node.id)
        return node.id
      }
      if (!hasDocumentChildren(tag)) return false
      if (node.content?.trim()) return true
      let evidence: NameEvidence = false
      for (const child of node.children ?? []) {
        evidence = combine(evidence, read(child))
        if (evidence === true && !photos) break
      }
      return evidence
    }
    const evidence = { name: read(target), photos }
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
    shownOn = devices,
  ): void {
    const owned = managed(node, options)
    const htmlId = attribute(node, 'id')
    if (htmlId && !targets.has(htmlId)) targets.set(htmlId, owned ? null : node)
    if (owned) return
    const tag = nativeTag(node, options)
    shownOn = visibleDevices(node, shownOn)
    const isControl = tag === 'button' || (tag === 'a' && attribute(node, 'href') !== undefined)
    if (isControl) {
      control = {
        id: node.id,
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
      const alt = altOf(node)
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
          sourceLabel: pageImageSourceLabel(
            src,
            !!srcset?.trim() || picture.length > 0,
            options.i18n,
          ),
          alt,
          status: status(alt),
          locked,
          visibleOn: shownOn,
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
      const mobile = tag === 'picture' ? findResponsivePictureSource(node, 'mobile') : undefined
      const tablet = tag === 'picture' ? findResponsivePictureSource(node, 'tablet') : undefined
      const browserSelectsFormat = [mobile, tablet].some(
        (source) => source && attribute(source, 'type')?.trim(),
      )
      for (const child of node.children ?? []) {
        if (tag === 'picture' && nativeTag(child, options) === 'source') {
          const srcset = attribute(child, 'srcset')
          if (srcset?.trim() && !managed(child, options)) {
            const device = browserSelectsFormat
              ? undefined
              : child === mobile
                ? 'mobile'
                : child === tablet
                  ? 'tablet'
                  : undefined
            sources.push({
              srcset,
              ...(device && { device }),
              sizes: attribute(child, 'sizes'),
              type: attribute(child, 'type'),
              media: attribute(child, 'media'),
            })
          }
        } else {
          visit(
            child,
            locked,
            control,
            visible,
            sources.length ? sources.slice() : noSources,
            shownOn,
          )
        }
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
          const evidence = referencedName(target, device).name
          return evidence !== false && evidence !== row.id
        })
      )
    })
  }
  for (const { id, text, describedImages, images, references } of controls) {
    const label: Record<ResponsiveDevice, NameEvidence> = {
      desktop: false,
      tablet: false,
      mobile: false,
    }
    const fromReferences = new Map<ResponsiveDevice, Set<string>>()
    for (const { ids, visible } of references) {
      for (const id of ids) {
        const target = targets.get(id)
        if (!target) continue
        for (const device of visible) {
          const evidence = referencedName(target, device)
          label[device] = combine(label[device], evidence.name)
          if (evidence.photos?.size) {
            const sources = fromReferences.get(device) ?? new Set<string>()
            for (const photo of evidence.photos) sources.add(photo)
            fromReferences.set(device, sources)
          }
        }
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
    if (inspection.controls) {
      const named = new Map<ResponsiveDevice, ReviewedName>()
      for (const device of devices) {
        const photos = fromReferences.get(device) ?? new Set<string>()
        if (watch)
          for (const { row, visible } of images) {
            if (watch.has(row.id) && row.alt?.trim() && visible.includes(device)) photos.add(row.id)
          }
        named.set(device, {
          named: text.has(device) || !!label[device] || describedImages[device] > 0,
          photos,
        })
      }
      inspection.controls.set(id, named)
    }
  }
  for (const row of result) {
    if (row.status !== 'decorative') continue
    if (row.hasOtherName) row.status = 'other-name'
    else if (row.nameRequired) row.status = 'needs-name'
  }
  return result
}

/** Check an entire proposed edit, including pictures referenced by a control elsewhere. */
export function reviewDecorativeImageEdits(
  root: ComponentNode,
  values: ReadonlyMap<string, string>,
  options: PageImageAltOptions = {},
): Map<string, 'name-required' | 'other-name'> {
  const blocked = new Map<string, 'name-required' | 'other-name'>()
  const clearing = new Set([...values].filter(([, value]) => value === '').map(([id]) => id))
  if (!clearing.size) return blocked
  // Simulate the batch with and without the photos available as names, including previously blank alt.
  const beforeValues = new Map(values)
  for (const id of clearing) beforeValues.set(id, 'Image')
  const before: ReviewedControls = new Map()
  const after: ReviewedControls = new Map()
  inspect(root, options, { values: beforeValues, watch: clearing, controls: before })
  for (const row of inspect(root, options, { values, controls: after })) {
    if (!clearing.has(row.id)) continue
    if (row.hasOtherName) blocked.set(row.id, 'other-name')
    else if (row.nameRequired) blocked.set(row.id, 'name-required')
  }
  for (const [id, named] of before)
    for (const [device, review] of named) {
      if (review.named && !after.get(id)?.get(device)?.named)
        for (const photo of review.photos) blocked.set(photo, 'name-required')
    }
  return blocked
}

export function collectPageImageAlts(
  root: ComponentNode,
  options: PageImageAltOptions = {},
): PageImageAlt[] {
  return inspect(root, options)
}

export function findPageImageAlt(
  root: ComponentNode,
  id: string,
  options: PageImageAltOptions,
): PageImageAlt | undefined {
  return inspect(root, options, { onlyId: id })[0]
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
        source.device === other.device &&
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
  const current = findPageImageAlt(tree, expected.id, options)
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
  const updated = findPageImageAlt(engine.getTree(), expected.id, options)
  return updated && updated.alt === value && samePageImageSource(updated, expected)
    ? 'updated'
    : 'stale'
}
