import {
  createId,
  findComponentPath,
  findNode,
  updateNode,
  type ComponentNode,
  type Engine,
} from '@cluion/sigil-core'
import { readAlbumPhoto, type AlbumPhotoTarget } from './album-order.js'
import type { FigureCaptionOptions } from './figure-caption.js'
import { acceptsFlowComponents } from './flow-container.js'
import type { MediaAlbumPhoto } from './media-album.js'

type AlbumInsertionOptions = Pick<
  FigureCaptionOptions,
  'registry' | 'richText' | 'acceptsGalleryCaption' | 'validateGalleryDocument'
> & {
  acceptsImageAttribute?(name: 'src' | 'alt', value: string): boolean
  canInsert?(): boolean
}

function photoFigure(src: string, alt: string, caption: string): ComponentNode {
  const children: ComponentNode[] = [
    {
      id: createId(),
      type: 'image',
      attributes: { src, alt },
      style: { display: 'block', width: '100%', height: 'auto' },
    },
  ]
  if (caption.trim())
    children.push({
      id: createId(),
      type: 'text',
      tagName: 'figcaption',
      content: caption,
      style: { 'margin-top': '0.5rem', 'white-space': 'pre-wrap', 'overflow-wrap': 'anywhere' },
    })
  return {
    id: createId(),
    type: 'section',
    tagName: 'figure',
    style: { margin: '0', 'min-width': '0' },
    children,
  }
}

function columns(count: number): string {
  return count === 1 ? 'minmax(0, 1fr)' : `repeat(${count}, minmax(0, 1fr))`
}

function photoAlbum(figures: ComponentNode[], name: string): ComponentNode {
  const count = Math.min(figures.length, 3)
  const album: ComponentNode = {
    id: createId(),
    type: 'section',
    name,
    attributes: { 'aria-label': name },
    style: {
      display: 'grid',
      'grid-template-columns': columns(count),
      gap: '1rem',
      'align-items': 'start',
    },
    children: figures,
  }
  if (count > 1)
    album.responsiveStyles = {
      ...(count === 3 ? { tablet: { 'grid-template-columns': columns(2) } } : {}),
      mobile: { 'grid-template-columns': columns(1) },
    }
  return album
}

function insertPhotos(
  engine: Engine,
  destination: string | AlbumPhotoTarget,
  photos: readonly MediaAlbumPhoto[],
  opts: AlbumInsertionOptions,
): boolean | string {
  const root = engine.getTree()
  const target = typeof destination === 'string' ? undefined : destination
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
    } else if (
      !['section', 'column'].includes(root.type) ||
      !acceptsFlowComponents(root, opts.richText)
    ) {
      return false
    }

    const figures: ComponentNode[] = []
    for (const {
      item: { url },
      alt,
      caption,
    } of photos) {
      if (
        !url.trim() ||
        opts.acceptsImageAttribute?.('src', url) === false ||
        opts.acceptsImageAttribute?.('alt', alt) === false ||
        opts.acceptsGalleryCaption?.(caption) === false
      )
        return false
      figures.push(photoFigure(url, alt, caption))
    }
    const album = typeof destination === 'string' ? photoAlbum(figures, destination) : null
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
    return true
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
  return insertPhotos(engine, target, photos, options)
}

/** Append a native photo album to the page and select it for further editing. */
export function insertPhotoAlbum(
  engine: Engine,
  photos: readonly MediaAlbumPhoto[],
  options: AlbumInsertionOptions & { name: string; canInsert(): boolean },
): boolean | string {
  return insertPhotos(engine, options.name, photos, options)
}
