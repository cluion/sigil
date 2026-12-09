import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type ImageSourceDevice,
} from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import type { ReplaceImage } from './image-fields.js'
import { rememberPreviewPhoto } from './preview-photo-memory.js'
import {
  readResponsiveImageSourceState,
  removeResponsiveImageSource,
  type MobileImageOptions,
} from './mobile-image-source.js'

interface MobileImageFieldOptions extends MobileImageOptions {
  i18n?: I18n
}

export function createResponsiveImageField(
  engine: Engine,
  node: ComponentNode,
  device: ImageSourceDevice,
  replace: ReplaceImage,
  syncLabel: (device: ImageSourceDevice, hasOverride: boolean) => void,
  opts?: MobileImageFieldOptions,
) {
  const el = document.createElement('div')
  el.className = 'sigil-field sigil-mobile-image'
  const tablet = device === 'tablet'
  el.setAttribute('role', 'group')
  const title = document.createElement('span')
  title.className = 'sigil-field-label'
  title.id = 'sigil-mobile-image-' + createId()
  el.setAttribute('aria-labelledby', title.id)
  const details = document.createElement('div')
  details.style.cssText = 'display:flex;align-items:center;gap:8px;min-width:0;margin-block:4px 8px'
  const preview = document.createElement('img')
  preview.alt = ''
  preview.style.cssText = 'width:56px;height:56px;object-fit:contain;border-radius:4px'
  const note = document.createElement('span')
  note.className = 'sigil-muted'
  note.id = title.id + '-state'
  details.append(preview, note)
  const row = document.createElement('div')
  row.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap'
  const pick = document.createElement('button')
  pick.type = 'button'
  pick.className = 'sigil-btn'
  if (!tablet) pick.dataset.mobileImagePick = node.id
  pick.dataset.responsiveImagePick = device
  pick.style.minHeight = '44px'
  pick.setAttribute('aria-haspopup', 'dialog')
  pick.setAttribute('aria-describedby', note.id)
  const reset = document.createElement('button')
  reset.type = 'button'
  reset.className = 'sigil-btn sigil-btn--ghost'
  reset.style.minHeight = '44px'
  row.append(pick, reset)
  el.append(title, details, row)
  const events = new AbortController()
  const { signal } = events
  preview.addEventListener(
    'load',
    () => {
      const editor = preview.closest('.sigil-sdk,.sigil-app')
      const frame = editor?.querySelector<HTMLIFrameElement>('iframe.sigil-canvas-iframe')
      if (frame && frame.closest('.sigil-sdk,.sigil-app') === editor)
        rememberPreviewPhoto(frame, preview)
    },
    { signal },
  )
  let close: (() => void) | undefined
  const t = (key: string, fallback: string) =>
    uiText(opts?.i18n, `image.${device}_${key}`, fallback)
  function current() {
    if (signal.aborted || engine.getSelection() !== node.id) return null
    return readResponsiveImageSourceState(engine.getTree(), node.id, device, opts)
  }
  function sync() {
    const state = current()
    el.hidden = !state
    pick.disabled = reset.disabled = !state?.canEdit
    const url = state?.url
    syncLabel(device, !!url)
    pick.textContent = url
      ? t('change', tablet ? '更換平板圖片' : '更換手機圖片')
      : t('choose', tablet ? '選擇平板圖片' : '選擇手機圖片')
    const inheritsTablet =
      !tablet &&
      state &&
      !!readResponsiveImageSourceState(engine.getTree(), node.id, 'tablet', opts)?.url
    note.textContent = tablet
      ? url
        ? t('custom', '768 px 以下使用這張圖片，手機圖源優先。')
        : t('inherited', '平板沿用預設圖片。')
      : url
        ? t('custom', '480 px 以下使用這張圖片。')
        : inheritsTablet
          ? t('inherits_tablet', '480 px 以下沿用平板圖片。')
          : t('inherited', '480 px 以下沿用原有圖源。')
    reset.textContent = inheritsTablet
      ? t('use_tablet', '沿用平板圖片')
      : t('reset', '沿用預設圖片')
    reset.hidden = preview.hidden = !url
    if (url && preview.getAttribute('src') !== url) preview.src = url
    if (!url) preview.removeAttribute('src')
  }
  function refreshLocale() {
    title.textContent = t('title', tablet ? '平板版圖片' : '手機版圖片')
    sync()
  }
  pick.addEventListener(
    'click',
    () => {
      close = replace(node.id, pick, device)
    },
    { signal },
  )
  reset.addEventListener(
    'click',
    () => {
      const panel = el.parentElement
      if (
        !panel ||
        !current()?.canEdit ||
        !removeResponsiveImageSource(engine, node.id, device, opts)
      )
        return
      // Clearing a generated picture can rebuild the settings for the same selected image.
      panel
        .querySelector<HTMLButtonElement>(`[data-responsive-image-pick="${device}"]`)
        ?.focus({ preventScroll: true })
    },
    { signal },
  )
  const unsubscribe = engine.subscribe((event) => {
    if (event.type === 'history') return
    if (event.type === 'patch' && event.patch.type === 'update') {
      const p = event.patch
      if (!(p.attrs || p.removeAttributes || p.locked !== undefined || p.tagName || p.shortcode))
        return
    }
    sync()
  })
  return {
    el,
    refreshLocale,
    destroy() {
      events.abort()
      unsubscribe()
      close?.()
    },
  }
}
