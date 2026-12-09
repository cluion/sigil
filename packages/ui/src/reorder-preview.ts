import {
  createId,
  findNode,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type SigilDoc,
} from '@cluion/sigil-core'
import { createBlockPreviewFrame, createBlockPreviewReadingLink } from './block-preview-frame.js'
import { formSettingsStyles } from './form-settings-styles.js'
import { subscribeLocale, uiText } from './i18n.js'
import { activatePreviewButtonOnTap } from './preview-search-navigation.js'
import { deviceLabel } from './style-device.js'
import { deviceForViewportWidth } from './viewport-width.js'

const copy = {
  title: ['比較排列前後', 'Compare before and after'],
  before: ['目前順序', 'Current order'],
  after: ['排列草稿', 'Draft order'],
  size: ['預覽裝置', 'Preview device'],
  sync: ['同步捲動', 'Sync scrolling'],
  noMatch: ['另一側沒有可對照的位置。', 'There is no matching position in the other preview.'],
  unavailable: ['目前無法載入版面預覽。', 'The layout preview is unavailable.'],
  back: ['返回排列', 'Back to reordering'],
} as const

const styles =
  formSettingsStyles +
  `
.sigil-reorder-preview {
  inline-size:min(64rem,calc(100% - 24px));
}
.sigil-reorder-preview.sigil-theme-dark {
  color-scheme:dark;
  --sigil-color-surface:var(--chrome-surface,#1e293b);
  --sigil-color-text:var(--chrome-text,#f1f5f9);
  --sigil-color-border:var(--chrome-line,#64748b);
  --sigil-color-accent:var(--chrome-accent,#a5b4fc);
}
.sigil-reorder-preview[open] { display:flex; flex-direction:column; gap:8px; overflow:hidden; }
.sigil-reorder-preview-body {
  min-block-size:0; overflow:auto; overscroll-behavior:contain; padding:3px;
}
.sigil-reorder-preview-tools,.sigil-reorder-preview-devices {
  display:flex; gap:6px; flex-wrap:wrap;
}
.sigil-reorder-preview button { touch-action:manipulation; }
.sigil-reorder-preview button[aria-pressed=true] {
  color:var(--sigil-color-accent,var(--chrome-accent,#4338ca)); border-color:currentColor;
}
.sigil-reorder-preview-panes {
  display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; margin-block-start:8px;
}
.sigil-reorder-preview-panes section {
  display:grid; align-content:start; padding:8px; border:1px solid var(--sigil-color-border,var(--chrome-line,#cbd5e1));
  border-radius:8px; min-inline-size:0;
  --sigil-block-preview-height:clamp(160px,50dvh,460px);
}
.sigil-reorder-preview-panes h3 { margin:0; font-size:1rem; }
.sigil-reorder-preview h2,.sigil-reorder-preview footer { flex:none; }
@media(max-width:680px) {
  .sigil-reorder-preview-panes { grid-template-columns:minmax(0,1fr); }
  .sigil-reorder-preview-panes section { --sigil-block-preview-height:clamp(110px,21dvh,205px); }
}
`

const devices = ['desktop', 'tablet', 'mobile'] as const

