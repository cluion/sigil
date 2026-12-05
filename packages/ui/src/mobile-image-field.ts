import { createId, type ComponentNode, type Engine, type I18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import type { ReplaceImage } from './image-fields.js'
import { rememberPreviewPhoto } from './preview-photo-memory.js'
import {
  readMobileImageSource,
  removeMobileImageSource,
  type MobileImageOptions,
} from './mobile-image-source.js'

interface MobileImageFieldOptions extends MobileImageOptions {
  i18n?: I18n
}

export function createMobileImageField(
  engine: Engine,
  node: ComponentNode,
  replace: ReplaceImage,
  labelDefaultSource: (hasMobileImage: boolean) => void,
  opts?: MobileImageFieldOptions,
) {
  const el = document.createElement('div')
  el.className = 'sigil-field sigil-mobile-image'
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
  pick.dataset.mobileImagePick = node.id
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
  const t = (key: string, fallback: string) => uiText(opts?.i18n, 'image.mobile_' + key, fallback)
  function current() {
    if (signal.aborted || engine.getSelection() !== node.id) return null
    return readMobileImageSource(engine.getTree(), node.id, opts)
  }
  function sync() {
    const state = current()
    el.hidden = !state
    pick.disabled = reset.disabled = !state?.canEdit
    const url = state?.url
    labelDefaultSource(!!url)
    pick.textContent = url ? t('change', '更換手機圖片') : t('choose', '選擇手機圖片')
    note.textContent = url
      ? t('custom', '480 px 以下使用這張圖片。')
      : t('inherited', '480 px 以下沿用原有圖源。')
    reset.hidden = preview.hidden = !url
    if (url && preview.getAttribute('src') !== url) preview.src = url
    if (!url) preview.removeAttribute('src')
  }
  function refreshLocale() {
    title.textContent = t('title', '手機版圖片')
    reset.textContent = t('reset', '沿用預設圖片')
    sync()
  }
  pick.addEventListener(
    'click',
    () => {
      close = replace(node.id, pick, 'mobile')
    },
    { signal },
  )
  reset.addEventListener(
    'click',
    () => {
      const panel = el.parentElement
      if (!panel || !current()?.canEdit || !removeMobileImageSource(engine, node.id, opts)) return
      // Clearing a generated picture can rebuild the settings for the same selected image.
      panel
        .querySelector<HTMLButtonElement>('[data-mobile-image-pick]')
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
