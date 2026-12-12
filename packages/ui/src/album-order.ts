import {
  createTypeRegistry,
  findComponentPath,
  getEffectiveStyle,
  type ComponentNode,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { isOpaqueComponent } from './component-name.js'
import { acceptsFlowComponents } from './flow-container.js'
import { photoSourceIdentity } from './figure-caption.js'
import { attribute } from './link-destination.js'
import { hasEditableReorderPath } from './native-list.js'
import { isGrid } from './grid-columns.js'
import { albumDevices } from './photo-album-layout.js'

type PhotoOptions = { richText?: Pick<RichTextResolver, 'supports'>; registry?: TypeRegistry }
const nativeTypes = createTypeRegistry()
function tag(node: ComponentNode, options: PhotoOptions) {
  return (
    node.tagName ??
    (options.registry ?? nativeTypes).get(node.type)?.tagName ??
    ''
  ).toLowerCase()
}

/** A photo occupies its figure by itself, optionally with a caption, a link and responsive sources. */
export function readReorderPhoto(
  figure: ComponentNode,
  options: PhotoOptions = {},
): { image: ComponentNode; caption?: ComponentNode } | null {
  if (
    tag(figure, options) !== 'figure' ||
    ['image', 'text', 'button'].includes(figure.type) ||
    !figure.children?.length ||
    figure.children.length > 2 ||
    figure.content?.trim() ||
    isOpaqueComponent(figure, options)
  )
    return null
  const caption = figure.children.find((child) => tag(child, options) === 'figcaption')
  if (figure.children.length !== (caption ? 2 : 1)) return null
  const image = readPhotoImage(
    figure.children.find((child) => child !== caption),
    options,
  )
  if (!image) return null
  return { image, caption: caption && !isOpaqueComponent(caption, options) ? caption : undefined }
}

export function readPhotoImage(
  source: ComponentNode | undefined,
  options: PhotoOptions = {},
): ComponentNode | null {
  let image = source
  if (!image) return null
  if (tag(image, options) === 'a') {
    if (isOpaqueComponent(image, options) || image.content?.trim() || image.children?.length !== 1)
      return null
    image = image.children[0]!
  }
  if (tag(image, options) === 'picture') {
    if (
      isOpaqueComponent(image, options) ||
      image.content?.trim() ||
      !image.children?.length ||
      image.children
        .slice(0, -1)
        .some(
          (source) =>
            tag(source, options) !== 'source' ||
            source.children?.length ||
            source.content ||
            isOpaqueComponent(source, options),
        )
    )
      return null
    image = image.children.at(-1)!
  }
  if (
    image.type !== 'image' ||
    tag(image, options) !== 'img' ||
    image.content ||
    image.children?.length ||
    isOpaqueComponent(image, options)
  )
    return null
  return image
}

function locateAlbumPhoto(
  root: ComponentNode,
  imageId: string,
  options: PhotoOptions,
  forReorder: boolean,
) {
  const path = findComponentPath(root, imageId)
  const image = path.at(-1)
  if (image?.type !== 'image') return null
  let index = path.length - 2
  while (index >= 0 && tag(path[index]!, options) !== 'figure') index--
  const figure = path[index]
  const album = path[index - 1]
  if (
    !figure ||
    !album?.children ||
    album.content?.trim() ||
    !acceptsFlowComponents(album, options.richText, options.registry) ||
    !hasEditableReorderPath(path.slice(0, index), options.richText, options.registry)
  )
    return null
  const photos = album.children
  const at = photos.indexOf(figure)
  if (
    forReorder &&
    ![photos[at - 1], photos[at + 1]].some((neighbour) => neighbour && !neighbour.locked)
  )
    return null
  if (
    path
      .slice(index)
      .some(
        (node) =>
          node.locked ||
          node.hidden ||
          attribute(node, 'hidden') !== undefined ||
          attribute(node, 'inert') !== undefined ||
          attribute(node, 'aria-hidden')?.trim().toLowerCase() === 'true',
      )
  )
    return null
  for (const sibling of photos) {
    const photo = readReorderPhoto(sibling, options)
    if (!photo || (sibling === figure && photo.image !== image)) return null
  }
  return { album, figure, image, parent: path.at(-2)! }
}

export interface AlbumPhotoTarget {
  albumId: string
  figureId: string
  imageId: string
  imageSource: string
}

export function readAlbumPhoto(
  root: ComponentNode,
  imageId: string,
  options: PhotoOptions = {},
): AlbumPhotoTarget | null {
  try {
    const photo = locateAlbumPhoto(root, imageId, options, false)
    if (!photo) return null
    const sources =
      tag(photo.parent, options) === 'picture' ? photo.parent.children!.slice(0, -1) : []
    return {
      albumId: photo.album.id,
      figureId: photo.figure.id,
      imageId,
      imageSource: photoSourceIdentity(photo.image, sources),
    }
  } catch {
    return null
  }
}

export function readAlbumOrder(root: ComponentNode, imageId: string, options: PhotoOptions = {}) {
  const photo = locateAlbumPhoto(root, imageId, options, true)
  return photo && { albumId: photo.album.id, figureId: photo.figure.id, imageId }
}

export function readAlbumLayoutTarget(
  root: ComponentNode,
  imageId: string,
  options: PhotoOptions = {},
) {
  const album = locateAlbumPhoto(root, imageId, options, false)?.album
  return album && albumDevices.every((device) => isGrid(getEffectiveStyle(album, device).display))
    ? album
    : null
}
