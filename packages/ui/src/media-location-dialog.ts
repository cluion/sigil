import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import { mediaPickerStyles } from './media-picker-styles.js'
import { mediaPreviewStyles } from './media-preview.js'
import { createMediaUsageList } from './media-usage-list.js'
import {
  wrapPageImageLocation,
  type PageImageLocation,
  type PageImageLocationResume,
  type PreparePageImageLocation,
} from './page-images.js'

interface MediaLocationDialogOptions {
  mount: HTMLElement
  i18n: I18n
  url: string
  componentId: string
  locations: readonly PageImageLocation[]
  resume: PageImageLocationResume
  prepareLocation: PreparePageImageLocation
  onClose(restoreFocus: boolean): void
}

export function openMediaLocationDialog(options: MediaLocationDialogOptions) {
  const { mount, i18n, url, componentId, locations, resume } = options
  const doc = mount.ownerDocument
  const events = new AbortController()
  const { signal } = events
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-media-backdrop sigil-media-modal'
  dialog.setAttribute('aria-modal', 'true')
  const style = doc.createElement('style')
  style.textContent = mediaPickerStyles + mediaPreviewStyles
  const panel = doc.createElement('div')
  panel.className = 'sigil-media-panel'
  panel.dataset.previewing = ''
  const header = doc.createElement('header')
  header.className = 'sigil-media-head'
  const title = doc.createElement('h3')
  title.id = 'sigil-media-location-title-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const done = doc.createElement('button')
  done.type = 'button'
  done.style.minBlockSize = '44px'
  header.append(title, done)
  const body = doc.createElement('div')
  body.className = 'sigil-media-preview'
  const asset = doc.createElement('h4')
  asset.textContent = resume.name ?? ''
  asset.hidden = !asset.textContent
  const usage = createMediaUsageList(doc, i18n, signal, (location, device) => {
    const target = options.prepareLocation(location, url, device)
    if (target)
      return wrapPageImageLocation(target, (open, point) => {
        close(false)
        open(point && { ...point, name: resume.name })
      })
  })
  body.append(asset, usage.el)
  panel.append(header, body)
  dialog.append(style, panel)

  function translate() {
    const locale = (i18n as Partial<ReactiveI18n>).getLocale?.() ?? doc.documentElement.lang
    const english = /^en(?:-|$)/i.test(locale)
    title.textContent = uiText(
      i18n,
      'media.usage_locations',
      english ? 'Image locations' : '圖片使用位置',
    )
    done.textContent = uiText(i18n, 'media.close', english ? 'Close' : '關閉')
    usage.refresh()
  }
  const stopLocale = subscribeLocale(i18n, translate)
  function close(restoreFocus: boolean) {
    if (signal.aborted) return
    usage.closePreview(false)
    events.abort()
    stopLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    options.onClose(restoreFocus)
  }
  done.addEventListener('click', () => close(true), { signal })
  dialog.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return
      event.preventDefault()
      event.stopPropagation()
      if (!usage.closePreview()) close(true)
    },
    { capture: true, signal },
  )
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault()
      if (!usage.closePreview()) close(true)
    },
    { signal },
  )
  dialog.addEventListener('close', () => close(true), { signal })
  translate()
  usage.set(locations)
  mount.append(dialog)
  dialog.showModal()
  usage.restore(resume, componentId, done)
  return { close: () => close(false) }
}
