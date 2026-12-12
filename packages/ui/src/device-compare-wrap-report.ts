import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { highlightSearchText, normalizeSearchText, searchExcerpt } from './search-excerpt.js'
import { writeTsvRows } from './spreadsheet-tsv.js'
import { formatDeviceReviewText } from './device-compare-review-text.js'
import type {
  createLayoutIssueMarks,
  layoutIssueReviewLabels,
  LayoutIssueReviewFilter,
} from './device-compare-issue-marks.js'
import { formatViewportSize } from './viewport-width.js'
import { matchesViewportTerm, type parseViewportSearch } from './device-compare-viewport-search.js'
import {
  reportLocationText,
  repeatedComponentLocations,
  type ComponentReportLocation,
} from './component-report-location.js'

export const typographyProperties = {
  fontSize: 'font-size',
  lineHeight: 'line-height',
  letterSpacing: 'letter-spacing',
} as const
export const textComparisonMetrics = ['lines', 'fontSize', 'lineHeight', 'letterSpacing'] as const
export type TextComparisonMetric = (typeof textComparisonMetrics)[number]
export type TypographyComparisonMetric = Exclude<TextComparisonMetric, 'lines'>
export type TypographyProperty = (typeof typographyProperties)[TypographyComparisonMetric]
export type TypographyReading = number | 'normal'

export interface TextWrapMeasurement {
  id: string
  name: string
  location?: ComponentReportLocation
  text: string
  lines?: number
  fontSize?: number
  lineHeight?: number
  letterSpacing?: TypographyReading
}

export interface TextWrapPane {
  label: string
  device: string
  width: number
  height?: number
  fixedHeight?: number
  measurements: readonly TextWrapMeasurement[]
}

export interface TextWrapLineSummary {
  lines: number
  lastLine: number
}

interface TextReview<Value> {
  id: string
  name: string
  context?: string
  panes: readonly {
    label: string
    before?: Value
    after?: Value
  }[]
}

export type TextWrapReview = TextReview<TextWrapLineSummary>
export type TypographyReview = TextReview<TypographyReading>

export interface TextDifferenceSelection {
  id: string
  name: string
  context?: string
  index: number
  count: number
  origin?: HTMLButtonElement
  step(direction: -1 | 1): TextDifferenceSelection | undefined
}

