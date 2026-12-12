import {
  createId,
  type ComponentNode,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
  type SigilDoc,
} from '@cluion/sigil-core'
import {
  documentTag,
  findComponentPath,
  hasDocumentChildren,
  pageDevices,
} from './component-path.js'
import { uiText } from './i18n.js'
import { deviceLabel } from './style-device.js'
import { visibleSectionDevices } from './layer-section.js'
import { attribute, targetDevices } from './link-destination.js'
import { resolveLinkFragment } from './link-fragment.js'
import { openPageLinkAuditPreview, type PageLinkAuditTarget } from './page-link-audit-preview.js'
import { highlightSearchText, normalizeSearchText } from './search-excerpt.js'
import { downloadSpreadsheetText, writeTsvRows } from './spreadsheet-tsv.js'

/** 設定匯出前連結檢查的翻譯、富文字判斷及返回編輯的動作。 */
export interface PageLinksPanelOptions {
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  onEdit?: (id: string, previewDevice?: ResponsiveDevice) => void
  preview?: {
    snapshot(): SigilDoc
    device(): ResponsiveDevice
    viewportWidth?(): number | null
    canvasFrame?: HTMLIFrameElement
  }
  view?: {
    open: boolean
    onlyIssues: boolean
    limit?: number
    query?: string
    affectedDevice?: ResponsiveDevice
  }
}

const PAGE_SIZE = 40
const STATUS = {
  unset: '未設定目的地',
  missing: '找不到頁內目標',
  duplicate: '頁內目標重複',
  hidden: '頁內目標已隱藏',
  partial: '頁內目標在部分裝置隱藏',
  unconfirmed: '需在預覽確認目標',
  page: '頁內連結',
  text: '文字片段',
  email: '電子郵件',
  phone: '電話',
  url: '網址',
}
type Status = keyof typeof STATUS

function isHidden(node: ComponentNode): boolean {
  return (
    attribute(node, 'hidden') !== undefined ||
    attribute(node, 'aria-hidden')?.trim().toLowerCase() === 'true'
  )
}

function isShortcode(node: ComponentNode): boolean {
  return !!node.shortcode || node.type === 'shortcode'
}

function isRich(node: ComponentNode, richText: PageLinksPanelOptions['richText']): boolean {
  return node.type === 'rich-text' || !!richText?.supports(node)
}

function isSource(node: ComponentNode): boolean {
  return (
    documentTag(node) === 'a' &&
    (attribute(node, 'href') !== undefined || (!attribute(node, 'id') && !attribute(node, 'name')))
  )
}

function linkDevices(node: ComponentNode, inherited: typeof pageDevices) {
  const visible = targetDevices(node, inherited)
  return visible.length && (node.style || node.responsiveStyles)
    ? visibleSectionDevices(node, visible)
    : visible
}

interface Target {
  componentId: string
  count: number
  devices: typeof pageDevices
}

function inspectDestination(
  href: string,
  devices: typeof pageDevices,
  find: (target: string) => Target | undefined,
  opaque: boolean,
  hasDocumentBase: boolean,
): { status: Status; unavailableOn?: typeof pageDevices } {
  const value = href.replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, '')
  if (!value) return { status: 'unset' }
  if (/^mailto:/i.test(value)) return { status: 'email' }
  if (/^tel:/i.test(value)) return { status: 'phone' }
  if (!value.startsWith('#')) return { status: 'url' }
  if (hasDocumentBase) return { status: 'unconfirmed' }
  const target = resolveLinkFragment(value, (id) => !!find(id))
  const textDirective = value.includes(':~:text=') || /:~:[^#]*&text=/.test(value)
  if (!target) return { status: textDirective ? 'text' : 'page' }
  const match = find(target)
  if (match) {
    if (match.count > 1) return { status: 'duplicate' }
    const unavailableOn = devices.filter((device) => !match.devices.includes(device))
    if (unavailableOn.length)
      return {
        status: unavailableOn.length === devices.length ? 'hidden' : 'partial',
        unavailableOn,
      }
    return { status: 'page' }
  }
  if (target.toLowerCase() === 'top') return { status: 'page' }
  return { status: opaque || textDirective ? 'unconfirmed' : 'missing' }
}

