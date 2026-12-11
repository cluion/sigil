import {
  createId,
  findComponentPath,
  findNode,
  getEffectiveStyle,
  updateNode,
  type ComponentNode,
  type Engine,
} from '@cluion/sigil-core'
import { readAlbumPhoto, readReorderPhoto, type AlbumPhotoTarget } from './album-order.js'
import type { FigureCaptionOptions } from './figure-caption.js'
import { acceptsFlowComponents } from './flow-container.js'
import { imageFramingRatios, type FocusPoint } from './image-crop-geometry.js'
import type { MediaAlbumPhoto } from './media-album.js'
import {
  albumDevices,
  albumImageStyle,
  photoAlbumLayout,
  photoCaptionStyle,
  photoFigureStyle,
  type MediaAlbumLayout,
} from './photo-album-layout.js'

type AlbumInsertionOptions = Pick<
  FigureCaptionOptions,
  'registry' | 'richText' | 'acceptsGalleryCaption' | 'validateGalleryDocument'
> & {
  acceptsImageAttribute?(name: 'src' | 'alt', value: string): boolean
  canInsert?(): boolean
}

interface AlbumPlacement {
  parentId: string
  index: number
}

interface AlbumDestination {
  name: string
  placement?: AlbumPlacement
  layout?: MediaAlbumLayout
}

type NewAlbumOptions = AlbumInsertionOptions &
  Pick<AlbumDestination, 'name' | 'layout'> & {
    canInsert(): boolean
  }

type AlbumInsertionResult = { albumId?: string } | false | string

function photoFigure(
  src: string,
  alt: string,
  caption: string,
  ratio?: MediaAlbumLayout['photoRatio'],
  cropFocus?: FocusPoint,
): ComponentNode {
  const children: ComponentNode[] = [
    {
      id: createId(),
      type: 'image',
      attributes: { src, alt },
      style: albumImageStyle(ratio, cropFocus),
    },
  ]
  if (caption.trim())
    children.push({
      id: createId(),
      type: 'text',
      tagName: 'figcaption',
      content: caption,
      style: { ...photoCaptionStyle },
    })
  return {
    id: createId(),
    type: 'section',
    tagName: 'figure',
    style: { ...photoFigureStyle },
    children,
  }
}

function uniformPhotoRatio(
  album: ComponentNode,
  opts: AlbumInsertionOptions,
): MediaAlbumLayout['photoRatio'] {
  const figures = album.children
  const first = figures?.[0] && readReorderPhoto(figures[0], opts)?.image
  const ratio = imageFramingRatios.find((preset) => first?.style?.['aspect-ratio'] === preset)
  if (!ratio || !figures) return
  const matches = figures.every((figure) => {
    const photo = readReorderPhoto(figure, opts)?.image
    return (
      photo &&
      albumDevices.every((device) => {
        const style = getEffectiveStyle(photo, device)
        return (
          style['aspect-ratio'] === ratio &&
          style['object-fit'] === 'cover' &&
          style.width === '100%' &&
          style.height === 'auto' &&
          !style['min-height'] &&
          !style['max-height']
        )
      })
    )
  })
  if (matches) return ratio
}

function photoAlbum(figures: ComponentNode[], { name, layout }: AlbumDestination): ComponentNode {
  return {
    id: createId(),
    type: 'section',
    name,
    attributes: { 'aria-label': name },
    ...photoAlbumLayout(figures.length, layout),
    children: figures,
  }
}

