import {
  createId,
  findComponentPath,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { reviewVisibility } from './heading-level-review.js'
import type { SummaryVisibility } from './template-card-summary.js'
import type { TableOfContentsDialogOptions } from './table-of-contents-dialog.js'
import { contentsDialogStyles } from './table-of-contents-dialog-styles.js'
import { subscribeLocale, uiText } from './i18n.js'
import { highlightSearchText, normalizeSearchText, searchExcerpt } from './search-excerpt.js'
import {
  applyTableOfContentsUpdate,
  inspectTableOfContentsUpdate,
  prepareTableOfContentsUpdate,
} from './table-of-contents-update.js'

export interface TableOfContentsUpdateDialogOptions extends Omit<
  TableOfContentsDialogOptions,
  'onInserted'
> {
  nodeId: string
  onUpdated?(navId: string): void
}

const copy = {
  title: ['更新頁面目錄', 'Update table of contents'],
  close: ['關閉', 'Close'],
  choose: ['調整章節', 'Choose headings'],
  preview: ['預覽變更', 'Preview changes'],
  apply: ['套用更新', 'Apply update'],
  refresh: ['重新核對', 'Review again'],
  more: ['顯示更多（{shown}/{total}）', 'Show more ({shown}/{total})'],
  reader: ['讀者會看到的目錄', 'Reader preview'],
  device: ['預覽裝置', 'Preview device'],
  noneVisible: ['這個裝置不會顯示此目錄。', 'This menu is hidden on this device.'],
  anchor: ['建立章節錨點', 'Create heading anchor'],
  search: ['搜尋標題、目錄文字或區段', 'Search headings, link text or sections'],
  noMatches: ['找不到符合的章節。', 'No matching sections.'],
  added: ['加入章節', 'Add heading'],
  removed: ['移除連結', 'Remove link'],
  moved: ['順序', 'Position'],
  indent: ['目錄層次', 'List level'],
  renamed: ['連結文字', 'Link text'],
  destination: ['連結位置', 'Link destination'],
  devices: ['顯示裝置', 'Visible on'],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
  custom: ['保留自訂文字', 'Keep custom text'],
  before: ['目前', 'Current'],
  after: ['更新後', 'Updated'],
  menuLabel: ['目前目錄文字「{label}」', 'Current link text “{label}”'],
  formatted: ['保留行內格式', 'Inline formatting is preserved'],
  orphan: ['連結未與可更新的標題配對', 'Link has no matching editable heading'],
  unmatched: ['未與章節配對', 'No matching heading'],
  unmatchedCount: ['{n} 個連結未與章節配對', '{n} links without a matching heading'],
  exclude: ['移除連結', 'Remove link'],
  follow: ['改用章節標題', 'Use heading text'],
  include: ['尚未收錄', 'Outside this menu'],
  locked: ['無法建立連結', 'Link unavailable'],
  selected: ['已選 {n} 個連結', '{n} selected links'],
  optional: ['另有 {n} 個章節可加入', '{n} more headings available'],
  difference: ['{n} 項變更', '{n} changes'],
  unchanged: ['目錄與所選章節一致。', 'The menu is up to date with your selection.'],
  stale: ['頁面已變更，請重新核對差異。', 'The page changed. Review the differences again.'],
  unavailable: ['目前無法更新這份目錄。', 'This menu cannot be updated.'],
  empty: ['請至少保留一個目錄連結。', 'Keep at least one menu link.'],
  capacity: [
    '更新會超過頁面容量，請減少收錄的章節。',
    'This update exceeds the page limit. Choose fewer headings.',
  ],
  failed: [
    '無法完成更新，請重新核對後再試。',
    'The update could not be completed. Review the menu again.',
  ],
} as const
const extraStyles = `
.sigil-toc-update-dialog header {display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;}
.sigil-toc-update-dialog button:is([data-toc-update-action=apply],[data-toc-update-action=preview],[data-toc-update-action=refresh]) {margin-inline-start:auto;background:var(--tc-accent);color:var(--tc-on-accent);border-color:transparent;font-weight:650;}
.sigil-toc-update-dialog [data-toc-update-summary] {color:var(--tc-muted);}
.sigil-toc-update-dialog [data-toc-update-change] {padding:8px 2px;display:grid;gap:3px;}
.sigil-toc-update-dialog [data-toc-update-change] p {display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;}
.sigil-toc-update-dialog [data-toc-update-change] ins {color:var(--tc-ink);font-weight:600;text-decoration:none;}
.sigil-toc-update-dialog [data-toc-update-change] del {color:var(--tc-muted);text-decoration-thickness:1px;}
.sigil-toc-update-dialog .sigil-toc-follow {margin-inline-start:24px;}
.sigil-toc-update-reader {padding:0 10px;border:1px solid var(--tc-line);border-radius:6px;}
.sigil-toc-update-reader summary {box-sizing:border-box;min-height:44px;padding-block:11px;cursor:pointer;font-weight:600;}
.sigil-toc-update-reader[open] {padding-bottom:10px;}
.sigil-toc-update-reader ol {padding-inline-start:2rem;}
.sigil-toc-update-reader li {padding-block:5px;}
`
const pageSize = 32
type Review = Extract<ReturnType<typeof prepareTableOfContentsUpdate>, { ok: true }>

export function openTableOfContentsUpdateDialog(opts: TableOfContentsUpdateDialogOptions): {
  close(): void
} {
  const { mount, engine, i18n } = opts
  const doc = mount.ownerDocument
  const trigger = opts.trigger ?? (doc.activeElement as HTMLElement | null)
  const dialog = doc.createElement('dialog'),
    style = doc.createElement('style'),
    header = doc.createElement('header'),
    title = doc.createElement('h2')
  dialog.className = 'sigil-toc-update-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!mount.closest('.sigil-theme-dark'))
  dialog.setAttribute('role', 'dialog')
  dialog.setAttribute('aria-modal', 'true')
  style.textContent = contentsDialogStyles + extraStyles
  title.id = 'sigil-update-contents-' + createId()
  title.tabIndex = -1
  dialog.setAttribute('aria-labelledby', title.id)
  const body = doc.createElement('div'),
    subject = doc.createElement('h3'),
    summary = doc.createElement('p'),
    status = doc.createElement('p')
  body.className = 'sigil-toc-body'
  subject.tabIndex = -1
  summary.dataset.tocUpdateSummary = ''
  summary.setAttribute('aria-live', 'polite')
  status.setAttribute('role', 'status')
  status.tabIndex = -1
  const searchField = doc.createElement('label'),
    searchLabel = doc.createElement('span'),
    search = doc.createElement('input')
  searchField.className = 'sigil-toc-field'
  search.type = 'search'
  search.dataset.tocUpdateSearch = ''
  searchField.append(searchLabel, search)
  const list = doc.createElement('ul'),
    footer = doc.createElement('footer')
  list.className = 'sigil-toc-checklist'
  const reader = doc.createElement('details'),
    readerSummary = doc.createElement('summary'),
    viewportField = doc.createElement('label'),
    viewportLabel = doc.createElement('span'),
    viewport = doc.createElement('select'),
    readerList = doc.createElement('ol'),
    readerEmpty = doc.createElement('p')
  reader.className = 'sigil-toc-update-reader'
  reader.dataset.tocUpdateReader = ''
  viewportField.className = 'sigil-toc-field'
  viewport.dataset.tocUpdateDevice = ''
  for (const device of ['desktop', 'tablet', 'mobile'] as const) {
    const option = doc.createElement('option')
    option.value = device
    viewport.append(option)
  }
  viewportField.append(viewportLabel, viewport)
  let readerLimit = pageSize
  let root = engine.getTree(),
    snapshot = inspectTableOfContentsUpdate(root, opts.nodeId, opts)
  const navId = snapshot?.navId ?? opts.nodeId
  let selected = new Set(snapshot?.selectedIds),
    follow = new Set<string>()
  let orphans = new Set(snapshot?.rows.filter((row) => !row.headingId).map((row) => row.rowId))
  let review: Review | undefined,
    editing = false,
    stale = false,
    closed = false,
    busy = false,
    composing = false
  let problem: string | undefined,
    limit = pageSize
  function t(key: keyof typeof copy, vars: Record<string, string | number> = {}) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'tocUpdate.' + key, copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0]).replace(
      /\{(\w+)\}/g,
      (token, k: string) => (Object.hasOwn(vars, k) ? String(vars[k]) : token),
    )
  }
  function available() {
    return !closed && dialog.open && dialog.isConnected && !dialog.closest('[inert],[hidden]')
  }
  function action(
    key: 'close' | 'choose' | 'preview' | 'apply' | 'refresh' | 'more' | 'reader-more' | 'exclude',
    run: () => void,
  ) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.dataset.tocUpdateAction = key
    button.addEventListener('click', () => {
      if (
        available() &&
        !busy &&
        button.isConnected &&
        !button.closest('[hidden],[inert]') &&
        !button.disabled
      )
        run()
    })
    return button
  }
  const closeButton = action('close', () => finish('done'))
  const chooseButton = action('choose', () => {
    editing = true
    limit = pageSize
    problem = undefined
    render()
    body.scrollTop = 0
    search.focus()
  })
  const previewButton = action('preview', () => {
    if (buildReview()) {
      editing = false
      limit = pageSize
      render()
      body.scrollTop = 0
      subject.focus()
    } else {
      render()
      ;(stale ? refreshButton : status).focus()
    }
  })
  const applyButton = action('apply', applyReview)
  const refreshButton = action('refresh', refresh)
  const moreButton = action('more', () => {
    const shown = list.children.length
    limit += pageSize
    renderList()
    const row = list.children[shown] as HTMLElement | undefined
    ;(row?.querySelector<HTMLInputElement>('input:not([disabled])') ?? row)?.focus()
  })
  const readerMore = action('reader-more', () => {
    const index = readerList.children.length
    readerLimit += pageSize
    renderReader()
    ;(readerList.children[index] as HTMLElement | undefined)?.focus()
  })
  reader.append(readerSummary, viewportField, readerList, readerEmpty, readerMore)
  reader.addEventListener('toggle', () => {
    if (reader.open) renderReader()
  })
  viewport.addEventListener('change', () => {
    readerLimit = pageSize
    renderReader()
  })
  header.append(title, closeButton)
  body.append(subject, summary, status, searchField, list, moreButton, reader)
  footer.append(chooseButton, previewButton, refreshButton, applyButton)
  dialog.append(style, header, body, footer)
  mount.append(dialog)
  function buildReview() {
    if (!snapshot) {
      problem = t('unavailable')
      return false
    }
    if (root !== engine.getTree()) {
      markStale()
      return false
    }
    busy = true
    try {
      const result = prepareTableOfContentsUpdate(engine, navId, selected, {
        ...opts,
        keepOrphans: orphans,
        useHeadingLabels: follow,
      })
      if (closed) return false
      if (root !== engine.getTree()) {
        markStale()
        return false
      }
      if (!result.ok) {
        problem = result.message ?? t(result.reason)
        review = undefined
        return false
      }
      review = result
      problem = undefined
      return true
    } catch {
      problem = t('failed')
      review = undefined
      return false
    } finally {
      busy = false
    }
  }
  function refresh() {
    const old = snapshot
    root = engine.getTree()
    snapshot = inspectTableOfContentsUpdate(root, navId, opts)
    if (snapshot) {
      const availableIds = new Set(snapshot.headings.filter((h) => h.available).map((h) => h.id))
      const choices = new Set([...selected].filter((id) => availableIds.has(id)))
      for (const id of snapshot.selectedIds) if (!old?.selectedIds.has(id)) choices.add(id)
      const oldOrphans = new Set(old?.rows.filter((row) => !row.headingId).map((row) => row.rowId))
      const remaining = snapshot.rows.filter(
        (row) => !row.headingId && (!oldOrphans.has(row.rowId) || orphans.has(row.rowId)),
      )
      selected = choices
      follow = new Set([...follow].filter((id) => availableIds.has(id)))
      orphans = new Set(remaining.map((row) => row.rowId))
    }
    review = undefined
    stale = false
    limit = pageSize
    problem = undefined
    if (!editing) buildReview()
    render()
    body.scrollTop = 0
    ;(editing && snapshot ? search : status.hidden ? subject : status).focus()
  }
  function updateStatus() {
    const note = stale ? t('stale') : !snapshot ? t('unavailable') : problem
    status.textContent = note ?? ''
    status.hidden = !note
  }
  function updateSummary() {
    if (!snapshot) {
      summary.hidden = true
      return
    }
    summary.hidden = false
    if (editing) {
      summary.textContent = t('selected', { n: selected.size + orphans.size })
      previewButton.disabled = !selected.size && !orphans.size
    } else {
      const more = snapshot.headings.filter((h) => h.available && !selected.has(h.id)).length
      const differences = review
        ? displayChanges(review).filter(
            (change) => change.kind !== 'custom' && change.kind !== 'unmatched',
          ).length
        : 0
      const unresolved = orphans.size
      const summaryText = review
        ? review.changed
          ? t('difference', { n: differences })
          : unresolved
            ? ''
            : t('unchanged')
        : ''
      summary.textContent = [
        summaryText,
        unresolved ? t('unmatchedCount', { n: unresolved }) : '',
        more ? t('optional', { n: more }) : '',
      ]
        .filter(Boolean)
        .join(' · ')
    }
  }
  function checkbox(
    key: 'tocUpdateId' | 'tocUpdateOrphan' | 'tocUpdateFollow',
    id: string,
    checked: boolean,
    text: string,
    set: Set<string>,
  ) {
    const label = doc.createElement('label'),
      box = doc.createElement('input'),
      caption = doc.createElement('span')
    label.className = 'sigil-toc-row'
    box.type = 'checkbox'
    box.dataset[key] = id
    box.checked = checked
    caption.textContent = text
    label.append(box, caption)
    box.addEventListener('change', () => {
      if (!available() || !editing || stale || !box.isConnected || box.disabled) return
      if (box.checked) set.add(id)
      else set.delete(id)
      problem = undefined
      updateStatus()
      updateSummary()
    })
    return { label, box, caption }
  }
  function renderChoices() {
    if (!snapshot) return 0
    const terms = normalizeSearchText(search.value).split(' ').filter(Boolean)
    const matches = (values: string[]) => {
      const value = normalizeSearchText(values.join(' '))
      return terms.every((term) => value.includes(term))
    }
    const nodes = doc.createDocumentFragment()
    let total = 0
    const existing = new Map(
      snapshot.rows.filter((row) => row.headingId).map((row) => [row.headingId, row]),
    )
    for (const h of snapshot.headings) {
      const row = existing.get(h.id)
      const text = 'H' + h.level + ' ' + h.title
      const detail = [
        h.section,
        h.devices.length < 3 ? h.devices.map((device) => t(device)).join(' / ') : '',
        !h.available ? t('locked') : row ? '' : t('include'),
      ].filter(Boolean)
      if (row?.custom || row?.formatted) detail.push(t('menuLabel', { label: row.label }))
      if (row?.formatted) detail.push(t('formatted'))
      if (!matches([text, ...detail]) || ++total > limit) continue
      const li = doc.createElement('li'),
        c = checkbox('tocUpdateId', h.id, selected.has(h.id), text, selected)
      const primary = doc.createElement('strong')
      highlightSearchText(primary, searchExcerpt(text, terms), terms)
      c.caption.replaceChildren(primary)
      if (detail.length) {
        const note = doc.createElement('small'),
          text = detail.join(' · ')
        highlightSearchText(note, searchExcerpt(text, terms), terms)
        c.caption.append(note)
      }
      c.box.disabled = !h.available
      li.tabIndex = -1
      li.append(c.label)
      if (row?.custom && !row.formatted) {
        const mode = checkbox('tocUpdateFollow', h.id, follow.has(h.id), t('follow'), follow)
        mode.label.classList.add('sigil-toc-follow')
        mode.box.setAttribute(
          'aria-label',
          [t('follow'), h.title, h.section].filter(Boolean).join(' · '),
        )
        mode.box.disabled = !c.box.checked || c.box.disabled
        c.box.addEventListener('change', () => {
          mode.box.disabled = !c.box.checked || c.box.disabled
        })
        li.append(mode.label)
      }
      nodes.append(li)
    }
    for (const row of snapshot.rows) {
      if (row.headingId || !matches([row.label, row.fragment, t('orphan')]) || ++total > limit)
        continue
      const li = doc.createElement('li'),
        c = checkbox('tocUpdateOrphan', row.rowId, orphans.has(row.rowId), row.label, orphans)
      const detail = doc.createElement('small')
      detail.textContent = [t('orphan'), row.fragment].filter(Boolean).join(' · ')
      c.caption.append(detail)
      li.append(c.label)
      li.tabIndex = -1
      nodes.append(li)
    }
    if (!total) {
      const li = doc.createElement('li')
      li.textContent = t('noMatches')
      nodes.append(li)
    }
    list.replaceChildren(nodes)
    return total
  }
  function deviceNames(value: string) {
    return value
      .split(',')
      .map((word) => word.trim())
      .map((word) =>
        ['desktop', 'tablet', 'mobile'].includes(word) ? t(word as ResponsiveDevice) : word,
      )
      .join(' / ')
  }
  function displayChanges(plan: Review) {
    const changes: (Omit<Review['changes'][number], 'kind'> & {
      kind: Review['changes'][number]['kind'] | 'follow' | 'anchor' | 'unmatched'
    })[] = []
    for (const row of snapshot?.rows ?? [])
      if (!row.headingId && orphans.has(row.rowId))
        changes.push({ kind: 'unmatched', rowId: row.rowId })
    changes.push(...plan.changes)
    const rowsByHeading = new Map(snapshot?.rows.map((row) => [row.headingId, row]))
    for (const entry of plan.entries) {
      const row = rowsByHeading.get(entry.id)
      if (row?.custom && !row.formatted && follow.has(entry.id))
        changes.push({
          kind: 'follow',
          rowId: row.rowId,
          headingId: entry.id,
          after: entry.linkText,
        })
      if (entry.newAnchor)
        changes.push({
          kind: 'anchor',
          rowId: row?.rowId ?? entry.id,
          headingId: entry.id,
          after: '#' + entry.anchorName,
        })
    }
    return changes
  }
  function renderReader() {
    if (!review || !reader.open || reader.hidden) return
    const device = viewport.value as ResponsiveDevice
    const nav = review.nav
    const list = nav.children![1]!
    const parents = [...findComponentPath(review.root, nav.id).slice(0, -1), nav, list]
    const visibility = parents.reduce<SummaryVisibility>(
      (active, node) => reviewVisibility(node, active, device),
      { devices: [device], textDevices: [device] },
    )
    const entries = review.entries.filter((entry, index) => {
      if (!entry.devices.includes(device) || !visibility.devices.length) return false
      const row = list.children![index]!,
        link = row.children![0]!
      return (
        reviewVisibility(link, reviewVisibility(row, visibility, device), device).textDevices
          .length > 0
      )
    })
    const rows = new Map(
      snapshot?.rows.filter((row) => !row.headingId).map((row) => [row.rowId, row]),
    )
    const nodes = doc.createDocumentFragment()
    for (const entry of entries.slice(0, readerLimit)) {
      const li = doc.createElement('li'),
        name = doc.createElement('strong'),
        href = doc.createElement('small')
      name.textContent =
        entry.linkVariants?.find((variant) => variant.devices.includes(device))?.linkText ??
        rows.get(entry.id)?.labels[device] ??
        entry.linkText
      li.tabIndex = -1
      li.dataset.tocUpdateEntry = entry.id
      li.style.paddingInlineStart = entry.indent * 10 + 'px'
      href.textContent =
        !rows.has(entry.id) && entry.fragment.startsWith('#')
          ? '#' + entry.anchorName
          : entry.fragment
      href.title = entry.fragment
      li.append(name, href)
      nodes.append(li)
    }
    readerList.replaceChildren(nodes)
    readerEmpty.textContent = t('noneVisible')
    readerEmpty.hidden = !!entries.length
    readerMore.hidden = readerLimit >= entries.length
    readerMore.textContent = t('more', {
      shown: Math.min(entries.length, readerLimit),
      total: entries.length,
    })
  }
  function renderChanges() {
    if (!review || !snapshot) {
      list.replaceChildren()
      return 0
    }
    const nodes = doc.createDocumentFragment()
    const entries = new Map(review.entries.map((entry) => [entry.id, entry]))
    const previous = new Map(snapshot.rows.map((row) => [row.rowId, row]))
    const changes = displayChanges(review)
    for (const change of changes.slice(0, limit)) {
      const li = doc.createElement('li'),
        name = doc.createElement('strong'),
        meta = doc.createElement('small'),
        diff = doc.createElement('p')
      const target = change.headingId ? entries.get(change.headingId) : undefined
      li.dataset.tocUpdateChange = change.kind
      li.dataset.tocUpdateRow = change.rowId
      if (change.headingId) li.dataset.tocUpdateHeading = change.headingId
      li.tabIndex = -1
      meta.textContent = [t(change.kind), target?.section, change.device ? t(change.device) : '']
        .filter(Boolean)
        .join(' · ')
      name.textContent =
        change.rowId === review.nav.id
          ? review.title
          : (target?.linkText ??
            previous.get(change.rowId)?.label ??
            change.after ??
            change.before ??
            '')
      li.append(meta)
      if (change.kind !== 'renamed') li.append(name)
      if (change.kind === 'unmatched') {
        const row = previous.get(change.rowId)!
        const url = doc.createElement('small'),
          exclude = action('exclude', () => {
            if (stale || editing || !orphans.has(row.rowId)) return
            orphans.delete(row.rowId)
            if ((!selected.size && !orphans.size) || !buildReview()) {
              editing = true
              problem ||= !selected.size && !orphans.size ? t('empty') : undefined
              search.value = ''
              limit = pageSize
              render()
              search.focus()
            } else {
              render()
              subject.focus()
            }
          })
        url.textContent = row.fragment
        exclude.disabled = stale
        exclude.textContent = t('exclude')
        exclude.setAttribute('aria-label', t('exclude') + ' · ' + row.label)
        li.append(url, exclude)
      } else if (change.kind !== 'added' && change.kind !== 'removed' && change.kind !== 'custom') {
        if (change.before !== undefined) {
          const old = doc.createElement('del')
          old.textContent = change.kind === 'devices' ? deviceNames(change.before) : change.before
          old.setAttribute('aria-label', t('before') + ' · ' + old.textContent)
          diff.append(old)
        }
        if (change.before !== undefined && change.after !== undefined) {
          const arrow = doc.createElement('span')
          arrow.textContent = '→'
          arrow.setAttribute('aria-hidden', 'true')
          diff.append(arrow)
        }
        if (change.after !== undefined) {
          const next = doc.createElement('ins')
          next.textContent = change.kind === 'devices' ? deviceNames(change.after) : change.after
          next.setAttribute('aria-label', t('after') + ' · ' + next.textContent)
          diff.append(next)
        }
        li.append(diff)
      } else if (change.kind === 'added' || change.kind === 'removed') {
        const fragment = target?.fragment ?? previous.get(change.rowId)?.fragment
        if (fragment) {
          const small = doc.createElement('small')
          small.textContent =
            target && fragment.startsWith('#') ? '#' + target.anchorName : fragment
          small.title = fragment
          li.append(small)
        }
      }
      nodes.append(li)
    }
    list.replaceChildren(nodes)
    return changes.length
  }
  function renderList() {
    const total = editing ? renderChoices() : renderChanges()
    moreButton.hidden = stale || total <= limit
    moreButton.textContent = t('more', { shown: Math.min(total, limit), total })
  }
  function render() {
    title.textContent = t('title')
    subject.textContent = snapshot?.title ?? ''
    subject.hidden = !snapshot
    searchLabel.textContent = t('search')
    for (const button of [closeButton, chooseButton, previewButton, refreshButton, applyButton])
      button.textContent = t(button.dataset.tocUpdateAction as keyof typeof copy)
    searchField.hidden = !snapshot || !editing || stale
    chooseButton.hidden = !snapshot || editing || stale
    previewButton.hidden = !snapshot || !editing || stale
    refreshButton.hidden = !stale
    applyButton.hidden = !snapshot || editing || stale
    applyButton.disabled = !review?.changed
    reader.hidden = editing || !review || stale
    if (reader.hidden) {
      reader.open = false
      readerLimit = pageSize
    }
    readerSummary.textContent = t('reader')
    viewportLabel.textContent = t('device')
    for (const opt of viewport.options) opt.textContent = t(opt.value as ResponsiveDevice)
    renderReader()
    list.hidden = !snapshot || (editing && stale)
    if (snapshot) renderList()
    else moreButton.hidden = true
    updateSummary()
    updateStatus()
  }
  function markStale() {
    if (stale || closed) return
    stale = true
    const moved = body.contains(doc.activeElement) || footer.contains(doc.activeElement)
    render()
    if (moved) refreshButton.focus()
  }
  function applyReview() {
    if (!review?.changed || editing || stale) return
    if (root !== engine.getTree()) {
      markStale()
      return
    }
    const plan = review
    busy = true
    try {
      const result = applyTableOfContentsUpdate(engine, plan, {
        ...opts,
        keepOrphans: orphans,
        useHeadingLabels: follow,
        canApply: () => available() && !stale && review === plan,
      })
      if (closed) return
      if (result === 'applied') {
        finish('done')
        opts.onUpdated?.(navId)
      } else if (result === 'stale') markStale()
      else if (result === 'unchanged') refresh()
      else {
        problem = t('unavailable')
        review = undefined
        render()
        status.focus()
      }
    } catch {
      problem = t('failed')
      review = undefined
      render()
      status.focus()
    } finally {
      busy = false
    }
  }
  function filtered() {
    limit = pageSize
    renderList()
  }
  search.addEventListener('input', () => {
    if (!composing) filtered()
  })
  dialog.addEventListener('compositionstart', () => {
    composing = true
  })
  dialog.addEventListener('compositionend', (event) => {
    composing = false
    if (event.target === search) filtered()
  })
  const unsub = engine.subscribe((event) => {
    if (
      !closed &&
      !busy &&
      event.type !== 'selection' &&
      event.type !== 'history' &&
      engine.getTree() !== root
    )
      markStale()
  })
  const unsubLocale = subscribeLocale(i18n, () => {
    render()
  })
  function finish(reason: 'done' | 'dismiss') {
    if (closed) return
    closed = true
    unsub()
    unsubLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (trigger?.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
    opts.onClose?.(reason)
  }
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (!composing) finish('done')
  })
  dialog.addEventListener('close', () => finish('done'))
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return
    const r = dialog.getBoundingClientRect()
    if (
      event.clientX < r.left ||
      event.clientX > r.right ||
      event.clientY < r.top ||
      event.clientY > r.bottom
    )
      finish('done')
  })
  dialog.addEventListener('keydown', (event) => {
    if (composing || event.isComposing || event.keyCode === 229 || event.defaultPrevented) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      finish('done')
    } else if (event.key === 'ArrowDown' && event.target === search) {
      const first = list.querySelector<HTMLInputElement>('input:not([disabled])')
      if (first) {
        event.preventDefault()
        first.focus()
      }
    } else if (event.key === 'Tab') {
      const stops = [
        ...dialog.querySelectorAll<HTMLElement>(':is(button,input,select,summary):not([disabled])'),
      ].filter(
        (el) =>
          !el.closest('[hidden],[inert]') &&
          (!el.closest('details:not([open])') || el === readerSummary),
      )
      if (event.shiftKey && doc.activeElement === stops[0]) {
        event.preventDefault()
        stops.at(-1)?.focus()
      } else if (!event.shiftKey && doc.activeElement === stops.at(-1)) {
        event.preventDefault()
        stops[0]?.focus()
      }
    }
  })
  dialog.showModal()
  buildReview()
  if (!closed) {
    render()
    title.focus()
  }
  return { close: () => finish('dismiss') }
}
