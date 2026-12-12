import {
  createId,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type SigilDoc,
} from '@cluion/sigil-core'
import { pageDevices } from './component-path.js'
import { uiText } from './i18n.js'
import { createReadOnlyPagePreview } from './read-only-page-preview.js'
import { deviceLabel } from './style-device.js'
import { COMPARE_DEVICE_WIDTHS } from './viewport-width.js'

export type PageLinkAuditTarget =
  | { kind: 'section'; id: string }
  | { kind: 'top' }
  | { kind: 'missing' | 'duplicate' | 'unconfirmed' }

const copy = {
  title: ['頁內連結預覽', 'Preview page link'],
  back: ['返回連結清單', 'Back to page links'],
  edit: ['編輯連結', 'Edit link'],
  device: ['預覽裝置', 'Preview device'],
  view: ['連結位置', 'Link location'],
  source: ['查看來源', 'View source'],
  target: ['查看目的地', 'View destination'],
  actual: ['原始大小', 'Actual size'],
  stage: ['頁面預覽', 'Page preview'],
  top: ['目的地是頁首。', 'This link goes to the top of the page.'],
  missing: ['找不到頁內目的地。', 'This link’s destination is missing.'],
  duplicate: [
    '頁內目的地重複，無法唯一定位。',
    'This link has duplicate destinations on the page.',
  ],
  unconfirmed: ['請在成品中確認這個目的地。', 'Confirm this destination in the published page.'],
  sourceHidden: [
    '目前裝置的預覽看不到連結來源。',
    'The link source is hidden in this device preview.',
  ],
  targetHidden: [
    '目前裝置的預覽看不到目的地。',
    'The destination is hidden in this device preview.',
  ],
  unavailable: ['無法開啟頁面預覽。', 'Could not open the page preview.'],
} as const

const styles = `
.sigil-page-link-audit-preview {
  width:min(52rem,calc(100% - 24px));max-height:calc(100dvh - 24px);overflow:auto;
  padding:14px;border:1px solid var(--sigil-color-border,#94a3b8);border-radius:10px;
  background:var(--sigil-color-surface,#fff);color:var(--sigil-color-text,#172033);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);box-shadow:0 16px 56px #0f172a55;
}
.sigil-page-link-audit-preview::backdrop {background:#0f172a75;}
.sigil-page-link-audit-preview > section {display:grid;gap:10px;}
.sigil-page-link-audit-preview :is(h2,p) {margin:0;overflow-wrap:anywhere;}
.sigil-page-link-audit-preview h2 {font-size:1.125rem;}
.sigil-page-link-audit-preview p:empty {display:none;}
.sigil-page-link-audit-preview :is(header,footer,[role=group]) {display:flex;flex-wrap:wrap;gap:6px;align-items:center;}
.sigil-page-link-audit-preview header {justify-content:space-between;}
.sigil-page-link-audit-preview footer {justify-content:flex-end;}
.sigil-page-link-audit-preview label {display:flex;flex-wrap:wrap;gap:6px;align-items:center;}
.sigil-page-link-audit-preview :is(button,select) {
  min-height:44px;min-width:44px;max-width:100%;padding:4px 8px;border:1px solid var(--sigil-color-border-strong,#64748b);
  border-radius:6px;background:var(--sigil-color-surface,#fff);color:inherit;font:inherit;
}
.sigil-page-link-audit-preview select {font-size:16px;}
.sigil-page-link-audit-preview button[aria-pressed=true] {background:var(--sigil-color-accent-soft,#eef2ff);}
.sigil-page-link-audit-preview button:disabled {opacity:.55;}
.sigil-page-link-audit-preview :is(button,select):focus-visible {outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:-2px;}
.sigil-page-link-audit-stage {--sigil-block-preview-height:clamp(130px,42dvh,350px);min-width:0;overflow-x:auto;overscroll-behavior-x:contain;}
.sigil-page-link-audit-stage:focus-visible {outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:-2px;}
`