function insertPhotos(
  engine: Engine,
  destination: AlbumDestination | AlbumPhotoTarget,
  photos: readonly MediaAlbumPhoto[],
  opts: AlbumInsertionOptions,
): AlbumInsertionResult {
  const root = engine.getTree()
  const target = 'imageId' in destination ? destination : undefined
  const live = () =>
    opts.canInsert?.() !== false &&
    root === engine.getTree() &&
    (!target || engine.getSelection() === target.imageId)
  try {
    if (!photos.length || !engine.insertChildren || !live()) return false
    let parent = root
    let index = root.children?.length ?? 0
    if (target) {
      const current = readAlbumPhoto(root, target.imageId, opts)
      if (
        !current ||
        current.albumId !== target.albumId ||
        current.figureId !== target.figureId ||
        current.imageSource !== target.imageSource
      )
        return false
      parent = findNode(root, current.albumId)!
      index = parent.children!.findIndex((child) => child.id === current.figureId) + 1
    } else if ('placement' in destination && destination.placement) {
      const point = destination.placement
      const path = findComponentPath(root, point.parentId)
      const container = path.at(-1)
      if (
        !container ||
        path.some((node) => !acceptsFlowComponents(node, opts.richText, opts.registry)) ||
        !Number.isInteger(point.index) ||
        point.index < 0 ||
        point.index > (container.children?.length ?? 0)
      )
        return false
      parent = container
      index = point.index
    } else if (
      !['section', 'column'].includes(root.type) ||
      !acceptsFlowComponents(root, opts.richText)
    ) {
      return false
    }

    const ratio =
      'name' in destination ? destination.layout?.photoRatio : uniformPhotoRatio(parent, opts)
    const figures: ComponentNode[] = []
    for (const {
      item: { url },
      alt,
      caption,
      cropFocus,
    } of photos) {
      if (
        !url.trim() ||
        opts.acceptsImageAttribute?.('src', url) === false ||
        opts.acceptsImageAttribute?.('alt', alt) === false ||
        opts.acceptsGalleryCaption?.(caption) === false
      )
        return false
      figures.push(photoFigure(url, alt, caption, ratio, cropFocus))
    }
    const album = 'name' in destination ? photoAlbum(figures, destination) : null
    const additions = album ? [album] : figures
    if (opts.validateGalleryDocument || opts.richText) {
      const siblings = parent.children ?? []
      const proposed = siblings.slice(0, index).concat(additions, siblings.slice(index))
      const next = updateNode(root, parent.id, { children: proposed })
      const resolver = opts.richText
      if (resolver) {
        const managed = (node: ComponentNode): boolean =>
          resolver.supports(node) || !!node.children?.some(managed)
        if (
          findComponentPath(next, parent.id).some((n) => resolver.supports(n)) ||
          additions.some(managed)
        )
          return false
      }
      if (opts.validateGalleryDocument) {
        const candidate = { ...engine.toJSON(), root: next }
        const message = opts.validateGalleryDocument(structuredClone(candidate), 'insert-album')
        if (message !== undefined)
          return typeof message === 'string' && message.trim() ? message : false
      }
    }
    // A host callback can change the selected photo, document or edit mode during admission.
    if (!live() || !engine.insertChildren(parent.id, additions, index)) return false
    if (album) engine.select(album.id)
    return { albumId: album?.id }
  } catch {
    return false
  }
}

/** Insert photos immediately after the selected figure as a single undoable edit. */
export function insertAlbumPhotos(
  engine: Engine,
  target: AlbumPhotoTarget,
  photos: readonly MediaAlbumPhoto[],
  options: AlbumInsertionOptions = {},
): boolean | string {
  const result = insertPhotos(engine, target, photos, options)
  return typeof result === 'object' ? true : result
}

/** Append a native photo album to the page and select it for further editing. */
export function insertPhotoAlbum(
  engine: Engine,
  photos: readonly MediaAlbumPhoto[],
  options: NewAlbumOptions,
): boolean | string {
  const result = insertPhotos(
    engine,
    { name: options.name, layout: options.layout },
    photos,
    options,
  )
  return typeof result === 'object' ? true : result
}

export function insertPhotoAlbumAt(
  engine: Engine,
  photos: readonly MediaAlbumPhoto[],
  options: NewAlbumOptions & { placement: AlbumPlacement },
): AlbumInsertionResult {
  const { name, placement, layout } = options
  return insertPhotos(engine, { name, placement, layout }, photos, options)
}