export function openReorderPreview(options: {
  trigger: HTMLButtonElement
  before: SigilDoc
  after: SigilDoc
  focusId: string
  i18n?: I18n
  canvasFrame?: HTMLIFrameElement
  device?: ResponsiveDevice
  onClose(): void
}) {
  const { trigger, before, after, focusId, i18n, canvasFrame, onClose } = options
  const doc = trigger.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-form-settings-dialog sigil-reorder-preview'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const title = doc.createElement('h2')
  title.id = 'sigil-reorder-preview-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const sheet = doc.createElement('style')
  sheet.textContent = styles
  const body = doc.createElement('div')
  body.className = 'sigil-reorder-preview-body'
  const toolbar = doc.createElement('div')
  toolbar.className = 'sigil-reorder-preview-tools'
  const size = doc.createElement('div')
  size.className = 'sigil-reorder-preview-devices'
  size.setAttribute('role', 'group')
  const noMatch = doc.createElement('p')
  noMatch.setAttribute('role', 'status')
  noMatch.hidden = true
  const layout = doc.createElement('div')
  layout.className = 'sigil-reorder-preview-panes'
  const footer = doc.createElement('footer')

  let closed = false
  let linked = false
  const width =
    canvasFrame?.contentDocument?.documentElement.clientWidth || canvasFrame?.clientWidth
  const originalDevice =
    options.device ?? deviceForViewportWidth(width || doc.documentElement.clientWidth)
  let device = originalDevice
  const reading = createBlockPreviewReadingLink((matched) => (noMatch.hidden = matched))
  const panes = [pane('before', before, 'primary'), pane('after', after, 'secondary')]
  function button(parent: HTMLElement, action: () => void) {
    const control = doc.createElement('button')
    control.type = 'button'
    activatePreviewButtonOnTap(control)
    control.addEventListener('click', action)
    parent.append(control)
    return control
  }
  const deviceButtons = devices.map((key) => ({
    key,
    control: button(size, () => {
      if (device === key) return
      reading.disconnect()
      device = key
      show()
    }),
  }))
  toolbar.append(size)
  const sync = button(toolbar, () => {
    linked = !linked
    connectReading()
    translate()
  })
  const back = button(footer, () => close(true))
  body.append(toolbar, noMatch, layout)
  dialog.append(sheet, title, body, footer)

  function t(key: keyof typeof copy) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'reorder_preview.' + key, copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }

  function pane(key: 'before' | 'after', snapshot: SigilDoc, side: 'primary' | 'secondary') {
    const section = doc.createElement('section')
    const heading = doc.createElement('h3')
    heading.id = title.id + '-' + key
    section.setAttribute('aria-labelledby', heading.id)
    const surface = doc.createElement('div')
    const error = doc.createElement('p')
    error.setAttribute('role', 'status')
    section.append(heading, surface, error)
    layout.append(section)
    const focus = findNode(snapshot.root, focusId)
    let frame: ReturnType<typeof createBlockPreviewFrame> | undefined
    return {
      frame: () => frame,
      translate() {
        heading.textContent = t(key)
        error.textContent = frame ? '' : t('unavailable')
      },
      show() {
        try {
          if (frame) frame.setDevice(device)
          else {
            frame = createBlockPreviewFrame(surface, snapshot.root, {
              canvasFrame,
              i18n,
              device,
              preserveComponentIds: true,
              onReadingInteraction: () => reading.setSource(side),
              page: {
                meta: snapshot.meta,
                stylesheets: snapshot.stylesheets,
                viewportWidth: width,
                viewportDevice: originalDevice,
                focus: focus ? { node: focus, outline: true, openDisclosures: true } : undefined,
              },
            })
          }
        } catch {
          frame?.destroy()
          frame = undefined
        }
      },
      destroy() {
        frame?.destroy()
      },
    }
  }

  function connectReading() {
    if (linked) reading.connect(panes[0]?.frame(), panes[1]?.frame())
    else reading.disconnect()
  }
  function translate() {
    title.textContent = t('title')
    size.setAttribute('aria-label', t('size'))
    sync.textContent = t('sync')
    sync.setAttribute('aria-pressed', String(linked))
    sync.disabled = panes.some((pane) => !pane.frame())
    noMatch.textContent = t('noMatch')
    back.textContent = t('back')
    for (const { key, control } of deviceButtons) {
      control.textContent = deviceLabel(key, i18n)
      control.setAttribute('aria-pressed', String(key === device))
    }
    for (const pane of panes) pane.translate()
  }
  function show() {
    for (const pane of panes) pane.show()
    connectReading()
    translate()
  }
  function close(restoreFocus = false) {
    if (closed) return
    closed = true
    stopLocale()
    reading.disconnect()
    for (const pane of panes) pane.destroy()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (restoreFocus && trigger.isConnected && !trigger.disabled)
      trigger.focus({ preventScroll: true })
    onClose()
  }
  const stopLocale = subscribeLocale(i18n, translate)
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    close(true)
  })
  doc.body.append(dialog)
  dialog.showModal()
  show()
  deviceButtons.find(({ key }) => key === device)?.control.focus()
  return { close }
}
