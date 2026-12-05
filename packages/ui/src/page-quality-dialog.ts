import { createId, type ReactiveI18n, type ResponsiveDevice } from '@cluion/sigil-core'
import { pageDevices } from './component-path.js'
import { openHeadingLevelDialog } from './heading-level-dialog.js'
import { inspectHeadingLevels } from './heading-level-review.js'
import { subscribeLocale, uiText } from './i18n.js'
import { openLinkRepairDialog, type LinkRepairDialogOptions } from './link-repair-dialog.js'
import { inspectLinkRepairs } from './link-repair.js'
import { openPageImageAltDialog, type PageImageAltDialogOptions } from './page-image-alt-dialog.js'
import { collectPageImageAlts, pageImageAltGroup } from './page-image-alt.js'

export interface PageQualityDialogOptions
  extends
    Omit<LinkRepairDialogOptions, 'onClose'>,
    Pick<PageImageAltDialogOptions, 'acceptsImageAttribute' | 'onReveal' | 'onClose'> {}

const copy = {
  title: ['檢查頁面', 'Review page'],
  close: ['關閉', 'Close'],
  images: ['圖片替代文字', 'Image alternative text'],
  headings: ['標題層級', 'Heading levels'],
  links: ['頁內連結', 'Page links'],
  missing: ['{n} 張圖片待補描述', 'Images that need a description: {n}'],
  skipped: ['各裝置待檢查的標題', 'Headings to review by device'],
  broken: ['{n} 處可修復的失效連結', 'Broken links available to repair: {n}'],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
} as const

const styles = `
.sigil-page-quality { box-sizing:border-box; inline-size:min(31rem,calc(100% - 24px));
  max-inline-size:100%; max-block-size:calc(100dvh - 24px); margin:auto; padding:0;
  overflow:auto; overscroll-behavior:contain; border:1px solid var(--sigil-color-border-strong,#94a3b8);
  border-radius:12px; color:var(--sigil-color-text,#172033); background:var(--sigil-color-surface,#fff);
  box-shadow:0 14px 48px #0f172a40; font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif); }
.sigil-page-quality.sigil-theme-dark { color-scheme:dark; color:var(--sigil-color-text,#f1f5f9);
  background:var(--sigil-color-surface,#1e293b); }
.sigil-page-quality::backdrop { background:#0f172a70; }
.sigil-page-quality > header { display:flex; align-items:center; justify-content:space-between;
  gap:8px; padding:8px 14px; border-block-end:1px solid var(--sigil-color-border,#e2e8f0); }
.sigil-page-quality h2 { margin:0; font-size:1.15rem; }
.sigil-page-quality > ul { display:grid; gap:8px; margin:0; padding:14px; list-style:none; }
.sigil-page-quality button { min-block-size:44px; padding:6px 10px; color:inherit; background:transparent;
  border:1px solid var(--sigil-color-border-strong,#94a3b8); border-radius:8px; font:inherit; cursor:pointer; }
.sigil-page-quality button:focus-visible { outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:2px; }
.sigil-page-quality .sigil-quality-row { display:grid; grid-template-columns:minmax(0,1fr) 14px; gap:8px; align-items:center;
  inline-size:100%; padding:10px 12px; text-align:start; }
.sigil-page-quality .sigil-quality-row:hover { background:var(--sigil-color-accent-soft,#eef2ff); }
.sigil-page-quality.sigil-theme-dark .sigil-quality-row:hover { background:var(--sigil-color-accent-soft,#343557); }
.sigil-quality-row::after { content:''; inline-size:7px; block-size:7px; margin-inline-start:1px;
  border:solid currentColor; border-width:1.5px 1.5px 0 0; transform:rotate(45deg); }
.sigil-quality-row:dir(rtl)::after { transform:rotate(-135deg); }
.sigil-quality-row strong,.sigil-quality-description > span { display:block; overflow-wrap:anywhere; }
.sigil-quality-description { display:block; margin-block-start:3px; font-size:.9em;
  color:var(--sigil-color-muted,#475569); }
.sigil-theme-dark .sigil-quality-description { color:var(--sigil-color-muted,#b6c2d3); }
.sigil-quality-devices { font-variant-numeric:tabular-nums; }
`