export function openPageLinkAuditPreview(options: {
  trigger: HTMLButtonElement
  document: SigilDoc
  source: { id: string; name: string; href: string }
  target: PageLinkAuditTarget
  device: ResponsiveDevice
  viewportWidth?: number
  i18n?: I18n
  canvasFrame?: HTMLIFrameElement
  onEdit?(device: ResponsiveDevice): void
  onClose(): void
}) {
  const { trigger, source, target, i18n } = options
  const doc = trigger.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-page-link-audit-preview'
  const css = doc.createElement('style')
  css.textContent = styles
  const layout = doc.createElement('section')
  const head = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-page-link-audit-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const description = doc.createElement('p')
  const address = doc.createElement('bdi')
  address.textContent = source.href
  description.append(source.name ? source.name + ' · ' : '', address)
  const deviceField = doc.createElement('label')
  const caption = doc.createElement('span')
  const devices = doc.createElement('select')
  for (const device of pageDevices) {
    const option = doc.createElement('option')
    option.value = device
    devices.append(option)
  }
  deviceField.append(caption, devices)
  const views = doc.createElement('div')
  views.setAttribute('role', 'group')
  const stage = doc.createElement('div')
  stage.className = 'sigil-page-link-audit-stage'
  const viewport = doc.createElement('div')
  stage.append(viewport)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const footer = doc.createElement('footer')
  let preview: ReturnType<typeof createReadOnlyPagePreview> | undefined
  let inner: Document | undefined
  let device = options.device
  let position: 'source' | 'target' = 'source'
  let actualSize = false
  let closed = false
  let notice: keyof typeof copy | undefined
  const widthFor = (value: ResponsiveDevice) =>
    (value === options.device ? options.viewportWidth : undefined) ?? COMPARE_DEVICE_WIDTHS[value]

  function button(parent: HTMLElement, action: () => void) {
    const control = doc.createElement('button')
    control.type = 'button'
    control.addEventListener('click', action)
    parent.append(control)
    return control
  }
  head.append(title)
  const closeButton = button(head, () => close())
  const sourceButton = button(views, () => goTo('source'))
  const targetButton = button(views, () => goTo('target'))
  const zoom = button(views, () => {
    actualSize = !actualSize
    resizeStage()
    preview?.fitViewport()
    goTo(position)
  })
  const edit =
    options.onEdit &&
    button(footer, () => {
      close(false)
      options.onEdit?.(device)
    })
  layout.append(head, description, deviceField, views, status, stage, footer)
  dialog.append(css, layout)

  function t(key: keyof typeof copy) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'page_links.preview_' + key, copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  function updateNotice() {
    const unresolved = target.kind !== 'section' && target.kind !== 'top' ? target.kind : undefined
    status.textContent = [notice, unresolved]
      .filter((item) => item !== undefined)
      .map(t)
      .join(' ')
  }
  function refreshLocale() {
    title.textContent = t('title')
    caption.textContent = t('device')
    views.setAttribute('aria-label', t('view'))
    stage.setAttribute('aria-label', t('stage'))
    closeButton.textContent = t('back')
    sourceButton.textContent = t('source')
    targetButton.textContent = t('target')
    zoom.textContent = t('actual')
    if (edit) edit.textContent = t('edit')
    for (const option of devices.options) {
      const value = option.value as ResponsiveDevice
      option.textContent = `${deviceLabel(value, i18n)} · ${widthFor(value)} px`
    }
    updateNotice()
  }
  function resizeStage() {
    viewport.style.minInlineSize = actualSize ? `${widthFor(device)}px` : ''
    if (actualSize) {
      stage.setAttribute('role', 'region')
      stage.tabIndex = 0
    } else {
      stage.scrollLeft = 0
      stage.removeAttribute('role')
      stage.removeAttribute('tabindex')
    }
    zoom.setAttribute('aria-pressed', String(actualSize))
  }
  function goTo(view: 'source' | 'target') {
    position = view
    sourceButton.setAttribute('aria-pressed', String(view === 'source'))
    targetButton.setAttribute('aria-pressed', String(view === 'target'))
    if (view === 'target' && target.kind === 'top') {
      preview?.locateComponent?.()
      if (inner?.scrollingElement) inner.scrollingElement.scrollTop = 0
      stage.scrollLeft = 0
      notice = 'top'
    } else {
      const id = view === 'source' ? source.id : target.kind === 'section' ? target.id : undefined
      const located = id && preview?.locateComponent?.(id)
      notice = located ? undefined : view === 'source' ? 'sourceHidden' : 'targetHidden'
      if (located && actualSize) {
        const bounds = inner?.querySelector('[data-sigil-preview-current]')?.getBoundingClientRect()
        if (
          bounds &&
          (bounds.left < stage.scrollLeft || bounds.left >= stage.scrollLeft + stage.clientWidth)
        )
          stage.scrollLeft = Math.max(0, bounds.left - 16)
      }
    }
    updateNotice()
  }
  function close(restoreFocus = true) {
    if (closed) return
    closed = true
    preview?.destroy()
    dialog.close()
    dialog.remove()
    options.onClose()
    if (restoreFocus && trigger.isConnected) trigger.focus({ preventScroll: true })
  }
  function fail() {
    preview?.destroy()
    preview = undefined
    stage.hidden = true
    notice = 'unavailable'
    devices.disabled = sourceButton.disabled = targetButton.disabled = zoom.disabled = true
    updateNotice()
  }
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Tab' || event.key === 'Escape') event.stopPropagation()
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    close()
  })
  dialog.addEventListener('close', () => close())
  devices.addEventListener('change', () => {
    const next = pageDevices.find((value) => value === devices.value)
    if (!next || next === device) return
    device = next
    resizeStage()
    try {
      preview?.setDevice(device, widthFor(device))
      goTo(position)
    } catch {
      fail()
      closeButton.focus()
    }
  })
  trigger.closest('details')?.append(dialog)
  refreshLocale()
  dialog.showModal()
  closeButton.focus({ preventScroll: true })
  devices.value = device
  targetButton.disabled = target.kind !== 'section' && target.kind !== 'top'
  resizeStage()
  try {
    preview = createReadOnlyPagePreview(viewport, options.document, {
      device,
      viewportWidth: widthFor(device),
      i18n,
      canvasFrame: options.canvasFrame,
      keepLocatedComponentInView: true,
      onRendered(rendered) {
        inner = rendered
      },
    })
    goTo('source')
  } catch {
    fail()
  }
  return { close, refreshLocale }
}
