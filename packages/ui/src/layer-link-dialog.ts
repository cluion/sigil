import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { componentDisplayName, isOpaqueComponent } from './component-name.js'
import { findComponentPath, pageDevices } from './component-path.js'
import { subscribeLocale, uiText } from './i18n.js'
import { createLayerLinkSectionPicker, type LayerLinkSection } from './layer-link-section-picker.js'
import {
  attribute,
  destination,
  pageTargets,
  sectionHref,
  type LinkKind,
} from './link-destination.js'
import { resolveLinkFragment } from './link-fragment.js'
import {
  readLinkPathPrefix,
  readWebAddress,
  readWebOrigin,
  replaceLinkPathPrefix,
  type LinkPathPrefix,
} from './link-origin.js'
import { indexPageLinks } from './page-links.js'
import { downloadSpreadsheetText, writeTsvRows } from './spreadsheet-tsv.js'

export const layerLinkDialogStyles = `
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
.sigil-layer-link-dialog [data-search-links] ul { max-block-size:none; padding:0; list-style:none; }
.sigil-layer-link-dialog [data-search-links] li { padding:6px 0; border-block-start:1px solid var(--sigil-color-border,#cbd5e1); }
.sigil-layer-link-dialog [data-search-links] :is(bdi,small) { display:block; overflow-wrap:anywhere; }
.sigil-layer-link-dialog [data-search-links] button { margin-block:4px; }
.sigil-layer-link-section-search p { margin-block-start:4px; color:var(--sigil-color-muted,inherit); }
.sigil-layer-link-section-search p[data-conflict] {
  padding-inline-start:8px; border-inline-start:2px solid var(--sigil-color-warning,#b45309); color:inherit;
}
.sigil-layer-link-section-picker ul { max-block-size:none; padding:0; list-style:none; }
.sigil-layer-link-section-picker li { padding:6px 0; border-block-start:1px solid var(--sigil-color-border,#cbd5e1); }
.sigil-layer-link-section-picker small { display:block; color:var(--sigil-color-muted,inherit); }
.sigil-layer-link-section-picker button { margin-block:4px; }
.sigil-layer-link-dialog :is(input,select,button) {
  box-sizing:border-box; min-width:0; min-height:36px; padding:5px 9px; font:inherit; color:inherit;
  background:transparent; border:1px solid var(--sigil-color-border-strong,#64748b); border-radius:6px;
}
.sigil-layer-link-dialog :is(input,select) { width:100%; }
.sigil-layer-link-dialog :is(summary,input,select,button,[tabindex]):focus-visible {
  outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:1px;
}
.sigil-layer-link-dialog [data-link-preview] {
  padding:8px 10px; background:var(--sigil-color-surface-sunken,#f1f5f9); border-radius:6px;
}
.sigil-layer-link-dialog.sigil-theme-dark [data-link-preview] {
  background:var(--sigil-color-surface-sunken,#0f172a);
}
.sigil-layer-link-dialog [data-link-preview] code { display:block; margin-block-start:3px; }
.sigil-layer-link-dialog.sigil-layer-link-scrollable { padding:0; overflow:hidden; }
.sigil-layer-link-dialog.sigil-layer-link-scrollable form {
  display:flex; flex-direction:column; max-block-size:calc(100dvh - 26px); gap:0;
}
.sigil-layer-link-dialog.sigil-layer-link-scrollable h2 {
  padding:12px 16px; border-block-end:1px solid var(--sigil-color-border,#cbd5e1);
}
.sigil-layer-link-body {
  display:grid; align-content:start; gap:10px; min-block-size:0;
  padding:12px 16px; overflow:auto; overscroll-behavior:contain;
}
.sigil-layer-link-dialog.sigil-layer-link-scrollable .sigil-layer-link-actions {
  flex:none; padding:10px 16px; border-block-start:1px solid var(--sigil-color-border,#cbd5e1);
}
.sigil-origin-preview { display:grid; gap:6px; }
.sigil-origin-preview ul { list-style:none; padding:0; max-block-size:none; overflow:visible; }
.sigil-origin-preview li { padding:6px 0; border-block-start:1px solid var(--sigil-color-border,#cbd5e1); }
.sigil-origin-preview :is(small,bdi) { display:block; overflow-wrap:anywhere; }
.sigil-origin-preview small { color:var(--sigil-color-muted,inherit); }
.sigil-layer-link-actions { display:flex; flex-wrap:wrap; justify-content:flex-end; gap:8px; }
.sigil-layer-link-download { margin-inline-end:auto; }
.sigil-layer-link-dialog button[type=submit]:not(:disabled) {
  background:var(--sigil-color-accent,#4338ca); color:var(--sigil-color-on-accent,#fff); border-color:transparent;
}
.sigil-layer-link-dialog.sigil-theme-dark button[type=submit]:not(:disabled) {
  background:var(--sigil-color-accent,#a5b4fc); color:var(--sigil-color-on-accent,#111827);
}
.sigil-layer-link-dialog button:disabled { opacity:.55; }
@media (pointer:coarse),(max-width:480px) {
  .sigil-layer-link-dialog :is(input,select,button) { min-height:44px; }
  .sigil-layer-link-dialog.sigil-layer-link-scrollable :is(input,select) { font-size:16px; }
  .sigil-layer-link-dialog :is([data-search-links],.sigil-layer-link-section-picker) summary {
    box-sizing:border-box; min-block-size:44px; align-content:center;
  }
}
@media (max-width:480px) {
  .sigil-layer-link-dialog.sigil-layer-link-scrollable .sigil-layer-link-actions {
    display:grid; grid-template-columns:auto minmax(0,1fr);
  }
  .sigil-layer-link-download { grid-column:1/-1; }
}
`

