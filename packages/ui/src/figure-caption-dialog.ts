import { createId, findNode, type Engine, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { createFigureCaptionField } from './figure-caption-field.js'
import { readFigureCaption, type FigureCaptionOptions } from './figure-caption.js'
import { subscribeLocale, uiText } from './i18n.js'
import { attribute } from './link-destination.js'
import { createGalleryPhotos } from './template-gallery-photos.js'

const css = `
.sigil-photo-caption-dialog {
  box-sizing:border-box;inline-size:min(36rem,calc(100% - 20px));max-block-size:calc(100dvh - 20px);
  overflow:auto;overscroll-behavior:contain;padding:14px;border:1px solid var(--sigil-color-border-strong,#94a3b8);
  border-radius:12px;color:var(--sigil-color-text,#172033);background:var(--sigil-color-surface,#fff);
  font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-theme-dark .sigil-photo-caption-dialog,.sigil-photo-caption-dialog.sigil-theme-dark {
  color-scheme:dark;color:var(--sigil-color-text,#f8fafc);background:var(--sigil-color-surface,#1e293b);
}
.sigil-photo-caption-dialog::backdrop {background:rgb(15 23 42 / 46%);}
.sigil-photo-caption-dialog h2 {margin:0 0 12px;font-size:1.15rem;}
.sigil-photo-caption-dialog .sigil-figure-caption {margin:12px 0 0;}
.sigil-photo-caption-dialog [data-caption-actions] {margin-block-start:4px;}
.sigil-photo-caption-preview {margin:0;overflow:hidden;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:8px;}
.sigil-photo-caption-image {
  display:grid;place-items:center;block-size:clamp(82px,26dvh,230px);min-inline-size:0;
  background:var(--sigil-color-surface-2,#e2e8f0);color:var(--sigil-color-muted,#475569);
}
.sigil-photo-caption-dialog.sigil-theme-dark .sigil-photo-caption-image {
  background:var(--sigil-color-bg,#0f172a);color:var(--sigil-color-muted,#cbd5e1);
}
.sigil-photo-caption-image p {margin:0;padding:8px;text-align:center;}
.sigil-photo-caption-image[data-ready=true] p {display:none;}
.sigil-photo-caption-image canvas {inline-size:100%;block-size:100%;min-inline-size:0;min-block-size:0;object-fit:contain;}
.sigil-photo-caption-preview figcaption {
  padding:8px 10px;border-block-start:1px solid var(--sigil-color-border,#cbd5e1);
  max-block-size:7em;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;
}
`

export function openFigureCaptionDialog({
  engine,
  mount,
  frame,
  imageId,
  i18n,
  onClose,
  ...options
}: FigureCaptionOptions & {
  engine: Engine
  mount: HTMLElement
  frame: HTMLIFrameElement
  imageId: string
  i18n?: I18n
  onClose(): void
}): (() => void) | undefined {
  const root = engine.getTree()
  const imageNode = findNode(root, imageId)
  if (
    !imageNode ||
    engine.getSelection() !== imageId ||
    mount.closest('[hidden],[inert]') ||
    !readFigureCaption(root, imageId, options)
  )
    return

  const doc = mount.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-photo-caption-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!mount.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = css
  const title = doc.createElement('h2')
  title.id = `sigil-photo-caption-${createId()}`
  dialog.setAttribute('aria-labelledby', title.id)
  const preview = doc.createElement('figure')
  preview.className = 'sigil-photo-caption-preview'
  const image = doc.createElement('div')
  image.className = 'sigil-photo-caption-image'
  const fallback = doc.createElement('p')
  image.append(fallback)
  const caption = doc.createElement('figcaption')
  caption.hidden = true
  preview.append(image, caption)

  let closed = false
  const photos = createGalleryPhotos(frame)
  const field = createFigureCaptionField(engine, {
    ...options,
    i18n,
    canEdit: () => !closed && dialog.open && options.canEdit?.() !== false,
    onDone: close,
    onDraft(value, stale) {
      caption.hidden = stale || !value.trim()
      const text = caption.hidden ? '' : value
      if (caption.textContent !== text) caption.textContent = text
    },
  })

  function translate() {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const english = /^en(?:-|$)/i.test(locale)
    title.textContent = uiText(
      i18n,
      'image.caption_dialog',
      english ? 'Edit photo caption' : '編輯照片圖說',
    )
    preview.setAttribute(
      'aria-label',
      uiText(i18n, 'image.caption_preview', english ? 'Caption preview' : '圖說預覽'),
    )
    fallback.textContent = uiText(
      i18n,
      'image.caption_photo_unavailable',
      english ? 'Photo preview unavailable.' : '無法顯示照片預覽。',
    )
    field.refreshLocale()
  }

  let source = ''
  function refreshPhoto() {
    const current = findNode(engine.getTree(), imageId) ?? undefined
    const next = attribute(current, 'src')?.trim() ?? ''
    if (source === next) return
    source = next
    if (source) photos.observe(image, source, imageId)
    else photos.unobserve(image)
  }

  const unsubscribeLocale = subscribeLocale(i18n, translate)
  const unsubscribe = engine.subscribe((event) => {
    if (event.type === 'history') return
    if (engine.getSelection() !== imageId) close()
    else refreshPhoto()
  })

  function close() {
    if (closed) return
    closed = true
    unsubscribeLocale()
    unsubscribe()
    photos.destroy()
    field.destroy()
    if (dialog.open) dialog.close()
    dialog.remove()
    onClose()
  }

  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (!field.isComposing()) close()
  })
  dialog.append(style, title, preview, field.el)
  mount.append(dialog)
  field.bind(imageNode)
  translate()
  try {
    dialog.showModal()
    if (!field.begin()) {
      close()
      return
    }
    refreshPhoto()
  } catch (error) {
    close()
    throw error
  }
  return close
}
