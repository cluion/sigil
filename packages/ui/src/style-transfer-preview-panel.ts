import { createId, type I18n, type ResponsiveDevice } from '@cluion/sigil-core'
import {
  createStylePreviewJump,
  jumpCaptions,
  type StylePreviewTarget,
} from './style-preview-jump.js'
import { createStyleChangesPreviewFrame } from './style-transfer-preview-frame.js'
import {
  createStylePreviewDifferences,
  revealStylePreviewViewport,
  styleDifferenceCaptions,
  styleDifferenceStyles,
} from './style-preview-differences.js'
import type { StylePreviewText } from './style-preview-marker.js'
import { createViewportWidthControl } from './viewport-width-control.js'
import { COMPARE_DEVICE_WIDTHS, deviceForViewportWidth } from './viewport-width.js'

export const previewCaptions = {
  ...jumpCaptions,
  ...styleDifferenceCaptions,
  before: ['套用前', 'Before'],
  after: ['套用後', 'After'],
  compare: ['同時對照', 'Compare both'],
  compare_compact: ['雙畫面', 'Both'],
  overlay: ['疊圖對照', 'Overlay comparison'],
  overlay_compact: ['疊圖', 'Overlay'],
  overlay_position: ['疊圖分隔位置', 'Overlay divider position'],
  overlay_value: ['套用前 {before}%，套用後 {after}%', '{before}% before, {after}% after'],
  overlay_reference_value: [
    '{reference} {before}%，{candidate} {after}%',
    '{reference} {before}%, {candidate} {after}%',
  ],
  overlay_scroll_edge: ['其中一側已到捲動邊界。', 'One preview has reached its scroll limit.'],
  sync_scroll: ['同步捲動', 'Sync scrolling'],
  size_unavailable: ['無可量測尺寸', 'Size unavailable'],
  width_change: ['寬 {value} px', 'Width {value} px'],
  height_change: ['高 {value} px', 'Height {value} px'],
  actual: ['原尺寸', 'Actual size'],
  previous: ['上一個元件', 'Previous component'],
  next: ['下一個元件', 'Next component'],
  frame: ['樣式預覽', 'Style preview'],
  unavailable: ['無法載入此預覽。', 'Could not load this preview.'],
  hidden: ['這個元件目前無法在此尺寸顯示。', 'This component is not visible at this size.'],
  preview_device: ['預覽裝置', 'Preview device'],
  preview_width: ['預覽寬度', 'Preview width'],
  editing_device: ['套用後會儲存{device}樣式。', 'Applying saves {device} styles.'],
} as const

