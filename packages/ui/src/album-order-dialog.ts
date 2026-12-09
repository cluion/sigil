import {
  findNode,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { readAlbumOrder, readAlbumPhoto } from './album-order.js'
import { openAlbumCaptionsDialog } from './album-captions-dialog.js'
import { openAddAlbumPhotos, type AlbumPickerOptions } from './add-album-photos.js'
import { subscribeLocale, uiText } from './i18n.js'
import { openReorderDialog } from './reorder-dialog.js'
import { needsFrameReload } from './reorder-frames.js'

interface AlbumOrderOptions {
  canvasFrame?: HTMLIFrameElement
  device?: ResponsiveDevice
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  registry?: TypeRegistry
}

const unavailableSelector =
  '[hidden],[inert],.sigil-app[data-mode=preview],.sigil-sdk[data-preview]'

export function openAlbumOrderDialog(
  opts: AlbumOrderOptions & {
    engine: Engine
    id: string
    trigger?: HTMLElement | null
    onClose?(imageId?: string): void
  },
) {
  const { engine, id, trigger } = opts
  const tree = engine.getTree()
  const album =
    engine.getSelection() === id &&
    engine.reorderChildren &&
    (!trigger || (trigger.isConnected && !trigger.closest(unavailableSelector)))
      ? readAlbumOrder(tree, id, opts)
      : null
  if (!album || tree !== engine.getTree() || engine.getSelection() !== id) {
    opts.onClose?.()
    return () => {}
  }
  return openReorderDialog({
    ...opts,
    id: album.albumId,
    albumPhoto: album,
    mayReloadFrames(order) {
      const parent = opts.canvasFrame?.contentDocument?.querySelector(
        '[data-sigil-id="' + CSS.escape(album.albumId) + '"]',
      )
      return !!parent && needsFrameReload(parent, order)
    },
    onClose: (parentId) => opts.onClose?.(parentId === album.albumId ? id : undefined),
  })
}

export function createAlbumPhotoActions(
  engine: Engine,
  mount: HTMLElement,
  opts: AlbumOrderOptions & AlbumPickerOptions = {},
) {
  function actionButton() {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'sigil-btn'
    button.style.cssText = 'min-height:44px;max-width:100%;align-self:start;'
    button.setAttribute('aria-haspopup', 'dialog')
    button.hidden = true
    return button
  }
  const order = actionButton()
  order.dataset.reorderAlbumPhotos = ''
  const add = actionButton()
  add.dataset.addAlbumPhotos = ''
  const captions = actionButton()
  let imageId: string | undefined
  let openFor: string | undefined
  let close: (() => void) | undefined
  let destroyed = false
  function canAdd() {
    const selected = engine.getSelection()
    return (
      !!selected &&
      !!engine.insertChildren &&
      !destroyed &&
      !!readAlbumPhoto(engine.getTree(), selected, opts)
    )
  }
  function sync() {
    const root = engine.getTree()
    const photo = imageId && readAlbumPhoto(root, imageId, opts)
    order.hidden = !imageId || !engine.reorderChildren || !readAlbumOrder(root, imageId, opts)
    add.hidden = !photo || !engine.insertChildren
    captions.hidden = !photo || (findNode(root, photo.albumId)?.children?.length ?? 0) < 2
  }
  function label() {
    const lang =
      (opts.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
      add.ownerDocument.documentElement.lang
    const en = /^en(?:-|$)/i.test(lang)
    order.textContent = uiText(
      opts.i18n,
      'reorder.album_title',
      en ? 'Arrange album photos' : '排列相簿照片',
    )
    add.textContent = uiText(
      opts.i18n,
      'media.album.add_after',
      en ? 'Add photos after this photo' : '在此照片後加入',
    )
    captions.textContent = uiText(
      opts.i18n,
      'album_captions.title',
      en ? 'Edit album captions' : '編輯相簿圖說',
    )
  }
  function ended() {
    openFor = undefined
    close = undefined
  }
  function addPhotos(trigger: HTMLElement = add) {
    const id = engine.getSelection()
    if (destroyed || !id || openFor) return
    openFor = id
    const dismiss = openAddAlbumPhotos(engine, mount, trigger, opts, ended)
    if (!destroyed && engine.getSelection() === id && openFor === id && dismiss) close = dismiss
    else {
      dismiss?.()
      ended()
    }
  }
  label()
  add.addEventListener('click', () => {
    if (!add.hidden) addPhotos()
  })
  captions.addEventListener('click', () => {
    if (destroyed || !imageId || openFor || captions.hidden) return
    openFor = imageId
    const dismiss = openAlbumCaptionsDialog(engine, captions, opts, ended)
    if (openFor && dismiss) close = dismiss
    else ended()
  })
  order.addEventListener('click', () => {
    if (destroyed || !imageId || openFor || order.hidden) return
    openFor = imageId
    const dismiss = openAlbumOrderDialog({
      ...opts,
      engine,
      id: imageId,
      trigger: order,
      onClose: ended,
    })
    if (openFor) close = dismiss
  })
  const unsubscribe = engine.subscribe((event) => {
    if (openFor && engine.getSelection() !== openFor) close?.()
    if (imageId && (event.type === 'patch' || event.type === 'tree')) sync()
  })
  const stopLocale = subscribeLocale(opts.i18n, label)
  return {
    elements: [order, add, captions],
    canAdd,
    addPhotos,
    bind(node?: ComponentNode | null) {
      const next = node?.type === 'image' ? node.id : undefined
      if (imageId && imageId !== next) close?.()
      imageId = next
      sync()
    },
    destroy() {
      destroyed = true
      close?.()
      stopLocale()
      unsubscribe()
      imageId = undefined
      order.remove()
      add.remove()
      captions.remove()
    },
  }
}
