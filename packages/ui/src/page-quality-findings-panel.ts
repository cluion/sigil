import type { ComponentNode, ResponsiveDevice, RichTextResolver } from '@cluion/sigil-core'
import {
  comparePageQualityFindings,
  pageQualityChecks,
  pageQualityFindingIdentity,
  type PageQualityCheck,
  type PageQualityFinding,
  type PageQualityReportRow,
} from './page-quality-findings.js'
import { normalizeSearchText } from './search-excerpt.js'
import { indexPageQualitySections } from './page-quality-sections.js'
import {
  pageQualityReviewFilters,
  type PageQualityReviewFilter,
  type pageQualityReviewState,
} from './page-quality-review-state.js'

const copy = {
  searchFindings: ['搜尋問題', 'Search findings'],
  searchHint: ['元件、區段或問題', 'Element, section or finding'],
  checkFilter: ['檢查類型', 'Check type'],
  allChecks: ['所有檢查類型', 'All check types'],
  sectionFilter: ['檢查區段', 'Page section'],
  allSections: ['所有區段', 'All sections'],
  unavailableSection: ['區段已移除', 'Section was removed'],
  visibleOn: ['顯示於{devices}', 'Visible on {devices}'],
  findingCount: ['共 {count} 筆問題', 'Findings: {count}'],
  showingFindings: ['顯示 {shown}／{count} 筆問題', 'Showing {shown} of {count} findings'],
  noMatches: ['找不到符合的問題。', 'No matching findings.'],
  loadFindings: ['顯示更多問題', 'Show more findings'],
  previewFinding: ['預覽位置', 'Preview location'],
  previewShort: ['預覽', 'Preview'],
  trackFindings: ['追蹤修正', 'Track fixes'],
  stopTracking: ['結束追蹤', 'Stop tracking'],
  changes: ['修正變化', 'Finding changes'],
  current: ['目前問題', 'Current'],
  added: ['新增問題', 'New'],
  resolved: ['已排除', 'Resolved'],
  reviewFilter: ['檢視狀態', 'Review status'],
  reviewAll: ['所有檢視狀態', 'All review statuses'],
  reviewPending: ['待檢視', 'Pending review'],
  reviewDone: ['已檢視', 'Reviewed'],
  reviewMark: ['已檢視 · {name}', 'Reviewed · {name}'],
  reviewPartial: ['已檢視 {checked}／{total} 個裝置', 'Reviewed on {checked} of {total} devices'],
  downloadDetails: ['下載明細 TSV', 'Download details TSV'],
  downloadComparison: ['下載對照 TSV', 'Download comparison TSV'],
  comparisonScope: [
    '包含目前搜尋、類型、區段與裝置範圍內的三種修正狀態。',
    'Includes all three change statuses within the current search, type, section, and device scope.',
  ],
  detailsDownloaded: ['已開始下載 {count} 筆明細。', 'Download started. Rows: {count}.'],
  detailsDownloadFailed: [
    '無法下載明細，請再試一次。',
    'Could not download the details. Try again.',
  ],
} as const

const batchSize = 24
const views = ['current', 'added', 'resolved'] as const
const comparisonViews = ['added', 'resolved', 'remaining'] as const
type FindingsView = (typeof views)[number]

export interface PageQualityFindingsPoint {
  query: string
  limit: number
  active?: string
  baseline?: ComponentNode
  view?: FindingsView
  check?: PageQualityCheck
  section?: string
  reviewFilter?: PageQualityReviewFilter
}

export interface PageQualityPreviewEntry {
  finding: PageQualityFinding
  point: PageQualityFindingsPoint
}

export function pageQualityFindingKey(finding: PageQualityFinding) {
  return JSON.stringify([pageQualityFindingIdentity(finding), finding.devices])
}

