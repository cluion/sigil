import {
  createId,
  findNode,
  updateNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { cssDeclarationDialogStyles } from './css-declaration-dialog-styles.js'
import { subscribeLocale, uiText } from './i18n.js'
import { deviceLabel } from './style-device.js'
import {
  createStyleChangesPreviewPanel,
  previewCaptions,
  styleChangesPreviewStyles,
  type StylePreviewView,
} from './style-transfer-preview-panel.js'
import { fontSizePreviewPatch, typographyValues } from './typography.js'
import { deviceForViewportWidth, isViewportWidth } from './viewport-width.js'

const styles = `
${cssDeclarationDialogStyles}
${styleChangesPreviewStyles}
.sigil-fluid-layout-dialog[open] {
  display:flex;flex-direction:column;gap:8px;
  inline-size:min(64rem,calc(100% - 20px));block-size:min(46rem,calc(100dvh - 20px));
  margin:auto;overflow:hidden;padding:12px;
}
.sigil-fluid-layout-dialog header {display:flex;align-items:center;flex-wrap:wrap;gap:6px 12px;}
.sigil-fluid-layout-dialog h2 {flex:1 1 10rem;}
.sigil-fluid-layout-scroll {display:flex;flex:1;min-block-size:0;overflow:auto;overscroll-behavior:contain;}
.sigil-fluid-layout-scroll > .sigil-style-target-preview {min-block-size:min(28rem,58dvh);min-inline-size:0;}
.sigil-fluid-layout-dialog .sigil-style-preview-toolbar {padding-inline:0;}
.sigil-fluid-layout-dialog .sigil-style-preview-device > label {display:flex;flex-direction:column;align-items:start;}
.sigil-fluid-layout-dialog .sigil-style-preview-location strong {display:none;}
.sigil-fluid-layout-dialog .sigil-style-preview-viewport {min-block-size:10rem;}
.sigil-fluid-layout-dialog .sigil-style-preview-panes[data-comparing]:not([data-overlay]) {min-block-size:18rem;}
.sigil-fluid-layout-dialog footer {margin:0;align-items:center;}
.sigil-fluid-layout-dialog footer > p {flex:1 1 9rem;}
.sigil-fluid-layout-dialog footer > button {max-inline-size:100%;overflow-wrap:anywhere;}
.sigil-fluid-layout-effect {color:var(--st-muted);}
@media (max-width:520px) {
  .sigil-fluid-layout-dialog .sigil-style-preview-toolbar {gap:4px;}
  .sigil-fluid-layout-dialog .sigil-style-preview-toolbar button {padding-inline:7px;}
}
`

export interface FluidFontPageContext {
  canvasFrame: HTMLIFrameElement
  engine: Engine
  device: ResponsiveDevice
  id: string
}

export function openFluidFontLayoutPreview(
  options: FluidFontPageContext & {
    trigger: HTMLButtonElement
    i18n?: I18n
    english: boolean
    name: string
    value: string
    width: number
    previous?: StylePreviewView
    validate(value: string): string
    onApply(): void
    onClose(view: StylePreviewView, restoreFocus: boolean): void
  },
) {
  const { canvasFrame, engine, device, id, trigger, i18n } = options
  const { root, stylesheets } = engine.toJSON()
  const node = findNode(root, id)
  if (!node || !canvasFrame.isConnected || !canvasFrame.contentDocument?.body) return
  const patch = fontSizePreviewPatch(node, device, options.value)
  const projected = updateNode(node, id, patch)
  const doc = trigger.ownerDocument
  function english() {
    const locale = (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.()
    return locale ? /^en(?:-|$)/i.test(locale) : options.english
  }
  const text = (key: string, zh: string, en: string) =>
    uiText(i18n, 'typography.fluid_' + key, english() ? en : zh)
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-css-declaration-dialog sigil-fluid-layout-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const sheet = doc.createElement('style')
  sheet.textContent = styles
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-fluid-layout-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const back = doc.createElement('button')
  back.type = 'button'
  header.append(title, back)
  const scroll = doc.createElement('div')
  scroll.className = 'sigil-fluid-layout-scroll'
  const mount = doc.createElement('div')
  mount.className = 'sigil-style-target-preview'
  scroll.append(mount)
  const footer = doc.createElement('footer')
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  status.hidden = true
  const effect = doc.createElement('p')
  effect.className = 'sigil-fluid-layout-effect'
  effect.setAttribute('role', 'status')
  effect.hidden = true
  const apply = doc.createElement('button')
  apply.type = 'button'
  apply.dataset.cssDialogPrimary = ''
  footer.append(status, effect, apply)
  dialog.append(sheet, header, scroll, footer)
  doc.body.append(dialog)
  const canvasWidth = canvasFrame.contentWindow?.innerWidth || canvasFrame.clientWidth
  const canvasDevice = isViewportWidth(canvasWidth) ? deviceForViewportWidth(canvasWidth) : device
  const width = isViewportWidth(options.width) ? options.width : canvasWidth
  const previewDevice = isViewportWidth(width) ? deviceForViewportWidth(width) : device
  const targets = [{ id, path: options.name }]
  let closed = false
  let preview: ReturnType<typeof createStyleChangesPreviewPanel>
  try {
    dialog.showModal()
    preview = createStyleChangesPreviewPanel(mount, {
      canvasFrame,
      root,
      stylesheets,
      device: canvasDevice,
      viewportWidth: isViewportWidth(canvasWidth) ? canvasWidth : undefined,
      initialPreviewDevice: previewDevice,
      initialView: options.previous,
      previewDeviceLabel: (item) => deviceLabel(item, i18n),
      applyingDevices: [device],
      widthControl: {
        mount: dialog,
        i18n,
        initialWidths: isViewportWidth(width) ? new Map([[previewDevice, width]]) : undefined,
        getReferenceWidth: () => (isViewportWidth(canvasWidth) ? canvasWidth : null),
      },
      styleLayers: new Map([[id, patch]]),
      targets,
      comparisonProperties: ['font-size'],
      text: (key) => uiText(i18n, 'style.bulk_' + key, previewCaptions[key][english() ? 1 : 0]),
      onViewportChange: explainLayer,
      onEscape: () => close(),
    })
  } catch (error) {
    dialog.remove()
    throw error
  }

  function current() {
    const doc = engine.toJSON()
    return doc.root === root && doc.stylesheets === stylesheets && engine.getSelection() === id
  }
  function explainLayer() {
    const next = preview?.getDevice() ?? previewDevice
    const source = typographyValues(projected, next)['font-size'].source
    const devices = ['desktop', 'tablet', 'mobile'] as const
    let hint = ''
    if (devices.indexOf(next) < devices.indexOf(device)) {
      hint = text(
        'layout_outside_device',
        '此寬度不在{device}樣式的範圍。',
        'This width is outside the {device} style range.',
      ).replace('{device}', () => deviceLabel(device, i18n))
    } else if (source && devices.indexOf(source) > devices.indexOf(device)) {
      hint = text(
        'layout_overridden',
        '此寬度以{device}的字級宣告為準。',
        '{device} font size declarations take precedence at this width.',
      ).replace('{device}', () => deviceLabel(source, i18n))
    }
    effect.hidden = !hint
    if (effect.textContent !== hint) effect.textContent = hint
  }
  function refresh(message?: string) {
    const issue = current()
      ? (message ?? '')
      : text(
          'layout_stale',
          '頁面已更新，請返回並重新預覽。',
          'The page changed. Go back to refresh the preview.',
        )
    apply.disabled = !!issue
    status.hidden = !issue
    status.textContent = issue
  }
  function translate() {
    title.textContent = text('layout_title', '流體字級版面', 'Fluid font layout')
    back.textContent = text('layout_back', '返回流體字級', 'Back to fluid font size')
    apply.textContent = text('apply', '套用字級', 'Apply font size')
    preview.translate(targets)
    explainLayer()
    refresh()
  }
  const stopLocale = subscribeLocale(i18n, translate)
  const unsubscribe = engine.subscribe(() => refresh())
  function close(restoreFocus = true) {
    if (closed) return
    closed = true
    unsubscribe()
    stopLocale()
    const view = preview.captureView()
    preview.destroy()
    dialog.close()
    dialog.remove()
    options.onClose(view, restoreFocus)
  }
  back.addEventListener('click', () => close())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    close()
  })
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' || event.key === 'Tab') event.stopPropagation()
  })
  apply.addEventListener('click', () => {
    const issue = options.validate(options.value)
    if (!current() || issue) return refresh(issue)
    close(false)
    options.onApply()
  })
  translate()
  back.focus({ preventScroll: true })
  return { close }
}
