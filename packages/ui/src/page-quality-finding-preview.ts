import {
  createId,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { createDeviceCompareFrame } from './device-compare-frame.js'
import { subscribeLocale, uiText } from './i18n.js'
import type { PageQualityPreviewEntry } from './page-quality-findings-panel.js'
import { COMPARE_DEVICE_WIDTHS } from './viewport-width.js'

const copy = {
  title: ['預覽問題位置', 'Preview finding location'],
  device: ['預覽裝置', 'Preview device'],
  previous: ['上一筆問題', 'Previous finding'],
  next: ['下一筆問題', 'Next finding'],
  previous_short: ['上一筆', 'Previous'],
  next_short: ['下一筆', 'Next'],
  count: ['第 {index} 筆，共 {count} 筆', 'Finding {index} of {count}'],
  back: ['返回問題明細', 'Back to findings'],
  edit: ['在畫布定位', 'Locate on canvas'],
  loading: ['正在準備版面…', 'Preparing the preview…'],
  hidden: ['目前預覽寬度無法定位此元件。', 'The component could not be located at this width.'],
  unavailable: ['目前無法顯示預覽。', 'The preview is unavailable.'],
  stale: [
    '頁面已變更，請返回明細重新預覽。',
    'The page changed. Return to findings to preview again.',
  ],
} as const

const styles = `
.sigil-finding-preview {box-sizing:border-box;inline-size:min(52rem,calc(100% - 24px));
  max-block-size:calc(100dvh - 24px);padding:0;overflow:hidden;color-scheme:light;
  border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:12px;
  background:var(--sigil-color-surface,#fff);color:var(--sigil-color-text,#172033);
  font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);box-shadow:0 14px 48px #0f172a40;}
.sigil-finding-preview.sigil-theme-dark {color-scheme:dark;background:var(--sigil-color-surface,#1e293b);color:var(--sigil-color-text,#f1f5f9);}
.sigil-finding-preview::backdrop {background:#0f172a70;}
.sigil-finding-preview[open] {display:flex;flex-direction:column;}
.sigil-finding-preview [hidden] {display:none;}
.sigil-finding-preview :is(h2,p) {margin:0;overflow-wrap:anywhere;}
.sigil-finding-preview h2 {font-size:1.125rem;}
.sigil-finding-preview header {padding:10px 12px;border-block-end:1px solid var(--sigil-color-border,#cbd5e1);}
.sigil-finding-preview header,.sigil-finding-preview footer {flex:none;}
.sigil-finding-preview-body {display:flex;flex-direction:column;gap:8px;padding:8px 12px;min-block-size:0;overflow:auto;}
.sigil-finding-preview-meta {flex:none;display:grid;gap:2px;max-block-size:min(22dvh,8rem);overflow:auto;}
.sigil-finding-preview :is(small,[role=status]) {color:var(--sigil-color-muted,#475569);overflow-wrap:anywhere;}
.sigil-finding-preview.sigil-theme-dark :is(small,[role=status]) {color:var(--sigil-color-muted,#cbd5e1);}
.sigil-finding-preview-tools,.sigil-finding-preview-navigation,.sigil-finding-preview footer {display:flex;flex-wrap:wrap;align-items:center;gap:8px;}
.sigil-finding-preview-tools {justify-content:space-between;flex:none;}
.sigil-finding-preview-tools label {display:flex;flex-wrap:wrap;align-items:center;gap:8px;min-inline-size:0;}
.sigil-finding-preview :is(select,button) {box-sizing:border-box;min-block-size:44px;max-inline-size:100%;
  padding:5px 10px;color:inherit;background:transparent;border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:6px;font:inherit;}
.sigil-finding-preview select {font-size:16px;background:var(--sigil-color-surface,#fff);}
.sigil-finding-preview.sigil-theme-dark select {background:var(--sigil-color-surface,#1e293b);}
.sigil-finding-preview button {cursor:pointer;}
.sigil-finding-preview button:disabled {opacity:.55;cursor:default;}
.sigil-finding-preview :is(button,select,[tabindex]):focus-visible {outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:1px;}
.sigil-finding-preview-stage {flex:none;min-inline-size:0;block-size:clamp(126px,46dvh,430px);
  border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:6px;overflow:hidden;background:#fff;}
.sigil-finding-preview footer {justify-content:flex-end;padding:8px 12px;border-block-start:1px solid var(--sigil-color-border,#cbd5e1);}
.sigil-finding-preview footer button[data-primary] {color:var(--sigil-color-on-accent,#fff);background:var(--sigil-color-accent,#4338ca);border-color:var(--sigil-color-accent,#4338ca);}
@media(max-width:420px) {
  .sigil-finding-preview-stage {block-size:clamp(132px,42dvh,300px);}
  .sigil-finding-preview-navigation {justify-content:space-between;inline-size:100%;}
  .sigil-finding-preview footer:has([data-primary]:not([hidden])) {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));}
  .sigil-finding-preview footer button {padding-inline:5px;overflow-wrap:anywhere;}
}
`

export function openPageQualityFindingPreview(options: {
  mount: HTMLElement
  engine: Engine
  canvasFrame: HTMLIFrameElement
  i18n?: I18n
  entries: readonly PageQualityPreviewEntry[]
  selected: number
  preferredDevice?: ResponsiveDevice
  canvasDevice?: ResponsiveDevice
  canvasWidth?: number | null
  deviceLabel(device: ResponsiveDevice): string
  canEdit: boolean
  onClose(entry: PageQualityPreviewEntry, editDevice?: ResponsiveDevice, editWidth?: number): void
}) {
  const { mount, engine, canvasFrame, i18n, entries } = options
  const doc = mount.ownerDocument
  const win = doc.defaultView!
  const snapshot = engine.toJSON()
  const root = engine.getTree()
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-finding-preview'
  dialog.classList.toggle('sigil-theme-dark', !!mount.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-finding-preview-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  dialog.setAttribute('aria-modal', 'true')
  header.append(title)
  const body = doc.createElement('div')
  body.className = 'sigil-finding-preview-body'
  const meta = doc.createElement('div')
  meta.className = 'sigil-finding-preview-meta'
  const name = doc.createElement('strong')
  const detail = doc.createElement('p')
  const path = doc.createElement('small')
  meta.append(name, detail, path)
  const tools = doc.createElement('div')
  tools.className = 'sigil-finding-preview-tools'
  const label = doc.createElement('label')
  const caption = doc.createElement('span')
  const select = doc.createElement('select')
  label.append(caption, select)
  const navigation = doc.createElement('div')
  navigation.className = 'sigil-finding-preview-navigation'
  const previous = doc.createElement('button')
  const next = doc.createElement('button')
  previous.type = next.type = 'button'
  const indexText = doc.createElement('p')
  indexText.setAttribute('aria-live', 'polite')
  navigation.append(previous, indexText, next)
  tools.append(label, navigation)
  const message = doc.createElement('p')
  message.setAttribute('role', 'status')
  const stage = doc.createElement('div')
  stage.className = 'sigil-finding-preview-stage'
  body.append(meta, tools, message, stage)
  const footer = doc.createElement('footer')
  const back = doc.createElement('button')
  const edit = doc.createElement('button')
  back.type = edit.type = 'button'
  back.autofocus = true
  edit.dataset.primary = ''
  edit.hidden = !options.canEdit
  footer.append(back, edit)
  dialog.append(style, header, body, footer)

  let index = options.selected
  const entry = () => entries[index]!
  const devices = () => entry().finding.locateOn ?? entry().finding.devices
  let device = devices().find((value) => value === options.preferredDevice) ?? devices()[0]!
  let closed = false
  let stale = false
  let notice: keyof typeof copy | undefined = 'loading'
  let frame: ReturnType<typeof createDeviceCompareFrame> | undefined
  let positionRequest: number | undefined
  let cancelRetry: (() => void) | undefined
  function t(key: keyof typeof copy) {
    const language =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'page_quality.preview_' + key,
      copy[key][/^en(?:-|$)/i.test(language) ? 1 : 0],
    )
  }
  function width(target: ResponsiveDevice) {
    return (target === options.canvasDevice && options.canvasWidth) || COMPARE_DEVICE_WIDTHS[target]
  }
  function deviceName(target: ResponsiveDevice) {
    return `${options.deviceLabel(target)} · ${width(target)} px`
  }
  function setNotice(next?: typeof notice) {
    notice = next
    message.hidden = !next
    message.textContent = next ? t(next) : ''
  }
  function render() {
    const active = doc.activeElement
    const { finding } = entry()
    title.textContent = t('title')
    name.textContent = finding.label || finding.id
    detail.textContent = finding.detail
    path.textContent = finding.context
    path.hidden = !finding.context || finding.context === name.textContent
    caption.textContent = t('device')
    select.replaceChildren(
      ...devices().map((item) => {
        const option = doc.createElement('option')
        option.value = item
        option.textContent = deviceName(item)
        return option
      }),
    )
    select.value = device
    select.disabled = stale || devices().length < 2
    navigation.hidden = entries.length < 2
    indexText.textContent = t('count')
      .replace('{index}', String(index + 1))
      .replace('{count}', String(entries.length))
    previous.textContent = t('previous_short')
    previous.setAttribute('aria-label', t('previous'))
    previous.disabled = stale || index === 0
    next.textContent = t('next_short')
    next.setAttribute('aria-label', t('next'))
    next.disabled = stale || index === entries.length - 1
    back.textContent = t('back')
    edit.textContent = t('edit')
    edit.disabled = stale
    if (active === previous && previous.disabled) (next.disabled ? back : next).focus()
    if (active === next && next.disabled) (previous.disabled ? back : previous).focus()
    if (stale && (active === edit || active === select)) back.focus()
    setNotice(stale ? 'stale' : notice)
  }
  function cancelPosition() {
    if (positionRequest !== undefined) win.cancelAnimationFrame(positionRequest)
    positionRequest = undefined
    cancelRetry?.()
    cancelRetry = undefined
  }
  function locate() {
    cancelPosition()
    if (!frame || closed || stale) return
    positionRequest = win.requestAnimationFrame(() => {
      positionRequest = undefined
      if (!frame || closed || stale) return
      const id = entry().finding.id
      frame.clearLayoutIssue()
      const reveal = () =>
        frame?.locateLayoutIssue(id, undefined, { openDisclosures: true }) === true
      if (reveal()) return setNotice()
      cancelRetry = frame.retryAfterImageLayout(id, reveal, (visible) => {
        cancelRetry = undefined
        if (!closed && !stale) setNotice(visible ? undefined : 'hidden')
      })
      setNotice(cancelRetry ? 'loading' : 'hidden')
    })
  }
  function updatePreview() {
    if (!frame) return
    try {
      frame.setDevice(device, deviceName(device), width(device))
      locate()
    } catch {
      cancelPosition()
      frame.destroy()
      frame = undefined
      stage.hidden = true
      setNotice('unavailable')
    }
  }
  function move(step: number) {
    if (stale || !entries[index + step]) return
    index += step
    if (!devices().includes(device))
      device = devices().find((value) => value === options.preferredDevice) ?? devices()[0]!
    render()
    updatePreview()
  }
  function close(editDevice?: ResponsiveDevice) {
    if (closed) return
    closed = true
    cancelPosition()
    stop()
    stopLocale()
    frame?.destroy()
    if (dialog.open) dialog.close()
    dialog.remove()
    options.onClose(entry(), editDevice, editDevice && width(editDevice))
  }
  previous.addEventListener('click', () => move(-1))
  next.addEventListener('click', () => move(1))
  select.addEventListener('change', () => {
    const selected = devices().find((candidate) => candidate === select.value)
    if (stale || !selected) return
    device = selected
    updatePreview()
  })
  back.addEventListener('click', () => close())
  edit.addEventListener('click', () => {
    if (!stale && engine.getTree() === root) close(device)
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    close()
  })
  dialog.addEventListener('close', () => close())
  const stop = engine.subscribe((event) => {
    if (event.type !== 'tree' && event.type !== 'patch' && event.type !== 'metadata') return
    stale = true
    cancelPosition()
    render()
  })
  const stopLocale = subscribeLocale(i18n, render)
  render()
  mount.append(dialog)
  dialog.showModal()
  try {
    frame = createDeviceCompareFrame(stage, {
      canvasFrame,
      root: snapshot.root,
      stylesheets: snapshot.stylesheets,
      device,
      viewportWidth: width(device),
      title: deviceName(device),
      unavailableLabel: t('unavailable'),
      onReady: locate,
      onEscape: close,
    })
    locate()
  } catch {
    stage.hidden = true
    setNotice('unavailable')
  }
  return { close }
}