export function matchPageQualityFinding(
  query: string,
  checkLabel: (check: PageQualityCheck) => string,
  deviceLabel: (device: ResponsiveDevice) => string,
) {
  const terms = normalizeSearchText(query).split(' ').filter(Boolean)
  return ({ check, id, label, context, devices, detail }: PageQualityFinding) => {
    if (!terms.length) return true
    const text = normalizeSearchText(
      [id, label, context, detail, checkLabel(check), ...devices.map(deviceLabel)].join(' '),
    )
    return terms.every((term) => text.includes(term))
  }
}

export function createPageQualityFindingsPanel(options: {
  doc: Document
  text(key: keyof typeof copy, labels: readonly [string, string]): string
  checkLabel(check: PageQualityCheck): string
  deviceLabel(device: ResponsiveDevice): string
  sectionLabel(node: ComponentNode): string
  richText?: Pick<RichTextResolver, 'supports'>
  readRoot(): ComponentNode
  inspect(root: ComponentNode): readonly PageQualityFinding[]
  reviewState(): ReturnType<typeof pageQualityReviewState>
  download(rows: readonly PageQualityReportRow[], comparison: boolean): boolean
  visit?: (
    finding: PageQualityFinding,
    point: PageQualityFindingsPoint,
    candidates: readonly PageQualityPreviewEntry[],
  ) => void
  preview?: (
    entries: readonly PageQualityPreviewEntry[],
    selected: number,
    candidates: readonly PageQualityPreviewEntry[],
  ) => void
  resume?: PageQualityFindingsPoint
}) {
  const { doc, checkLabel, deviceLabel, visit, preview, resume } = options
  const t = (key: keyof typeof copy) => options.text(key, copy[key])
  const element = doc.createElement('section')
  element.className = 'sigil-quality-findings'
  element.hidden = true
  const search = doc.createElement('input')
  search.type = 'search'
  search.value = resume?.query ?? ''
  const controls = doc.createElement('div')
  controls.className = 'sigil-quality-finding-controls'
  const checkSelect = doc.createElement('select')
  checkSelect.className = 'sigil-quality-check-filter'
  const allChecks = doc.createElement('option')
  allChecks.value = ''
  checkSelect.append(allChecks)
  const checkChoices = pageQualityChecks.map((check) => {
    const option = doc.createElement('option')
    option.value = check
    checkSelect.append(option)
    return { check, option }
  })
  const track = doc.createElement('button')
  track.type = 'button'
  const changes = doc.createElement('select')
  const choices = views.map((view) => {
    const option = doc.createElement('option')
    option.value = view
    changes.append(option)
    return { view, option }
  })
  const sectionSelect = doc.createElement('select')
  sectionSelect.className = 'sigil-quality-section-filter'
  const reviewSelect = doc.createElement('select')
  const reviewChoices = pageQualityReviewFilters.map((filter) => {
    const option = doc.createElement('option')
    option.value = filter
    reviewSelect.append(option)
    return { filter, option }
  })
  const filters = doc.createElement('div')
  filters.className = 'sigil-quality-finding-filters'
  filters.append(checkSelect, sectionSelect)
  controls.append(filters, reviewSelect, track, changes)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const resultsHeader = doc.createElement('div')
  resultsHeader.className = 'sigil-quality-results-header'
  const download = doc.createElement('button')
  download.type = 'button'
  const downloadStatus = doc.createElement('p')
  downloadStatus.setAttribute('role', 'status')
  downloadStatus.hidden = true
  resultsHeader.append(status, download)
  const list = doc.createElement('ul')
  list.setAttribute('role', 'list')
  const more = doc.createElement('button')
  more.type = 'button'
  element.append(search, controls, resultsHeader, downloadStatus, list, more)

  let limit = Math.max(batchSize, resume?.limit ?? batchSize)
  let baseline = resume?.baseline
  let view: FindingsView = baseline ? (resume?.view ?? 'current') : 'current'
  let reviewFilter: PageQualityReviewFilter = resume?.reviewFilter ?? 'all'
  let check = resume?.check
  let section = resume?.section
  let findings: readonly PageQualityFinding[] = []
  let scope: ResponsiveDevice | undefined
  let locale = ''
  let baselineCache:
    { root: ComponentNode; locale: string; rows: readonly PageQualityFinding[] } | undefined
  let scoped: Record<FindingsView | 'remaining', readonly PageQualityFinding[]> = {
    current: [],
    added: [],
    resolved: [],
    remaining: [],
  }
  let buttons = new Map<string, HTMLButtonElement>()
  let previewButtons = new Map<string, HTMLButtonElement>()
  let markControls = new Map<string, HTMLInputElement>()
  let downloadMessage: number | 'failed' | undefined
  const sectionIndexes = new WeakMap<ComponentNode, ReturnType<typeof indexPageQualitySections>>()
  let sectionOptionsKey = ''

  function indexSectionTree(tree: ComponentNode) {
    let index = sectionIndexes.get(tree)
    if (!index) {
      index = indexPageQualitySections(tree, options.richText)
      sectionIndexes.set(tree, index)
    }
    return index
  }

  function sectionsFor(state: keyof typeof scoped) {
    return indexSectionTree(state === 'resolved' && baseline ? baseline : options.readRoot())
  }

  function withinSection(state: keyof typeof scoped, candidates = scoped[state]) {
    if (!section) return candidates
    const selected = section
    const index = sectionsFor(state)
    return candidates.filter(({ id }) => index.includes(selected, id))
  }

  function renderSections(candidates: readonly PageQualityFinding[]) {
    const index = sectionsFor(view)
    const counts = new Map<string, number>()
    for (const { id } of candidates) {
      for (const parent of index.containing(id)) counts.set(parent, (counts.get(parent) ?? 0) + 1)
    }
    if (section && !counts.has(section)) counts.set(section, 0)

    sectionSelect.setAttribute('aria-label', t('sectionFilter'))
    if (!counts.size) {
      if (doc.activeElement === sectionSelect) search.focus({ preventScroll: true })
      sectionSelect.hidden = true
      return
    }
    sectionSelect.hidden = false
    const rows = [...counts].map(([id, count]) => ({
      id,
      count,
      label:
        index.label(id, options.sectionLabel) ||
        sectionsFor('current').label(id, options.sectionLabel) ||
        (baseline && sectionsFor('resolved').label(id, options.sectionLabel)) ||
        t('unavailableSection'),
      order: index.read(id)?.order ?? Number.MAX_SAFE_INTEGER,
    }))
    const names = new Map<string, number>()
    for (const { label } of rows) names.set(label, (names.get(label) ?? 0) + 1)
    rows.sort((a, b) => a.order - b.order)
    const entries = [
      { id: '', caption: `${t('allSections')} · ${candidates.length}` },
      ...rows.map(({ id, label, count }) => ({
        id,
        caption: `${label}${(names.get(label) ?? 0) > 1 ? ` · ${id}` : ''} · ${count}`,
      })),
    ]
    const key = JSON.stringify(entries)
    if (key !== sectionOptionsKey) {
      sectionOptionsKey = key
      sectionSelect.replaceChildren(
        ...entries.map(({ id, caption }) => {
          const option = doc.createElement('option')
          option.value = id
          option.textContent = caption
          return option
        }),
      )
    }
    sectionSelect.value = section ?? ''
    sectionSelect.title = sectionSelect.selectedOptions[0]?.textContent ?? ''
  }

  function updateScope() {
    const device = scope
    const restrict = (rows: readonly PageQualityFinding[]) =>
      device || check
        ? rows.filter(
            (row) => (!device || row.devices.includes(device)) && (!check || row.check === check),
          )
        : rows
    if (baseline && (baselineCache?.root !== baseline || baselineCache.locale !== locale)) {
      baselineCache = { root: baseline, locale, rows: options.inspect(baseline) }
    }
    const difference = baselineCache && comparePageQualityFindings(baselineCache.rows, findings)
    scoped = {
      current: restrict(findings),
      added: restrict(difference?.added ?? []),
      resolved: restrict(difference?.resolved ?? []),
      remaining: restrict(difference?.remaining ?? []),
    }
  }

  function searchMatches() {
    return matchPageQualityFinding(search.value, checkLabel, deviceLabel)
  }

  function matchesReview(finding: PageQualityFinding) {
    return view === 'resolved' || options.reviewState().matches(finding, reviewFilter, scope)
  }

  function renderDownloadMessage() {
    downloadStatus.hidden = downloadMessage === undefined
    const message =
      downloadMessage === 'failed'
        ? t('detailsDownloadFailed')
        : downloadMessage === undefined
          ? ''
          : t('detailsDownloaded').replace('{count}', String(downloadMessage))
    if (downloadStatus.textContent !== message) downloadStatus.textContent = message
  }

  function render() {
    if (element.hidden) return
    const active = doc.activeElement
    const matches = searchMatches()
    const candidates = scoped[view].filter(matches)
    renderSections(candidates)
    const inSection = withinSection(view, candidates)
    const matched = inSection.filter(matchesReview)
    const previous = Array.from(buttons).find(([, button]) => button === active)?.[0]
    const previousPreview = Array.from(previewButtons).find(([, button]) => button === active)?.[0]
    const previousMark = Array.from(markControls).findIndex(([, input]) => input === active)
    const markKey = previousMark < 0 ? undefined : Array.from(markControls.keys())[previousMark]
    search.setAttribute('aria-label', t('searchFindings'))
    search.placeholder = t('searchHint')
    checkSelect.setAttribute('aria-label', t('checkFilter'))
    allChecks.textContent = t('allChecks')
    for (const { check, option } of checkChoices) option.textContent = checkLabel(check)
    checkSelect.value = check ?? ''
    reviewSelect.hidden = view === 'resolved'
    reviewSelect.setAttribute('aria-label', t('reviewFilter'))
    if (!reviewSelect.hidden) {
      const reviewed = inSection.filter((row) =>
        options.reviewState().matches(row, 'reviewed', scope),
      ).length
      for (const { filter, option } of reviewChoices) {
        option.textContent =
          filter === 'all'
            ? t('reviewAll')
            : filter === 'reviewed'
              ? `${t('reviewDone')} · ${reviewed}`
              : `${t('reviewPending')} · ${inSection.length - reviewed}`
      }
      reviewSelect.value = reviewFilter
    }
    more.textContent = t('loadFindings')
    track.textContent = t(baseline ? 'stopTracking' : 'trackFindings')
    changes.hidden = !baseline
    changes.setAttribute('aria-label', t('changes'))
    for (const { view, option } of choices)
      option.textContent = `${t(view)} · ${withinSection(view).length}`
    changes.value = view
    const message = matched.length
      ? t(matched.length > limit ? 'showingFindings' : 'findingCount')
          .replace('{shown}', String(limit))
          .replace('{count}', String(matched.length))
      : t('noMatches')
    if (status.textContent !== message) status.textContent = message
    download.textContent = t(baseline ? 'downloadComparison' : 'downloadDetails')
    if (baseline) {
      download.title = t('comparisonScope')
      download.setAttribute('aria-description', download.title)
    } else {
      download.removeAttribute('title')
      download.removeAttribute('aria-description')
    }
    download.disabled = baseline
      ? !comparisonViews.some((state) => withinSection(state).some(matches))
      : !matched.length
    renderDownloadMessage()
    buttons = new Map()
    previewButtons = new Map()
    markControls = new Map()
    const point = (finding: PageQualityFinding, index: number): PageQualityFindingsPoint => ({
      query: search.value,
      limit: Math.max(limit, (Math.floor(index / batchSize) + 1) * batchSize),
      active: pageQualityFindingKey(finding),
      baseline,
      view,
      check,
      section,
      reviewFilter,
    })
    const canPreview = (finding: PageQualityFinding) =>
      !!preview && view !== 'resolved' && (finding.locateOn ?? finding.devices).length > 0
    const canVisit = (finding: PageQualityFinding) =>
      !!visit && view !== 'resolved' && (finding.locateOn?.length !== 0 || !!finding.action)
    const visitCandidates = () =>
      matched.flatMap((finding, index) =>
        canVisit(finding) ? [{ finding, point: point(finding, index) }] : [],
      )
    list.replaceChildren(
      ...matched.slice(0, limit).map((finding, index) => {
        const row = doc.createElement('li')
        const label = doc.createElement('strong')
        label.textContent = finding.label || finding.id
        const description = doc.createElement('span')
        description.className = 'sigil-quality-description'
        const detail = doc.createElement('span')
        detail.textContent = finding.detail
        const context = doc.createElement('span')
        const suffix = ' › ' + label.textContent
        const parentPath = finding.context.endsWith(suffix)
          ? finding.context.slice(0, -suffix.length)
          : finding.context
        const { locateOn } = finding
        const deviceNames = (locateOn ?? finding.devices).map(deviceLabel).join(' / ')
        const devices = locateOn?.length
          ? t('visibleOn').replace('{devices}', () => deviceNames)
          : deviceNames
        context.textContent = [check ? '' : checkLabel(finding.check), parentPath, devices]
          .filter(Boolean)
          .join(' · ')
        description.append(detail, context)
        const key = pageQualityFindingKey(finding)
        if (!canVisit(finding)) {
          const note = doc.createElement('div')
          note.className = 'sigil-quality-finding-note'
          note.append(label, description)
          row.append(note)
        } else {
          const button = doc.createElement('button')
          const block = doc.createElement('span')
          button.type = 'button'
          button.className = 'sigil-quality-row'
          button.setAttribute(
            'aria-label',
            [label.textContent, finding.detail, context.textContent].join(' · '),
          )
          button.addEventListener('click', () =>
            visit?.(finding, point(finding, index), visitCandidates()),
          )
          buttons.set(key, button)
          block.append(label, description)
          button.append(block)
          row.append(button)
        }
        const actions = doc.createElement('div')
        actions.className = 'sigil-quality-finding-actions'
        if (canPreview(finding)) {
          const button = doc.createElement('button')
          button.type = 'button'
          button.className = 'sigil-quality-preview-trigger'
          const fullLabel = t('previewFinding')
          const full = doc.createElement('span')
          full.className = 'sigil-quality-preview-full'
          full.textContent = fullLabel
          const short = doc.createElement('span')
          short.className = 'sigil-quality-preview-short'
          short.textContent = t('previewShort')
          button.append(full, short)
          button.setAttribute('aria-label', `${fullLabel} · ${label.textContent}`)
          button.setAttribute('aria-haspopup', 'dialog')
          button.addEventListener('click', () => {
            const entries = matched.flatMap((candidate, i) =>
              canPreview(candidate) ? [{ finding: candidate, point: point(candidate, i) }] : [],
            )
            const selected = entries.findIndex((entry) => entry.point.active === key)
            if (selected >= 0) preview?.(entries, selected, visitCandidates())
          })
          previewButtons.set(key, button)
          actions.append(button)
        }
        if (view !== 'resolved') {
          const review = options.reviewState()
          const count = review.reviewedCount(finding, scope)
          const total = scope ? 1 : finding.devices.length
          const mark = doc.createElement('label')
          mark.className = 'sigil-quality-review-mark'
          const input = doc.createElement('input')
          input.type = 'checkbox'
          input.checked = total > 0 && count === total
          input.indeterminate = count > 0 && count < total
          input.setAttribute(
            'aria-label',
            t('reviewMark').replace('{name}', () => finding.label || finding.id),
          )
          const partial = input.indeterminate
            ? t('reviewPartial')
                .replace('{checked}', String(count))
                .replace('{total}', String(total))
            : ''
          input.setAttribute(
            'aria-description',
            [finding.detail, partial].filter(Boolean).join(' · '),
          )
          input.addEventListener('change', () => {
            review.set(finding, input.checked, scope)
            downloadMessage = undefined
            render()
          })
          mark.append(input, t('reviewDone'))
          markControls.set(key, input)
          actions.append(mark)
        }
        if (actions.childElementCount) {
          row.className = 'sigil-quality-finding-with-actions'
          row.append(actions)
        }
        return row
      }),
    )
    more.hidden = matched.length <= limit
    if (previous) (buttons.get(previous) ?? search).focus({ preventScroll: true })
    else if (previousPreview)
      (previewButtons.get(previousPreview) ?? search).focus({ preventScroll: true })
    else if (markKey) {
      const controls = [...markControls.values()]
      ;(
        markControls.get(markKey) ??
        controls[Math.min(previousMark, controls.length - 1)] ??
        reviewSelect
      ).focus()
    } else if (active === download && download.disabled) search.focus({ preventScroll: true })
    else if (active === more && more.hidden) search.focus()
  }

  function query() {
    limit = batchSize
    downloadMessage = undefined
    render()
  }
  function setCheck(next?: PageQualityCheck, fromOverview = false) {
    if (check === next && !fromOverview) return
    check = next
    if (fromOverview) {
      search.value = ''
      view = 'current'
      section = undefined
    }
    updateScope()
    query()
  }
  download.addEventListener('click', () => {
    if (download.disabled || element.hidden) return
    const matches = searchMatches()
    const rows = baseline
      ? comparisonViews.flatMap((change) =>
          withinSection(change)
            .filter(matches)
            .map((finding) => ({ finding, change })),
        )
      : withinSection('current')
          .filter(matches)
          .filter(matchesReview)
          .map((finding) => ({ finding }))
    if (!rows.length) return
    downloadMessage = options.download(rows, !!baseline) ? rows.length : 'failed'
    renderDownloadMessage()
  })
  search.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) query()
  })
  search.addEventListener('compositionend', query)
  checkSelect.addEventListener('change', () =>
    setCheck(pageQualityChecks.find((item) => item === checkSelect.value)),
  )
  sectionSelect.addEventListener('change', () => {
    section = sectionSelect.value || undefined
    query()
  })
  reviewSelect.addEventListener('change', () => {
    reviewFilter = pageQualityReviewFilters.find((item) => item === reviewSelect.value) ?? 'all'
    query()
  })
  track.addEventListener('click', () => {
    baseline = baseline ? undefined : options.readRoot()
    baselineCache = undefined
    view = 'current'
    updateScope()
    query()
  })
  changes.addEventListener('change', () => {
    view = views.find((item) => item === changes.value) ?? 'current'
    query()
  })
  search.addEventListener('keydown', (event) => {
    if (event.isComposing || event.keyCode === 229 || event.key !== 'ArrowDown' || !visit) return
    const first = buttons.values().next().value
    if (!first) return
    event.preventDefault()
    first.focus()
  })
  more.addEventListener('click', () => {
    const firstNew = limit
    limit += batchSize
    render()
    const row = list.children[firstNew] as HTMLElement | undefined
    if (row) {
      const control = row.querySelector('button') ?? row
      if (control === row) control.tabIndex = -1
      control.focus()
    }
  })
  return {
    element,
    setCheck,
    setFindings(
      next: readonly PageQualityFinding[],
      device: ResponsiveDevice | undefined,
      language: string,
    ) {
      findings = next
      options.reviewState().reconcile(next)
      scope = device
      locale = language
      downloadMessage = undefined
      updateScope()
      render()
    },
    focus(key?: string) {
      ;((key && buttons.get(key)) || search).focus()
    },
    focusPreview(point: PageQualityFindingsPoint) {
      if (point.limit > limit) {
        limit = point.limit
        render()
      }
      const key = point.active
      ;((key && (previewButtons.get(key) ?? buttons.get(key))) || search).focus()
    },
  }
}