const labels = {
  title: ['換行差異', 'Wrapping differences'],
  title_fontSize: ['字級差異', 'Font size differences'],
  title_lineHeight: ['行高差異', 'Line height differences'],
  title_letterSpacing: ['字距差異', 'Letter spacing differences'],
  column: ['元件', 'Component'],
  path: ['元件路徑', 'Component path'],
  first_height: ['第一欄預覽高度 (px)', 'First viewport height (px)'],
  second_height: ['第二欄預覽高度 (px)', 'Second viewport height (px)'],
  layer_position: ['圖層位置 {position}', 'Layer position {position}'],
  single: ['請顯示兩欄預覽以比較換行。', 'Show both previews to compare wrapping.'],
  count: [
    '{count} 個元件的行數不同，共比較 {checked} 個。',
    '{count} of {checked} components wrap differently.',
  ],
  none: ['沒有可在兩欄量測的文字元件。', 'No text components could be measured in both previews.'],
  unchanged: [
    '已比較 {checked} 個元件，兩欄行數都相同。',
    'All {checked} measured components have the same line count.',
  ],
  typography_count: [
    '{count} 個元件有差異，共比較 {checked} 個。',
    '{count} of {checked} measured components differ.',
  ],
  typography_unchanged: [
    '已比較 {checked} 個元件，兩欄數值都相同。',
    'All {checked} measured components have the same value.',
  ],
  line_height_guide: [
    '僅比較兩欄都有像素值的行高。瀏覽器自動行高（normal）會略過。',
    'Compares line heights with a pixel value in both previews. Skips browser-defined line height (normal).',
  ],
  letter_spacing_guide: [
    '自動字距（normal）與固定字距的差異也會列出。',
    'Differences between normal and fixed letter spacing are included.',
  ],
  search_empty: ['沒有符合的換行差異。', 'No matching wrapping differences.'],
  search_count: ['符合搜尋的換行差異：{count}', 'Matching wrapping differences: {count}'],
  typography_search_empty: ['沒有符合的文字排版差異。', 'No matching typography differences.'],
  typography_search_count: [
    '符合搜尋的文字排版差異：{count}',
    'Matching typography differences: {count}',
  ],
  pending_empty: ['沒有符合篩選的待檢視差異。', 'No pending differences match these filters.'],
  reviewed_empty: ['沒有符合篩選的已檢視差異。', 'No reviewed differences match these filters.'],
  lines: ['{count} 行', '{count} lines'],
  line: ['1 行', '1 line'],
  compare: ['比較 {name} 的文字排版', 'Compare typography for {name}'],
  open_typography: ['比較文字排版', 'Compare typography'],
  unavailable: ['目前無法開啟該元件的文字排版。', 'Typography is unavailable for this component.'],
  more: ['再顯示 {count} 筆', 'Show {count} more'],
  id: ['元件 ID', 'Component ID'],
  text: ['內文', 'Text'],
  delta: ['行數差距', 'Line count difference'],
  delta_fontSize: ['字級差距 (px)', 'Font size difference (px)'],
  delta_lineHeight: ['行高差距 (px)', 'Line height difference (px)'],
  delta_letterSpacing: ['字距差距 (px)', 'Letter spacing difference (px)'],
  recheck: ['換行重測結果', 'Wrapping recheck result'],
  recheck_fontSize: ['字級重測結果', 'Font size recheck result'],
  recheck_lineHeight: ['行高重測結果', 'Line height recheck result'],
  recheck_letterSpacing: ['字距重測結果', 'Letter spacing recheck result'],
  applied: ['已套用試排並重測', 'Wrapping applied and remeasured'],
  applied_fontSize: ['已套用字級並重測。', 'Font size applied. Results updated.'],
  applied_lineHeight: ['已套用行高並重測。', 'Line height applied. Results updated.'],
  applied_letterSpacing: ['已套用字距並重測。', 'Letter spacing applied. Results updated.'],
  unmeasured: ['目前無法量測', 'Unable to measure'],
  normal: ['自動', 'Normal'],
  typography_change: ['{before} → {after}', '{before} → {after}'],
  typography_change_label: ['調整前 {before}，調整後 {after}', 'Before {before}, after {after}'],
  difference_now: ['兩欄差距 {after}', 'Difference across previews: {after}'],
  difference_change: [
    '兩欄差距 {before} → {after}',
    'Difference across previews: {before} → {after}',
  ],
  line_change: ['行數 {before} → {after}', 'Lines {before} → {after}'],
  last_line: ['末行寬度 {value}', 'Last line width {value}'],
  record: ['記錄類型', 'Record type'],
  difference: ['差異', 'Difference'],
  review_record: ['重測', 'Recheck'],
  before_first_value: ['第一欄調整前 ({unit})', 'First preview before ({unit})'],
  before_second_value: ['第二欄調整前 ({unit})', 'Second preview before ({unit})'],
  before_difference: ['調整前差距 (px)', 'Previous difference (px)'],
  before_first_lines: ['第一欄調整前行數', 'First preview previous lines'],
  before_first_last: ['第一欄調整前末行寬度 (%)', 'First preview previous last line (%)'],
  first_last: ['第一欄末行寬度 (%)', 'First preview last line (%)'],
  before_second_lines: ['第二欄調整前行數', 'Second preview previous lines'],
  before_second_last: ['第二欄調整前末行寬度 (%)', 'Second preview previous last line (%)'],
  second_last: ['第二欄末行寬度 (%)', 'Second preview last line (%)'],
} as const

