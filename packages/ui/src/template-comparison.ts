import {
  mobileImageFallback,
  responsivePictureUrl,
  type ComponentNode,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type TemplateDef,
} from '@cluion/sigil-core'
import { createBlockPreviewFrame } from './block-preview-frame.js'
import { subscribeLocale, uiText } from './i18n.js'
import { attribute } from './link-destination.js'

const labels = {
  compare: ['比較更新前後', 'Compare versions'],
  preview: ['預覽範本', 'Preview template'],
  current: ['目前範本', 'Current template'],
  revised: ['更新後', 'After update'],
  unavailable: ['無法顯示這個版本的預覽。', 'The preview for this version is unavailable.'],
  mobile_changed: ['手機圖片已變更。', 'The mobile image has changed.'],
  tablet_changed: ['平板圖片已變更。', 'The tablet image has changed.'],
  device: ['預覽裝置', 'Preview device'],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
} as const

const styles = `
.sigil-template-compare { min-inline-size:0; border-block-start:1px solid var(--tpl-line); }
.sigil-template-compare summary { padding-block:10px; min-block-size:44px; box-sizing:border-box; cursor:pointer; font-weight:600; }
.sigil-template-compare summary:focus-visible, .sigil-template-compare [role=region]:focus-visible { outline:2px solid var(--sigil-color-focus,var(--tpl-accent)); outline-offset:-2px; }
.sigil-template-compare-tools { display:flex; flex-wrap:wrap; gap:4px 12px; margin-block-end:6px; }
.sigil-template-compare-tools [role=group]:not([hidden]) { display:flex; gap:4px; flex:1 1 auto; }
.sigil-template-compare-tools button { flex:1; }
.sigil-template-compare-change { margin:0 0 6px; color:var(--tpl-muted); }
.sigil-template-compare button[aria-pressed=true] { border-color:var(--tpl-accent); color:var(--tpl-accent); font-weight:600; }
.sigil-template-compare-stage { --sigil-block-preview-height:clamp(120px,24dvh,216px); }
.sigil-save-template-dialog:has(.sigil-template-compare[open]:not([hidden])) {
  inline-size:min(52rem,calc(100% - 20px),var(--tpl-host,100%));
  container:sigil-template-review / inline-size;
}
@container sigil-template-review (min-width:42rem) {
  .sigil-template-body { grid-template-columns:repeat(2,minmax(0,1fr)); column-gap:20px; align-items:start; }
  .sigil-template-source, .sigil-template-mode { grid-column:1; }
  .sigil-template-fields:not(.sigil-template-layout) { grid-column:2; grid-row:1 / span 2; }
  .sigil-template-layout, .sigil-template-compare, .sigil-template-body > [role=status] { grid-column:1 / -1; }
}
`

function photoSources(node: ComponentNode) {
  const photo = mobileImageFallback(node)
  if (photo) {
    const picture = node.tagName === 'picture' ? node : node.children![0]!
    return {
      desktop: attribute(photo, 'src'),
      tablet: responsivePictureUrl(picture, 'tablet'),
      mobile: responsivePictureUrl(picture, 'mobile'),
    }
  }
  if (node.type === 'image' && !node.shortcode && (node.tagName ?? 'img').toLowerCase() === 'img')
    return { desktop: attribute(node, 'src'), tablet: null, mobile: null }
}

