import {
  createId,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type SigilDoc,
} from '@cluion/sigil-core'
import {
  BLOCK_PREVIEW_DEVICE_WIDTHS,
  createBlockPreviewFrame,
  createBlockPreviewReadingLink,
} from './block-preview-frame.js'
import { formSettingsStyles } from './form-settings-styles.js'
import { subscribeLocale, uiText } from './i18n.js'
import { activatePreviewButtonOnTap } from './preview-search-navigation.js'
import { deviceLabel } from './style-device.js'
import { createViewportWidthControl } from './viewport-width-control.js'
import { deviceForViewportWidth } from './viewport-width.js'

const copy = {
  title: ['比較排列前後', 'Compare before and after'],
  before: ['目前順序', 'Current order'],
  after: ['排列草稿', 'Draft order'],
  layout: ['預覽顯示方式', 'Preview layout'],
  both: ['同時顯示', 'Both'],
  currentOnly: ['只看目前', 'Current'],
  draftOnly: ['只看草稿', 'Draft'],
  size: ['預覽裝置', 'Preview device'],
  width: ['預覽寬度', 'Preview width'],
  sync: ['同步捲動', 'Sync scrolling'],
  target: ['變動圖層', 'Changed layer'],
  previousLayer: ['上一個變動圖層', 'Previous changed layer'],
  nextLayer: ['下一個變動圖層', 'Next changed layer'],
  layerPosition: [
    '{name}，從第 {from} 項移到第 {to} 項',
    '{name} moved from position {from} to position {to}',
  ],
  layerHidden: ['這個圖層在此寬度沒有顯示。', 'This layer is not visible at this width.'],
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
  --sigil-color-on-accent:var(--chrome-on-accent,#0f172a);
}
.sigil-reorder-preview[open] { display:flex; flex-direction:column; gap:8px; overflow:hidden; }
.sigil-reorder-preview-body {
  min-block-size:0; overflow:auto; overscroll-behavior:contain; padding:3px;
}
.sigil-reorder-preview-tools,.sigil-reorder-preview-devices {
  display:flex; gap:6px; flex-wrap:wrap;
}
.sigil-reorder-preview-navigation {
  display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:end;gap:6px;margin-block-start:8px;
}
.sigil-reorder-preview .sigil-reorder-preview-navigation button {min-inline-size:44px;}
.sigil-reorder-preview-navigation select {min-block-size:44px;}
.sigil-reorder-preview-target-status {
  position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;
}
.sigil-reorder-preview button { touch-action:manipulation; }
.sigil-reorder-preview button[aria-pressed=true] {
  color:var(--sigil-color-accent,var(--chrome-accent,#4338ca)); border-color:currentColor;
}
.sigil-reorder-preview-layout {
  display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:6px;
  inline-size:min(100%,25rem); margin-block-start:8px;
}
.sigil-reorder-preview-layout button[aria-pressed=true] {
  background:color-mix(in srgb, currentColor 14%, var(--sigil-color-surface,var(--chrome-surface,#fff)));
  font-weight:600;
}
.sigil-reorder-preview-panes {
  display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; margin-block-start:8px;
}
.sigil-reorder-preview-panes section {
  display:grid; align-content:start; padding:8px; border:1px solid var(--sigil-color-border,var(--chrome-line,#cbd5e1));
  border-radius:8px; min-inline-size:0;
  --sigil-block-preview-height:clamp(160px,50dvh,460px);
}
.sigil-reorder-preview-panes[data-single] { grid-template-columns:minmax(0,1fr); }
.sigil-reorder-preview-panes[data-single] section {
  grid-area:1 / 1; --sigil-block-preview-height:clamp(220px,48dvh,480px);
}
.sigil-reorder-preview-panes section[data-inactive] { visibility:hidden; pointer-events:none; }
.sigil-reorder-preview-panes h3 { margin:0; font-size:1rem; }
.sigil-reorder-preview h2,.sigil-reorder-preview footer { flex:none; }
.sigil-reorder-preview .sigil-reorder-preview-warning {
  flex-basis:100%;padding-inline-start:8px;
  border-inline-start:3px solid var(--sigil-color-accent,var(--chrome-accent,#4338ca));
}
.sigil-reorder-preview button.sigil-reorder-preview-apply:not(:disabled) {
  background:var(--sigil-color-accent,var(--chrome-accent,#4338ca));
  color:var(--sigil-color-on-accent,var(--chrome-on-accent,#fff));border-color:transparent;
}
@media(max-width:680px) {
  .sigil-reorder-preview-panes { grid-template-columns:minmax(0,1fr); }
  .sigil-reorder-preview-panes:not([data-single]) section { --sigil-block-preview-height:clamp(110px,21dvh,205px); }
  .sigil-reorder-preview-panes[data-single] section { --sigil-block-preview-height:clamp(220px,calc(100dvh - 410px),480px); }
}
`

const devices = ['desktop', 'tablet', 'mobile'] as const
const layouts = ['both', 'before', 'after'] as const
type PreviewLayout = (typeof layouts)[number]

export interface ReorderPreviewView {
  device: ResponsiveDevice
  widths: ReadonlyMap<ResponsiveDevice, number>
  linked: boolean
  targetId?: string
  layout: PreviewLayout
}

export function openReorderPreview(options: {
  trigger: HTMLButtonElement
  before: SigilDoc
  after: SigilDoc
  focusId: string
  changedLayers: readonly { id: string; name: string; from: number; to: number }[]
  i18n?: I18n
  canvasFrame?: HTMLIFrameElement
  device?: ResponsiveDevice
  initialView?: ReorderPreviewView
  getApplyText(): string
  getApplyWarning(): string
  onApply(): void
  onClose(view: ReorderPreviewView): void
}) {
  const { trigger, before, after, focusId, changedLayers, i18n, canvasFrame, onClose } = options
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
  const applyWarning = doc.createElement('p')
  applyWarning.id = title.id + '-apply-warning'
  applyWarning.className = 'sigil-reorder-preview-warning'
  footer.append(applyWarning)

  let closed = false
  let linked = options.initialView?.linked ?? false
  let view = options.initialView?.layout ?? 'both'
  const width =
    canvasFrame?.contentDocument?.documentElement.clientWidth || canvasFrame?.clientWidth
  const originalDevice =
    options.device ?? deviceForViewportWidth(width || doc.documentElement.clientWidth)
  let device = options.initialView?.device ?? originalDevice
  const widths = new Map(options.initialView?.widths)
  const remembered = changedLayers.findIndex((layer) => layer.id === options.initialView?.targetId)
  let targetIndex =
    remembered >= 0
      ? remembered
      : Math.max(
          0,
          changedLayers.findIndex((layer) => layer.id === focusId),
        )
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
      if (device !== key) setDevice(key)
    }),
  }))
  const widthControl = createViewportWidthControl({
    mount: dialog,
    i18n,
    getTitle: () => t('width'),
    getViewportWidth: previewWidth,
    getCurrentWidth: previewWidth,
    getReferenceWidth: () => width || null,
    setViewportWidth(value) {
      const next = deviceForViewportWidth(value)
      widths.set(next, value)
      setDevice(next)
    },
    resetViewportWidth() {
      widths.set(device, BLOCK_PREVIEW_DEVICE_WIDTHS[device])
      setDevice(device)
    },
  })
  toolbar.append(size, widthControl.button)
  const sync = button(toolbar, () => {
    linked = !linked
    connectReading()
    translate()
  })
  const layoutControl = doc.createElement('div')
  layoutControl.className = 'sigil-reorder-preview-layout'
  layoutControl.setAttribute('role', 'group')
  const layoutButtons = layouts.map((key) => ({
    key,
    control: button(layoutControl, () => setLayout(key)),
  }))
  const navigation = doc.createElement('div')
  navigation.className = 'sigil-reorder-preview-navigation'
  navigation.hidden = !changedLayers.length
  const previousLayer = button(navigation, () => locateLayer(targetIndex - 1))
  previousLayer.textContent = '↑'
  const targetLabel = doc.createElement('label')
  const targetCaption = doc.createElement('span')
  const target = doc.createElement('select')
  const targetOptions = changedLayers.map((layer) => {
    const option = doc.createElement('option')
    option.value = layer.id
    option.textContent = `${layer.name} · ${layer.from} → ${layer.to}`
    return option
  })
  target.append(...targetOptions)
  target.addEventListener('change', () => locateLayer(target.selectedIndex))
  targetLabel.append(targetCaption, target)
  navigation.append(targetLabel)
  const nextLayer = button(navigation, () => locateLayer(targetIndex + 1))
  nextLayer.textContent = '↓'
  const targetStatus = doc.createElement('p')
  targetStatus.className = 'sigil-reorder-preview-target-status'
  targetStatus.setAttribute('role', 'status')
  const back = button(footer, () => close(true))
  const apply = button(footer, () => {
    if (!closed && !apply.disabled) options.onApply()
  })
  apply.className = 'sigil-reorder-preview-apply'
  body.append(toolbar, navigation, targetStatus, layoutControl, noMatch, layout)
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
    let frame: ReturnType<typeof createBlockPreviewFrame> | undefined
    let targetVisible: boolean | undefined
    function showNotice() {
      error.textContent = !frame
        ? t('unavailable')
        : targetVisible === false
          ? t('layerHidden')
          : ''
    }
    return {
      key,
      side,
      frame: () => frame,
      setInactive(inactive: boolean) {
        section.toggleAttribute('data-inactive', inactive)
        section.inert = inactive
      },
      locate(id: string) {
        frame?.locateComponent?.(id)
      },
      translate() {
        heading.textContent = t(key)
        showNotice()
      },
      show() {
        try {
          if (frame) frame.setDevice(device, previewWidth())
          else {
            frame = createBlockPreviewFrame(surface, snapshot.root, {
              canvasFrame,
              i18n,
              device,
              viewportWidth: previewWidth(),
              preserveComponentIds: true,
              keepLocatedComponentInView: true,
              onReadingInteraction: () => reading.setSource(side),
              onComponentVisibility(visible) {
                targetVisible = visible
                showNotice()
              },
              page: {
                meta: snapshot.meta,
                stylesheets: snapshot.stylesheets,
              },
            })
            frame.locateComponent?.(changedLayers[targetIndex]?.id ?? focusId)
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

  function previewWidth() {
    const preset = BLOCK_PREVIEW_DEVICE_WIDTHS[device]
    const matchesCanvas =
      width && device === originalDevice && deviceForViewportWidth(width) === device
    return widths.get(device) ?? (matchesCanvas ? width : preset)
  }

  function setDevice(next: ResponsiveDevice) {
    reading.disconnect()
    device = next
    show()
  }

  function connectReading() {
    if (linked && view === 'both') reading.connect(panes[0]?.frame(), panes[1]?.frame())
    else reading.disconnect()
  }

  function showLayout() {
    layout.toggleAttribute('data-single', view !== 'both')
    for (const pane of panes) pane.setInactive(view !== 'both' && view !== pane.key)
  }

  function setLayout(next: PreviewLayout) {
    if (next === view) return
    const active = panes.find((pane) => pane.key === (view === 'both' ? next : view))
    const position = active?.frame()?.readPosition()
    reading.disconnect()
    view = next
    showLayout()
    for (const pane of panes) pane.frame()?.fitViewport()
    const destination = next === 'both' ? active : panes.find((pane) => pane.key === next)
    if (destination) {
      if (position) destination.frame()?.restorePosition(position)
      reading.setSource(destination.side)
    }
    connectReading()
    translate()
  }

  function locateLayer(index: number) {
    const layer = changedLayers[index]
    if (!layer || index === targetIndex) return
    const focused = doc.activeElement
    targetIndex = index
    reading.disconnect()
    for (const pane of panes) pane.locate(layer.id)
    connectReading()
    translate()
    if (
      (focused === previousLayer && previousLayer.disabled) ||
      (focused === nextLayer && nextLayer.disabled)
    )
      target.focus({ preventScroll: true })
  }

  function translateNavigation() {
    targetCaption.textContent = t('target')
    previousLayer.title = t('previousLayer')
    nextLayer.title = t('nextLayer')
    previousLayer.setAttribute('aria-label', previousLayer.title)
    nextLayer.setAttribute('aria-label', nextLayer.title)
    previousLayer.disabled = targetIndex === 0
    nextLayer.disabled = targetIndex >= changedLayers.length - 1
    target.selectedIndex = targetIndex
    const layer = changedLayers[targetIndex]
    if (layer) {
      const message = t('layerPosition')
        .replace('{from}', String(layer.from))
        .replace('{to}', String(layer.to))
        .replace('{name}', () => layer.name)
      if (targetStatus.textContent !== message) targetStatus.textContent = message
    }
  }

  function translate() {
    title.textContent = t('title')
    size.setAttribute('aria-label', t('size'))
    layoutControl.setAttribute('aria-label', t('layout'))
    for (const { key, control } of layoutButtons) {
      control.textContent = t(
        key === 'before' ? 'currentOnly' : key === 'after' ? 'draftOnly' : key,
      )
      control.setAttribute('aria-pressed', String(key === view))
    }
    sync.textContent = t('sync')
    sync.setAttribute('aria-pressed', String(linked))
    const unavailable = panes.some((pane) => !pane.frame())
    sync.disabled = view !== 'both' || unavailable
    translateNavigation()
    noMatch.textContent = t('noMatch')
    back.textContent = t('back')
    apply.textContent = options.getApplyText()
    apply.disabled = unavailable
    const warning = options.getApplyWarning()
    applyWarning.hidden = !warning
    applyWarning.textContent = warning
    if (warning) apply.setAttribute('aria-describedby', applyWarning.id)
    else apply.removeAttribute('aria-describedby')
    for (const { key, control } of deviceButtons) {
      control.textContent = deviceLabel(key, i18n)
      control.setAttribute('aria-pressed', String(key === device))
    }
    for (const pane of panes) pane.translate()
    widthControl.refresh()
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
    widthControl.destroy()
    reading.disconnect()
    for (const pane of panes) pane.destroy()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (restoreFocus && trigger.isConnected && !trigger.disabled)
      trigger.focus({ preventScroll: true })
    onClose({ device, widths, linked, targetId: changedLayers[targetIndex]?.id, layout: view })
  }
  const stopLocale = subscribeLocale(i18n, translate)
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    close(true)
  })
  doc.body.append(dialog)
  dialog.showModal()
  showLayout()
  show()
  deviceButtons.find(({ key }) => key === device)?.control.focus()
  return { close }
}