export function compareTextWrapping(
  panes: readonly TextWrapPane[],
  metric: TextComparisonMetric = 'lines',
) {
  const [first, second] = panes
  if (!first || !second) return
  const others = new Map(second.measurements.map((entry) => [entry.id, entry]))
  let checked = 0
  const changes = first.measurements.flatMap((item) => {
    const other = others.get(item.id)
    const firstValue = item[metric]
    const secondValue = other?.[metric]
    if (!other || firstValue === undefined || secondValue === undefined) return []
    checked++
    if (firstValue === secondValue) return []
    const copy = normalizeSearchText(
      [item.id, item.name, item.text, other.text, first.label, second.label].join(' '),
    )
    const delta = measuredDifference(firstValue, secondValue)
    return [{ first: item, secondText: other.text, firstValue, secondValue, delta, copy }]
  })
  changes.sort((a, b) => (b.delta ?? -1) - (a.delta ?? -1))
  const repeated = repeatedComponentLocations([...first.measurements, ...second.measurements])
  return { first, second, changes, checked, repeated, metric }
}

type Comparison = NonNullable<ReturnType<typeof compareTextWrapping>>

function measuredDifference(
  first: TypographyReading | undefined,
  second: TypographyReading | undefined,
): number | undefined {
  if (typeof first === 'number' && typeof second === 'number')
    return Number(Math.abs(first - second).toPrecision(12))
}