export function indexPageLinks(root: ComponentNode, richText: PageLinksPanelOptions['richText']) {
  const ids = new Map<string, Target>()
  const names = new Map<string, Target>()
  const sources: {
    id: string
    href: string
    name: string
    context: string
    devices: typeof pageDevices
  }[] = []
  const parents: string[] = []
  let opaque = false
  let hasDocumentBase = false

  function add(
    map: Map<string, Target>,
    value: string,
    componentId: string,
    devices: typeof pageDevices,
  ): void {
    const match = map.get(value)
    if (match) match.count++
    else map.set(value, { componentId, count: 1, devices })
  }
  function visit(
    node: ComponentNode,
    visible: boolean,
    inherited = pageDevices,
    parentText?: string[],
  ): void {
    const devices = linkDevices(node, inherited)
    const id = attribute(node, 'id')
    if (id) add(ids, id, node.id, devices)
    if (isShortcode(node)) {
      // The static shortcode host retains its authored ID; slot contents depend on the resolver.
      opaque = true
      return
    }
    const tag = documentTag(node)
    if (tag === 'base' && attribute(node, 'href')?.trim()) hasDocumentBase = true
    if (tag === 'a') {
      const name = attribute(node, 'name')
      if (name) add(names, name, node.id, devices)
    }
    const rich = isRich(node, richText)
    opaque ||= rich
    const shown = visible && devices.length > 0 && !rich && !isHidden(node)
    const source =
      shown && isSource(node)
        ? {
            id: node.id,
            href: attribute(node, 'href') ?? '',
            name: '',
            context: parents.join(' › '),
            devices,
          }
        : undefined
    if (source) sources.push(source)
    const text = shown ? (source ? [] : parentText) : undefined
    if (text) {
      if (tag === 'img') text.push(attribute(node, 'alt') ?? '')
      else if (tag === 'br') text.push(' ')
      else if (node.content) text.push(node.content)
    }
    const children = hasDocumentChildren(tag) ? node.children : undefined
    if (children?.length) {
      const scope =
        shown && node !== root && (node.name?.trim() || attribute(node, 'aria-label')?.trim())
      if (scope) parents.push(scope)
      for (const child of children) visit(child, shown, devices, text)
      if (scope) parents.pop()
    }
    if (source && text) {
      const content = text.join('')
      parentText?.push(content)
      source.name =
        attribute(node, 'aria-label')?.trim() ||
        content.replace(/\s+/g, ' ').trim() ||
        node.name?.trim() ||
        attribute(node, 'title')?.trim() ||
        ''
    }
  }
  visit(root, true)
  // HTML gives matching IDs precedence over legacy anchor names.
  const find = (name: string) => ids.get(name) ?? names.get(name)
  const inspect = (href: string, devices: typeof pageDevices) =>
    inspectDestination(href, devices, find, opaque, hasDocumentBase)
  const all = sources.map((source) => ({
    ...source,
    ...inspect(source.href, source.devices),
  }))
  const issues = all.filter(({ status }) => needsAttention(status))
  function unavailableOn(sourceId: string, href: string) {
    const path = findComponentPath(root, sourceId)
    if (!path.length) return []
    let devices = pageDevices
    for (const node of path) {
      if (isHidden(node) || isRich(node, richText) || isShortcode(node)) return []
      devices = linkDevices(node, devices)
    }
    return inspect(href, devices).unavailableOn ?? []
  }
  return { all, issues, findTarget: find, hasDocumentBase, unavailableOn }
}

type PageLink = ReturnType<typeof indexPageLinks>['all'][number]

function resolveAuditTarget(
  link: PageLink,
  href: string,
  index: ReturnType<typeof indexPageLinks>,
): PageLinkAuditTarget {
  if (index.hasDocumentBase || href.includes(':~:')) return { kind: 'unconfirmed' }
  const anchor = resolveLinkFragment(href, (id) => !!index.findTarget(id))
  const destination = index.findTarget(anchor)
  if (destination) {
    if (destination.count > 1) return { kind: 'duplicate' }
    return { kind: 'section', id: destination.componentId }
  }
  if (!anchor || anchor.toLowerCase() === 'top') return { kind: 'top' }
  return { kind: link.status === 'unconfirmed' ? 'unconfirmed' : 'missing' }
}

function affectedDevices(link: PageLink): readonly ResponsiveDevice[] {
  if (link.unavailableOn) return link.unavailableOn
  if (link.status === 'unset' || link.status === 'missing' || link.status === 'duplicate')
    return link.devices
  return []
}