/** Summarize the same findings the editor can open and address from this dialog. */
export function openPageQualityDialog(opts: PageQualityDialogOptions): { close(): void } {
  const { mount, engine, i18n, richText } = opts
  const doc = mount.ownerDocument
  const trigger = opts.trigger ?? doc.activeElement
  const uid = `sigil-page-quality-${createId()}`
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-page-quality'
  dialog.classList.toggle('sigil-theme-dark', !!mount.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.tabIndex = -1
  title.id = uid
  dialog.setAttribute('aria-labelledby', uid)
  const closeButton = doc.createElement('button')
  closeButton.type = 'button'
  header.append(title, closeButton)
  const rows = doc.createElement('ul')
  dialog.append(style, header, rows)

  let root: ReturnType<typeof engine.getTree> | undefined
  let images = 0
  let links = 0
  const headings = new Map<ResponsiveDevice, number>()
  let child: { close(): void } | undefined
  let closed = false
  let scheduled = false

  function makeRow(key: 'images' | 'headings' | 'links', onOpen: (button: HTMLElement) => void) {
    const row = doc.createElement('li')
    const button = doc.createElement('button')
    button.className = 'sigil-quality-row'
    button.type = 'button'
    button.setAttribute('aria-haspopup', 'dialog')
    const text = doc.createElement('span')
    const label = doc.createElement('strong')
    label.id = `${uid}-${key}`
    const description = doc.createElement('span')
    description.className = 'sigil-quality-description'
    description.id = `${label.id}-description`
    button.setAttribute('aria-labelledby', label.id)
    button.setAttribute('aria-describedby', description.id)
    text.append(label, description)
    button.append(text)
    row.append(button)
    rows.append(row)
    button.addEventListener('click', () => {
      if (closed || child || !dialog.open || mount.closest('[hidden],[inert]')) return
      refresh()
      onOpen(button)
    })
    return { label, description }
  }

  function childOptions(button: HTMLElement) {
    return {
      mount,
      engine,
      i18n,
      richText,
      trigger: button,
      onClose(reason: 'done' | 'dismiss' | 'reveal') {
        child = undefined
        if (closed) return
        if (reason === 'reveal') close('reveal')
        else refresh()
      },
    }
  }

  const imageRow = makeRow('images', (button) => {
    child = openPageImageAltDialog({
      ...childOptions(button),
      initialFilter: images ? 'missing' : 'all',
      acceptsImageAttribute: opts.acceptsImageAttribute,
      onReveal: opts.onReveal,
    })
  })
  const headingRow = makeRow('headings', (button) => {
    const current = opts.getDevice?.() ?? 'desktop'
    const device = headings.get(current)
      ? current
      : (pageDevices.find((item) => headings.get(item)) ?? current)
    child = openHeadingLevelDialog({ ...childOptions(button), device })
  })
  const linkRow = makeRow('links', (button) => {
    child = openLinkRepairDialog({
      ...childOptions(button),
      canvasFrame: opts.canvasFrame,
      getDevice: opts.getDevice,
    })
  })
  const headingDetails = doc.createElement('span')
  const headingCounts = doc.createElement('span')
  headingCounts.className = 'sigil-quality-devices'
  headingRow.description.append(headingDetails, headingCounts)

  function translate() {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const language = /^en(?:-|$)/i.test(locale) ? 1 : 0
    const t = (key: keyof typeof copy) => uiText(i18n, `page_quality.${key}`, copy[key][language])
    title.textContent = t('title')
    closeButton.textContent = uiText(i18n, 'app.close', t('close'))
    imageRow.label.textContent = uiText(i18n, 'page_image_alt.title', t('images'))
    imageRow.description.textContent = t('missing').replace('{n}', String(images))
    headingRow.label.textContent = t('headings')
    headingDetails.textContent = t('skipped')
    headingCounts.textContent = pageDevices
      .map(
        (device) => `${uiText(i18n, `device.${device}`, t(device))} ${headings.get(device) ?? 0}`,
      )
      .join(' · ')
    linkRow.label.textContent = t('links')
    linkRow.description.textContent = t('broken').replace('{n}', String(links))
  }

  function refresh() {
    const current = engine.getTree()
    if (closed || current === root) return
    images = collectPageImageAlts(current, { richText }).filter(
      (row) => pageImageAltGroup(row) === 'missing',
    ).length
    for (const device of pageDevices)
      headings.set(device, inspectHeadingLevels(current, device, richText).issues.length)
    links = inspectLinkRepairs(current, richText).groups.reduce(
      (count, group) => count + group.sources.length,
      0,
    )
    root = current
    translate()
  }
  refresh()
  const stop = engine.subscribe((event) => {
    if (child || scheduled || (event.type !== 'tree' && event.type !== 'patch')) return
    scheduled = true
    queueMicrotask(() => {
      scheduled = false
      if (!child) refresh()
    })
  })
  const stopLocale = subscribeLocale(i18n, translate)

  function close(reason: 'done' | 'dismiss' | 'reveal') {
    if (closed) return
    closed = true
    stop()
    stopLocale()
    child?.close()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (
      reason !== 'reveal' &&
      trigger instanceof HTMLElement &&
      trigger.isConnected &&
      !trigger.closest('[inert],[hidden]')
    )
      trigger.focus({ preventScroll: true })
    opts.onClose?.(reason)
  }
  closeButton.addEventListener('click', () => close('done'))
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    close('done')
  })
  dialog.addEventListener('close', () => close('done'))
  mount.append(dialog)
  dialog.showModal()
  title.focus()
  return { close: () => close('dismiss') }
}
