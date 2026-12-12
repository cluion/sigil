import {
  findNode,
  type ComponentNode,
  type Engine,
  type RichTextResolver,
} from '@cluion/sigil-core'
import {
  blockPlacementContext,
  chosenInsertionPoint,
  defaultBlockPlacement,
  type BlockPlacementPosition,
} from './block-placement.js'
import { insertPhotoAlbumAt } from './album-insertion.js'
import { componentDisplayName } from './component-name.js'
import type { FigureCaptionOptions } from './figure-caption.js'
import { openMediaPicker, type MediaPickerOptions } from './media-picker.js'
import { collectPageImages } from './page-images.js'

interface ImageInsertionOptions extends Pick<
  MediaPickerOptions,
  | 'assets'
  | 'i18n'
  | 'colorPins'
  | 'acceptsImageAttribute'
  | 'acceptsGalleryCaption'
  | 'preparePageImageLocation'
> {
  richText?: Pick<RichTextResolver, 'supports'>
  validateGalleryDocument?: FigureCaptionOptions['validateGalleryDocument']
  albumName(): string
  createImage(src: string): ComponentNode
  available(): boolean
  beforeOpen(): boolean
  onInserted(): void
  onFailure(): void
}

export function createImageInsertion(engine: Engine, options: ImageInsertionOptions) {
  const { assets, i18n, richText } = options
  let dismiss: (() => void) | undefined

  function placementContext(id = engine.getSelection()) {
    if (!options.available()) return
    return id ? blockPlacementContext(engine.getTree(), id, richText) : undefined
  }

  function open(
    location?: { id: string; position?: BlockPlacementPosition },
    droppedFiles?: { files: File[]; ignored: number },
    onInserted?: () => void,
  ): boolean {
    const initial = placementContext(location?.id)
    if (dismiss || !initial?.positions.length || !options.beforeOpen()) return false
    const original = placementContext(location?.id)
    if (!original?.positions.length || original.anchor.id !== initial.anchor.id) return false
    const rootId = engine.getTree().id
    const anchorId = original.anchor.id
    const ownerId = original.owner.id
    const parentId = original.location?.parent.id
    const selection = engine.getSelection()
    let position = location?.position ?? defaultBlockPlacement(original)
    if (!original.positions.includes(position)) return false
    let inserted: string | undefined
    let insertingAlbum = false
    function currentPoint() {
      const context = placementContext(anchorId)
      if (
        !context ||
        engine.getSelection() !== selection ||
        engine.getTree().id !== rootId ||
        context.anchor.id !== anchorId ||
        context.owner.id !== ownerId ||
        context.location?.parent.id !== parentId
      )
        return
      return chosenInsertionPoint(context, position)
    }

    const unsubscribe = engine.subscribe((event) => {
      if (event.type === 'history' || inserted || insertingAlbum) return
      if (event.type === 'tree' || !currentPoint()) dismiss?.()
    })
    function insert(src: string, alt?: string) {
      const root = engine.getTree()
      const point = currentPoint()
      if (!point || !src.trim()) {
        options.onFailure()
        return
      }
      const image = options.createImage(src)
      if (alt !== undefined) image.attributes = { ...image.attributes, alt }
      if (engine.getTree() !== root || engine.getSelection() !== selection) {
        options.onFailure()
        return
      }
      engine.batch(() => {
        engine.insert(point.parent.id, image, point.index)
        if (findNode(engine.getTree(), image.id)) inserted = image.id
        if (inserted && engine.getSelection() === selection) engine.select(inserted)
      })
      if (!inserted) options.onFailure()
    }
    dismiss = openMediaPicker({
      assets,
      colorPins: options.colorPins,
      droppedFiles,
      i18n: i18n && {
        ...i18n,
        t: (key) => i18n.t(key === 'media.title' ? 'media.insert_here' : key),
      },
      pageImages: () => collectPageImages(engine.getTree(), richText),
      preparePageImageLocation: options.preparePageImageLocation,
      acceptsImageAttribute: options.acceptsImageAttribute,
      acceptsGalleryCaption: options.acceptsGalleryCaption,
      placement: {
        name: componentDisplayName(original.anchor, { i18n, richText, root: anchorId === rootId }),
        positions: original.positions,
        initial: position,
        onChange(next) {
          position = next
          if (!currentPoint()) {
            dismiss?.()
            options.onFailure()
          }
        },
      },
      onPick: (item) => insert(item.url),
      onInsertUrl: insert,
      customizeAlbumLayout: true,
      onInsertGallery(photos, layout) {
        const point = currentPoint()
        if (!point) return false
        insertingAlbum = true
        try {
          const result = insertPhotoAlbumAt(engine, photos, {
            ...options,
            name: options.albumName(),
            layout,
            placement: { parentId: point.parent.id, index: point.index },
            canInsert() {
              const current = currentPoint()
              return (
                !!dismiss && current?.parent.id === point.parent.id && current.index === point.index
              )
            },
          })
          if (typeof result !== 'object') return result
          inserted = result.albumId
          return true
        } finally {
          insertingAlbum = false
          if (!inserted && !currentPoint()) dismiss?.()
        }
      },
      onClose() {
        dismiss = undefined
        unsubscribe()
        if (inserted) onInserted?.()
        if (inserted && engine.getSelection() === inserted && options.available())
          options.onInserted()
      },
    })
    if (!currentPoint()) dismiss?.()
    return !!dismiss
  }

  return {
    canOpen: () => !dismiss && !!placementContext()?.positions.length,
    canPlaceAt: (id: string, position: BlockPlacementPosition) =>
      !!placementContext(id)?.positions.includes(position),
    open: () => open(),
    openAt: (id: string, position?: BlockPlacementPosition, onInserted?: () => void) =>
      open({ id, position }, undefined, onInserted),
    openDropped(
      id: string,
      position: BlockPlacementPosition | undefined,
      files: File[],
      ignored: number,
    ) {
      if (!assets?.upload || !files.length) return false
      return open({ id, position }, { files, ignored })
    },
    canDrop: () =>
      !!assets?.upload &&
      !dismiss &&
      options.available() &&
      !document.activeElement?.closest('dialog[open],[role="dialog"][aria-modal="true"]'),
    close: () => dismiss?.(),
  }
}