const copy = {
  title: ['批次修改連結', 'Change link destinations'],
  originTitle: ['批次更換網站來源', 'Change website origin'],
  pathTitle: ['批次更換路徑前綴', 'Change URL path prefix'],
  summary: [
    '為 {count} 個所選連結設定相同目的地。',
    'Set a common destination for {count} selected links.',
  ],
  originSummary: [
    '為使用 {origin} 的 {count} 個所選連結更換網站來源，保留原路徑、查詢參數與錨點。',
    'Change the origin for {count} selected links using {origin}. Paths, query strings, and fragments are preserved.',
  ],
  pathSummary: [
    '更換 {count} 個所選連結的 {prefix} 前綴。各連結的後續路徑、查詢參數與錨點會保留。',
    'Replace the {prefix} prefix for {count} selected links. The remaining paths, query strings, and fragments are preserved.',
  ],
  previous: ['查看目前的目的地', 'Current destinations'],
  searchPrevious: ['核對所選連結（{count}）', 'Review selected links ({count})'],
  moreLinks: ['顯示更多連結', 'Show more links'],
  old: ['{count} 個連結', '{count} links'],
  oldOne: ['1 個連結', '1 link'],
  more: ['另有 {count} 種目的地', '{count} more destinations'],
  unset: ['尚未設定', 'No destination'],
  mode: ['目的地類型', 'Destination type'],
  url: ['網站網址', 'Web address'],
  origin: ['新網站來源', 'New website origin'],
  pathPrefix: ['新網址路徑前綴', 'New URL path prefix'],
  section: ['頁內區段', 'Page section'],
  email: ['電子郵件', 'Email'],
  tel: ['電話', 'Phone'],
  choose: ['選擇頁內區段…', 'Choose a page section…'],
  sectionsUnavailable: [
    '沒有可供所選連結使用的頁內區段。',
    'No page sections are available for all selected links.',
  ],
  invalid: ['請輸入有效的目的地。', 'Enter a valid destination.'],
  invalidOrigin: [
    '請輸入只有通訊協定、主機與選填連接埠的 HTTP 或 HTTPS 網址，例如 https://example.com。',
    'Enter an HTTP or HTTPS origin, such as https://example.com, with only a host and optional port after the scheme.',
  ],
  invalidPath: [
    '請輸入可套用至所選連結的站內路徑或 HTTP／HTTPS 網址前綴，例如 /events/new。',
    'Enter a site-relative path or HTTP(S) prefix that works for the selected links, such as /events/new.',
  ],
  originPreview: ['預覽新舊網址', 'Preview old and new addresses'],
  previousAddress: ['原網址', 'Old address'],
  nextAddress: ['新網址', 'New address'],
  moreAddresses: ['顯示更多網址', 'Show more addresses'],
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
  download: ['下載變更清單', 'Download change list'],
  downloadStarted: ['已開始下載變更清單。', 'Downloading the change list.'],
  downloadFailed: [
    '無法下載變更清單，請再試一次。',
    'Could not download the change list. Try again.',
  ],
  linkText: ['連結文字', 'Link text'],
  linkContainer: ['所在容器', 'Container'],
  untitled: ['未命名連結', 'Untitled link'],
  cancel: ['取消', 'Cancel'],
  apply: ['套用目的地', 'Apply destination'],
  applyOrigin: ['套用新來源', 'Apply new origin'],
  applyPath: ['套用新前綴', 'Apply new prefix'],
} as const

