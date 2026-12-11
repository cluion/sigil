import {
  createId,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import { createLinkRepairPreview } from './link-repair-preview.js'
import { createLinkTargetPicker } from './link-target-picker.js'
import type { PageLinkTargets } from './page-link-targets.js'

const css = `
.sigil-link-section-dialog {
  box-sizing:border-box;inline-size:min(40rem,calc(100% - 20px));max-block-size:calc(100dvh - 20px);
  margin:auto;padding:0;overflow:auto;overscroll-behavior:contain;
  border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:12px;
  color:var(--sigil-color-text,#172033);background:var(--sigil-color-surface,#fff);
  font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);scroll-padding-block-end:65px;
}
.sigil-link-section-dialog.sigil-theme-dark {
  color-scheme:dark;color:var(--sigil-color-text,#f8fafc);background:var(--sigil-color-surface,#1e293b);
}
.sigil-link-section-dialog::backdrop {background:#0f172a75;}
.sigil-link-section-dialog [hidden] {display:none!important;}
.sigil-link-section-dialog h2 {margin:0;padding:10px 12px;font-size:1.1rem;border-block-end:1px solid var(--sigil-color-border,#94a3b8);}
.sigil-link-section-dialog section {display:grid;gap:8px;min-inline-size:0;padding:10px 12px;}
.sigil-link-section-dialog label {font-weight:550;}
.sigil-link-section-dialog :is(input[type=search],select,button) {
  box-sizing:border-box;min-block-size:44px;max-inline-size:100%;min-inline-size:0;
  color:inherit;font:inherit;border:1px solid var(--sigil-color-border-strong,#94a3b8);
  border-radius:6px;background:transparent;padding:4px 8px;
}
.sigil-link-section-dialog :is(input[type=search],select) {inline-size:100%;font-size:16px;}
.sigil-link-section-dialog :is(input,select,button):focus-visible {
  outline:2px solid var(--sigil-color-focus,var(--sigil-color-accent,#4f46e5));outline-offset:-2px;
}
.sigil-link-section-dialog .sigil-link-target-filter {display:grid;gap:2px;}
.sigil-link-section-dialog .sigil-link-target-filter p {margin:0;}
.sigil-link-section-dialog .sigil-link-target-reachable {min-block-size:44px;}
.sigil-link-section-dialog .sigil-link-repair-preview-controls {display:flex;align-items:end;gap:8px;}
.sigil-link-section-dialog .sigil-link-repair-preview-controls label {flex:1;min-inline-size:0;}
.sigil-link-section-dialog .sigil-link-repair-preview-controls select {display:block;}
.sigil-link-section-dialog .sigil-link-repair-preview-canvas {
  block-size:clamp(150px,34dvh,360px);margin-block-start:6px;
  border:1px solid var(--sigil-color-border,#94a3b8);border-radius:6px;overflow:hidden;
}
.sigil-link-section-dialog .sigil-link-repair-preview-canvas:empty {display:none;}
.sigil-link-section-dialog section p {margin:0;color:var(--sigil-color-muted,#475569);overflow-wrap:anywhere;}
.sigil-link-section-dialog.sigil-theme-dark section p {color:color-mix(in srgb,currentColor 80%,transparent);}
.sigil-link-section-dialog footer {
  position:sticky;inset-block-end:0;display:flex;justify-content:flex-end;flex-wrap:wrap;
  gap:6px;padding:8px 12px;border-block-start:1px solid var(--sigil-color-border,#94a3b8);background:inherit;
}
.sigil-link-section-dialog button:not(:disabled) {cursor:pointer;}
.sigil-link-section-dialog button:disabled {opacity:.55;}
.sigil-link-section-dialog button[data-link-section-choose]:enabled {
  color:var(--sigil-color-on-accent,#fff);background:var(--sigil-color-accent,#4f46e5);border-color:transparent;font-weight:650;
}
`

const labels = {
  title: ['預覽頁內區段', 'Preview page section'],
  section: ['連到頁內區段', 'Link to section'],
  cancel: ['取消', 'Cancel'],
  choose: ['連到此區段', 'Link to this section'],
  noPreview: [
    '目前沒有可顯示此區段的預覽裝置。',
    'This section is not visible on any preview device.',
  ],
  stale: ['頁面已變更。請重新開啟區段預覽。', 'The page changed. Reopen the section preview.'],
  failed: [
    '無法連到這個區段。請重新選擇。',
    'Could not link to this section. Choose another section.',
  ],
} as const

export function openLinkSectionPreview(options: {
  trigger: HTMLButtonElement
  iframe: HTMLIFrameElement
  engine: Engine
  available: PageLinkTargets
  exclude?: string
  selected: string
  query: string
  reachableOnly: boolean
  i18n?: I18n
  getDevice?: () => ResponsiveDevice
  canChoose(): boolean
  choose(id: string): boolean
  onClose(): void
}): ((restoreFocus?: boolean) => void) | undefined {
  const { trigger, iframe, engine, available, i18n } = options
  const root = engine.getTree()
  if (root !== available.root || !options.canChoose()) return
  const doc = trigger.ownerDocument
  const mount = trigger.closest('.sigil-app,.sigil-sdk') ?? doc.body
  const events = new AbortController()
  const { signal } = events
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-link-section-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = css
  const title = doc.createElement('h2')
  title.id = 'sigil-link-section-title-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const body = doc.createElement('section')
  const select = doc.createElement('select')
  select.id = title.id + '-target'
  const label = doc.createElement('label')
  label.htmlFor = select.id
  const picker = createLinkTargetPicker(select, {
    i18n,
    signal,
    hideInvalid: true,
    alwaysSearch: true,
  })
  picker.setTargets(root, available, options.exclude)
  picker.setFilters(options.query, options.reachableOnly)
  const choices = Array.from(select.options).filter((choice) => choice.value && !choice.disabled)
  let target = choices.some((choice) => choice.value === options.selected)
    ? options.selected
    : (choices[0]?.value ?? '')
  picker.setSelection(target, false)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  status.hidden = true
  const footer = doc.createElement('footer')
  const cancel = doc.createElement('button')
  const choose = doc.createElement('button')
  cancel.type = choose.type = 'button'
  choose.dataset.linkSectionChoose = ''
  footer.append(cancel, choose)
  const preview = createLinkRepairPreview(iframe, engine, i18n, options.getDevice, {
    kind: 'section',
    close,
    focus: () => cancel.focus({ preventScroll: true }),
  })
  body.append(picker.el, label, select, preview.el, status)
  dialog.append(style, title, body, footer)

  let closed = false
  let applying = false
  let stale = false
  let composing = false
  let notice: keyof typeof labels | undefined
  function t(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'link.preview_' + key, labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  function setNotice(key?: keyof typeof labels) {
    notice = key
    status.hidden = !key
    status.textContent = key ? t(key) : ''
  }
  function refreshPreview() {
    choose.disabled = !target || stale
    picker.setSelection(target, stale)
    const devices = available.visibleOn(target)
    preview.show(devices.length && !stale ? { mode: 'section', id: target, devices } : undefined)
    if (devices.length && !stale) preview.expand()
    setNotice(stale ? 'stale' : target && !devices.length ? 'noPreview' : undefined)
  }
  function translate() {
    title.textContent = uiText(i18n, 'link.preview_section', t('title'))
    label.textContent = uiText(i18n, 'link.section', t('section'))
    cancel.textContent = t('cancel')
    choose.textContent = t('choose')
    picker.refreshLocale()
    if (dialog.open) {
      const currentNotice = notice
      refreshPreview()
      if (currentNotice === 'failed') setNotice(currentNotice)
    }
  }
  const unsubscribe = engine.subscribe((event) => {
    if (applying || event.type === 'history') return
    if (event.type === 'selection' && !options.canChoose()) return close(false)
    if (stale || engine.getTree() === root) return
    stale = true
    if (
      preview.el.contains(doc.activeElement) ||
      doc.activeElement === choose ||
      doc.activeElement === select
    )
      cancel.focus({ preventScroll: true })
    refreshPreview()
  })
  const unsubscribeLocale = subscribeLocale(i18n, translate)

  function close(restoreFocus = true) {
    if (closed) return
    closed = true
    events.abort()
    unsubscribe()
    unsubscribeLocale()
    preview.destroy()
    if (dialog.open) dialog.close()
    dialog.remove()
    options.onClose()
    if (restoreFocus && trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
  }
  select.addEventListener(
    'change',
    () => {
      target = select.value
      refreshPreview()
    },
    { signal },
  )
  cancel.addEventListener('click', () => close(), { signal })
  picker.el.addEventListener('compositionstart', () => (composing = true), { signal })
  picker.el.addEventListener('compositionend', () => (composing = false), { signal })
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault()
      if (!composing) close()
    },
    { signal },
  )
  choose.addEventListener(
    'click',
    () => {
      if (!target || stale || engine.getTree() !== root || !options.canChoose()) return
      applying = true
      try {
        if (options.choose(target)) close()
        else if (!closed) setNotice('failed')
      } finally {
        applying = false
      }
    },
    { signal },
  )

  mount.append(dialog)
  try {
    translate()
    dialog.showModal()
    refreshPreview()
    select.focus({ preventScroll: true })
  } catch (error) {
    close()
    throw error
  }
  return close
}
