import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { componentDisplayName, isOpaqueComponent } from './component-name.js'
import { subscribeLocale, uiText } from './i18n.js'
import {
  attribute,
  destination,
  pageTargets,
  sectionHref,
  type LinkKind,
} from './link-destination.js'
import { resolveLinkFragment } from './link-fragment.js'
import { indexPageLinks } from './page-links.js'

const styles = `
.sigil-layer-link-dialog {
  box-sizing:border-box; width:min(30rem,calc(100% - 24px)); max-height:calc(100dvh - 24px);
  padding:16px; border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:12px;
  color:var(--sigil-color-text,#0f172a); background:var(--sigil-color-surface,#fff);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif); box-shadow:0 16px 56px #0f172a35;
}
.sigil-layer-link-dialog.sigil-theme-dark {
  color-scheme:dark; background:var(--sigil-color-surface,#1e293b); color:var(--sigil-color-text,#f1f5f9);
}
.sigil-layer-link-dialog::backdrop { background:#0f172a70; }
.sigil-layer-link-dialog [hidden] { display:none; }
.sigil-layer-link-dialog :is(form,label) { display:grid; gap:6px; min-width:0; }
.sigil-layer-link-dialog form { gap:12px; }
.sigil-layer-link-dialog :is(h2,p,ul) { margin:0; overflow-wrap:anywhere; }
.sigil-layer-link-dialog h2 { font-size:1.125rem; }
.sigil-layer-link-dialog label span { font-weight:600; }
.sigil-layer-link-dialog details {
  padding:4px 10px; border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:6px;
}
.sigil-layer-link-dialog summary { cursor:pointer; padding-block:5px; }
.sigil-layer-link-dialog ul { max-block-size:7em; overflow:auto; padding-inline-start:1.5em; }
.sigil-layer-link-dialog :is(input,select,button) {
  box-sizing:border-box; min-width:0; min-height:36px; padding:5px 9px; font:inherit; color:inherit;
  background:transparent; border:1px solid var(--sigil-color-border-strong,#64748b); border-radius:6px;
}
.sigil-layer-link-dialog :is(input,select) { width:100%; }
.sigil-layer-link-dialog :is(summary,input,select,button):focus-visible {
  outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:1px;
}
.sigil-layer-link-dialog [data-link-preview] {
  padding:8px 10px; background:var(--sigil-color-surface-sunken,#f1f5f9); border-radius:6px;
}
.sigil-layer-link-dialog.sigil-theme-dark [data-link-preview] {
  background:var(--sigil-color-surface-sunken,#0f172a);
}
.sigil-layer-link-dialog [data-link-preview] code { display:block; margin-block-start:3px; }
.sigil-layer-link-actions { display:flex; flex-wrap:wrap; justify-content:flex-end; gap:8px; }
.sigil-layer-link-dialog button[type=submit]:not(:disabled) {
  background:var(--sigil-color-accent,#4338ca); color:var(--sigil-color-on-accent,#fff); border-color:transparent;
}
.sigil-layer-link-dialog.sigil-theme-dark button[type=submit]:not(:disabled) {
  color:var(--sigil-color-on-accent,#111827);
}
.sigil-layer-link-dialog button:disabled { opacity:.55; }
@media (pointer:coarse),(max-width:480px) {
  .sigil-layer-link-dialog :is(input,select,button) { min-height:44px; }
}
`

const copy = {
  title: ['批次修改連結', 'Change link destinations'],
  summary: [
    '為 {count} 個所選連結設定相同目的地。',
    'Set a common destination for {count} selected links.',
  ],
  previous: ['查看目前的目的地', 'Current destinations'],
  old: ['{count} 個連結', '{count} links'],
  oldOne: ['1 個連結', '1 link'],
  more: ['另有 {count} 種目的地', '{count} more destinations'],
  unset: ['尚未設定', 'No destination'],
  mode: ['目的地類型', 'Destination type'],
  url: ['網站網址', 'Web address'],
  section: ['頁內區段', 'Page section'],
  email: ['電子郵件', 'Email'],
  tel: ['電話', 'Phone'],
  choose: ['選擇頁內區段…', 'Choose a page section…'],
  sectionsUnavailable: [
    '沒有可供所選連結使用的頁內區段。',
    'No page sections are available for all selected links.',
  ],
  invalid: ['請輸入有效的目的地。', 'Enter a valid destination.'],
  invalidSection: [
    '請選擇所選連結可使用的頁內區段。',
    'Choose a page section available to the selected links.',
  ],
  same: ['所選連結已使用此目的地。', 'The selected links already use this destination.'],
  changes: ['將更新 {count} 個連結', '{count} links will change'],
  changesOne: ['將更新 1 個連結', '1 link will change'],
  stale: [
    '頁面或選取已變更。請關閉後重新開啟。',
    'The page or selection changed. Close and reopen this dialog.',
  ],
  failed: [
    '無法套用，請關閉後重新檢查所選連結。',
    'Unable to apply. Close this dialog and review the selected links.',
  ],
  cancel: ['取消', 'Cancel'],
  apply: ['套用目的地', 'Apply destination'],
} as const

