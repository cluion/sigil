import {
  createId,
  createTypeRegistry,
  isEditableMobileSource,
  isMobileImagePicture,
  isMobileImageUrl,
  mobileSourceUrl,
  RESPONSIVE_BREAKPOINT_WIDTHS,
  type ComponentNode,
  type Engine,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { findComponentPath, hasDocumentChildren } from './component-path.js'
import { attribute } from './link-destination.js'

export interface MobileImageOptions {
  registry?: TypeRegistry
  richText?: Pick<RichTextResolver, 'supports'>
  acceptsImageAttribute?: (name: 'src' | 'alt', value: string) => boolean
}

export interface MobileImageSourceState {
  url: string | null
  canEdit: boolean
}

const pictureMarker = 'data-mobile-picture'
const sourceMarker = 'data-mobile-image'
const media = '(max-width: ' + RESPONSIVE_BREAKPOINT_WIDTHS.mobile + 'px)'
const defaults = createTypeRegistry()
const restricted = new Set('svg math audio video object select optgroup option'.split(' '))
const restrictedParents = new Set(
  'html head ul ol dl menu table thead tbody tfoot tr colgroup'.split(' '),
)

function tag(node: ComponentNode, options?: MobileImageOptions): string {
  return (
    node.tagName ??
    (options?.registry ?? defaults).get(node.type)?.tagName ??
    'div'
  ).toLowerCase()
}

export { isMobileImagePicture, isMobileImageUrl, mobileSourceUrl } from '@cluion/sigil-core'

function inspect(root: ComponentNode, imageId: string, options?: MobileImageOptions) {
  const path = findComponentPath(root, imageId)
  const image = path.at(-1)
  const parent = path.at(-2)
  if (
    !image ||
    !parent ||
    image.type !== 'image' ||
    tag(image, options) !== 'img' ||
    image.children?.length ||
    image.content
  )
    return null
  const managed = (node: ComponentNode) =>
    !!node.shortcode ||
    node.type === 'shortcode' ||
    node.type === 'rich-text' ||
    !!options?.richText?.supports(node)
  if (path.some(managed)) return null
  for (const ancestor of path.slice(0, -1)) {
    const name = tag(ancestor, options)
    if (
      !hasDocumentChildren(name) ||
      restricted.has(name) ||
      (name === 'picture' && ancestor !== parent)
    )
      return null
  }
  if (restrictedParents.has(tag(parent, options))) return null
  let canEdit = !path.some((node) => node.locked)
  const picture = tag(parent, options) === 'picture' ? parent : undefined
  let source: ComponentNode | undefined
  if (picture) {
    const children = picture.children!
    if (
      children.at(-1) !== image ||
      children.slice(0, -1).some((child) => tag(child, options) !== 'source' || managed(child))
    )
      return null
    const marked = children
      .slice(0, -1)
      .filter((child) => attribute(child, sourceMarker) !== undefined)
    source = marked[0]
    if (
      children.some((child) => child.locked) ||
      (source && (marked.length !== 1 || children[0] !== source || !isEditableMobileSource(source)))
    )
      canEdit = false
  }
  return {
    image,
    parent,
    picture,
    source,
    grandparent: path.at(-3),
    state: {
      url: mobileSourceUrl(source),
      canEdit,
    },
  }
}

export function readMobileImageSource(
  root: ComponentNode,
  imageId: string,
  options?: MobileImageOptions,
): MobileImageSourceState | null {
  return inspect(root, imageId, options)?.state ?? null
}

export function setMobileImageSource(
  engine: Engine,
  imageId: string,
  url: string,
  options?: MobileImageOptions,
): boolean {
  const current = inspect(engine.getTree(), imageId, options)
  if (
    !current?.state.canEdit ||
    !isMobileImageUrl(url) ||
    options?.acceptsImageAttribute?.('src', url) === false
  )
    return false
  if (current.source) {
    if (current.state.url !== url)
      engine.batch(() => engine.update(current.source!.id, { attributes: { srcset: url } }))
    return true
  }
  const source: ComponentNode = {
    id: createId(),
    type: 'section',
    tagName: 'source',
    attributes: { [sourceMarker]: 'v1', media, srcset: url },
  }
  if (current.picture) {
    engine.batch(() => engine.insert(current.picture!.id, source, 0))
  } else {
    const picture: ComponentNode = {
      id: createId(),
      type: 'section',
      tagName: 'picture',
      attributes: { [pictureMarker]: 'v1' },
      style: { display: 'contents' },
      children: [source],
    }
    const index = current.parent.children!.indexOf(current.image)
    engine.batch(() => {
      engine.insert(current.parent.id, picture, index)
      engine.move(imageId, picture.id)
    })
  }
  return true
}

export function removeMobileImageSource(
  engine: Engine,
  imageId: string,
  options?: MobileImageOptions,
): boolean {
  const current = inspect(engine.getTree(), imageId, options)
  if (!current?.state.canEdit || !current.source || !current.picture) return false
  const { picture, source, grandparent, image } = current
  if (grandparent && isMobileImagePicture(picture, image)) {
    const index = grandparent.children!.indexOf(picture)
    engine.batch(() => {
      engine.move(imageId, grandparent.id, index)
      engine.remove(picture.id)
    })
  } else {
    engine.batch(() => engine.remove(source.id))
  }
  return true
}