export function renderTextWrapReport(options: {
  mount: HTMLElement
  i18n?: I18n
  comparison: Comparison | undefined
  review?: TextWrapReview
  typographyReview?: TypographyReview
  searchTerms: ReturnType<typeof parseViewportSearch>
  expandedRows?: number
  onExpandRows?(count: number): void
  reviewProgress?: {
    marks: ReturnType<typeof createLayoutIssueMarks>
    filter: LayoutIssueReviewFilter
    nextIndex?: number
    label(key: keyof typeof layoutIssueReviewLabels): string
    onToggle(index: number, name: string, marked: boolean): void
  }
  onCompare?(
    id: string,
    name: string,
    origin: HTMLButtonElement,
    selection?: TextDifferenceSelection,
  ): boolean
}) {
  const { mount, i18n, comparison, searchTerms, reviewProgress } = options
  const { sizeTerms, textTerms } = searchTerms
  const metric = comparison?.metric ?? 'lines'
  const wraps = metric === 'lines'
  const wrapReview = wraps ? options.review : undefined
  const typographyReview = wraps ? undefined : options.typographyReview
  const review = wrapReview ?? typographyReview
  const doc = mount.ownerDocument
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  const english = /^en(?:-|$)/i.test(locale)
  const t = (key: keyof typeof labels) =>
    uiText(i18n, `device_compare.wrap_${key}`, labels[key][english ? 1 : 0])
  const formatLines = (lines: number) =>
    t(lines === 1 ? 'line' : 'lines').replace('{count}', String(lines))
  const titleKey = wraps ? 'title' : (`title_${metric}` as const)
  const decimal = new Intl.NumberFormat(english ? 'en' : 'zh-TW', { maximumFractionDigits: 6 })
  const formatPixels = (value: number) => decimal.format(value) + '\u00a0px'
  const formatTypography = (value: TypographyReading | undefined) =>
    value === undefined ? t('unmeasured') : value === 'normal' ? t('normal') : formatPixels(value)
  const formatMeasurement = (value: TypographyReading) =>
    wraps && typeof value === 'number' ? formatLines(value) : formatTypography(value)
  const [beforeLeft, beforeRight] = typographyReview?.panes.map(({ before }) => before) ?? []
  const [afterLeft, afterRight] = typographyReview?.panes.map(({ after }) => after) ?? []
  const beforeDifference = measuredDifference(beforeLeft, beforeRight)
  const afterDifference = measuredDifference(afterLeft, afterRight)
  const summary = doc.createElement('p')
  mount.replaceChildren(summary)
  if (!comparison) {
    summary.textContent = t('single')
    return {}
  }
  const { first, second, changes, checked, repeated } = comparison
  const contextFor = (entry: TextWrapMeasurement) =>
    reportLocationText(entry, repeated, (position) =>
      t('layer_position').replace('{position}', position),
    )
  const reviewed =
    review &&
    (first.measurements.find((entry) => entry.id === review.id) ??
      second.measurements.find((entry) => entry.id === review.id))
  const reviewContext = (reviewed && contextFor(reviewed)) ?? review?.context
  const counts = wraps
    ? (['count', 'unchanged'] as const)
    : (['typography_count', 'typography_unchanged'] as const)
  summary.textContent = t(!checked ? 'none' : counts[changes.length ? 0 : 1])
    .replace('{count}', String(changes.length))
    .replace('{checked}', String(checked))
  const includesComparison = sizeTerms.every(
    (term) => matchesViewportTerm(term, first) || matchesViewportTerm(term, second),
  )
  let candidates = includesComparison ? changes : []
  if (textTerms.length) {
    candidates = candidates.filter(({ first: here, copy }) => {
      const searchable = copy + ' ' + normalizeSearchText(contextFor(here) ?? '')
      return textTerms.every((term) => searchable.includes(term))
    })
  }
  const reviewFilter = reviewProgress?.filter ?? 'all'
  const [leftSize, rightSize] = [first, second].map(({ width, fixedHeight }) =>
    JSON.stringify([width, fixedHeight ?? null]),
  )
  const keyPrefix = JSON.stringify(['text', metric, ...[leftSize, rightSize].sort()])
  const reviewKey = (id: string) => keyPrefix + id
  const readingKey = (item: Comparison['changes'][number]) =>
    JSON.stringify(
      [
        JSON.stringify([leftSize, item.firstValue, item.first.text]),
        JSON.stringify([rightSize, item.secondValue, item.secondText]),
      ].sort(),
    )
  const reviewedIds = new Set(
    candidates
      .filter((item) => reviewProgress?.marks.has(reviewKey(item.first.id), () => readingKey(item)))
      .map(({ first }) => first.id),
  )
  const reviewCounts = {
    all: candidates.length,
    pending: candidates.length - reviewedIds.size,
    reviewed: reviewedIds.size,
  }
  const matching =
    reviewFilter === 'all'
      ? candidates
      : candidates.filter(
          ({ first }) => reviewedIds.has(first.id) === (reviewFilter === 'reviewed'),
        )
  const statusLabel = (id: string) =>
    reviewProgress?.label(reviewedIds.has(id) ? 'review_reviewed' : 'review_pending')
  const exportProgress = !!reviewProgress && (reviewFilter !== 'all' || reviewedIds.size > 0)
  const searchStatus = matching.length ? 'search_count' : 'search_empty'
  const found =
    !matching.length && reviewFilter !== 'all'
      ? t(reviewFilter === 'pending' ? 'pending_empty' : 'reviewed_empty')
      : sizeTerms.length || textTerms.length || reviewFilter !== 'all'
        ? t(wraps ? searchStatus : `typography_${searchStatus}`).replace(
            '{count}',
            String(matching.length),
          )
        : ''
  const copyText = (scope: string) => {
    return formatDeviceReviewText(t(titleKey), scope, [
      {
        heading: `${first.label} / ${second.label}`,
        summary: [summary.textContent, found].filter(Boolean).join(' · '),
        findings: matching.map(({ first: here, firstValue, secondValue }) => [
          here.name,
          contextFor(here),
          `${formatMeasurement(firstValue)} → ${formatMeasurement(secondValue)}`,
          exportProgress ? statusLabel(here.id) : undefined,
        ]),
      },
    ])
  }
  const download = () => {
    const unit = metric === 'letterSpacing' ? 'px/normal' : 'px'
    const paneColumn = (label: string) => (wraps ? label : `${label} · ${t(titleKey)} (${unit})`)
    const columns = [
      t('id'),
      t('column'),
      paneColumn(first.label),
      paneColumn(second.label),
      t(wraps ? 'delta' : `delta_${metric}`),
      t('text'),
    ]
    const rows = matching.map(({ first: here, firstValue, secondValue, delta }) => [
      here.id,
      here.name,
      firstValue,
      secondValue,
      delta ?? '',
      here.text,
    ])
    const contexts = matching.map(({ first: here }) => contextFor(here))
    if (wrapReview) {
      columns.push(
        t('record'),
        t('before_first_lines'),
        t('before_first_last'),
        t('first_last'),
        t('before_second_lines'),
        t('before_second_last'),
        t('second_last'),
      )
      for (const row of rows) row.push(t('difference'), '', '', '', '', '', '')
      const [left, right] = wrapReview.panes
      const currentLeft = left?.after?.lines
      const currentRight = right?.after?.lines
      const delta =
        currentLeft !== undefined && currentRight !== undefined
          ? Math.abs(currentLeft - currentRight)
          : undefined
      rows.unshift([
        wrapReview.id,
        wrapReview.name,
        String(currentLeft ?? ''),
        String(currentRight ?? ''),
        String(delta ?? ''),
        '',
        t('review_record'),
        String(left?.before?.lines ?? ''),
        String(left?.before?.lastLine ?? ''),
        String(left?.after?.lastLine ?? ''),
        String(right?.before?.lines ?? ''),
        String(right?.before?.lastLine ?? ''),
        String(right?.after?.lastLine ?? ''),
      ])
      contexts.unshift(reviewContext)
    }
    if (typographyReview) {
      columns.push(
        t('record'),
        t('before_first_value').replace('{unit}', unit),
        t('before_second_value').replace('{unit}', unit),
        t('before_difference'),
      )
      for (const row of rows) row.push(t('difference'), '', '', '')
      rows.unshift([
        typographyReview.id,
        typographyReview.name,
        afterLeft ?? '',
        afterRight ?? '',
        afterDifference ?? '',
        '',
        t('review_record'),
        beforeLeft ?? '',
        beforeRight ?? '',
        beforeDifference ?? '',
      ])
      contexts.unshift(reviewContext)
    }
    if (exportProgress) {
      columns.push(reviewProgress.label('issue_review'))
      if (wrapReview || typographyReview) rows[0]?.push('')
      for (const [index, { first: here }] of matching.entries()) {
        const rowIndex = wrapReview || typographyReview ? index + 1 : index
        rows[rowIndex]?.push(statusLabel(here.id) ?? '')
      }
    }
    const heights = [String(first.height ?? ''), String(second.height ?? '')]
    return writeTsvRows([
      [...columns, t('path'), t('first_height'), t('second_height')],
      ...rows.map((row, index) => [...row, contexts[index] ?? '', ...heights]),
    ])
  }
  const status = doc.createElement('p')
  status.className = 'sigil-wrap-status'
  status.setAttribute('role', 'status')
  function compareButton(
    id: string,
    name: string,
    label = name,
    index?: number,
  ): HTMLButtonElement {
    const button = doc.createElement('button')
    button.type = 'button'
    button.setAttribute(
      'aria-label',
      t('compare').replace('{name}', () => name),
    )
    highlightSearchText(button, label, textTerms)
    button.addEventListener('click', () => {
      const selected = index === undefined ? undefined : selectionAt(index)
      status.textContent = options.onCompare?.(id, name, button, selected) ? '' : t('unavailable')
    })
    return button
  }
  let reviewFocus: HTMLElement | undefined
  if (review) {
    reviewFocus = doc.createElement('div')
    reviewFocus.className = 'sigil-overflow-review'
    reviewFocus.tabIndex = -1
    reviewFocus.setAttribute('role', 'group')
    reviewFocus.setAttribute('aria-label', t(wraps ? 'recheck' : `recheck_${metric}`))
    const title = doc.createElement('strong')
    title.textContent = review.name
    const applied = doc.createElement('p')
    applied.textContent = t(wraps ? 'applied' : `applied_${metric}`)
    const panes = doc.createElement('div')
    panes.className = 'sigil-wrap-review-panes'
    for (const { label, before, after } of wrapReview?.panes ?? []) {
      const group = doc.createElement('div')
      group.setAttribute('role', 'group')
      group.setAttribute('aria-label', label)
      const heading = doc.createElement('strong')
      heading.textContent = label
      const lines = doc.createElement('p')
      lines.textContent = !after
        ? t('unmeasured')
        : before && before.lines !== after.lines
          ? t('line_change')
              .replace('{before}', String(before.lines))
              .replace('{after}', String(after.lines))
          : formatLines(after.lines)
      group.append(heading, lines)
      if (after) {
        const last = doc.createElement('small')
        const value =
          before && before.lastLine !== after.lastLine
            ? `${before.lastLine}% → ${after.lastLine}%`
            : `${after.lastLine}%`
        last.textContent = t('last_line').replace('{value}', value)
        group.append(last)
      }
      panes.append(group)
    }
    const comparisonPanes = [first, second]
    for (const [index, { label, before, after }] of (typographyReview?.panes ?? []).entries()) {
      const group = doc.createElement('div')
      group.setAttribute('role', 'group')
      group.setAttribute('aria-label', label)
      const heading = doc.createElement('strong')
      const pane = comparisonPanes[index]
      heading.textContent = pane?.device ?? label
      group.append(heading)
      if (pane) {
        const width = doc.createElement('small')
        width.className = 'sigil-wrap-review-width'
        width.textContent = formatViewportSize(pane.width, pane.fixedHeight)
        group.append(width)
      }
      const reading = doc.createElement('p')
      const first = formatTypography(before)
      const second = formatTypography(after)
      if (first === second) reading.textContent = second
      else {
        const visible = doc.createElement('span')
        visible.setAttribute('aria-hidden', 'true')
        visible.textContent = t('typography_change')
          .replace('{before}', first)
          .replace('{after}', second)
        const spoken = doc.createElement('span')
        spoken.className = 'sigil-wrap-review-value-label'
        spoken.textContent = t('typography_change_label')
          .replace('{before}', first)
          .replace('{after}', second)
        reading.append(visible, spoken)
      }
      group.append(reading)
      panes.append(group)
    }
    const difference =
      beforeDifference !== undefined || afterDifference !== undefined
        ? doc.createElement('p')
        : undefined
    if (difference) {
      difference.textContent = t(
        beforeDifference === undefined ? 'difference_now' : 'difference_change',
      )
        .replace('{before}', formatTypography(beforeDifference))
        .replace('{after}', afterDifference === undefined ? '—' : formatPixels(afterDifference))
    }
    const description = 'sigil-wrap-recheck-' + createId()
    title.id = description
    applied.id = description + '-status'
    panes.id = description + '-panes'
    const descriptionIds = [title.id, applied.id, panes.id]
    reviewFocus.append(title)
    if (reviewContext) {
      const path = doc.createElement('small')
      path.className = 'sigil-overflow-path'
      path.id = description + '-path'
      path.textContent = reviewContext
      descriptionIds.splice(1, 0, path.id)
      reviewFocus.append(path)
    }
    reviewFocus.append(applied, panes)
    if (difference) {
      difference.id = description + '-difference'
      descriptionIds.push(difference.id)
      reviewFocus.append(difference)
    }
    reviewFocus.setAttribute('aria-describedby', descriptionIds.join(' '))
    const reviewedIndex = matching.findIndex(({ first }) => first.id === review.id)
    reviewFocus.append(
      compareButton(
        review.id,
        review.name,
        t('open_typography'),
        reviewedIndex >= 0 ? reviewedIndex : undefined,
      ),
    )
    mount.append(reviewFocus)
  }
  mount.append(status)
  const guide =
    metric === 'lineHeight' || metric === 'letterSpacing' ? doc.createElement('p') : undefined
  if (guide)
    guide.textContent = t(metric === 'lineHeight' ? 'line_height_guide' : 'letter_spacing_guide')
  if (!matching.length) {
    if (guide) mount.append(guide)
    return { found, download, copyText, reviewFocus, reviewCounts }
  }

  const table = doc.createElement('table')
  table.className = 'sigil-wrap-results'
  table.setAttribute('aria-label', t(titleKey))
  const header = table.createTHead().insertRow()
  const title = doc.createElement('th')
  title.scope = 'col'
  title.textContent = t('column')
  header.append(title)
  for (const pane of [first, second]) {
    const cell = doc.createElement('th')
    cell.scope = 'col'
    cell.setAttribute('aria-label', pane.label)
    const width = doc.createElement('small')
    width.textContent = formatViewportSize(pane.width, pane.fixedHeight)
    cell.append(pane.device, width)
    header.append(cell)
  }
  const body = table.createTBody()
  const more = doc.createElement('button')
  more.type = 'button'
  more.className = 'sigil-overflow-more'
  mount.append(table, more)
  if (guide) mount.append(guide)
  const controls = new Map<string, HTMLButtonElement>()
  const markIndex =
    reviewProgress?.nextIndex === undefined
      ? undefined
      : Math.min(reviewProgress.nextIndex, matching.length - 1)
  let markFocus: HTMLButtonElement | undefined
  const limit = 12
  function selectionAt(index: number): TextDifferenceSelection | undefined {
    const component = matching[index]?.first
    if (!component) return
    if (index >= body.rows.length) {
      const end = Math.ceil((index + 1) / limit) * limit
      appendBatch(body.rows.length, end - body.rows.length)
      options.onExpandRows?.(body.rows.length)
    }
    return {
      id: component.id,
      name: component.name,
      context: contextFor(component),
      index,
      count: matching.length,
      origin: controls.get(component.id),
      step(direction) {
        return selectionAt(index + direction)
      },
    }
  }
  function appendBatch(start: number, count = limit) {
    let firstAction: HTMLButtonElement | undefined
    for (const [offset, item] of matching.slice(start, start + count).entries()) {
      const { first: here, firstValue, secondValue } = item
      const index = start + offset
      const row = body.insertRow()
      const name = row.insertCell()
      const button = compareButton(here.id, here.name, here.name, index)
      controls.set(here.id, button)
      name.append(button)
      const context = contextFor(here)
      if (context) {
        const path = doc.createElement('small')
        path.className = 'sigil-overflow-path'
        path.title = context
        highlightSearchText(path, context, textTerms)
        button.setAttribute('aria-description', context)
        name.append(path)
      }
      if (here.text && here.text !== here.name) {
        const snippet = doc.createElement('small')
        const excerpt = searchExcerpt(here.text, textTerms)
        highlightSearchText(snippet, excerpt, textTerms)
        name.append(snippet)
      }
      if (reviewProgress) {
        const reviewed = reviewedIds.has(here.id)
        if (reviewed && reviewFilter === 'all') {
          const state = doc.createElement('small')
          state.className = 'sigil-overflow-reviewed'
          state.textContent = reviewProgress.label('review_reviewed')
          name.append(state)
        }
        const mark = doc.createElement('button')
        mark.type = 'button'
        mark.className = 'sigil-overflow-mark'
        mark.textContent = reviewProgress.label(reviewed ? 'reopen_review' : 'mark_reviewed')
        mark.setAttribute(
          'aria-label',
          reviewProgress
            .label(reviewed ? 'reopen_review_for' : 'mark_reviewed_for')
            .replace('{name}', () => here.name),
        )
        if (context) mark.setAttribute('aria-description', context)
        mark.addEventListener('click', () => {
          const marked = reviewProgress.marks.toggle(reviewKey(here.id), () => readingKey(item))
          reviewProgress.onToggle(index, here.name, marked)
        })
        name.append(mark)
        if (index === markIndex) markFocus = mark
      }
      for (const value of [firstValue, secondValue])
        row.insertCell().textContent = formatMeasurement(value)
      firstAction ??= button
    }
    const left = matching.length - body.children.length
    more.hidden = left <= 0
    more.textContent = t('more').replace('{count}', String(Math.min(left, limit)))
    return firstAction
  }
  const firstResult = appendBatch(0, Math.max(limit, options.expandedRows ?? 0))
  more.addEventListener('click', () => {
    const firstAdded = appendBatch(body.rows.length)
    options.onExpandRows?.(body.rows.length)
    firstAdded?.focus()
  })
  return {
    found,
    download,
    copyText,
    firstResult,
    reviewFocus,
    reviewCounts,
    markFocus,
    selectionFor: (id: string) => selectionAt(matching.findIndex(({ first }) => first.id === id)),
  }
}