interface SelectedLink {
  id: string
  name: string
  href: string
}

export function editableLink(
  node: ComponentNode,
  richText?: Pick<RichTextResolver, 'supports'>,
): SelectedLink | undefined {
  if (
    node.locked ||
    node.tagName?.toLowerCase() !== 'a' ||
    isOpaqueComponent(node, { richText }) ||
    attribute(node, 'is') !== undefined
  )
    return
  const keys = Object.keys(node.attributes ?? {}).filter((key) => key.toLowerCase() === 'href')
  if (keys.length === 1) {
    const name = keys[0]!
    return { id: node.id, name, href: node.attributes![name]! }
  }
}

type Mode = LinkKind | 'section'

export function openLayerLinkDialog(options: {
  engine: Engine
  anchor: string
  links: readonly SelectedLink[]
  trigger: HTMLElement
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  onClose(count: number): void
}): () => void {
  const { engine, anchor, links, trigger, i18n, richText } = options
  const expected = engine.getTree()
  const selected = new Set(links.map((link) => link.id))
  const page = indexPageLinks(expected, richText)
  const devices = [
    ...new Set(
      page.all.filter((source) => selected.has(source.id)).flatMap((source) => source.devices),
    ),
  ]
  const available = pageTargets(expected, anchor)
  const sections = new Map<string, { node: ComponentNode; href: string }>()
  if (!page.hasDocumentBase) {
    for (const node of available.targets) {
      const id = attribute(node, 'id')
      if (!id || selected.has(node.id) || isOpaqueComponent(node, { richText })) continue
      const target = page.findTarget(id)
      if (
        target?.componentId !== node.id ||
        target.count !== 1 ||
        !target.devices.length ||
        devices.some((device) => !target.devices.includes(device))
      )
        continue
      const href = sectionHref(id, available.hasTarget)
      if (href) sections.set(id, { node, href })
    }
  }

  const doc = trigger.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-layer-link-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const form = doc.createElement('form')
  const title = doc.createElement('h2')
  title.id = 'sigil-layer-link-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const summary = doc.createElement('p')
  summary.id = title.id + '-summary'
  dialog.setAttribute('aria-describedby', summary.id)
  const previous = doc.createElement('details')
  const summaryPrevious = doc.createElement('summary')
  const previousList = doc.createElement('ul')
  previous.append(summaryPrevious, previousList)
  const currentCounts = new Map<string, number>()
  for (const { href } of links) currentCounts.set(href, (currentCounts.get(href) ?? 0) + 1)

  const mode = doc.createElement('select')
  const section = doc.createElement('select')
  const address = doc.createElement('input')
  address.type = 'text'
  address.spellcheck = false
  address.autocapitalize = 'off'
  address.dir = 'ltr'
  const drafts = new Map<Mode, string>()
  let currentMode: Mode = 'url'
  function field(control: HTMLSelectElement | HTMLInputElement) {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    label.append(caption, control)
    return { label, caption }
  }
  const modeField = field(mode)
  const sectionField = field(section)
  const addressField = field(address)
  const status = doc.createElement('div')
  status.id = title.id + '-status'
  status.setAttribute('role', 'status')
  status.dataset.linkPreview = ''
  section.setAttribute('aria-describedby', status.id)
  address.setAttribute('aria-describedby', status.id)
  const statusMessage = doc.createElement('p')
  const preview = doc.createElement('code')
  preview.dir = 'ltr'
  status.append(statusMessage, preview)
  const actions = doc.createElement('div')
  actions.className = 'sigil-layer-link-actions'
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const apply = doc.createElement('button')
  apply.type = 'submit'
  actions.append(cancel, apply)
  form.append(
    title,
    summary,
    previous,
    modeField.label,
    addressField.label,
    sectionField.label,
    status,
    actions,
  )
  dialog.append(style, form)

  let closed = false
  let blocking: 'stale' | 'failed' | undefined
  let applying = false
  function t(key: keyof typeof copy, count?: number) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const [zh, en] = copy[key]
    const value = uiText(i18n, 'layers.batch_link_' + key, /^en(?:-|$)/i.test(locale) ? en : zh)
    return count === undefined ? value : value.replace('{count}', String(count))
  }
  function next() {
    if (currentMode === 'section') return sections.get(section.value)?.href
    const href = destination(currentMode, address.value)
    if (!href?.startsWith('#')) return href
    if (href.includes(':~:')) return
    return sections.get(resolveLinkFragment(href, available.hasTarget))?.href
  }
  function paint() {
    const isSection = currentMode === 'section'
    sectionField.label.hidden = !isSection
    addressField.label.hidden = isSection
    addressField.caption.textContent = t(isSection ? 'url' : currentMode)
    address.inputMode = isSection ? 'url' : currentMode
    address.placeholder =
      currentMode === 'email'
        ? 'hello@example.com'
        : currentMode === 'tel'
          ? '+886 2 2345 6789'
          : 'https://example.com'
    const href = next()
    const count = href ? links.length - (currentCounts.get(href) ?? 0) : 0
    let message = ''
    if (blocking) message = t(blocking)
    else if (count) message = count === 1 ? t('changesOne') : t('changes', count)
    else if (href) message = t('same')
    else if (isSection && !sections.size) message = t('sectionsUnavailable')
    else if (!isSection && address.value.trim())
      message = t(address.value.trim().startsWith('#') ? 'invalidSection' : 'invalid')
    statusMessage.textContent = message
    preview.textContent = blocking ? '' : (href ?? '')
    preview.hidden = !preview.textContent
    status.hidden = !message
    mode.disabled = address.disabled = !!blocking
    section.disabled = !!blocking || !sections.size
    apply.disabled = !!blocking || !count
  }
  function option(value: string, label: string) {
    const result = doc.createElement('option')
    result.value = value
    result.textContent = label
    return result
  }
  function translate() {
    title.textContent = t('title')
    summary.textContent = t('summary', links.length)
    summaryPrevious.textContent = t('previous')
    previousList.replaceChildren()
    const limit = 12
    let shown = 0
    for (const [href, count] of currentCounts) {
      if (shown === limit) break
      const row = doc.createElement('li')
      const url = doc.createElement('bdi')
      url.textContent = href || t('unset')
      row.append(url, ' · ' + (count === 1 ? t('oldOne') : t('old', count)))
      previousList.append(row)
      shown++
    }
    if (currentCounts.size > shown) {
      const more = doc.createElement('li')
      more.textContent = t('more', currentCounts.size - shown)
      previousList.append(more)
    }
    modeField.caption.textContent = t('mode')
    const modes = (['url', 'section', 'email', 'tel'] as const).map((name) => option(name, t(name)))
    mode.replaceChildren(...modes)
    mode.value = currentMode
    sectionField.caption.textContent = t('section')
    const sectionValue = section.value
    const choices = doc.createDocumentFragment()
    choices.append(option('', t('choose')))
    for (const [id, { node }] of sections) {
      choices.append(option(id, componentDisplayName(node, { i18n, richText }) + ' · #' + id))
    }
    section.replaceChildren(choices)
    section.value = sectionValue
    cancel.textContent = t('cancel')
    apply.textContent = t('apply')
    paint()
  }
  function current() {
    return engine.getTree() === expected && engine.getSelection() === anchor
  }
  function block(reason: NonNullable<typeof blocking>) {
    blocking = reason
    paint()
    cancel.focus({ preventScroll: true })
  }
  const unsubscribe = engine.subscribe(() => {
    if (!applying && !blocking && !current()) block('stale')
  })
  const stopLocale = subscribeLocale(i18n, translate)
  function finish(count = 0) {
    if (closed) return
    closed = true
    unsubscribe()
    stopLocale()
    dialog.close()
    dialog.remove()
    if (trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
    options.onClose(count)
  }

  mode.addEventListener('change', () => {
    if (currentMode !== 'section') drafts.set(currentMode, address.value)
    currentMode = mode.value as Mode
    if (currentMode !== 'section') address.value = drafts.get(currentMode) ?? ''
    paint()
  })
  address.addEventListener('input', paint)
  section.addEventListener('change', paint)
  cancel.addEventListener('click', () => finish())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    finish()
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const value = next()
    if (apply.disabled || applying || !value) return
    if (!current()) return block('stale')
    const updates = new Map<string, { name: string; value: string }>()
    for (const { id, name, href } of links) {
      if (href !== value) updates.set(id, { name, value })
    }
    applying = true
    let applied: boolean
    try {
      applied = engine.updateLinkDestinations?.(expected, updates) === true
    } catch {
      block('failed')
      return
    } finally {
      applying = false
    }
    if (applied) finish(updates.size)
    else block(current() ? 'failed' : 'stale')
  })
  translate()
  doc.body.append(dialog)
  dialog.showModal()
  address.focus()
  return () => finish()
}
