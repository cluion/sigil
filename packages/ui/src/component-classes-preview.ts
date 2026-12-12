import {
  createId,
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
import { deviceForViewportWidth, isViewportWidth } from './viewport-width.js'

const styles = `
${cssDeclarationDialogStyles}
${styleChangesPreviewStyles}
.sigil-class-preview-dialog[open] {
  display:flex;flex-direction:column;gap:8px;overflow:hidden;
  inline-size:min(66rem,calc(100% - 16px));block-size:min(46rem,calc(100dvh - 16px));
  padding:12px;
}
.sigil-class-preview-scroll {flex:1;min-block-size:0;overflow:auto;overscroll-behavior:contain;}
.sigil-class-preview-scroll > .sigil-style-target-preview {
  box-sizing:border-box;block-size:100%;min-block-size:21rem;
}
.sigil-class-preview-dialog .sigil-style-preview-location strong {display:none;}
.sigil-class-preview-dialog .sigil-style-preview-viewport {min-block-size:9rem;}
.sigil-class-preview-dialog footer {margin:0;align-items:center;}
.sigil-class-preview-dialog footer > p {flex:1 1 10rem;color:var(--st-muted);}
@media (max-width:620px) {
  .sigil-class-preview-dialog {padding:8px;}
  .sigil-class-preview-dialog .sigil-style-preview-switch {
    flex:1 1 100%;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));
  }
  .sigil-class-preview-dialog .sigil-style-preview-switch button {min-inline-size:0;padding-inline:4px;}
  .sigil-class-preview-dialog .sigil-style-preview-viewport:has(.sigil-style-preview-panes[data-comparing]:not([data-overlay])) {
    min-block-size:16rem;
  }
  .sigil-class-preview-dialog footer {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));}
  .sigil-class-preview-dialog footer > p {grid-column:1/-1;}
}
`

export function openComponentClassesPreview(options: {
  trigger: HTMLButtonElement
  canvasFrame: HTMLIFrameElement
  engine: Engine
  device: ResponsiveDevice
  i18n?: I18n
  target: { id: string; path: string }
  className: string
  previous?: StylePreviewView
  isCurrent(): boolean
  apply(): boolean
  onClose(view: StylePreviewView, restoreFocus: boolean): void
}) {
  const { canvasFrame, engine, i18n, target, trigger } = options
  if (!canvasFrame.isConnected || !canvasFrame.contentDocument?.body) return
  const { root, meta, stylesheets } = engine.toJSON()
  const doc = trigger.ownerDocument
  const english = () =>
    /^en(?:-|$)/i.test(
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang,
    )
  const text = (key: string, zh: string, en: string) =>
    uiText(i18n, 'component_classes.' + key, english() ? en : zh)
  function current() {
    const live = engine.toJSON()
    return (
      live.root === root &&
      live.meta === meta &&
      live.stylesheets === stylesheets &&
      options.isCurrent()
    )
  }

  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-css-declaration-dialog sigil-class-preview-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const title = doc.createElement('h2')
  title.id = 'sigil-class-preview-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const scroll = doc.createElement('div')
  scroll.className = 'sigil-class-preview-scroll'
  const mount = doc.createElement('div')
  mount.className = 'sigil-style-target-preview'
  scroll.append(mount)
  const footer = doc.createElement('footer')
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const back = doc.createElement('button')
  back.type = 'button'
  const apply = doc.createElement('button')
  apply.type = 'button'
  apply.dataset.cssDialogPrimary = ''
  footer.append(status, back, apply)
  dialog.append(style, title, scroll, footer)

  const width = canvasFrame.contentWindow?.innerWidth || canvasFrame.clientWidth
  const device = isViewportWidth(width) ? deviceForViewportWidth(width) : options.device
  let preview: ReturnType<typeof createStyleChangesPreviewPanel> | undefined
  let closed = false
  let failed = false
  ;(trigger.closest('.sigil-app,.sigil-sdk') ?? doc.body).append(dialog)
  try {
    dialog.showModal()
    preview = createStyleChangesPreviewPanel(mount, {
      canvasFrame,
      root,
      stylesheets,
      device,
      viewportWidth: isViewportWidth(width) ? width : undefined,
      targets: [target],
      draftClasses: new Map([[target.id, options.className]]),
      initialView: options.previous ?? { index: 0, device, after: true, actualSize: false },
      previewDeviceLabel: (item) => deviceLabel(item, i18n),
      widthControl: { mount: dialog, i18n },
      comparisonProperties: [
        'display',
        'gap',
        'padding',
        'color',
        'background-color',
        'font-size',
        'border-radius',
      ],
      text: (key) =>
        key === 'editing_device'
          ? ''
          : uiText(i18n, 'style.bulk_' + key, previewCaptions[key][english() ? 1 : 0]),
      onEscape: () => close(),
    })
  } catch (error) {
    preview?.destroy()
    dialog.remove()
    throw error
  }
  const panel = preview
  function refresh() {
    const valid = current()
    const message = !valid
      ? text(
          'previewStale',
          '頁面已更新。請返回重新預覽。',
          'The page changed. Go back to refresh the preview.',
        )
      : failed
        ? text(
            'failed',
            '無法套用類別，請確認目前選取的元件。',
            'Classes could not be applied. Check the selected component.',
          )
        : ''
    apply.disabled = !valid
    status.hidden = !message
    if (status.textContent !== message) status.textContent = message
  }
  function translate() {
    title.textContent = text('previewTitle', '預覽類別變更', 'Preview class changes')
    back.textContent = text('previewBack', '返回類別設定', 'Back to class settings')
    apply.textContent = text('apply', '套用類別', 'Apply classes')
    panel.translate([target])
    refresh()
  }
  const unsubscribe = engine.subscribe(refresh)
  const stopLocale = subscribeLocale(i18n, translate)
  function close(restoreFocus = true) {
    if (closed) return
    closed = true
    unsubscribe()
    stopLocale()
    const view = panel.captureView()
    panel.destroy()
    dialog.close()
    dialog.remove()
    options.onClose(view, restoreFocus)
  }
  back.addEventListener('click', () => close())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    close()
  })
  dialog.addEventListener('close', () => close())
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' || event.key === 'Tab') event.stopPropagation()
  })
  apply.addEventListener('click', () => {
    if (!current()) return refresh()
    if (options.apply()) close()
    else {
      failed = true
      refresh()
    }
  })
  translate()
  panel.focus()
  return { close }
}