export const styleChangesPreviewStyles = `
.sigil-style-target-preview {display:flex;flex:1 0 10rem;flex-direction:column;min-height:0;border-block:1px solid var(--st-line);}
.sigil-style-preview-toolbar {display:flex;align-items:center;flex-wrap:wrap;gap:6px;padding:8px 16px 4px;}
.sigil-style-preview-switch,.sigil-style-preview-nav {display:flex;gap:4px;}
.sigil-style-preview-nav {margin-inline-start:auto;}
.sigil-style-preview-switch {flex-wrap:wrap;min-inline-size:0;max-inline-size:100%;padding:2px;background:var(--st-soft);border-radius:7px;}
.sigil-style-preview-switch-compact {display:none;}
.sigil-style-preview-switch button {background:transparent;border-color:transparent;}
.sigil-style-preview-switch button[aria-pressed=true] {background:var(--st-bg);border-color:var(--st-accent);color:var(--st-accent);font-weight:600;}
:is(.sigil-style-preview-size,.sigil-style-preview-sync)[aria-pressed=true] {background:var(--st-soft);border-color:var(--st-accent);color:var(--st-accent);}
.sigil-style-preview-device {min-inline-size:0;display:grid;gap:2px;}
.sigil-style-preview-device > label {display:flex;align-items:center;gap:6px;}
.sigil-style-preview-device select {min-inline-size:0;max-inline-size:100%;flex:1;}
.sigil-style-preview-device small {color:var(--st-muted);}
.sigil-style-preview-device[data-width-control] {grid-template-columns:minmax(0,1fr) auto;align-items:end;column-gap:8px;}
.sigil-style-preview-device[data-width-control] small {grid-column:1/-1;}
.sigil-style-preview-nav button[aria-disabled=true] {opacity:.55;cursor:default;}
.sigil-style-preview-location,.sigil-style-preview-notice {padding:4px 16px;color:var(--st-muted);}
.sigil-style-preview-location {display:flex;align-items:baseline;gap:8px;max-block-size:5.6em;overflow:auto;}
.sigil-style-preview-location strong {flex:none;color:var(--st-text);font-variant-numeric:tabular-nums;}
.sigil-style-preview-size-change {margin-inline-start:auto;color:var(--st-text);font-variant-numeric:tabular-nums;}
.sigil-style-preview-viewport {flex:1;min-height:0;position:relative;overflow:hidden;background:var(--sigil-color-bg,#f1f5f9);}
.sigil-style-preview-panes {display:grid;grid-template-columns:minmax(0,1fr);block-size:100%;}
.sigil-style-preview-panes[data-comparing] {grid-template-columns:repeat(2,minmax(0,1fr));gap:4px;}
.sigil-style-preview-panes[data-overlay] {position:relative;grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr);gap:0;}
.sigil-style-preview-panes[data-overlay] > .sigil-style-preview-pane {grid-area:1/1;}
.sigil-style-preview-panes[data-overlay] > .sigil-style-preview-pane:first-child {
  z-index:1;clip-path:inset(0 calc(100% - var(--st-overlay-reveal,50%)) 0 0);pointer-events:none;
}
.sigil-style-preview-panes[data-overlay] .sigil-device-compare-viewport {scrollbar-width:none;}
.sigil-style-preview-panes[data-overlay] .sigil-device-compare-viewport::-webkit-scrollbar {display:none;}
.sigil-style-preview-panes[data-overlay]:not([data-overlay-end])::after {
  position:absolute;inset:0 auto 0 var(--st-overlay-reveal,50%);inline-size:2px;z-index:2;pointer-events:none;
  background:var(--st-accent);box-shadow:0 0 0 1px var(--st-bg);content:'';transform:translateX(-50%);
}
.sigil-style-preview-overlay-controls:not([hidden]) {display:grid;flex:none;align-items:center;
  grid-template-columns:auto minmax(36px,1fr) auto;gap:8px;padding:0 12px;direction:ltr;color:var(--st-text);}
.sigil-style-preview-overlay-controls span {font-weight:600;}
.sigil-style-target-preview[data-reference-comparison] .sigil-style-preview-overlay-controls {
  grid-template-columns:minmax(0,1fr) minmax(36px,2fr) minmax(0,1fr);
}
.sigil-style-target-preview[data-reference-comparison] :is(.sigil-style-preview-pane-label,.sigil-style-preview-overlay-controls span) {
  overflow-wrap:anywhere;
}
.sigil-style-preview-overlay-controls input {min-inline-size:0;inline-size:100%;min-block-size:44px;margin:0;accent-color:var(--st-accent);}
.sigil-style-preview-overlay-status {position:absolute;z-index:3;inset:auto 4px 4px auto;
  max-inline-size:calc(100% - 8px);margin:0;padding:4px 8px;border-radius:4px;
  background:var(--st-bg);color:var(--st-text);border:1px solid var(--st-line);pointer-events:none;}
.sigil-style-preview-pane {display:flex;flex-direction:column;min-inline-size:0;min-block-size:0;overflow:hidden;}
.sigil-style-preview-pane > p {display:flex;flex-wrap:wrap;justify-content:space-between;gap:2px 8px;margin:0;padding:4px 8px;background:var(--st-soft);color:var(--st-text);}
.sigil-style-preview-pane > p[hidden] {display:none;}
.sigil-style-preview-pane-label {font-weight:600;}
.sigil-style-preview-pane-size {font-variant-numeric:tabular-nums;}
.sigil-style-preview-pane-view {flex:1;min-inline-size:0;min-block-size:0;}
.sigil-style-preview-jump:not([hidden]) {position:absolute;inset:4px 4px auto auto;z-index:4;display:flex;flex-direction:column;gap:6px;box-sizing:border-box;inline-size:min(30rem,calc(100% - 8px));max-block-size:calc(100% - 8px);padding:8px;background:var(--st-bg);color:var(--st-text);border:1px solid var(--st-line);border-radius:8px;box-shadow:0 4px 16px #0f172a38;}
.sigil-style-preview-jump > div:first-child {display:flex;gap:4px;}
.sigil-style-preview-jump input {flex:1;min-inline-size:0;}
.sigil-style-preview-jump button {flex:none;}
.sigil-style-preview-jump-results {min-block-size:0;overflow:auto;overscroll-behavior:contain;}
.sigil-style-preview-jump-results button {display:block;inline-size:100%;text-align:start;overflow-wrap:anywhere;}
.sigil-style-preview-jump-results button + button {margin-block-start:3px;}
@media (max-width:520px) {
  .sigil-style-preview-toolbar,.sigil-style-preview-location,.sigil-style-preview-notice {padding-inline:8px;}
  .sigil-style-preview-jump input {font-size:16px;}
  .sigil-style-preview-device {flex:1 0 100%;}
  .sigil-style-preview-device > label {display:grid;grid-template-columns:minmax(0,1fr);}
  .sigil-style-preview-device select {font-size:16px;}
  .sigil-style-preview-switch-full {display:none;}
  .sigil-style-preview-switch-compact {display:inline;}
}
@media (max-width:620px) {
  .sigil-style-preview-panes[data-comparing]:not([data-overlay]) {grid-template-columns:minmax(0,1fr);grid-template-rows:repeat(2,minmax(0,1fr));}
  dialog[data-preview] > form:has(> .sigil-style-target-preview .sigil-style-preview-panes[data-comparing]:not([data-overlay])) {min-block-size:44rem;}
}
@media (orientation:landscape) and (max-height:440px) {
  .sigil-style-target-preview {display:grid;grid-template-columns:auto minmax(5rem,1fr);grid-template-rows:auto auto minmax(0,1fr);}
  .sigil-style-preview-toolbar {padding:4px 6px;}
  .sigil-style-preview-location {align-self:center;padding:2px 6px;max-block-size:2.8em;}
  .sigil-style-preview-notice,.sigil-style-preview-viewport {grid-column:1/-1;}
  .sigil-style-preview-viewport {grid-row:3;}
  .sigil-style-target-preview[data-overlay-preview] {grid-template-rows:auto auto auto minmax(0,1fr);}
  .sigil-style-preview-overlay-controls {grid-column:1/-1;grid-row:2;}
  .sigil-style-target-preview[data-overlay-preview] .sigil-style-preview-notice {grid-row:3;}
  .sigil-style-target-preview[data-overlay-preview] .sigil-style-preview-viewport {grid-row:4;}
}
${styleDifferenceStyles}
`

