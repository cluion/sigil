import {
  createId,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { pageDevices } from './component-path.js'
import { subscribeLocale, uiText } from './i18n.js'
import { openLayerLinkDialog } from './layer-link-dialog.js'
import { openLayerLinkOpeningDialog } from './layer-link-opening-dialog.js'
import { createLinkRepairPreview } from './link-repair-preview.js'
import { readLinkPathPrefix } from './link-origin.js'
import {
  collectPageLinkBatches,
  groupPageLinkOrigins,
  groupPageLinkPath,
  type PageLinkBatch,
  type PageLinkBatchLocation,
} from './page-link-batches.js'
import { normalizeSearchText } from './search-excerpt.js'

const copy = {
  title: ['批次更換連結網址', 'Replace link addresses'],
  close: ['關閉', 'Close'],
  search: ['搜尋網址、連結文字或區段', 'Search addresses, link text, or sections'],
  locationSearch: ['搜尋連結位置', 'Search link locations'],
  locationHint: ['連結文字、區段或裝置', 'Link text, section, or device'],
  previewLocation: ['預覽位置', 'Preview'],
  previewLocationName: ['預覽「{name}」的位置', 'Preview “{name}” location'],
  previewTitle: ['預覽連結來源', 'Preview link source'],
  backToLocations: ['返回連結位置', 'Back to link locations'],
  previewBack: ['返回', 'Back'],
  includeLocation: ['納入本次更新', 'Include in this update'],
  previousLocation: ['上一處', 'Previous'],
  nextLocation: ['下一處', 'Next'],
  previewPosition: ['第 {n} / {total} 處', '{n} of {total}'],
  device: ['連結顯示裝置', 'Link visibility device'],
  matchBy: ['比對方式', 'Match by'],
  address: ['完整網址', 'Full address'],
  origin: ['網站來源', 'Website origin'],
  path: ['網址路徑前綴', 'URL path prefix'],
  oldPath: ['原網址路徑前綴', 'Original URL path prefix'],
  pathHint: [
    '例如 /events/old 或 https://example.com/events/old',
    'For example, /events/old or https://example.com/events/old',
  ],
  invalidPath: [
    '請輸入站內路徑或 HTTP／HTTPS 網址前綴。查詢參數與錨點會隨各連結保留。',
    'Enter a site-relative path or HTTP(S) address prefix. Query strings and fragments stay with each link.',
  ],
  noPath: ['找不到使用這個路徑前綴的連結。', 'No links use this path prefix.'],
  all: ['所有裝置', 'All devices'],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
  groupCount: ['找到 {n} 個網址', 'Addresses found: {n}'],
  originCount: ['找到 {n} 個網站來源', 'Website origins found: {n}'],
  locations: ['{n} 處連結', 'Link locations: {n}'],
  empty: ['找不到符合的連結網址。', 'No matching link addresses.'],
  noOrigins: [
    '找不到符合的 HTTP 或 HTTPS 網站來源。',
    'No matching HTTP or HTTPS website origins.',
  ],
  uses: ['使用此網址的連結', 'Links using this address'],
  usesOrigin: ['使用此網站來源的連結', 'Links using this website origin'],
  usesPath: ['使用此路徑前綴的連結', 'Links using this path prefix'],
  more: ['顯示更多', 'Show more'],
  unnamed: ['未命名連結', 'Unnamed link'],
  locked: ['已鎖定', 'Locked'],
  managed: ['無法在此修改', 'Cannot edit here'],
  selectAll: ['選取所有可編輯的連結', 'Select all editable links'],
  selectMatches: ['選取相符且可編輯的連結', 'Select matching editable links'],
  selected: ['已選 {n} 處', 'Selected links: {n}'],
  matched: ['符合 {n} 處', 'Matching locations: {n}'],
  noLocations: ['找不到符合的連結位置。', 'No matching link locations.'],
  selectedOutside: ['搜尋結果外已選 {n} 處', 'Selected outside search: {n}'],
  updated: ['已更新 {n} 處連結網址。', 'Updated link addresses: {n}.'],
  updatedOpening: ['已更新 {n} 處連結開啟方式。', 'Updated link opening settings: {n}.'],
  changed: ['頁面已有更新，請核對目前的連結。', 'The page changed. Review the current links.'],
  back: ['返回網址清單', 'Back to addresses'],
  backToOrigins: ['返回網站清單', 'Back to website origins'],
  backToPath: ['返回路徑前綴', 'Back to path prefix'],
  next: ['設定新目的地', 'Set new destination'],
  nextOrigin: ['設定新網站來源', 'Set new website origin'],
  nextPath: ['設定新路徑前綴', 'Set new path prefix'],
  opening: ['設定開啟方式', 'Set opening behavior'],
} as const

const styles = `
.sigil-page-link-batch {--pl-surface:var(--sigil-color-surface,#fff);--pl-text:var(--sigil-color-text,#172033);
  --pl-muted:var(--sigil-color-muted,#475569);--pl-line:var(--sigil-color-border,#cbd5e1);--pl-focus:var(--sigil-color-focus,#4338ca);
  box-sizing:border-box;width:min(36rem,calc(100% - 24px));max-height:calc(100dvh - 24px);padding:0;overflow:hidden;
  background:var(--pl-surface);color:var(--pl-text);border:1px solid var(--pl-line);border-radius:12px;
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);box-shadow:0 16px 48px #0f172a50;}
.sigil-page-link-batch.sigil-theme-dark {color-scheme:dark;--pl-surface:var(--sigil-color-surface,#1e293b);
  --pl-text:var(--sigil-color-text,#f1f5f9);--pl-muted:var(--sigil-color-muted,#cbd5e1);--pl-line:var(--sigil-color-border,#64748b);}
.sigil-page-link-batch[open] {display:flex;flex-direction:column;}
.sigil-page-link-batch::backdrop {background:#0f172a70;}
.sigil-page-link-batch [hidden] {display:none!important;}
.sigil-page-link-batch :is(header,footer) {display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;}
.sigil-page-link-batch header {border-block-end:1px solid var(--pl-line);}
.sigil-page-link-batch footer {border-block-start:1px solid var(--pl-line);justify-content:flex-end;flex-wrap:wrap;}
.sigil-page-link-batch :is(h2,p,ul) {margin:0;overflow-wrap:anywhere;}
.sigil-page-link-batch h2 {font-size:1.125rem;}
.sigil-page-link-batch-body {min-block-size:0;overflow:auto;overscroll-behavior:contain;padding:12px 14px;display:grid;align-content:start;gap:8px;}
.sigil-page-link-batch-body :is(section,ul) {display:grid;gap:8px;}
.sigil-page-link-batch-body ul {list-style:none;padding:0;gap:4px;}
.sigil-page-link-batch :is(button,input[type=search],input[type=text],select) {box-sizing:border-box;min-height:44px;min-width:0;
  padding:6px 10px;background:var(--pl-surface);color:inherit;font:inherit;border:1px solid var(--pl-line);border-radius:6px;}
.sigil-page-link-batch :is(button,input,select):focus-visible {outline:2px solid var(--pl-focus);outline-offset:-2px;}
.sigil-page-link-batch button:not(:disabled) {cursor:pointer;}
.sigil-page-link-batch button:disabled {opacity:.55;}
.sigil-page-link-batch .sigil-link-batch-next:not(:disabled) {background:var(--sigil-color-accent,#4338ca);color:var(--sigil-color-on-accent,#fff);}
.sigil-page-link-batch.sigil-theme-dark .sigil-link-batch-next:not(:disabled) {color:var(--sigil-color-on-accent,#111827);background:var(--sigil-color-accent,#a5b4fc);}
.sigil-page-link-batch :is(input[type=search],input[type=text]) {width:100%;font-size:16px;}
.sigil-page-link-batch-location-search {display:grid;gap:4px;min-width:0;}
.sigil-page-link-batch select {font-size:16px;}
.sigil-page-link-batch small {display:block;color:var(--pl-muted);overflow-wrap:anywhere;}
.sigil-page-link-batch-field {display:flex;min-block-size:44px;gap:8px;align-items:center;flex-wrap:wrap;}
.sigil-page-link-batch-group {display:grid;width:100%;text-align:start;overflow-wrap:anywhere;}
.sigil-page-link-batch-location {display:flex;min-height:44px;box-sizing:border-box;align-items:center;gap:8px;
  padding:5px 8px;border:1px solid var(--pl-line);border-radius:6px;overflow-wrap:anywhere;}
.sigil-page-link-batch :is(.sigil-page-link-batch-location,.sigil-page-link-batch-field) input {flex:none;accent-color:var(--sigil-color-accent,#4338ca);}
.sigil-page-link-batch-location > span {min-width:0;}
.sigil-page-link-batch-body li:has(>[data-link-location-preview]) {
  display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;align-items:stretch;
}
.sigil-page-link-batch [data-link-location-preview] {padding-inline:8px;}
.sigil-page-link-batch-status {color:var(--pl-muted);}
.sigil-link-batch-source {width:min(42rem,calc(100% - 24px));}
.sigil-link-batch-source header {flex-wrap:wrap;}
.sigil-link-batch-source small {font-size:.875rem;}
.sigil-link-batch-source footer {justify-content:space-between;}
.sigil-link-batch-source footer p {text-align:center;color:var(--pl-muted);font-size:.875rem;}
.sigil-link-batch-source .sigil-link-repair-preview-controls {
  display:flex;align-items:end;gap:8px;flex-wrap:wrap;margin-block:6px 8px;
}
.sigil-link-batch-source .sigil-link-repair-preview-controls label {display:grid;flex:1 1 7rem;gap:4px;}
.sigil-link-batch-source .sigil-link-repair-preview-canvas {
  height:clamp(176px,44dvh,478px);min-width:0;border:1px solid var(--pl-line);border-radius:6px;overflow:hidden;
}
.sigil-link-batch-source .sigil-link-repair-preview-canvas:empty {display:none;}
.sigil-link-batch-source :is([role=status],small) {color:var(--pl-muted);}
@media (max-width:480px) {
  .sigil-page-link-batch :is(header,footer),.sigil-page-link-batch-body {padding-inline:10px;}
  .sigil-page-link-batch footer button {flex:1 1 7rem;}
  .sigil-link-batch-source footer button {flex:0 1 auto;}
}
`

const pageSize = 40

export function openPageLinkBatchDialog(options: {
  mount: HTMLElement
  engine: Engine
  trigger: HTMLElement
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  initialDevice?: ResponsiveDevice
  fromLink?: { href: string; draft?: string }
  canvasFrame?: HTMLIFrameElement
  getDevice?(): ResponsiveDevice
  onClose(reason: 'done'): void
}) {
  const { mount, engine, trigger, i18n, richText } = options
  const doc = mount.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-page-link-batch'
  dialog.classList.toggle('sigil-theme-dark', !!mount.closest('.sigil-theme-dark'))
  const title = doc.createElement('h2')
  title.id = 'sigil-page-link-batch-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const style = doc.createElement('style')
  style.textContent = styles
  const header = doc.createElement('header')
  const closeButton = button()
  header.append(title, closeButton)
  const body = doc.createElement('div')
  body.className = 'sigil-page-link-batch-body'
  const picker = doc.createElement('section')
  const search = doc.createElement('input')
  search.type = 'search'
  const matchField = doc.createElement('label')
  matchField.className = 'sigil-page-link-batch-field'
  const matchCaption = doc.createElement('span')
  const matchBy = doc.createElement('select')
  const matchChoices = (['address', 'origin', 'path'] as const).map((value) => {
    const option = doc.createElement('option')
    option.value = value
    matchBy.append(option)
    return { option, value }
  })
  matchField.append(matchCaption, matchBy)
  const pathField = doc.createElement('label')
  pathField.className = 'sigil-page-link-batch-location-search'
  const pathCaption = doc.createElement('span')
  const pathInput = doc.createElement('input')
  pathInput.type = 'text'
  pathInput.spellcheck = false
  pathInput.autocapitalize = 'off'
  pathInput.autocomplete = 'off'
  pathInput.inputMode = 'url'
  pathInput.dir = 'ltr'
  const pathHint = doc.createElement('small')
  pathHint.id = title.id + '-path-hint'
  pathInput.setAttribute('aria-describedby', pathHint.id + ' ' + title.id + '-status')
  pathField.append(pathCaption, pathInput, pathHint)
  const deviceField = doc.createElement('label')
  deviceField.className = 'sigil-page-link-batch-field'
  const deviceCaption = doc.createElement('span')
  const device = doc.createElement('select')
  const devices = ['all', ...pageDevices] as const
  const choices = devices.map((value) => {
    const option = doc.createElement('option')
    option.value = value
    device.append(option)
    return { option, value }
  })
  device.value = options.initialDevice ?? 'all'
  deviceField.append(deviceCaption, device)
  const details = doc.createElement('section')
  const sourceLabel = doc.createElement('strong')
  const href = doc.createElement('bdi')
  sourceLabel.append(href)
  const locationSearchLabel = doc.createElement('label')
  locationSearchLabel.className = 'sigil-page-link-batch-location-search'
  const locationCaption = doc.createElement('span')
  const locationSearch = doc.createElement('input')
  locationSearch.type = 'search'
  locationSearch.autocomplete = 'off'
  locationSearchLabel.append(locationCaption, locationSearch)
  const selectAllLabel = doc.createElement('label')
  selectAllLabel.className = 'sigil-page-link-batch-field'
  const selectAll = doc.createElement('input')
  selectAll.type = 'checkbox'
  const selectAllCaption = doc.createElement('span')
  selectAllLabel.append(selectAll, selectAllCaption)
  const status = doc.createElement('p')
  status.id = title.id + '-status'
  status.className = 'sigil-page-link-batch-status'
  status.setAttribute('role', 'status')
  const list = doc.createElement('ul')
  list.id = title.id + '-locations'
  locationSearch.setAttribute('aria-controls', list.id)
  const more = button()
  picker.append(search, matchField, pathField, deviceField)
  details.append(sourceLabel, locationSearchLabel, selectAllLabel)
  body.append(picker, details, status, list, more)
  const footer = doc.createElement('footer')
  const back = button()
  const opening = button()
  opening.setAttribute('aria-haspopup', 'dialog')
  const next = button()
  next.className = 'sigil-link-batch-next'
  next.setAttribute('aria-haspopup', 'dialog')
  next.setAttribute('aria-describedby', status.id)
  footer.append(back, opening, next)
  dialog.append(style, header, body, footer)

  let snapshot = engine.getTree()
  const rootId = snapshot.id
  let groups = collectPageLinkBatches(snapshot, richText)
  let origins: PageLinkBatch[] | undefined
  let groupedPath:
    | { input: string; prefix: ReturnType<typeof readLinkPathPrefix>; group?: PageLinkBatch }
    | undefined
  let activeHref: string | undefined
  let selected = new Set<string>()
  let limit = pageSize
  let notice: { kind: 'updated' | 'updatedOpening' | 'changed'; count?: number } | undefined
  let closeDestination: (() => void) | undefined
  let sourceReview:
    { close(restoreFocus: boolean): void; refresh(): void; translate(): void } | undefined
  let closed = false
  let queued = false

  function button() {
    const control = doc.createElement('button')
    control.type = 'button'
    return control
  }

  function t(key: keyof typeof copy, count?: number) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const label = uiText(
      i18n,
      'page_link_batch.' + key,
      copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
    return count === undefined ? label : label.replace('{n}', String(count))
  }

  function scopedGroups(): PageLinkBatch[] {
    let available = groups
    if (matchBy.value === 'origin') available = origins ??= groupPageLinkOrigins(groups)
    if (matchBy.value === 'path') {
      const { group } = pathGroup()
      available = group ? [group] : []
    }
    const scope = pageDevices.find((key) => key === device.value)
    return scope
      ? available.flatMap((group) => {
          const locations = group.locations.filter((row) => row.devices.includes(scope))
          return locations.length ? [{ href: group.href, locations }] : []
        })
      : available
  }

  function pathGroup() {
    const input = pathInput.value
    if (groupedPath?.input === input) return groupedPath
    const prefix = readLinkPathPrefix(input)
    groupedPath = { input, prefix, group: prefix && groupPageLinkPath(groups, prefix) }
    return groupedPath
  }

  function focusPicker() {
    ;(matchBy.value === 'path' ? pathInput : search).focus({ preventScroll: true })
  }

  function selectedGroup() {
    return activeHref === undefined
      ? undefined
      : scopedGroups().find((group) => group.href === activeHref)
  }

  function matchingGroups() {
    if (matchBy.value === 'path') return scopedGroups()
    const terms = normalizeSearchText(search.value).split(' ').filter(Boolean)
    const matchingOrigins = matchBy.value === 'origin'
    return scopedGroups().filter((group) => {
      if (!terms.length) return true
      const key = normalizeSearchText(
        [
          group.href,
          ...group.locations.flatMap((row) =>
            matchingOrigins ? [row.name, row.context, row.href] : [row.name, row.context],
          ),
        ].join(' '),
      )
      return terms.every((term) => key.includes(term))
    })
  }

  function matchingLocations(group: PageLinkBatch, query: string) {
    if (!query) return group.locations
    const terms = query.split(' ')
    return group.locations.filter((row) => {
      const keywords = normalizeSearchText(
        [
          row.name || t('unnamed'),
          row.context,
          row.href,
          ...row.devices.map((device) => t(device)),
          row.devices.length === pageDevices.length && t('all'),
          row.unavailable && t(row.unavailable),
        ]
          .filter(Boolean)
          .join(' '),
      )
      return terms.every((term) => keywords.includes(term))
    })
  }

  function paintSelection(
    group: PageLinkBatch,
    locations: readonly PageLinkBatchLocation[],
    filtered: boolean,
  ) {
    const editable = locations.filter((row) => row.target).length
    const matchedSelection = locations.filter((row) => selected.has(row.id)).length
    const outside = selected.size - matchedSelection
    selectAllLabel.hidden = !editable
    selectAll.checked = !!editable && matchedSelection === editable
    selectAll.indeterminate = matchedSelection > 0 && matchedSelection < editable
    selectAllCaption.textContent = t(filtered ? 'selectMatches' : 'selectAll')
    next.disabled = !selected.size
    opening.disabled = !group.locations.some((row) => row.canChangeOpening && selected.has(row.id))
    const counts = [t('selected', selected.size)]
    if (filtered) {
      counts.unshift(locations.length ? t('matched', locations.length) : t('noLocations'))
      if (outside > 0) counts.push(t('selectedOutside', outside))
    }
    paintStatus(counts.join(' · '))
  }

  function paintStatus(label: string) {
    const message = notice ? t(notice.kind, notice.count) + ' ' + label : label
    if (status.textContent !== message) status.textContent = message
  }

  function openSourcePreview(
    locations: readonly PageLinkBatchLocation[],
    index: number,
    trigger: HTMLElement,
  ) {
    const canvas = options.canvasFrame
    if (!canvas || closed || sourceReview || closeDestination || refresh()) return
    const initial = index
    let current = index
    let row = locations[current]!
    let source = locationTarget(row)
    let stale = false
    let lastDevice: ResponsiveDevice | undefined

    const review = doc.createElement('dialog')
    review.className = `${dialog.className} sigil-link-batch-source`
    const header = doc.createElement('header')
    const heading = doc.createElement('h2')
    heading.id = title.id + '-source-preview'
    review.setAttribute('aria-labelledby', heading.id)
    const back = button()
    header.append(heading, back)
    const content = doc.createElement('div')
    content.className = 'sigil-page-link-batch-body'
    const info = doc.createElement('p')
    const name = doc.createElement('strong')
    const path = doc.createElement('small')
    info.append(name, path)
    const includeLabel = doc.createElement('label')
    includeLabel.className = 'sigil-page-link-batch-field'
    const include = doc.createElement('input')
    include.type = 'checkbox'
    const includeCaption = doc.createTextNode('')
    includeLabel.append(include, includeCaption)
    const footer = doc.createElement('footer')
    footer.hidden = locations.length < 2
    const previousLocation = button()
    const nextLocation = button()
    const position = doc.createElement('p')
    position.setAttribute('aria-live', 'polite')
    footer.append(previousLocation, position, nextLocation)
    const preferredDevice = () =>
      lastDevice ??
      pageDevices.find((candidate) => candidate === device.value) ??
      options.getDevice?.() ??
      'desktop'
    const preview = createLinkRepairPreview(canvas, engine, i18n, preferredDevice, {
      close: () => closeReview(true),
      focus: () => back.focus({ preventScroll: true }),
    })
    content.append(info, includeLabel, preview.el)
    review.append(header, content, footer)

    function locationTarget(location: PageLinkBatchLocation) {
      return { id: location.id, devices: location.devices, mode: 'source' as const }
    }
    const translate = () => {
      heading.textContent = t('previewTitle')
      back.textContent = t('previewBack')
      back.setAttribute('aria-label', t('backToLocations'))
      name.textContent = row.name || t('unnamed')
      path.textContent = [row.context, row.href, row.unavailable && t(row.unavailable)]
        .filter(Boolean)
        .join(' · ')
      include.checked = selected.has(row.id)
      include.disabled = stale || !row.target
      includeCaption.data = t('includeLocation')
      previousLocation.textContent = t('previousLocation')
      nextLocation.textContent = t('nextLocation')
      previousLocation.disabled = stale || current === 0
      nextLocation.disabled = stale || current + 1 === locations.length
      const progress = t('previewPosition', current + 1).replace(
        '{total}',
        String(locations.length),
      )
      if (position.textContent !== progress) position.textContent = progress
      preview.show(source)
    }
    function move(step: -1 | 1) {
      if (stale || refresh() || current + step < 0 || current + step >= locations.length) return
      lastDevice = preview.getDevice()
      current += step
      row = locations[current]!
      source = locationTarget(row)
      translate()
      preview.expand()
      if (step === 1 && nextLocation.disabled) previousLocation.focus({ preventScroll: true })
      if (step === -1 && previousLocation.disabled) nextLocation.focus({ preventScroll: true })
    }
    function closeReview(restoreFocus: boolean) {
      if (!review.open) return
      sourceReview = undefined
      preview.destroy()
      review.close()
      review.remove()
      if (restoreFocus && dialog.open) {
        const group = selectedGroup()
        const index = group
          ? matchingLocations(group, normalizeSearchText(locationSearch.value)).findIndex(
              ({ id }) => id === row.id,
            )
          : -1
        if (index >= limit) {
          limit = pageSize * (Math.floor(index / pageSize) + 1)
          paint()
        }
        const live = Array.from(
          list.querySelectorAll<HTMLButtonElement>('[data-link-location-preview]'),
        ).find((control) => control.dataset.linkLocationPreview === row.id)
        ;(live ?? (locationSearch.closest('[hidden]') ? search : locationSearch)).focus({
          preventScroll: current === initial,
        })
      }
    }
    sourceReview = {
      close: closeReview,
      refresh() {
        stale = true
        if (
          [include, previousLocation, nextLocation].some((control) => control === doc.activeElement)
        )
          back.focus({ preventScroll: true })
        preview.refresh()
        translate()
      },
      translate,
    }
    back.addEventListener('click', () => closeReview(true))
    previousLocation.addEventListener('click', () => move(-1))
    nextLocation.addEventListener('click', () => move(1))
    include.addEventListener('change', () => {
      if (stale || !row.target || refresh()) return
      if (include.checked) selected.add(row.id)
      else selected.delete(row.id)
      paint()
    })
    review.addEventListener('cancel', (event) => {
      event.preventDefault()
      closeReview(true)
    })
    trigger.focus({ preventScroll: true })
    mount.append(review)
    translate()
    review.showModal()
    back.focus({ preventScroll: true })
    preview.expand()
  }

  function choose(group: PageLinkBatch) {
    if (refresh()) return
    activeHref = group.href
    selected = new Set(group.locations.filter((row) => row.target).map((row) => row.id))
    locationSearch.value = ''
    notice = undefined
    limit = pageSize
    paint()
    body.scrollTop = 0
    if (dialog.open) (selectAllLabel.hidden ? back : selectAll).focus()
  }

  function paint() {
    const group = selectedGroup()
    const matchingOrigins = matchBy.value === 'origin'
    const matchingPaths = matchBy.value === 'path'
    picker.hidden = !!group
    search.hidden = matchingPaths
    pathField.hidden = !matchingPaths
    details.hidden = footer.hidden = !group
    list.setAttribute(
      'aria-label',
      t(group ? (matchingPaths ? 'usesPath' : matchingOrigins ? 'usesOrigin' : 'uses') : 'title'),
    )
    title.textContent = t('title')
    closeButton.textContent = t('close')
    search.placeholder = t('search')
    search.setAttribute('aria-label', t('search'))
    locationCaption.textContent = t('locationSearch')
    locationSearch.placeholder = t('locationHint')
    matchCaption.textContent = t('matchBy')
    pathCaption.textContent = t('oldPath')
    pathHint.textContent = t('pathHint')
    pathInput.setAttribute(
      'aria-invalid',
      String(matchingPaths && !!pathInput.value.trim() && !pathGroup().prefix),
    )
    for (const { option, value } of matchChoices) option.textContent = t(value)
    deviceCaption.textContent = t('device')
    for (const { option, value } of choices) option.textContent = t(value)
    back.textContent = t(matchingPaths ? 'backToPath' : matchingOrigins ? 'backToOrigins' : 'back')
    next.textContent = t(matchingPaths ? 'nextPath' : matchingOrigins ? 'nextOrigin' : 'next')
    opening.textContent = t('opening')
    opening.hidden =
      !engine.updateLinkOpenings || !group?.locations.some((row) => row.canChangeOpening)
    more.textContent = t('more')
    const rows = doc.createDocumentFragment()
    if (group) {
      const query = normalizeSearchText(locationSearch.value)
      const locations = matchingLocations(group, query)
      href.textContent = group.href
      for (const [index, row] of locations.slice(0, limit).entries()) {
        const item = doc.createElement('li')
        const label = doc.createElement('label')
        label.className = 'sigil-page-link-batch-location'
        const field = doc.createElement('input')
        field.type = 'checkbox'
        const name = row.name || t('unnamed')
        field.setAttribute('aria-label', name)
        field.checked = selected.has(row.id)
        field.disabled = !row.target
        const info = doc.createElement('span')
        const path = doc.createElement('small')
        path.id = title.id + '-location-' + rows.childElementCount
        path.textContent = [
          row.context,
          row.devices.length === pageDevices.length
            ? t('all')
            : row.devices.map((item) => t(item)).join(' / '),
          row.unavailable && t(row.unavailable),
        ]
          .filter(Boolean)
          .join(' · ')
        info.append(name, path)
        const descriptions = [path.id]
        if (matchingOrigins || matchingPaths) {
          const address = doc.createElement('small')
          const url = doc.createElement('bdi')
          address.id = path.id + '-href'
          url.textContent = row.href
          address.append(url)
          info.append(address)
          descriptions.push(address.id)
        }
        field.setAttribute('aria-describedby', descriptions.join(' '))
        label.append(field, info)
        field.addEventListener('change', () => {
          if (refresh()) return
          if (field.checked) selected.add(row.id)
          else selected.delete(row.id)
          paintSelection(group, locations, !!query)
        })
        item.append(label)
        if (options.canvasFrame) {
          const preview = button()
          preview.dataset.linkLocationPreview = row.id
          preview.textContent = t('previewLocation')
          preview.setAttribute(
            'aria-label',
            t('previewLocationName').replace('{name}', () => name),
          )
          preview.setAttribute('aria-describedby', descriptions.join(' '))
          preview.setAttribute('aria-haspopup', 'dialog')
          preview.addEventListener('click', () => openSourcePreview(locations, index, preview))
          item.append(preview)
        }
        rows.append(item)
      }
      more.hidden = locations.length <= limit
      paintSelection(group, locations, !!query)
    } else {
      const matches = matchingGroups()
      for (const match of matches.slice(0, limit)) {
        const item = doc.createElement('li')
        const choice = button()
        choice.className = 'sigil-page-link-batch-group'
        const address = doc.createElement('bdi')
        address.textContent = match.href
        const count = doc.createElement('small')
        count.textContent = t('locations', match.locations.length)
        choice.append(address, count)
        choice.addEventListener('click', () => choose(match))
        item.append(choice)
        rows.append(item)
      }
      more.hidden = matches.length <= limit
      paintStatus(
        matchingPaths
          ? matches.length
            ? t('locations', matches[0]!.locations.length)
            : pathGroup().prefix
              ? t('noPath')
              : pathInput.value.trim()
                ? t('invalidPath')
                : ''
          : matches.length
            ? t(matchingOrigins ? 'originCount' : 'groupCount', matches.length)
            : t(matchingOrigins ? 'noOrigins' : 'empty'),
      )
    }
    list.replaceChildren(rows)
    sourceReview?.translate()
  }

  function refresh(): boolean {
    const current = engine.getTree()
    if (current === snapshot || closed) return false
    if (current.id !== rootId) {
      close()
      return true
    }
    snapshot = current
    groups = collectPageLinkBatches(current, richText)
    origins = undefined
    groupedPath = undefined
    const group = selectedGroup()
    const returnedToPicker = activeHref !== undefined && !group
    if (!group) activeHref = undefined
    selected = new Set(
      group?.locations.filter((row) => row.target && selected.has(row.id)).map((row) => row.id),
    )
    notice = { kind: 'changed' }
    paint()
    sourceReview?.refresh()
    if (returnedToPicker && !closeDestination) focusPicker()
    return true
  }

  function resetPicker() {
    activeHref = undefined
    selected.clear()
    notice = undefined
    limit = pageSize
    paint()
    body.scrollTop = 0
    focusPicker()
  }

  function filter() {
    limit = pageSize
    notice = undefined
    if (!refresh()) paint()
    body.scrollTop = 0
  }

  const stop = engine.subscribe((event) => {
    if (queued || (event.type !== 'tree' && event.type !== 'patch')) return
    queued = true
    queueMicrotask(() => {
      queued = false
      refresh()
    })
  })
  const stopLocale = subscribeLocale(i18n, paint)
  function close() {
    if (closed) return
    closed = true
    stop()
    stopLocale()
    sourceReview?.close(false)
    closeDestination?.()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
    options.onClose('done')
  }
  closeButton.addEventListener('click', close)
  dialog.addEventListener('close', close)
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (activeHref !== undefined && !options.fromLink) resetPicker()
    else close()
  })
  search.addEventListener('input', filter)
  pathInput.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) filter()
  })
  pathInput.addEventListener('compositionend', filter)
  function enterGroup(event: KeyboardEvent) {
    if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return
    const matches = matchingGroups()
    if (matches.length === 1) choose(matches[0]!)
  }
  search.addEventListener('keydown', enterGroup)
  pathInput.addEventListener('keydown', enterGroup)
  locationSearch.addEventListener('input', filter)
  locationSearch.addEventListener('keydown', (event) => {
    if (
      event.key !== 'Escape' ||
      !locationSearch.value ||
      event.isComposing ||
      event.keyCode === 229
    )
      return
    event.preventDefault()
    event.stopPropagation()
    locationSearch.value = ''
    filter()
  })
  device.addEventListener('change', filter)
  matchBy.addEventListener('change', () => {
    filter()
    if (matchBy.value === 'path') focusPicker()
  })
  back.addEventListener('click', resetPicker)
  more.addEventListener('click', () => {
    if (refresh()) return
    const first = limit
    limit += pageSize
    paint()
    list.children[first]?.querySelector<HTMLElement>('button,input:not(:disabled)')?.focus()
  })
  selectAll.addEventListener('change', () => {
    if (refresh()) return
    const group = selectedGroup()
    if (!group) return
    for (const row of matchingLocations(group, normalizeSearchText(locationSearch.value))) {
      if (!row.target) continue
      if (selectAll.checked) selected.add(row.id)
      else selected.delete(row.id)
    }
    paint()
  })
  function openSettings(changeOpening = false) {
    if (closed || closeDestination || refresh() || mount.closest('[hidden],[inert]')) return
    if (changeOpening && (!engine.updateLinkOpenings || opening.disabled)) return
    const group = selectedGroup()
    const links = group?.locations.flatMap((row) =>
      row.target && selected.has(row.id) ? [row.target] : [],
    )
    if (!group || !links?.length) return
    const sourcePathPrefix = matchBy.value === 'path' ? pathGroup().prefix : undefined
    if (matchBy.value === 'path' && !sourcePathPrefix) return
    const start = {
      engine,
      trigger: changeOpening ? opening : next,
      links,
      richText,
      i18n,
      onClose(count: number) {
        closeDestination = undefined
        if (closed) return
        if (!count) {
          if (activeHref === undefined) focusPicker()
          return
        }
        if (options.fromLink) {
          close()
          return
        }
        refresh()
        notice = { kind: changeOpening ? 'updatedOpening' : 'updated', count }
        paint()
        if (activeHref === undefined) focusPicker()
        else if (start.trigger.disabled) back.focus()
      },
    }
    closeDestination = changeOpening
      ? openLayerLinkOpeningDialog(start)
      : openLayerLinkDialog({
          ...start,
          sourceOrigin: matchBy.value === 'origin' ? group.href : undefined,
          sourcePathPrefix,
          initialAddress:
            matchBy.value === 'address' && group.href === options.fromLink?.href
              ? options.fromLink.draft
              : undefined,
        })
  }
  next.addEventListener('click', () => openSettings())
  opening.addEventListener('click', () => openSettings(true))
  mount.append(dialog)
  const initial =
    options.fromLink && scopedGroups().find((group) => group.href === options.fromLink?.href)
  if (initial) choose(initial)
  else paint()
  dialog.showModal()
  if (initial) (selectAllLabel.hidden ? back : selectAll).focus()
  else search.focus()
  return { close }
}