export interface SelectedLink {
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
  anchor?: string
  links: readonly SelectedLink[]
  sourceOrigin?: string
  sourcePathPrefix?: LinkPathPrefix
  initialAddress?: string
  trigger: HTMLElement
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  search?: { paths: ReadonlyMap<string, string>; isCurrent(): boolean }
  onClose(count: number): void
}): () => void {
  const { engine, anchor, links, sourceOrigin, sourcePathPrefix, trigger, i18n, richText, search } =
    options
  const replacingPrefix = !!(sourceOrigin || sourcePathPrefix)
  const expected = engine.getTree()
  let pageIndex: ReturnType<typeof indexPageLinks> | undefined
  function pageLinks() {
    return (pageIndex ??= indexPageLinks(expected, richText))
  }
  const available = replacingPrefix ? undefined : pageTargets(expected, '')
  const sections = new Map<string, LayerLinkSection>()
  if (available) {
    const page = pageLinks()
    if (!page.hasDocumentBase) {
      const selected = new Set(links.map((link) => link.id))
      const sources = page.all.filter((source) => selected.has(source.id))
      const scope = pageDevices.flatMap((device) => {
        const count = sources.filter((source) => source.devices.includes(device)).length
        return count ? [{ device, count }] : []
      })
      for (const node of available.targets) {
        const id = attribute(node, 'id')
        if (!id || selected.has(node.id) || isOpaqueComponent(node, { richText })) continue
        const target = page.findTarget(id)
        if (target?.componentId !== node.id || target.count !== 1) continue
        const href = sectionHref(id, available.hasTarget)
        const affected = scope.filter(({ device }) => !target.devices.includes(device))
        if (href && (target.devices.length || affected.length)) {
          sections.set(id, { node, href, affected })
        }
      }
    }
  }

  const doc = trigger.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-layer-link-dialog sigil-layer-link-scrollable'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = layerLinkDialogStyles
  const form = doc.createElement('form')
  const title = doc.createElement('h2')
  title.id = 'sigil-layer-link-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const summary = doc.createElement('p')
  summary.id = title.id + '-summary'
  summary.hidden = !!search
  dialog.setAttribute('aria-describedby', summary.id)
  const previous = doc.createElement('details')
  previous.hidden = replacingPrefix
  previous.open = anchor === undefined && !search
  previous.toggleAttribute('data-search-links', !!search)
  const summaryPrevious = doc.createElement('summary')
  const previousList = doc.createElement('ul')
  previousList.id = title.id + '-links'
  previous.append(summaryPrevious, previousList)
  const moreLinks = doc.createElement('button')
  moreLinks.type = 'button'
  moreLinks.setAttribute('aria-controls', previousList.id)
  if (search) previous.append(moreLinks)
  const currentCounts = new Map<string, number>()
  for (const { href } of links) currentCounts.set(href, (currentCounts.get(href) ?? 0) + 1)

  const mode = doc.createElement('select')
  const section = doc.createElement('select')
  const address = doc.createElement('input')
  address.type = 'text'
  address.spellcheck = false
  address.autocapitalize = 'off'
  address.dir = 'ltr'
  address.value = options.initialAddress ?? ''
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
  const sectionPicker = createLayerLinkSectionPicker({
    select: section,
    id: title.id,
    sections,
    i18n,
    label: ({ node }) =>
      componentDisplayName(node, { i18n, richText }) + ' · #' + attribute(node, 'id'),
    placeholder: () => t('choose'),
  })
  modeField.label.hidden = replacingPrefix
  const status = doc.createElement('div')
  status.id = title.id + '-status'
  status.setAttribute('role', 'status')
  status.dataset.linkPreview = ''
  section.setAttribute('aria-describedby', status.id)
  address.setAttribute('aria-describedby', status.id)
  const statusMessage = doc.createElement('p')
  const preview = doc.createElement('code')
  preview.dir = 'ltr'
  const downloadNotice = doc.createElement('p')
  status.append(statusMessage, preview, downloadNotice)
  const originPreview = doc.createElement('section')
  originPreview.className = 'sigil-origin-preview'
  const previewTitle = doc.createElement('p')
  previewTitle.id = title.id + '-origin-preview'
  const addressChanges = doc.createElement('ul')
  addressChanges.tabIndex = 0
  addressChanges.setAttribute('aria-labelledby', previewTitle.id)
  const moreAddresses = doc.createElement('button')
  moreAddresses.type = 'button'
  originPreview.append(previewTitle, addressChanges, moreAddresses)
  const actions = doc.createElement('div')
  actions.className = 'sigil-layer-link-actions'
  const download = doc.createElement('button')
  download.type = 'button'
  download.className = 'sigil-layer-link-download'
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const apply = doc.createElement('button')
  apply.type = 'submit'
  actions.append(download, cancel, apply)
  const body = doc.createElement('div')
  body.className = 'sigil-layer-link-body'
  body.append(
    summary,
    previous,
    modeField.label,
    addressField.label,
    sectionPicker.filter,
    sectionField.label,
    status,
    sectionPicker.element,
  )
  if (replacingPrefix) body.append(originPreview)
  form.append(title, body, actions)
  dialog.append(style, form)

  let closed = false
  let blocking: 'stale' | 'failed' | undefined
  let applying = false
  const previewPageSize = 12
  let previewLimit = previewPageSize
  let linkLimit = previewPageSize
  function t(key: keyof typeof copy, count?: number) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const [zh, en] = copy[key]
    const value = uiText(i18n, 'layers.batch_link_' + key, /^en(?:-|$)/i.test(locale) ? en : zh)
    return count === undefined ? value : value.replace('{count}', String(count))
  }
  function sectionFor(href: string) {
    if (!available || href.includes(':~:')) return
    return sections.get(resolveLinkFragment(href, available.hasTarget))
  }
  function next() {
    if (currentMode === 'section') {
      const candidate = sections.get(section.value)
      return candidate?.affected.length === 0 ? candidate.href : undefined
    }
    const href = destination(currentMode, address.value)
    if (!href?.startsWith('#')) return href
    const candidate = sectionFor(href)
    return candidate?.affected.length === 0 ? candidate.href : undefined
  }
  function nextAddresses(): ReadonlyMap<string, string> | undefined {
    const addresses = new Map<string, string>()
    if (sourcePathPrefix) {
      const target = readLinkPathPrefix(address.value)
      if (!target) return
      for (const href of currentCounts.keys()) {
        const next = replaceLinkPathPrefix(href, sourcePathPrefix, target)
        if (!next) return
        if (next !== href) addresses.set(href, next)
      }
      return addresses
    }
    const origin = readWebOrigin(address.value)
    if (!sourceOrigin || !origin) return
    for (const href of currentCounts.keys()) {
      const url = readWebAddress(href)
      if (url?.origin !== sourceOrigin) return
      if (origin !== sourceOrigin) addresses.set(href, origin + url.suffix)
    }
    return addresses
  }
  function plannedUpdates() {
    const commonAddress = replacingPrefix ? undefined : next()
    const addresses = replacingPrefix ? nextAddresses() : undefined
    const updates = new Map<string, { name: string; value: string }>()
    for (const { id, name, href } of links) {
      const value = addresses?.get(href) ?? commonAddress
      if (value && href !== value) updates.set(id, { name, value })
    }
    return updates
  }
  function downloadChanges() {
    if (download.disabled) return
    if (!current()) return block('stale')
    const updates = plannedUpdates()
    if (!updates.size) return
    const sources = new Map(pageLinks().all.map((link) => [link.id, link]))
    const rows = [[t('linkText'), t('linkContainer'), t('previousAddress'), t('nextAddress')]]
    for (const { id, href } of links) {
      const update = updates.get(id)
      if (!update) continue
      const source = sources.get(id)
      if (source) {
        rows.push([source.name || t('untitled'), source.context, href, update.value])
        continue
      }
      const path = findComponentPath(expected, id)
      const node = path.at(-1)
      const name = node ? componentDisplayName(node, { i18n, richText }) : t('untitled')
      const context = path
        .slice(1, -1)
        .map((parent) => parent.name?.trim() || attribute(parent, 'aria-label')?.trim())
        .filter(Boolean)
        .join(' › ')
      rows.push([name, context, href, update.value])
    }
    const started = downloadSpreadsheetText(
      dialog,
      writeTsvRows(rows),
      'sigil-link-address-changes.tsv',
    )
    downloadNotice.textContent = t(started ? 'downloadStarted' : 'downloadFailed')
  }
  function paintOriginPreview(addresses?: ReadonlyMap<string, string>) {
    originPreview.hidden = !addresses?.size || !!blocking
    if (originPreview.hidden || !addresses) return
    const rows = doc.createDocumentFragment()
    for (const [before, after] of addresses) {
      if (rows.childElementCount >= previewLimit) break
      const row = doc.createElement('li')
      const previous = doc.createElement('small')
      const original = doc.createElement('bdi')
      const next = doc.createElement('small')
      const destination = doc.createElement('bdi')
      previous.textContent = t('previousAddress')
      original.textContent = before
      next.textContent = t('nextAddress')
      destination.textContent = after
      row.append(previous, original, next, destination)
      rows.append(row)
    }
    addressChanges.replaceChildren(rows)
    moreAddresses.hidden = addresses.size <= previewLimit
  }
  function paint() {
    const isSection = currentMode === 'section'
    sectionField.label.hidden = !isSection
    addressField.label.hidden = isSection
    addressField.caption.textContent = t(
      sourcePathPrefix ? 'pathPrefix' : sourceOrigin ? 'origin' : isSection ? 'url' : currentMode,
    )
    address.inputMode = isSection ? 'url' : currentMode
    address.placeholder =
      currentMode === 'email'
        ? 'hello@example.com'
        : currentMode === 'tel'
          ? '+886 2 2345 6789'
          : sourcePathPrefix
            ? '/events/new'
            : 'https://example.com'
    const href = replacingPrefix ? undefined : next()
    const addresses = replacingPrefix ? nextAddresses() : undefined
    const count = addresses
      ? [...addresses.keys()].reduce((sum, href) => sum + (currentCounts.get(href) ?? 0), 0)
      : href
        ? links.length - (currentCounts.get(href) ?? 0)
        : 0
    let message = ''
    if (blocking) message = t(blocking)
    else if (count) message = count === 1 ? t('changesOne') : t('changes', count)
    else if (href || addresses) message = t('same')
    else if (isSection && !sectionPicker.canApply) message = t('sectionsUnavailable')
    else if (!isSection && address.value.trim()) {
      const input = address.value.trim()
      const candidate = !replacingPrefix && input.startsWith('#') ? sectionFor(input) : undefined
      message = candidate?.affected.length
        ? sectionPicker.describe(candidate)
        : t(
            sourcePathPrefix
              ? 'invalidPath'
              : sourceOrigin
                ? 'invalidOrigin'
                : input.startsWith('#')
                  ? 'invalidSection'
                  : 'invalid',
          )
    }
    statusMessage.textContent = message
    downloadNotice.textContent = ''
    preview.textContent = blocking ? '' : (href ?? '')
    preview.hidden = !preview.textContent
    status.hidden = !message
    mode.disabled = address.disabled = !!blocking
    sectionPicker.setState(isSection, !!blocking)
    download.disabled = apply.disabled = !!blocking || !count
    paintOriginPreview(addresses)
  }
  function option(value: string, label: string) {
    const result = doc.createElement('option')
    result.value = value
    result.textContent = label
    return result
  }
  function paintSelectedLinks(paths: ReadonlyMap<string, string>) {
    summaryPrevious.textContent = t('searchPrevious', links.length)
    moreLinks.textContent = t('moreLinks')
    moreLinks.hidden = links.length <= linkLimit
    previousList.replaceChildren(
      ...links.slice(0, linkLimit).map(({ id, href }) => {
        const row = doc.createElement('li')
        const url = doc.createElement('bdi')
        url.textContent = href || t('unset')
        row.append(paths.get(id) ?? id, url)
        return row
      }),
    )
  }
  function paintDestinationCounts() {
    summaryPrevious.textContent = t('previous')
    previousList.replaceChildren()
    let shown = 0
    for (const [href, count] of currentCounts) {
      if (shown === previewPageSize) break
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
  }
  function translate() {
    title.textContent = t(sourcePathPrefix ? 'pathTitle' : sourceOrigin ? 'originTitle' : 'title')
    summary.textContent = sourcePathPrefix
      ? t('pathSummary', links.length).replace('{prefix}', () => sourcePathPrefix.address)
      : sourceOrigin
        ? t('originSummary', links.length).replace('{origin}', () => sourceOrigin)
        : t('summary', links.length)
    previewTitle.textContent = t('originPreview')
    moreAddresses.textContent = t('moreAddresses')
    if (search) paintSelectedLinks(search.paths)
    else paintDestinationCounts()
    modeField.caption.textContent = t('mode')
    const modes = (['url', 'section', 'email', 'tel'] as const).map((name) => option(name, t(name)))
    mode.replaceChildren(...modes)
    mode.value = currentMode
    sectionField.caption.textContent = t('section')
    sectionPicker.translate()
    download.textContent = t('download')
    cancel.textContent = t('cancel')
    apply.textContent = t(sourcePathPrefix ? 'applyPath' : sourceOrigin ? 'applyOrigin' : 'apply')
    paint()
  }
  function current() {
    return (
      engine.getTree() === expected &&
      (anchor === undefined || engine.getSelection() === anchor) &&
      (!search || search.isCurrent())
    )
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
  address.addEventListener('input', () => {
    previewLimit = previewPageSize
    paint()
  })
  moreLinks.addEventListener('click', () => {
    if (!search) return
    const firstNew = linkLimit
    linkLimit += previewPageSize
    paintSelectedLinks(search.paths)
    const row = previousList.children[firstNew] as HTMLElement | undefined
    if (row) {
      row.tabIndex = -1
      row.focus()
    }
  })
  moreAddresses.addEventListener('click', () => {
    const firstNew = previewLimit
    previewLimit += previewPageSize
    paint()
    const first = addressChanges.children[firstNew] as HTMLElement | undefined
    if (first) {
      first.tabIndex = -1
      first.focus()
    }
  })
  section.addEventListener('change', paint)
  download.addEventListener('click', downloadChanges)
  cancel.addEventListener('click', () => finish())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    finish()
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (apply.disabled || applying) return
    if (!current()) return block('stale')
    const updates = plannedUpdates()
    if (!updates.size) return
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
