import {
  createId,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import { pageDevices } from './component-path.js'
import { subscribeLocale, uiText } from './i18n.js'
import { imageFramingRatios } from './image-crop-geometry.js'
import {
  acceptsPhotoStyleEdits,
  photoCropEdits,
  type PhotoCropTarget,
  type PhotoStyleEdit,
} from './photo-crop.js'
import { deviceLabel } from './style-device.js'
import {
  createStyleChangesPreviewPanel,
  previewCaptions,
  styleChangesPreviewStyles,
  type StylePreviewView,
} from './style-transfer-preview-panel.js'

const copy = {
  title: ['批次裁切圖片', 'Crop selected images'],
  count: ['已選 {n} 張圖片', '{n} images selected'],
  ratio: ['裁切比例', 'Crop ratio'],
  scope: ['套用範圍', 'Apply to'],
  all_devices: ['所有裝置', 'All devices'],
  current_device: ['目前裝置（{device}）', 'Current device ({device})'],
  apply_all: ['套用所有裝置', 'Apply to all devices'],
  apply_current: ['套用到{device}', 'Apply to {device}'],
  inheritance_hint: [
    '較窄裝置若未覆寫裁切設定，會沿用這次的調整。',
    'Narrower devices inherit this change where they have no crop overrides.',
  ],
  choose: ['選擇比例', 'Choose a ratio'],
  original: ['原始比例', 'Original ratio'],
  inherit: ['沿用上層裁切', 'Inherit crop'],
  preview: ['預覽裁切', 'Preview crop'],
  preview_choice: ['裁切設定 · {choice}', 'Crop setting · {choice}'],
  back: ['返回裁切設定', 'Back to crop settings'],
  cancel: ['取消', 'Cancel'],
  apply: ['套用裁切', 'Apply crop'],
  pending: ['將更新 {n} 張圖片', '{n} images will change'],
  pending_one: ['將更新 1 張圖片', '1 image will change'],
  unchanged: ['所選圖片已符合這個比例。', 'The selected images already use this ratio.'],
  stale: [
    '文件或選取範圍已更新，請重新開啟裁切。',
    'The document or selection changed. Reopen crop settings.',
  ],
  rejected: ['目前無法套用這個裁切。', 'This crop could not be applied.'],
  preview_failed: ['無法顯示裁切預覽。', 'Could not show the crop preview.'],
} as const

const css = `
.sigil-layer-crop-dialog {--st-bg:#fff;--st-text:#172033;--st-line:#cbd5e1;--st-accent:#4338ca;--st-soft:#eef2ff;--st-muted:#54647a;--crop-on-accent:#fff;
  box-sizing:border-box;inline-size:min(28rem,calc(100% - 24px));max-block-size:calc(100dvh - 24px);overflow:auto;padding:16px;
  border:1px solid var(--st-line);border-radius:12px;background:var(--st-bg);color:var(--st-text);font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);}
.sigil-layer-crop-dialog.sigil-theme-dark {color-scheme:dark;--st-bg:#1e293b;--st-text:#f1f5f9;--st-line:#64748b;--st-accent:#a5b4fc;--st-soft:#303a59;--st-muted:#cbd5e1;--crop-on-accent:#101827;}
.sigil-layer-crop-dialog::backdrop {background:#0f172a80;}
.sigil-layer-crop-dialog [hidden] {display:none;}
.sigil-layer-crop-dialog :is(form,label) {display:grid;gap:8px;min-inline-size:0;}
.sigil-layer-crop-settings {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:end;gap:8px;}
.sigil-layer-crop-settings p {grid-column:1/-1;color:var(--st-muted);}
.sigil-layer-crop-dialog :is(h2,p) {margin:0;overflow-wrap:anywhere;}
.sigil-layer-crop-dialog h2 {font-size:1.25rem;}
.sigil-layer-crop-dialog header p {color:var(--st-muted);}
.sigil-layer-crop-dialog :is(select,button,input) {box-sizing:border-box;min-inline-size:0;min-block-size:44px;padding:5px 9px;border:1px solid var(--st-line);border-radius:6px;background:var(--st-bg);color:inherit;font:inherit;}
.sigil-layer-crop-dialog :is(select,input) {font-size:16px;}
.sigil-layer-crop-dialog :focus-visible {outline:2px solid var(--st-accent);outline-offset:-2px;}
.sigil-layer-crop-dialog button:disabled {opacity:.5;}
.sigil-layer-crop-dialog button[type=submit] {background:var(--st-accent);color:var(--crop-on-accent);border-color:transparent;font-weight:650;}
.sigil-layer-crop-dialog footer {display:flex;justify-content:flex-end;gap:6px;flex-wrap:wrap;}
.sigil-layer-crop-dialog footer [data-crop-back] {margin-inline-end:auto;}
${styleChangesPreviewStyles}
.sigil-layer-crop-dialog[data-preview] {inline-size:min(64rem,calc(100% - 16px));block-size:min(44rem,calc(100dvh - 24px));}
.sigil-layer-crop-dialog[data-preview] > form {display:flex;flex-direction:column;block-size:100%;}
.sigil-layer-crop-dialog .sigil-style-target-preview:not([hidden]) {flex:1 1 0;min-block-size:8rem;}
@media(max-width:520px) {.sigil-layer-crop-dialog[data-preview] {padding:8px;}}
@media(max-width:440px) {.sigil-layer-crop-settings {grid-template-columns:minmax(0,1fr);}}
`

interface Options {
  engine: Engine
  trigger: HTMLElement
  targets: readonly PhotoCropTarget[]
  device: ResponsiveDevice
  canvasFrame?: HTMLIFrameElement
  i18n?: I18n
  accepts?(property: string, value: string): boolean
  isCurrent(): boolean
  onClose(changed: number): void
}

export function openLayerCropDialog(opts: Options): () => void {
  const { engine, trigger, targets, device, canvasFrame, i18n } = opts
  const expected = engine.getTree()
  const doc = trigger.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-layer-crop-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const sheet = doc.createElement('style')
  sheet.textContent = css
  const form = doc.createElement('form')
  const title = doc.createElement('h2')
  title.id = 'sigil-layer-crop-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const count = doc.createElement('p')
  const header = doc.createElement('header')
  header.append(title, count)
  const settings = doc.createElement('div')
  settings.className = 'sigil-layer-crop-settings'
  const field = doc.createElement('label')
  const label = doc.createElement('span')
  const choices = doc.createElement('select')
  for (const value of ['', 'auto', 'inherit', ...imageFramingRatios]) {
    const option = doc.createElement('option')
    option.value = value
    choices.append(option)
  }
  field.append(label, choices)
  const scopeField = doc.createElement('label')
  const scopeLabel = doc.createElement('span')
  const scope = doc.createElement('select')
  for (const value of ['all', 'current']) {
    const option = doc.createElement('option')
    option.value = value
    scope.append(option)
  }
  const inheritanceHint = doc.createElement('p')
  inheritanceHint.id = title.id + '-inheritance'
  scopeField.append(scopeLabel, scope)
  settings.append(field, scopeField, inheritanceHint)
  const mount = doc.createElement('div')
  mount.className = 'sigil-style-target-preview'
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const footer = doc.createElement('footer')
  const events = new AbortController()
  const { signal } = events
  function button(action?: () => void) {
    const el = doc.createElement('button')
    el.type = action ? 'button' : 'submit'
    if (action) el.addEventListener('click', action, { signal })
    footer.append(el)
    return el
  }
  const back = button(leavePreview)
  back.dataset.cropBack = ''
  const showPreview = button(openPreview)
  const cancel = button(() => finish())
  const apply = button()
  form.append(header, settings, mount, status, footer)
  dialog.append(sheet, form)

  let preview: ReturnType<typeof createStyleChangesPreviewPanel> | undefined
  let savedView: StylePreviewView | undefined
  let settingsScroll = 0
  let edits = new Map<string, PhotoStyleEdit>()
  let changed: readonly PhotoCropTarget[] = []
  let issue: 'rejected' | 'preview_failed' | undefined
  let closed = false
  let applying = false

  const english = () =>
    /^en(?:-|$)/i.test(
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang,
    )
  const t = (key: keyof typeof copy) =>
    uiText(i18n, 'layers.crop_' + key, copy[key][english() ? 1 : 0])
  const targetLabels = () =>
    changed.map(({ image }) => ({
      id: image.id,
      path: componentDisplayName(image, { i18n }),
    }))
  const valid = () =>
    !closed &&
    engine.getTree() === expected &&
    opts.isCurrent() &&
    trigger.isConnected &&
    !trigger.closest('[hidden],[inert]')

  function refresh() {
    const showing = !!preview
    const currentDevice = scope.value === 'current'
    const canInherit = currentDevice && device !== 'desktop'
    dialog.toggleAttribute('data-preview', showing)
    mount.hidden = back.hidden = !showing
    settings.hidden = showing
    showPreview.hidden = showing || !canvasFrame?.isConnected
    title.textContent = t('title')
    label.textContent = t('ratio')
    scopeLabel.textContent = t('scope')
    scope.options[0]!.textContent = t('all_devices')
    scope.options[1]!.textContent = t('current_device').replace('{device}', () =>
      deviceLabel(device, i18n),
    )
    inheritanceHint.textContent = t('inheritance_hint')
    inheritanceHint.hidden = !currentDevice || device === 'mobile'
    if (inheritanceHint.hidden) scope.removeAttribute('aria-describedby')
    else scope.setAttribute('aria-describedby', inheritanceHint.id)
    choices.options[0]!.textContent = t('choose')
    choices.options[1]!.textContent = t('original')
    const inherited = choices.options[2]!
    inherited.textContent = t('inherit')
    inherited.hidden = inherited.disabled = !canInherit
    imageFramingRatios.forEach((ratio, index) => {
      choices.options[index + 3]!.textContent = ratio.replace(' / ', ':')
    })
    count.textContent = showing
      ? t('preview_choice').replace('{choice}', choices.selectedOptions[0]?.textContent ?? '')
      : t('count').replace('{n}', String(targets.length))
    back.textContent = t('back')
    showPreview.textContent = t('preview')
    cancel.textContent = t('cancel')
    apply.textContent = t('apply')
    const current = valid()
    scope.disabled = choices.disabled = !current
    apply.disabled = showPreview.disabled = !current || !edits.size
    status.hidden = current && !issue && !choices.value
    status.textContent = !current
      ? t('stale')
      : issue
        ? t(issue)
        : !edits.size
          ? t('unchanged')
          : t(changed.length === 1 ? 'pending_one' : 'pending').replace(
              '{n}',
              String(changed.length),
            )
    preview?.translate(targetLabels())
  }
  function calculate() {
    if (!valid() || applying) return
    const target = scope.value === 'current' ? device : 'all'
    if (choices.value === 'inherit' && (target === 'all' || target === 'desktop'))
      choices.value = ''
    const ratio =
      choices.value === 'auto' || choices.value === 'inherit'
        ? choices.value
        : imageFramingRatios.find((value) => value === choices.value)
    edits = ratio ? photoCropEdits(targets, ratio, target) : new Map()
    changed = targets.filter(
      ({ image, link }) => edits.has(image.id) || (!!link && edits.has(link.id)),
    )
    issue = undefined
    refresh()
  }
  function openPreview() {
    if (!valid() || !canvasFrame?.isConnected || preview || !edits.size) return
    issue = undefined
    settingsScroll = dialog.scrollTop
    const acrossDevices = scope.value === 'all'
    try {
      const styleLayers = new Map(edits)
      for (const { image } of changed) if (!styleLayers.has(image.id)) styleLayers.set(image.id, {})
      dialog.setAttribute('data-preview', '')
      mount.hidden = false
      dialog.scrollTop = 0
      preview = createStyleChangesPreviewPanel(mount, {
        root: expected,
        canvasFrame,
        device,
        stylesheets: engine.toJSON().stylesheets,
        styleLayers,
        previewDeviceLabel: (target) => deviceLabel(target, i18n),
        applyingDevices: acrossDevices ? pageDevices : [device],
        initialView: savedView,
        comparisonProperties: ['aspect-ratio', 'object-fit', 'height', 'min-height', 'max-height'],
        widthControl: { mount: dialog, i18n },
        targets: targetLabels(),
        text: (key) =>
          key === 'editing_device'
            ? t(acrossDevices ? 'apply_all' : 'apply_current')
            : uiText(i18n, 'style.bulk_' + key, previewCaptions[key][english() ? 1 : 0]),
        onEscape: leavePreview,
      })
      refresh()
      preview.focus()
    } catch {
      mount.replaceChildren()
      issue = 'preview_failed'
      refresh()
      dialog.scrollTop = settingsScroll
    }
  }
  function leavePreview() {
    savedView = preview?.captureView()
    preview?.destroy()
    preview = undefined
    refresh()
    dialog.scrollTop = settingsScroll
    ;(showPreview.disabled ? cancel : showPreview).focus({ preventScroll: true })
  }
  function finish(count = 0) {
    if (closed) return
    closed = true
    events.abort()
    stopEngine()
    stopLocale()
    preview?.destroy()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
    opts.onClose(count)
  }
  function dismiss() {
    if (preview) leavePreview()
    else finish()
  }
  form.addEventListener(
    'submit',
    (event) => {
      event.preventDefault()
      if (applying || apply.disabled || !valid()) return
      applying = true
      try {
        const accepted = acceptsPhotoStyleEdits(edits, opts.accepts)
        if (accepted && valid() && engine.updateStyleLayers?.(expected, edits))
          finish(changed.length)
        else issue = 'rejected'
      } catch {
        issue = 'rejected'
      } finally {
        applying = false
        if (!closed) refresh()
      }
    },
    { signal },
  )
  choices.addEventListener('change', calculate, { signal })
  scope.addEventListener('change', calculate, { signal })
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault()
      dismiss()
    },
    { signal },
  )
  dialog.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return
      event.preventDefault()
      event.stopPropagation()
      dismiss()
    },
    { signal },
  )
  dialog.addEventListener('close', () => finish(), { signal })
  const stopEngine = engine.subscribe(() => {
    if (!closed && !applying && !valid()) refresh()
  })
  const stopLocale = subscribeLocale(i18n, refresh)
  doc.body.append(dialog)
  refresh()
  dialog.showModal()
  choices.focus({ preventScroll: true })
  return () => finish()
}