/** Build the selected version's frame only while the preview is open. */
export function createTemplateComparison(
  initialSource: ComponentNode,
  opts: {
    document: Document
    canvasFrame?: HTMLIFrameElement
    device?: ResponsiveDevice
    i18n?: I18n
    previewGroup?: boolean
  },
) {
  const doc = opts.document
  const events = new AbortController()
  const { signal } = events
  const element = doc.createElement('details')
  element.className = 'sigil-template-compare'
  element.hidden = true
  const summary = doc.createElement('summary')
  const tools = doc.createElement('div')
  tools.className = 'sigil-template-compare-tools'
  const versions = doc.createElement('div')
  versions.setAttribute('role', 'group')
  const current = doc.createElement('button')
  const revised = doc.createElement('button')
  current.type = revised.type = 'button'
  versions.append(current, revised)
  const devices = doc.createElement('div')
  devices.setAttribute('role', 'group')
  const deviceButtons = (['desktop', 'tablet', 'mobile'] as const).map((size) => {
    const button = doc.createElement('button')
    button.type = 'button'
    devices.append(button)
    button.addEventListener(
      'click',
      () => {
        if (size === device && !failed) return
        device = size
        if (!frame) return refresh()
        try {
          frame.setDevice(size)
        } catch {
          frame.destroy()
          frame = undefined
          failed = true
        }
        translate()
      },
      { signal },
    )
    return { size, button }
  })
  tools.append(versions, devices)
  const change = doc.createElement('p')
  change.className = 'sigil-template-compare-change'
  const stage = doc.createElement('div')
  stage.className = 'sigil-template-compare-stage'
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const style = doc.createElement('style')
  style.textContent = styles
  element.append(summary, change, tools, stage, status, style)

  let target: TemplateDef | undefined
  let sourceOnly = false
  let showRevised = false
  let source = initialSource
  const sourcePhoto = photoSources(initialSource)
  let changedDevice: 'tablet' | 'mobile' | undefined
  let device: ResponsiveDevice = 'desktop'
  let failed = false
  let frame: ReturnType<typeof createBlockPreviewFrame> | undefined
  function translate() {
    const locale =
      (opts.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    function t(key: keyof typeof labels) {
      return uiText(
        opts.i18n,
        'save_template.' + key,
        labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
      )
    }
    summary.textContent = t(sourceOnly ? 'preview' : 'compare')
    versions.setAttribute('aria-label', t('compare'))
    current.textContent = t('current')
    revised.textContent = t('revised')
    versions.hidden = sourceOnly
    change.hidden = !changedDevice
    change.textContent = changedDevice ? t(`${changedDevice}_changed`) : ''
    devices.setAttribute('aria-label', t('device'))
    for (const { size, button } of deviceButtons) {
      button.textContent = t(size)
      button.setAttribute('aria-pressed', String(size === device))
    }
    status.textContent = failed ? t('unavailable') : ''
  }
  const unsubscribe = subscribeLocale(opts.i18n, translate)
  function refresh() {
    frame?.destroy()
    frame = undefined
    failed = false
    current.setAttribute('aria-pressed', String(!showRevised))
    revised.setAttribute('aria-pressed', String(showRevised))
    const preview = sourceOnly || showRevised ? source : target?.node
    if (preview && element.open && !element.hidden) {
      try {
        frame = createBlockPreviewFrame(stage, preview, {
          canvasFrame: opts.canvasFrame,
          device,
          i18n: opts.i18n,
        })
      } catch {
        failed = true
      }
    }
    translate()
  }
  function choose(revision: boolean) {
    if (showRevised === revision && !failed) return
    showRevised = revision
    refresh()
  }
  current.addEventListener('click', () => choose(false), { signal })
  revised.addEventListener('click', () => choose(true), { signal })
  element.addEventListener('toggle', refresh, { signal })
  translate()
  return {
    element,
    setGroupSource(next: ComponentNode) {
      if (!opts.previewGroup || source === next) return
      source = next
      refresh()
    },
    setTarget(next?: TemplateDef, previewSource = false) {
      const only = !next && (opts.previewGroup || !!sourcePhoto?.mobile) && previewSource
      if (next === target && only === sourceOnly) return
      target = next
      sourceOnly = only
      showRevised = false
      const oldPhoto = target && photoSources(target.node)
      changedDevice =
        sourcePhoto && oldPhoto && sourcePhoto.desktop === oldPhoto.desktop
          ? (['tablet', 'mobile'] as const).find(
              (size) =>
                (sourcePhoto[size] ?? sourcePhoto.desktop) !== (oldPhoto[size] ?? oldPhoto.desktop),
            )
          : undefined
      const width = opts.canvasFrame?.clientWidth || doc.documentElement.clientWidth
      device = changedDevice ?? opts.device ?? (width > 0 && width <= 480 ? 'mobile' : 'desktop')
      element.hidden = !next && !sourceOnly
      if (element.hidden) element.open = false
      refresh()
    },
    destroy() {
      events.abort()
      unsubscribe()
      frame?.destroy()
      element.remove()
    },
  }
}