export function pageLinkSearchKey(link: PageLink, i18n?: I18n): string {
  const fragment = resolveLinkFragment(link.href.trim(), () => false)
  return normalizeSearchText(
    [
      link.name || uiText(i18n, 'page_links.untitled', '未命名連結'),
      link.context,
      link.href,
      fragment && '#' + fragment,
      uiText(i18n, 'page_links.' + link.status, STATUS[link.status]),
      ...affectedDevices(link).map((device) => deviceLabel(device, i18n)),
    ].join(' '),
  )
}

function needsAttention(status: Status): boolean {
  return (
    status === 'unset' ||
    status === 'missing' ||
    status === 'duplicate' ||
    status === 'hidden' ||
    status === 'partial' ||
    status === 'unconfirmed'
  )
}

/** Inspect authored links in an export snapshot when its disclosure is opened. */
export function createPageLinksPanel(root: ComponentNode, opts: PageLinksPanelOptions = {}) {
  const t = (key: string, fallback: string) => uiText(opts.i18n, 'page_links.' + key, fallback)
  const el = document.createElement('details')
  el.className = 'sigil-page-links'
  el.open = opts.view?.open ?? false
  const summary = document.createElement('summary')
  const body = document.createElement('div')
  body.className = 'sigil-page-links-body'
  const scope = document.createElement('p')
  scope.className = 'sigil-page-links-scope'
  const fields = document.createElement('div')
  fields.className = 'sigil-page-links-fields'
  const searchField = document.createElement('label')
  searchField.className = 'sigil-page-links-search'
  const searchLabel = document.createElement('span')
  const search = document.createElement('input')
  search.className = 'sigil-input'
  search.type = 'search'
  search.autocomplete = 'off'
  search.value = opts.view?.query ?? ''
  searchField.append(searchLabel, search)
  const deviceField = document.createElement('label')
  deviceField.className = 'sigil-page-links-search'
  const deviceLabelText = document.createElement('span')
  const deviceFilter = document.createElement('select')
  deviceFilter.className = 'sigil-input'
  for (const value of ['all', ...pageDevices]) {
    const option = document.createElement('option')
    option.value = value
    deviceFilter.append(option)
  }
  let affectedDevice = opts.view?.affectedDevice
  if (affectedDevice && !pageDevices.includes(affectedDevice)) affectedDevice = undefined
  deviceFilter.value = affectedDevice ?? 'all'
  deviceField.append(deviceLabelText, deviceFilter)
  fields.append(searchField, deviceField)
  const controls = document.createElement('div')
  controls.className = 'sigil-page-links-controls'
  const meta = document.createElement('div')
  meta.className = 'sigil-page-links-meta'
  const count = document.createElement('span')
  count.className = 'sigil-page-links-count'
  count.setAttribute('role', 'status')
  const actions = document.createElement('div')
  actions.className = 'sigil-page-links-actions'
  const filter = document.createElement('button')
  filter.type = 'button'
  filter.className = 'sigil-btn sigil-page-links-filter'
  filter.setAttribute('aria-pressed', String(opts.view?.onlyIssues ?? false))
  const download = document.createElement('button')
  download.type = 'button'
  download.className = 'sigil-btn sigil-page-links-download'
  const notice = document.createElement('span')
  notice.className = 'sigil-page-links-notice'
  notice.setAttribute('aria-live', 'polite')
  actions.append(filter, download)
  meta.append(count, notice)
  controls.append(meta, actions)
  const list = document.createElement('ul')
  list.className = 'sigil-page-links-list'
  list.id = 'sigil-page-links-' + createId()
  list.setAttribute('role', 'list')
  search.setAttribute('aria-controls', list.id)
  deviceFilter.setAttribute('aria-controls', list.id)
  filter.setAttribute('aria-controls', list.id)
  const empty = document.createElement('p')
  empty.className = 'sigil-page-links-empty'
  const more = document.createElement('button')
  more.type = 'button'
  more.className = 'sigil-btn sigil-page-links-more'
  more.setAttribute('aria-controls', list.id)
  body.append(scope, fields, controls, list, empty, more)
  el.append(summary, body)
  const events = new AbortController()
  const { signal } = events
  let index: ReturnType<typeof indexPageLinks> | undefined
  const keywords = new Map<PageLink, string>()
  const initialLimit = opts.view?.limit ?? PAGE_SIZE
  let limit = Number.isSafeInteger(initialLimit) ? Math.max(PAGE_SIZE, initialLimit) : PAGE_SIZE
  let onlyIssues = opts.view?.onlyIssues ?? false
  let preview: ReturnType<typeof openPageLinkAuditPreview> | undefined

  function openPreview(link: PageLink, trigger: HTMLButtonElement) {
    if (!el.open || preview || !opts.preview) return
    const current = opts.preview.snapshot()
    if (current.root !== root) return
    const available = results().index
    const href = link.href.replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, '')
    const canvasDevice = opts.preview.device()
    const preferred = affectedDevice ?? canvasDevice
    const device = link.devices.includes(preferred) ? preferred : (link.devices[0] ?? canvasDevice)
    preview = openPageLinkAuditPreview({
      trigger,
      document: current,
      source: { id: link.id, name: link.name, href },
      target: resolveAuditTarget(link, href, available),
      device,
      viewportWidth:
        device === canvasDevice ? (opts.preview.viewportWidth?.() ?? undefined) : undefined,
      i18n: opts.i18n,
      canvasFrame: opts.preview.canvasFrame,
      onEdit: opts.onEdit && ((next) => opts.onEdit?.(link.id, next)),
      onClose() {
        preview = undefined
      },
    })
  }

  function row(link: PageLink, position: number, terms: string[]) {
    const item = document.createElement('li')
    const entry = opts.onEdit ? document.createElement('button') : document.createElement('div')
    const name = link.name || t('untitled', '未命名連結')
    entry.className = 'sigil-page-link'
    entry.dataset.pageLinkId = link.id
    entry.dataset.attention = String(needsAttention(link.status))
    const title = document.createElement('span')
    title.className = 'sigil-page-link-name'
    highlightSearchText(title, name, terms)
    const href = document.createElement('span')
    href.className = 'sigil-page-link-href'
    href.id = list.id + '-href-' + position
    highlightSearchText(href, link.href || '—', terms)
    const status = document.createElement('span')
    status.className = 'sigil-page-link-status'
    status.id = list.id + '-status-' + position
    highlightSearchText(status, t(link.status, STATUS[link.status]), terms)
    entry.append(title, status)
    const description = [href.id, status.id]
    if (link.context) {
      const context = document.createElement('span')
      context.className = 'sigil-page-link-context'
      context.id = list.id + '-context-' + position
      highlightSearchText(context, link.context, terms)
      description.unshift(context.id)
      entry.append(context)
    }
    entry.append(href)
    const affected = affectedDevices(link)
    if (affected.length) {
      const devices = document.createElement('span')
      devices.className = 'sigil-page-link-devices'
      devices.id = list.id + '-devices-' + position
      const label = t('affected_devices', '受影響裝置 · {devices}').replace(
        '{devices}',
        affected.map((device) => deviceLabel(device, opts.i18n)).join(t('device_separator', '、')),
      )
      highlightSearchText(devices, label, terms)
      description.push(devices.id)
      entry.append(devices)
    }
    if (entry instanceof HTMLButtonElement) {
      entry.type = 'button'
      entry.setAttribute(
        'aria-label',
        t('inspect', '查看連結 {name}').replace('{name}', () => name),
      )
      entry.setAttribute('aria-describedby', description.join(' '))
    }
    item.append(entry)
    if (opts.preview && /^[\t\n\f\r ]*#/.test(link.href)) {
      const control = document.createElement('button')
      const locale =
        (opts.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
        document.documentElement.lang
      const english = /^en(?:-|$)/i.test(locale)
      control.type = 'button'
      control.className = 'sigil-btn sigil-page-link-preview'
      control.dataset.pageLinkPreview = link.id
      control.setAttribute('aria-haspopup', 'dialog')
      control.textContent = t('preview_action', english ? 'Preview' : '預覽')
      control.setAttribute(
        'aria-label',
        t('preview_link', english ? 'Preview link {name}' : '預覽連結 {name}').replace(
          '{name}',
          () => name,
        ),
      )
      control.addEventListener('click', () => openPreview(link, control))
      item.append(control)
    }
    return item
  }

  function searchKey(link: PageLink) {
    const previous = keywords.get(link)
    if (previous !== undefined) return previous
    const key = pageLinkSearchKey(link, opts.i18n)
    keywords.set(link, key)
    return key
  }

  function focusSource(id: string, preventScroll = false) {
    const row = Array.from(
      list.querySelectorAll<HTMLButtonElement>('button[data-page-link-id]'),
    ).find((entry) => entry.dataset.pageLinkId === id)
    const fallback = search.value.trim() ? search : affectedDevice ? deviceFilter : filter
    ;(row ?? fallback).focus({ preventScroll })
  }

  function results() {
    index ??= indexPageLinks(root, opts.richText)
    const available = onlyIssues ? index.issues : index.all
    const query = normalizeSearchText(search.value)
    const terms = query ? query.split(' ') : []
    const matches =
      terms.length || affectedDevice
        ? available.filter((link) => {
            if (affectedDevice && !affectedDevices(link).includes(affectedDevice)) return false
            if (!terms.length) return true
            const key = searchKey(link)
            return terms.every((term) => key.includes(term))
          })
        : available
    return { index, matches, terms }
  }

  function render(append = false): void {
    if (!el.open || signal.aborted) return
    const { index, matches, terms } = results()
    const message =
      terms.length || affectedDevice
        ? t('matches', '找到 {count} 個連結').replace('{count}', String(matches.length))
        : t('count', '共 {count} 個連結，{issues} 個待處理')
            .replace('{count}', String(index.all.length))
            .replace('{issues}', String(index.issues.length))
    if (count.textContent !== message) count.textContent = message
    download.disabled = !matches.length
    download.textContent = t('download', '下載 TSV（{count} 筆）').replace(
      '{count}',
      String(matches.length),
    )
    const active = document.activeElement as HTMLElement | null
    const focusedId = active && list.contains(active) ? active.dataset.pageLinkId : undefined
    const focusedPreview =
      active && list.contains(active) ? active.dataset.pageLinkPreview : undefined
    const start = append ? list.children.length : 0
    const rows = matches.slice(start, limit).map((link, i) => row(link, start + i, terms))
    if (append) list.append(...rows)
    else {
      list.replaceChildren(...rows)
      if (focusedId !== undefined) focusSource(focusedId, true)
      if (focusedPreview !== undefined) {
        const control = Array.from(
          list.querySelectorAll<HTMLButtonElement>('[data-page-link-preview]'),
        ).find((button) => button.dataset.pageLinkPreview === focusedPreview)
        if (control) control.focus({ preventScroll: true })
        else focusSource(focusedPreview, true)
      }
    }
    empty.hidden = matches.length > 0
    empty.textContent = affectedDevice
      ? t('no_device_matches', '這個裝置沒有符合條件的連結問題。')
      : terms.length
        ? t('no_matches', '找不到符合的連結。試試連結文字、容器名稱或網址。')
        : onlyIssues
          ? t('clear', '沒有待處理的連結')
          : t('empty', '這個頁面沒有元件連結')
    more.hidden = matches.length <= limit
  }

  function saveResults(): void {
    if (!el.open || signal.aborted) return
    const { matches } = results()
    if (!matches.length) return
    const headers = [
      t('column_name', '連結文字'),
      t('column_context', '所在容器'),
      t('column_destination', '目的地'),
      t('column_status', '狀態'),
      t('column_devices', '連結顯示裝置'),
      t('column_affected_devices', '受影響裝置'),
    ]
    const devicesText = (devices: readonly ResponsiveDevice[] = []) =>
      devices.map((device) => deviceLabel(device, opts.i18n)).join(t('device_separator', '、'))
    const rows = matches.map((link) => [
      link.name || t('untitled', '未命名連結'),
      link.context,
      link.href,
      t(link.status, STATUS[link.status]),
      devicesText(link.devices),
      devicesText(affectedDevices(link)),
    ])
    const started = downloadSpreadsheetText(
      el,
      writeTsvRows([headers, ...rows]),
      'sigil-page-links.tsv',
    )
    notice.textContent = started
      ? t('download_started', '已開始下載連結清單。')
      : t('download_failed', '無法下載連結清單，請再試一次。')
  }

  function refreshLocale(): void {
    summary.textContent = t('title', '頁面連結')
    scope.textContent = t('scope', '檢查元件連結與頁內目標。外部連結僅列出網址。')
    searchLabel.textContent = t('search', '搜尋頁面連結')
    search.placeholder = t('search_hint', '連結文字、容器、網址或錨點')
    deviceLabelText.textContent = t('device_filter', '受影響裝置')
    for (const option of deviceFilter.options) {
      option.textContent =
        option.value === 'all'
          ? t('all_devices', '所有裝置')
          : deviceLabel(option.value as ResponsiveDevice, opts.i18n)
    }
    filter.textContent = t('filter', '只看待處理')
    more.textContent = t('more', '顯示更多連結')
    notice.textContent = ''
    keywords.clear()
    render()
    preview?.refreshLocale()
  }
  function applyFilters() {
    limit = PAGE_SIZE
    list.scrollTop = 0
    notice.textContent = ''
    render()
  }
  el.addEventListener(
    'toggle',
    () => {
      if (!el.open) preview?.close(false)
      render()
    },
    { signal },
  )
  deviceFilter.addEventListener(
    'change',
    () => {
      affectedDevice =
        deviceFilter.value === 'all' ? undefined : (deviceFilter.value as ResponsiveDevice)
      applyFilters()
    },
    { signal },
  )
  search.addEventListener('input', applyFilters, { signal })
  search.addEventListener(
    'keydown',
    (event) => {
      if (event.isComposing || event.keyCode === 229) return
      if (event.key === 'Escape' && search.value) {
        event.preventDefault()
        event.stopPropagation()
        search.value = ''
        applyFilters()
      } else if (event.key === 'ArrowDown' || event.key === 'Enter') {
        event.preventDefault()
        list.querySelector('button')?.focus()
      }
    },
    { signal },
  )
  filter.addEventListener(
    'click',
    () => {
      onlyIssues = !onlyIssues
      filter.setAttribute('aria-pressed', String(onlyIssues))
      applyFilters()
    },
    { signal },
  )
  download.addEventListener('click', saveResults, { signal })
  more.addEventListener(
    'click',
    () => {
      const previous = limit
      limit += PAGE_SIZE
      render(true)
      const next = list.children[previous]?.firstElementChild as HTMLElement | undefined
      if (next) {
        if (!opts.onEdit) next.tabIndex = -1
        next.focus()
      }
    },
    { signal },
  )
  list.addEventListener(
    'click',
    (event) => {
      const id = (event.target as Element).closest<HTMLElement>('button[data-page-link-id]')
        ?.dataset.pageLinkId
      if (id !== undefined) opts.onEdit?.(id)
    },
    { signal },
  )
  function hasSource(current: ComponentNode, id: string): boolean {
    const path = findComponentPath(current, id)
    const node = path.at(-1)
    return (
      !!node &&
      isSource(node) &&
      path.reduce((devices, part) => linkDevices(part, devices), pageDevices).length > 0 &&
      path.every(
        (part) =>
          !isHidden(part) &&
          !isShortcode(part) &&
          !isRich(part, opts.richText) &&
          (part === node || hasDocumentChildren(documentTag(part))),
      )
    )
  }

  refreshLocale()
  return {
    el,
    view: () => ({
      open: el.open,
      onlyIssues,
      limit,
      query: search.value,
      ...(affectedDevice && { affectedDevice }),
    }),
    refreshLocale,
    refresh(next: ComponentNode) {
      if (signal.aborted) return
      preview?.close()
      if (root === next) return
      root = next
      index = undefined
      keywords.clear()
      notice.textContent = ''
      render()
    },
    hasSource,
    editDevice(
      current: ComponentNode,
      id: string,
      preferred: ResponsiveDevice,
    ): ResponsiveDevice | undefined {
      if (signal.aborted || !hasSource(current, id)) return
      const currentIndex =
        root === current && index ? index : indexPageLinks(current, opts.richText)
      const link = currentIndex.all.find((row) => row.id === id)
      const devices = link?.unavailableOn?.length ? link.unavailableOn : link?.devices
      if (affectedDevice && devices?.includes(affectedDevice)) return affectedDevice
      return devices?.includes(preferred) ? preferred : devices?.[0]
    },
    focusSource,
    destroy() {
      preview?.close(false)
      events.abort()
      index = undefined
      keywords.clear()
      el.remove()
    },
  }
}