type FrameOptions = Parameters<typeof createStyleChangesPreviewFrame>[1]
type StylePreviewFrame = ReturnType<typeof createStyleChangesPreviewFrame>
type PreviewSide = 'before' | 'after'
export interface StylePreviewView {
  targetId?: string
  index: number
  device: FrameOptions['device']
  after: boolean
  actualSize: boolean
  comparing?: boolean
  overlayPercent?: number
  scrollLinked?: boolean
  widths?: ReadonlyMap<ResponsiveDevice, number>
}

interface PanelOptions extends Omit<FrameOptions, 'title' | 'unavailableLabel' | 'onReady'> {
  targets: readonly StylePreviewTarget[]
  extraAction?: HTMLButtonElement
  previewDeviceLabel?: (device: FrameOptions['device']) => string
  previewDevices?: readonly FrameOptions['device'][]
  applyingDevices?: readonly FrameOptions['device'][]
  initialPreviewDevice?: FrameOptions['device']
  initialView?: StylePreviewView
  comparisonProperties?: readonly string[]
  referenceChanges?: NonNullable<FrameOptions['changes']>
  widthControl?: {
    mount: HTMLElement
    i18n?: I18n
    initialWidths?: ReadonlyMap<ResponsiveDevice, number>
    getReferenceWidth?(): number | null
  }
  onViewportChange?(frame: HTMLIFrameElement): void
  text(key: keyof typeof previewCaptions): string
}

