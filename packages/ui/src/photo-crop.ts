import {
  findComponentPath,
  getEffectiveStyle,
  isImageLinkLayout,
  updateNode,
  type ComponentNode,
  type ComponentUpdate,
  type ResponsiveDevice,
  type Style,
} from '@cluion/sigil-core'
import { readPhotoImage, readReorderPhoto } from './album-order.js'
import { heightLimitOverrides, type imageFramingRatios } from './image-crop-geometry.js'
import { albumDevices } from './photo-album-layout.js'

export type PhotoCropRatio = (typeof imageFramingRatios)[number] | 'auto'
export type PhotoStyleEdit = Pick<ComponentUpdate, 'style' | 'responsiveStyles'>

type CropScope = ResponsiveDevice | 'all'
type CropChoice = PhotoCropRatio | 'inherit'
const heightKeys = ['min-height', 'max-height', 'height']
const cropKeys = [...heightKeys, 'aspect-ratio', 'object-fit']

export interface PhotoCropTarget {
  image: ComponentNode
  link?: ComponentNode
}

export function readPhotoCropTargets(
  members: readonly ComponentNode[],
  options: Parameters<typeof readReorderPhoto>[1],
): PhotoCropTarget[] | undefined {
  const targets: PhotoCropTarget[] = []
  for (const member of members) {
    const image = readReorderPhoto(member, options)?.image ?? readPhotoImage(member, options)
    if (!image) return
    const path = findComponentPath(member, image.id)
    if (path.some((node) => node.locked)) return
    const link = path.find((node) => isImageLinkLayout(node, image))
    targets.push({ image, link })
  }
  return targets.length ? targets : undefined
}

function frameDeclarations(current: Style, ratio?: PhotoCropRatio): Style {
  const desired: Style = { ...heightLimitOverrides(current), height: 'auto' }
  if (ratio) {
    desired['aspect-ratio'] = ratio
    desired['object-fit'] = ratio === 'auto' ? 'fill' : 'cover'
  }
  return Object.fromEntries(
    Object.entries(desired).filter(([key, value]) => current[key] !== value),
  )
}

function clearFrameDeclarations(layer: Style | undefined, keys: readonly string[]): Style {
  return Object.fromEntries(
    keys.filter((key) => layer && Object.hasOwn(layer, key)).map((key) => [key, '']),
  )
}

function frameEdit(
  node: ComponentNode,
  scope: CropScope,
  choice?: CropChoice,
): PhotoStyleEdit | undefined {
  const keys = choice ? cropKeys : heightKeys
  const ratio = choice === 'inherit' ? undefined : choice
  if (scope !== 'all') {
    const style =
      choice === 'inherit'
        ? clearFrameDeclarations(
            scope === 'desktop' ? undefined : node.responsiveStyles?.[scope],
            keys,
          )
        : frameDeclarations(getEffectiveStyle(node, scope), ratio)
    if (!Object.keys(style).length) return
    return scope === 'desktop' ? { style } : { responsiveStyles: { [scope]: style } }
  }
  const style = frameDeclarations(node.style ?? {}, ratio)
  const responsiveStyles: NonNullable<PhotoStyleEdit['responsiveStyles']> = {}
  for (const device of ['tablet', 'mobile'] as const) {
    const removed = clearFrameDeclarations(node.responsiveStyles?.[device], keys)
    if (Object.keys(removed).length) responsiveStyles[device] = removed
  }
  const hasBase = !!Object.keys(style).length
  const hasOverrides = !!Object.keys(responsiveStyles).length
  if (hasBase || hasOverrides)
    return {
      style: hasBase ? style : undefined,
      responsiveStyles: hasOverrides ? responsiveStyles : undefined,
    }
}

export function photoCropEdits(
  targets: readonly PhotoCropTarget[],
  choice: CropChoice,
  scope: CropScope = 'all',
) {
  const edits = new Map<string, PhotoStyleEdit>()
  if (choice === 'inherit' && (scope === 'all' || scope === 'desktop')) return edits
  const devices = scope === 'all' ? albumDevices : [scope]
  for (const { image, link } of targets) {
    const crop = frameEdit(image, scope, choice)
    if (crop) edits.set(image.id, crop)
    if (!link) continue
    if (choice === 'inherit') {
      if (scope === 'desktop' || scope === 'all') continue
      const style = clearFrameDeclarations(link.responsiveStyles?.[scope], heightKeys)
      if (Object.keys(style).length) edits.set(link.id, { responsiveStyles: { [scope]: style } })
    } else if (
      devices.some((device) => {
        const style = getEffectiveStyle(link, device)
        return (
          (style.height && style.height !== 'auto') ||
          Object.keys(heightLimitOverrides(style)).length
        )
      })
    ) {
      const height = frameEdit(link, scope)
      if (height) edits.set(link.id, height)
    }
  }
  return edits
}

export function projectPhotoStyles(
  node: ComponentNode,
  edits: ReadonlyMap<string, PhotoStyleEdit>,
): ComponentNode {
  const edit = edits.get(node.id)
  const next = edit ? updateNode(node, node.id, { ...edit, appendStyleDeclarations: true }) : node
  const children = next.children?.map((child) => projectPhotoStyles(child, edits))
  return children?.some((child, index) => child !== next.children![index])
    ? { ...next, children }
    : next
}

export function acceptsPhotoStyleEdits(
  edits: ReadonlyMap<string, PhotoStyleEdit>,
  accepts?: (property: string, value: string) => boolean,
): boolean {
  return (
    !accepts ||
    [...edits.values()].every(({ style, responsiveStyles }) =>
      [style, ...Object.values(responsiveStyles ?? {})].every((layer) =>
        Object.entries(layer ?? {}).every(
          ([property, value]) => !value || accepts(property, value),
        ),
      ),
    )
  )
}
