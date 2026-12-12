import {
  findComponentPath,
  findNode,
  type ComponentNode,
  type AssetStore,
  type Engine,
  type I18n,
  type ReactiveI18n,
} from '@cluion/sigil-core'
import { insertAlbumPhotos } from './album-insertion.js'
import { readAlbumPhoto, type AlbumPhotoTarget } from './album-order.js'
import type { FigureCaptionOptions } from './figure-caption.js'
import { uiText } from './i18n.js'
import { attribute } from './link-destination.js'
import { openMediaPicker } from './media-picker.js'
import { collectPageImages, galleryImageFilename } from './page-images.js'
import { describeReorderPhoto } from './reorder-photo-row.js'

export interface AlbumPickerOptions extends FigureCaptionOptions {
  i18n?: I18n
  assets?: AssetStore
  acceptsImageAttribute?(name: 'src' | 'alt', value: string): boolean
  onAlbumPhotosAdded?(count: number): void
}

const unavailable = '[hidden],[inert],.sigil-app[data-mode=preview],.sigil-sdk[data-preview]'

export function openAddAlbumPhotos(
  engine: Engine,
  mount: HTMLElement,
  trigger: HTMLElement,
  opts: AlbumPickerOptions,
  onClose: () => void,
): (() => void) | undefined {
  const tree = engine.getTree()
  const id = engine.getSelection()
  const host = mount.closest('.sigil-app,.sigil-sdk') ?? mount
  const canEdit = () =>
    host.isConnected &&
    !host.closest(unavailable) &&
    trigger.isConnected &&
    !trigger.closest(unavailable)
  const target = id && engine.insertChildren && canEdit() ? readAlbumPhoto(tree, id, opts) : null
  if (!target) return
  let expected = target
  let closed = false
  const text = (key: string, zh: string, en: string) => {
    const lang =
      (opts.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
      trigger.ownerDocument.documentElement.lang
    return uiText(opts.i18n, 'media.album.' + key, /^en(?:-|$)/i.test(lang) ? en : zh)
  }
  function describe(root: ComponentNode, anchor: AlbumPhotoTarget, changed: boolean) {
    const album = findNode(root, anchor.albumId)!
    const at = album.children!.findIndex((figure) => figure.id === anchor.figureId)
    const figure = album.children![at]!
    const photo = describeReorderPhoto(figure, opts, () => text('photo', '照片', 'Photo'))
    if (!photo) return
    const label = [photo.lines[0]!]
    if (changed) {
      const parent = findComponentPath(figure, anchor.imageId).at(-2)
      const sources =
        parent?.tagName?.toLowerCase() === 'picture' ? parent.children!.slice(0, -1) : []
      const files = [photo.src, ...sources.map((source) => attribute(source, 'srcset'))]
        .map(galleryImageFilename)
        .filter(Boolean)
      label.unshift(...new Set(files))
    }
    return {
      albumName:
        album.name?.trim() ||
        attribute(album, 'aria-label')?.trim() ||
        text('album_name', '相簿', 'Photo album'),
      photoLabel: [String(at + 1), ...new Set(label)].join(' · '),
    }
  }
  function changedPhoto() {
    if (closed || !canEdit() || engine.getSelection() !== expected.imageId) return
    const root = engine.getTree()
    const current = readAlbumPhoto(root, expected.imageId, opts)
    if (
      current &&
      current.albumId === expected.albumId &&
      current.figureId === expected.figureId &&
      current.imageSource !== expected.imageSource &&
      root === engine.getTree()
    )
      return current
  }
  const location = describe(tree, target, false)
  if (!location || tree !== engine.getTree() || id !== engine.getSelection() || !canEdit()) return
  trigger.focus({ preventScroll: true })
  let added = 0
  const observer =
    typeof MutationObserver !== 'undefined'
      ? new MutationObserver(() => {
          if (!canEdit()) close()
        })
      : undefined
  const close = openMediaPicker({
    assets: opts.assets,
    i18n: opts.i18n,
    pageImages: () => collectPageImages(engine.getTree(), opts.richText),
    galleryDestination: {
      ...location,
      hasChanged: () => !!changedPhoto(),
      confirmChange() {
        const current = changedPhoto()
        if (!current) return
        const root = engine.getTree()
        const next = describe(root, current, true)
        if (
          !next ||
          root !== engine.getTree() ||
          closed ||
          !canEdit() ||
          engine.getSelection() !== current.imageId
        )
          return
        expected = current
        return next
      },
    },
    acceptsImageAttribute: opts.acceptsImageAttribute,
    acceptsGalleryCaption: opts.acceptsGalleryCaption,
    onInsertGallery(photos) {
      const result = insertAlbumPhotos(engine, expected, photos, {
        ...opts,
        canInsert: () => !closed && canEdit(),
      })
      if (result === true) added = photos.length
      if (result === false) {
        if (changedPhoto())
          return text(
            'photo_changed',
            '原照片已更換。請核對新的插入位置，已選照片與圖說會保留。',
            'The original photo changed. Review the updated position. Your photos and captions are still here.',
          )
        const current = readAlbumPhoto(engine.getTree(), expected.imageId, opts)
        if (
          !current ||
          current.albumId !== expected.albumId ||
          current.figureId !== expected.figureId ||
          current.imageSource !== expected.imageSource
        )
          return text(
            'destination_changed',
            '原照片或相簿已變更。請關閉選圖器，再選擇要補入照片的位置。',
            'The original photo or album changed. Close the picker and choose where to add the photos again.',
          )
      }
      return result
    },
    onClose() {
      closed = true
      observer?.disconnect()
      onClose()
      if (added) opts.onAlbumPhotosAdded?.(added)
    },
  })
  if (!closed)
    observer?.observe(host, {
      attributes: true,
      attributeFilter: ['data-mode', 'data-preview', 'inert', 'hidden'],
    })
  return close
}