/** Inspect each chosen component in a single isolated copy of the canvas. */
export function createStyleChangesPreviewPanel(mount: HTMLElement, opts: PanelOptions) {
  const doc = mount.ownerDocument
  const toolbar = doc.createElement('div')
  toolbar.className = 'sigil-style-preview-toolbar'
  const compare = doc.createElement('div')
  compare.className = 'sigil-style-preview-switch'
  const navigation = doc.createElement('div')
  navigation.className = 'sigil-style-preview-nav'
  function button(parent: HTMLElement) {
    const control = doc.createElement('button')
    control.type = 'button'
    parent.append(control)
    return control
  }
  const before = button(compare)
  const after = button(compare)
  const referenceChanges = opts.referenceChanges
  before.hidden = after.hidden = !!referenceChanges
  mount.toggleAttribute('data-reference-comparison', !!referenceChanges)
  const comparisonProperties = opts.comparisonProperties
  const compareBoth =
    referenceChanges ||
    comparisonProperties ||
    opts.draftVisibility ||
    opts.draftClasses?.size ||
    opts.draftImageSources?.size
      ? button(compare)
      : undefined
  const overlaySwitch = compareBoth && button(compare)
  function viewChoice(control: HTMLButtonElement | undefined) {
    if (!control) return
    const full = doc.createElement('span')
    full.className = 'sigil-style-preview-switch-full'
    const compact = doc.createElement('span')
    compact.className = 'sigil-style-preview-switch-compact'
    control.append(full, compact)
    return (label: string, shortLabel: string) => {
      control.setAttribute('aria-label', label)
      full.textContent = label
      compact.textContent = shortLabel
    }
  }
  const labelCompare = viewChoice(compareBoth)
  const labelOverlay = viewChoice(overlaySwitch)
  const size = button(toolbar)
  size.className = 'sigil-style-preview-size'
  const syncScroll = compareBoth && button(toolbar)
  if (syncScroll) {
    syncScroll.className = 'sigil-style-preview-sync'
    syncScroll.hidden = true
  }
  const differenceTrigger = comparisonProperties?.length ? button(toolbar) : undefined
  if (differenceTrigger) differenceTrigger.hidden = true
  const jumpTrigger = button(toolbar)
  const previous = button(navigation)
  const next = button(navigation)
  toolbar.prepend(compare)
  if (opts.extraAction) toolbar.append(opts.extraAction)
  const deviceControls = doc.createElement('div')
  deviceControls.className = 'sigil-style-preview-device'
  const deviceField = doc.createElement('label')
  const deviceCaption = doc.createElement('span')
  const deviceSelect = doc.createElement('select')
  const deviceHint = doc.createElement('small')
  deviceHint.id = 'sigil-style-preview-scope-' + createId()
  const sourceWidth =
    opts.viewportWidth ??
    (opts.canvasFrame.contentWindow?.innerWidth || opts.canvasFrame.clientWidth)
  const availableDevices =
    opts.previewDevices ?? (Object.keys(COMPARE_DEVICE_WIDTHS) as FrameOptions['device'][])
  const preferredDevice = opts.initialView?.device ?? opts.initialPreviewDevice
  let displayDevice =
    opts.previewDeviceLabel && preferredDevice && availableDevices.includes(preferredDevice)
      ? preferredDevice
      : opts.device
  const customWidths = new Map(
    opts.widthControl && (opts.initialView?.widths ?? opts.widthControl.initialWidths),
  )
  const devices = availableDevices.map((device) => {
    const option = doc.createElement('option')
    option.value = device
    return { device, option }
  })
  if (opts.previewDeviceLabel) {
    deviceSelect.append(...devices.map(({ option }) => option))
    deviceField.append(deviceCaption, deviceSelect)
    deviceControls.append(deviceField, deviceHint)
    toolbar.append(deviceControls)
  }
  toolbar.append(navigation)
  const location = doc.createElement('p')
  location.className = 'sigil-style-preview-location'
  location.setAttribute('role', 'status')
  const position = doc.createElement('strong')
  const path = doc.createElement('span')
  const sizeChange = doc.createElement('small')
  sizeChange.className = 'sigil-style-preview-size-change'
  sizeChange.hidden = true
  location.append(position, ' ', path, sizeChange)
  const notice = doc.createElement('p')
  notice.className = 'sigil-style-preview-notice'
  notice.setAttribute('role', 'status')
  notice.hidden = true
  const viewport = doc.createElement('div')
  viewport.className = 'sigil-style-preview-viewport'
  const overlayControls = doc.createElement('div')
  overlayControls.className = 'sigil-style-preview-overlay-controls'
  overlayControls.hidden = true
  const overlayBefore = doc.createElement('span')
  const overlayAfter = doc.createElement('span')
  const divider = doc.createElement('input')
  divider.type = 'range'
  divider.min = '0'
  divider.max = '100'
  divider.value = String(opts.initialView?.overlayPercent ?? 50)
  overlayControls.append(overlayBefore, divider, overlayAfter)
  const overlayStatus = doc.createElement('p')
  overlayStatus.className = 'sigil-style-preview-overlay-status'
  overlayStatus.setAttribute('role', 'status')
  overlayStatus.hidden = true
  viewport.append(overlayStatus)
  mount.replaceChildren(toolbar, location, overlayControls, notice, viewport)
  const differences =
    differenceTrigger && comparisonProperties
      ? createStylePreviewDifferences(viewport, differenceTrigger, comparisonProperties, opts.text)
      : undefined
  function pane() {
    const el = doc.createElement('div')
    el.className = 'sigil-style-preview-pane'
    const heading = doc.createElement('p')
    heading.hidden = true
    const label = doc.createElement('span')
    label.className = 'sigil-style-preview-pane-label'
    const size = doc.createElement('span')
    size.className = 'sigil-style-preview-pane-size'
    heading.append(label, size)
    const view = doc.createElement('div')
    view.className = 'sigil-style-preview-pane-view'
    el.append(heading, view)
    return { el, heading, label, size, view }
  }
  const currentPane = compareBoth && pane()
  const panes = currentPane && doc.createElement('div')
  if (panes && currentPane) {
    panes.className = 'sigil-style-preview-panes'
    panes.append(currentPane.el)
    viewport.append(panes)
  }
  let targets = opts.targets
  let index = targetIndex(opts.initialView?.targetId, opts.initialView?.index ?? 0)
  let showingAfter = opts.initialView?.after ?? true
  let actualSize = opts.initialView?.actualSize ?? false
  let scrollLinked = opts.initialView?.scrollLinked ?? false
  let overlay = false
  let overlayRequest: number | undefined
  let readingSide: PreviewSide = 'after'
  let ready = false
  let comparison:
    { original: ReturnType<typeof pane>; frame: StylePreviewFrame; ready: boolean } | undefined
  let measuring: { id: string; stopBefore?: () => void; stopAfter?: () => void } | undefined
  let reading: { text: StylePreviewText; path: string } | undefined
  // Keep the draft on its authored device layer when the preview changes.
  function deviceLayers(changes: FrameOptions['changes']): FrameOptions['styleLayers'] {
    if (!opts.previewDeviceLabel || !changes) return
    return new Map(
      [...changes].map(([id, style]) => [
        id,
        opts.device === 'desktop' ? { style } : { responsiveStyles: { [opts.device]: style } },
      ]),
    )
  }
  const styleLayers = opts.styleLayers ?? deviceLayers(opts.changes)
  const referenceLayers = deviceLayers(referenceChanges)
  function makePreview(host: HTMLElement, side: PreviewSide, onReady: () => void) {
    const reference = side === 'before' ? referenceChanges : undefined
    const frame = createStyleChangesPreviewFrame(host, {
      ...opts,
      device: displayDevice,
      viewportWidth: viewportWidth(displayDevice),
      changes: reference ?? opts.changes,
      styleLayers: reference ? referenceLayers : styleLayers,
      // Build the baseline without requesting the replacement in its frame.
      initialDraftActive: opts.draftImageSources?.size
        ? side === 'after' && showingAfter
        : undefined,
      title: opts.text('frame'),
      unavailableLabel: opts.text('unavailable'),
      onReady,
      onReadingScroll: syncScroll ? () => syncFrom(side) : undefined,
      onEscape() {
        if (!differences?.close(true)) opts.onEscape?.()
      },
    })
    if (syncScroll) {
      for (const event of ['focusin', 'keydown', 'pointerdown', 'wheel', 'touchstart']) {
        host.addEventListener(
          event,
          () => {
            readingSide = side
          },
          { capture: true, passive: true },
        )
      }
    }
    if (side === 'after' && overlaySwitch)
      host.addEventListener('scroll', requestOverlaySync, { capture: true, passive: true })
    return frame
  }
  const preview = makePreview(currentPane ? currentPane.view : viewport, 'after', () => {
    ready = true
    stopMeasuring()
    refreshComparisonControls()
    locate()
    opts.onViewportChange?.(preview.frame)
  })
  const win = doc.defaultView
  let measuredWidth: number | undefined
  let visibilityRequest: number | undefined
  const viewportResize =
    opts.widthControl &&
    win?.ResizeObserver &&
    new win.ResizeObserver(([entry]) => {
      if (!entry || entry.contentRect.width === measuredWidth) return
      measuredWidth = entry.contentRect.width
      // The nested document may apply media queries after the parent sets the iframe width.
      if (!ready || visibilityRequest !== undefined) return
      visibilityRequest = win.requestAnimationFrame(() => {
        visibilityRequest = undefined
        locate(true)
      })
    })
  viewportResize?.observe(preview.frame)

  const jump = createStylePreviewJump(viewport, jumpTrigger, opts.text, (nextIndex) => {
    reading = undefined
    index = nextIndex
    locate()
  })
  differenceTrigger?.addEventListener('click', () => {
    if (differences?.close(true)) return
    jump.close()
    differences?.open()
    refreshDifferences()
  })
  jumpTrigger.addEventListener('click', () => differences?.close())
  function dismissDifferences(event: KeyboardEvent) {
    if (
      event.key !== 'Escape' ||
      event.defaultPrevented ||
      event.isComposing ||
      event.keyCode === 229
    )
      return
    if (!differences?.close(true)) return
    event.preventDefault()
    event.stopPropagation()
  }
  if (differences) mount.addEventListener('keydown', dismissDifferences)
  const widthControl =
    opts.widthControl &&
    createViewportWidthControl({
      mount: opts.widthControl.mount,
      i18n: opts.widthControl.i18n,
      getTitle: () => opts.text('preview_width'),
      getViewportWidth: () => viewportWidth(displayDevice),
      getCurrentWidth: () => viewportWidth(displayDevice),
      getReferenceWidth: opts.widthControl.getReferenceWidth,
      setViewportWidth(width) {
        const device = deviceForViewportWidth(width)
        customWidths.set(device, width)
        setDevice(device)
      },
      resetViewportWidth() {
        customWidths.set(displayDevice, COMPARE_DEVICE_WIDTHS[displayDevice])
        setDevice(displayDevice)
      },
    })
  if (widthControl) {
    deviceControls.dataset.widthControl = ''
    deviceControls.insertBefore(widthControl.button, deviceHint)
  }

  function targetIndex(id: string | undefined, fallback: number) {
    const match = id === undefined ? -1 : targets.findIndex((target) => target.id === id)
    return match >= 0 ? match : Math.max(0, Math.min(fallback, targets.length - 1))
  }

  function locate(keepScroll = false) {
    const target = targets[index]
    if (!target) {
      stopMeasuring()
      return
    }
    position.textContent = index + 1 + ' / ' + targets.length
    path.textContent = reading?.path ?? target.path
    previous.setAttribute('aria-disabled', String(index === 0))
    next.setAttribute('aria-disabled', String(index === targets.length - 1))
    const visible =
      ready &&
      preview.locate(target.id, { keepScroll, text: reading?.text, fitTarget: !!comparison })
    const beforeVisible =
      comparison?.ready &&
      comparison.frame.locate(target.id, { keepScroll: overlay || keepScroll, fitTarget: true })
    syncOverlay()
    const caption = opts.text('hidden')
    if (notice.textContent !== caption) notice.textContent = caption
    notice.hidden = !ready || (!!comparison && !comparison.ready) || visible || !!beforeVisible
    if (ready && comparison?.ready && measuring?.id !== target.id) {
      stopMeasuring()
      measuring = {
        id: target.id,
        stopBefore: comparison.frame.observeComponentBox(target.id, refreshSizes),
        stopAfter: preview.observeComponentBox(target.id, refreshSizes),
      }
    }
    refreshSizes()
  }
  const roundSize = (value: number) => Math.round(value * 10) / 10
  function refreshSizes() {
    if (!comparison || !currentPane) return
    const id = measuring?.id
    const before = id ? comparison.frame.readComponentBox(id) : undefined
    const after = id ? preview.readComponentBox(id) : undefined
    const sizeText = (box?: { width: number; height: number }) =>
      box ? `${roundSize(box.width)} × ${roundSize(box.height)} px` : opts.text('size_unavailable')
    const beforeText = sizeText(before)
    const afterText = sizeText(after)
    if (comparison.original.size.textContent !== beforeText)
      comparison.original.size.textContent = beforeText
    if (currentPane.size.textContent !== afterText) currentPane.size.textContent = afterText
    const changes: string[] = []
    if (before && after) {
      const width = roundSize(roundSize(after.width) - roundSize(before.width))
      const height = roundSize(roundSize(after.height) - roundSize(before.height))
      if (width)
        changes.push(
          opts.text('width_change').replace('{value}', width > 0 ? `+${width}` : String(width)),
        )
      if (height)
        changes.push(
          opts.text('height_change').replace('{value}', height > 0 ? `+${height}` : String(height)),
        )
    }
    const text = changes.join(' · ')
    if (sizeChange.textContent !== text) sizeChange.textContent = text
    sizeChange.hidden = !text
    refreshDifferences()
  }
  function refreshDifferences() {
    if (!comparison?.ready || !differences?.isOpen() || !comparisonProperties) return
    const id = targets[index]?.id
    differences.update(
      id ? comparison.frame.readComponentStyles(id, comparisonProperties) : undefined,
      id ? preview.readComponentStyles(id, comparisonProperties) : undefined,
    )
  }
  function stopMeasuring() {
    measuring?.stopBefore?.()
    measuring?.stopAfter?.()
    measuring = undefined
    sizeChange.hidden = true
  }
  function identifyFrame(frame: StylePreviewFrame, label: string) {
    frame.frame.title = label
    frame.frame.closest('[role=region]')?.setAttribute('aria-label', label)
  }
  function refreshComparisonControls() {
    const enabled = ready && !!comparison?.ready
    const overlayAvailable = !!comparison && overlay
    overlayControls.hidden = !overlayAvailable
    divider.disabled = !enabled
    if (overlaySwitch) {
      overlaySwitch.disabled = !ready || (!!comparison && !comparison.ready)
      overlaySwitch.setAttribute('aria-pressed', String(overlayAvailable))
    }
    if (differenceTrigger) {
      differenceTrigger.hidden = !comparison
      differenceTrigger.disabled = !enabled
    }
    if (!syncScroll) return
    syncScroll.hidden = !comparison || overlay
    syncScroll.disabled = !enabled
    syncScroll.setAttribute('aria-pressed', String(scrollLinked && enabled))
    preview.setScrollLinked((overlay || scrollLinked) && enabled)
    comparison?.frame.setScrollLinked(!overlay && scrollLinked && enabled)
  }
  function scrollFrames(side: PreviewSide) {
    if (overlay || !scrollLinked || !ready || !comparison?.ready) return
    return side === 'before'
      ? ([comparison.frame, preview] as const)
      : ([preview, comparison.frame] as const)
  }
  function syncFrom(side: PreviewSide) {
    if (overlay) {
      if (side === 'after') requestOverlaySync()
      return
    }
    const pair = scrollFrames(side)
    if (!pair || side !== readingSide) return
    const [source, target] = pair
    const anchor = source.readScrollAnchor()
    if (anchor) target.followScrollAnchor(anchor)
  }
  function syncOverlay() {
    if (!overlay || !ready || !comparison?.ready) return
    const baseline = comparison.frame
    const position = preview.capturePosition()
    const portKey = ({ ownerId, path }: (typeof position.scrollers)[number]) =>
      JSON.stringify([ownerId, path])
    const activePorts = new Set(position.scrollers.map(portKey))
    const otherPorts = baseline
      .capturePosition()
      .scrollers.filter((port) => !activePorts.has(portKey(port)))
      .map((port) => ({ ...port, left: 0, top: 0 }))
    if (
      !baseline.restorePosition({ ...position, scrollers: [...position.scrollers, ...otherPorts] })
    )
      return
    const aligned = baseline.capturePosition()
    const beforePorts = new Map(aligned.scrollers.map((port) => [portKey(port), port]))
    const different = (after = 0, before = 0) => Math.abs(after - before) > 1
    const clipped =
      different(position.top, aligned.top) ||
      different(position.left, aligned.left) ||
      different(position.pageLeft, aligned.pageLeft) ||
      different(position.viewportTop, aligned.viewportTop) ||
      position.scrollers.some((port) => {
        const other = beforePorts.get(portKey(port))
        return different(port.top, other?.top) || different(port.left, other?.left)
      })
    overlayStatus.hidden = !clipped
  }
  function requestOverlaySync() {
    if (!overlay || overlayRequest !== undefined) return
    overlayRequest = doc.defaultView?.requestAnimationFrame(() => {
      overlayRequest = undefined
      syncOverlay()
    })
  }
  function updateDivider() {
    const percent = divider.valueAsNumber
    panes?.style.setProperty('--st-overlay-reveal', percent + '%')
    panes?.toggleAttribute('data-overlay-end', percent === 0 || percent === 100)
    const values: Record<string, string> = { before: String(percent), after: String(100 - percent) }
    if (referenceChanges) {
      values.reference = opts.text('before')
      values.candidate = opts.text('after')
    }
    divider.setAttribute(
      'aria-valuetext',
      opts
        .text(referenceChanges ? 'overlay_reference_value' : 'overlay_value')
        .replace(
          /\{(before|after|reference|candidate)\}/g,
          (full, key: string) => values[key] ?? full,
        ),
    )
  }
  function keepLinkedReading(update: () => void) {
    if (overlay) {
      const saved = preview.capturePosition(targets[index]?.id)
      update()
      locate(preview.restorePosition(saved))
      return
    }
    const pair = scrollFrames(readingSide)
    const anchor = pair?.[0].readScrollAnchor()
    update()
    const restored = !!(pair && anchor && pair.every((frame) => frame.followScrollAnchor(anchor)))
    locate(restored)
  }
  function refreshMode() {
    before.setAttribute('aria-pressed', String(!comparison && !showingAfter))
    after.setAttribute('aria-pressed', String(!comparison && showingAfter))
    compareBoth?.setAttribute('aria-pressed', String(!!comparison && !overlay))
    mount.toggleAttribute('data-overlay-preview', overlay)
    panes?.toggleAttribute('data-overlay', overlay)
    if (comparison && currentPane) {
      currentPane.heading.hidden = comparison.original.heading.hidden = overlay
      comparison.original.el.inert = overlay
      currentPane.label.textContent = opts.text('after')
      comparison.original.label.textContent = opts.text('before')
      identifyFrame(preview, opts.text('after'))
      identifyFrame(comparison.frame, opts.text('before'))
    } else identifyFrame(preview, opts.text('frame'))
    refreshComparisonControls()
  }
  function stopComparison() {
    if (!comparison || !panes || !currentPane) return
    stopMeasuring()
    differences?.close()
    comparison.frame.destroy()
    comparison.original.el.remove()
    comparison = undefined
    overlay = false
    overlayStatus.hidden = true
    readingSide = 'after'
    panes.removeAttribute('data-comparing')
    panes.removeAttribute('data-overlay')
    mount.removeAttribute('data-overlay-preview')
    currentPane.heading.hidden = true
  }
  function startComparison(withOverlay = false) {
    if (comparison || !panes || !currentPane) return
    const original = pane()
    original.heading.hidden = currentPane.heading.hidden = false
    panes.prepend(original.el)
    panes.setAttribute('data-comparing', '')
    panes.toggleAttribute('data-overlay', withOverlay)
    let frame: StylePreviewFrame
    try {
      frame = makePreview(original.view, 'before', () => {
        if (comparison?.original !== original) return
        comparison.ready = true
        stopMeasuring()
        refreshComparisonControls()
        locate()
      })
    } catch {
      original.el.remove()
      panes.removeAttribute('data-comparing')
      panes.removeAttribute('data-overlay')
      currentPane.heading.hidden = true
      notice.textContent = opts.text('unavailable')
      notice.hidden = false
      return
    }
    comparison = { original, frame, ready: false }
    overlay = withOverlay
    frame.setAfter(!!referenceChanges)
    if (actualSize) frame.setFit(false)
    preview.setAfter(true)
    refreshMode()
    preview.resizeForLayout()
    frame.resizeForLayout()
    locate()
  }
  function switchView(nextAfter: boolean) {
    if (referenceChanges) return
    const comparing = !!comparison
    if (!comparing && showingAfter === nextAfter) return
    const target = targets[index]
    const targetVisibilityChanges =
      target && (opts.draftVisibility?.has(target.id) || opts.draftClasses?.has(target.id))
    const wasVisible = targetVisibilityChanges && !!preview.readComponentBox(target.id)
    stopComparison()
    showingAfter = nextAfter
    preview.setAfter(nextAfter)
    refreshMode()
    if (comparing) preview.resizeForLayout()
    const reveal = targetVisibilityChanges && (!wasVisible || !preview.readComponentBox(target.id))
    locate(!comparing && !reveal)
  }
  before.addEventListener('click', () => switchView(false))
  after.addEventListener('click', () => switchView(true))
  compareBoth?.addEventListener('click', (event) => {
    if (overlay) setOverlay(false)
    else if (comparison) {
      if (!referenceChanges) switchView(showingAfter)
    } else {
      startComparison()
      if (panes?.hasAttribute('data-comparing') && event.detail > 0)
        revealStylePreviewViewport(viewport)
    }
  })
  function setOverlay(next: boolean) {
    if (!ready) return
    if (!comparison) {
      if (next) startComparison(true)
      return
    }
    if (!comparison.ready || overlay === next) return
    const saved = preview.capturePosition(targets[index]?.id)
    overlay = next
    readingSide = 'after'
    overlayStatus.hidden = true
    refreshMode()
    preview.resizeForLayout()
    comparison.frame.resizeForLayout()
    locate(preview.restorePosition(saved))
  }
  overlaySwitch?.addEventListener('click', () => setOverlay(!overlay))
  divider.addEventListener('input', updateDivider)
  syncScroll?.addEventListener('click', () => {
    if (syncScroll.disabled) return
    scrollLinked = !scrollLinked
    refreshComparisonControls()
    if (scrollLinked) syncFrom(readingSide)
  })
  size.addEventListener('click', () => {
    actualSize = !actualSize
    size.setAttribute('aria-pressed', String(actualSize))
    keepLinkedReading(() => {
      preview.setFit(!actualSize)
      comparison?.frame.setFit(!actualSize)
    })
  })
  previous.addEventListener('click', () => {
    if (index > 0) {
      reading = undefined
      index--
      locate()
    }
  })
  next.addEventListener('click', () => {
    if (index + 1 < targets.length) {
      reading = undefined
      index++
      locate()
    }
  })
  function viewportWidth(device: FrameOptions['device']) {
    const initial =
      device === opts.device && sourceWidth > 0 ? sourceWidth : COMPARE_DEVICE_WIDTHS[device]
    return customWidths.get(device) ?? initial
  }
  function refreshDevicePicker() {
    const label = opts.previewDeviceLabel
    if (!label) return
    deviceCaption.textContent = opts.text('preview_device')
    for (const { device, option } of devices)
      option.textContent = widthControl
        ? label(device)
        : `${label(device)} · ${viewportWidth(device)} px`
    deviceSelect.value = displayDevice
    const applying = opts.applyingDevices ?? [opts.device]
    const hint = opts
      .text('editing_device')
      .replace('{device}', () => applying.map(label).join(' / '))
    deviceHint.hidden = !hint || (!widthControl && applying.includes(displayDevice))
    deviceHint.textContent = hint
    if (deviceHint.hidden) deviceSelect.removeAttribute('aria-describedby')
    else deviceSelect.setAttribute('aria-describedby', deviceHint.id)
    widthControl?.refresh()
  }
  function setDevice(device: FrameOptions['device']) {
    displayDevice = device
    keepLinkedReading(() => {
      preview.setDevice(device, viewportWidth(device))
      comparison?.frame.setDevice(device, viewportWidth(device))
    })
    refreshMode()
    refreshDevicePicker()
    if (ready) opts.onViewportChange?.(preview.frame)
  }
  deviceSelect.addEventListener('change', () => {
    const next = devices.find(({ device }) => device === deviceSelect.value)?.device
    if (next && next !== displayDevice) setDevice(next)
  })
  function translate(updated: readonly StylePreviewTarget[]) {
    const previousTarget = targets[index]?.id
    targets = updated
    index = targetIndex(previousTarget, index)
    if (targets[index]?.id !== previousTarget) reading = undefined
    jump.update(updated)
    before.textContent = opts.text('before')
    after.textContent = opts.text('after')
    labelCompare?.(opts.text('compare'), opts.text('compare_compact'))
    labelOverlay?.(opts.text('overlay'), opts.text('overlay_compact'))
    overlayBefore.textContent = opts.text('before')
    overlayAfter.textContent = opts.text('after')
    overlayStatus.textContent = opts.text('overlay_scroll_edge')
    divider.setAttribute('aria-label', opts.text('overlay_position'))
    updateDivider()
    if (syncScroll) syncScroll.textContent = opts.text('sync_scroll')
    size.textContent = opts.text('actual')
    size.setAttribute('aria-pressed', String(actualSize))
    previous.textContent = opts.text('previous')
    next.textContent = opts.text('next')
    differences?.translate()
    refreshMode()
    navigation.hidden = targets.length === 1
    refreshDevicePicker()
    locate()
  }
  if (!showingAfter) preview.setAfter(false)
  if (actualSize) preview.setFit(false)
  translate(targets)
  if (referenceChanges || opts.initialView?.comparing)
    startComparison(opts.initialView?.overlayPercent !== undefined)
  return {
    translate,
    frame: preview.frame,
    getCustomWidths: () => new Map(customWidths),
    getDevice: () => displayDevice,
    getAfter: () => showingAfter,
    captureView(): StylePreviewView {
      return {
        targetId: targets[index]?.id,
        index,
        device: displayDevice,
        after: showingAfter,
        actualSize,
        comparing: !!comparison,
        overlayPercent: overlay ? divider.valueAsNumber : undefined,
        scrollLinked,
        widths: widthControl ? new Map(customWidths) : undefined,
      }
    },
    setDraft: preview.setAfter,
    showText(id: string, path: string, text: StylePreviewText, keepComparison = false) {
      const next = targets.findIndex((target) => target.id === id)
      if (next < 0) return
      index = next
      reading = { text, path }
      if (!keepComparison || !comparison) switchView(true)
      locate()
    },
    focus: () =>
      (
        (overlay && overlaySwitch) ||
        (comparison && compareBoth) ||
        (showingAfter ? after : before)
      ).focus({
        preventScroll: true,
      }),
    firstControl: referenceChanges ? compareBoth! : before,
    destroy() {
      if (overlayRequest !== undefined) doc.defaultView?.cancelAnimationFrame(overlayRequest)
      viewportResize?.disconnect()
      if (visibilityRequest !== undefined) win?.cancelAnimationFrame(visibilityRequest)
      widthControl?.destroy()
      mount.removeAttribute('data-reference-comparison')
      mount.removeEventListener('keydown', dismissDifferences)
      jump.destroy()
      stopComparison()
      preview.destroy()
      mount.replaceChildren()
    },
  }
}
