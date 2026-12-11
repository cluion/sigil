import {
  createId,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
  type SigilDoc,
} from '@cluion/sigil-core'
import { closedCanvasDisclosures } from './canvas-visibility.js'
import { createDeviceCompareFrame } from './device-compare-frame.js'
import { subscribeLocale, uiText } from './i18n.js'
import { previewSectionAvailable } from './preview-sections.js'
import { downloadSpreadsheetText, writeTsvRows } from './spreadsheet-tsv.js'
import { deviceLabel } from './style-device.js'
import { breakpointPair, deviceForViewportWidth, formatViewportSize } from './viewport-width.js'

const styles = `
.sigil-layer-width-review {inline-size:min(36rem,calc(100% - 16px));}
.sigil-layer-width-review .sigil-layer-width-property:not([hidden]) {
  display:grid;gap:4px;margin-block:12px 8px;
}
.sigil-layer-width-property select {
  box-sizing:border-box;min-block-size:44px;min-inline-size:0;padding:4px 8px;
  border:1px solid var(--dc-line);border-radius:6px;background:var(--dc-bg);color:inherit;
  font:16px var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-layer-width-review table {table-layout:fixed;}
.sigil-layer-width-review :is(th,td) {text-align:start;vertical-align:middle;overflow-wrap:anywhere;}
.sigil-layer-width-review thead {background:var(--dc-well);}
.sigil-layer-width-review thead th:first-child {inline-size:33%;}
.sigil-layer-width-review tbody button {font-variant-numeric:tabular-nums;}
.sigil-layer-width-review tbody button[aria-current=true] {border-color:var(--dc-accent);}
.sigil-layer-width-review tbody th small {margin-block-start:2px;}
.sigil-layer-width-review tr[data-different] th {box-shadow:inset 2px 0 var(--dc-accent);}
.sigil-layer-width-review td[data-missing] {color:var(--dc-muted);}
.sigil-layer-width-review footer:not([hidden]) {
  display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;
  margin-block-start:8px;
}
@media (max-width:420px) {
  .sigil-layer-width-review :is(th,td) {padding-inline:5px;}
  .sigil-layer-width-review thead th:first-child {inline-size:30%;}
}
`

const labels = {
  title: ['跨寬度比較', 'Compare across widths'],
  close: ['關閉', 'Close'],
  property: ['CSS 屬性', 'CSS property'],
  all: ['所有差異', 'All differences'],
  width: ['寬度', 'Width'],
  pending: ['正在量測圖層…', 'Measuring layers…'],
  stale: [
    '頁面已有變更。請關閉後重新比較。',
    'The page changed. Close and reopen to compare again.',
  ],
  failed: ['無法取得圖層預覽。', 'The layer preview is unavailable.'],
  visible: ['可量測', 'Measurable'],
  hidden: ['已隱藏', 'Hidden'],
  collapsed: ['摺疊內容尚未展開', 'Collapsed content'],
  no_box: ['元件沒有外框', 'No component box'],
  unavailable: ['無法量測', 'Unavailable'],
  equal: ['沒有差異', 'No differences'],
  one: ['1 項差異', '1 difference'],
  differences: ['{count} 項差異', '{count} differences'],
  inspect: ['檢視 {width} · {device}', 'Inspect {width} · {device}'],
  download: ['下載 TSV', 'Download TSV'],
  downloading: ['已開始下載比較結果。', 'Comparison download started.'],
  downloadFailed: ['無法下載比較結果。', 'Could not download the comparison.'],
  measurementHeight: ['量測高度 {height} px', 'Height {height} px'],
  reportWidth: ['寬度（px）', 'Width (px)'],
  reportHeight: ['高度（px）', 'Height (px)'],
  reportDevice: ['裝置', 'Device'],
  reportValue: ['數值', 'Value'],
  reportStatus: ['狀態', 'Status'],
  reportComparison: ['比較結果', 'Comparison'],
  different: ['不同', 'Different'],
  notCompared: ['未比較', 'Not compared'],
} as const

type LayerStyleReading =
  | { values: readonly string[]; unavailable?: undefined }
  | { values?: undefined; unavailable: 'hidden' | 'collapsed' | 'no_box' | 'unavailable' }

interface WidthSample {
  readings: readonly LayerStyleReading[]
  differences: readonly number[] | undefined
}

export function readLayerComputedStyles(
  canvas: Document | null,
  id: string,
  properties: readonly string[],
): LayerStyleReading {
  const win = canvas?.defaultView
  const target = win && canvas?.querySelector(`[data-sigil-id="${win.CSS.escape(id)}"]`)
  if (!win || !target) return { unavailable: 'unavailable' }
  if (target.closest('[data-sigil-hidden="1"]') || !previewSectionAvailable(target))
    return { unavailable: 'hidden' }
  if (!closedCanvasDisclosures(target).next().done) return { unavailable: 'collapsed' }
  if (!target.getClientRects().length) return { unavailable: 'no_box' }
  const style = win.getComputedStyle(target)
  return { values: properties.map((property) => style.getPropertyValue(property).trim()) }
}

export function openLayerWidthReview(options: {
  mount: HTMLElement
  trigger: HTMLButtonElement
  canvasFrame: HTMLIFrameElement
  snapshot: SigilDoc
  columns: readonly { id: string; pane: string; location?: string }[]
  properties: readonly string[]
  initialProperty?: string
  activeWidth?: number
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  isCurrent(): boolean
  onInspect(width: number, property?: string): void
  onClose(): void
}) {
  const { mount, trigger, canvasFrame, snapshot, columns, properties, i18n } = options
  const doc = mount.ownerDocument
  const win = doc.defaultView!
  const height = Math.max(1, canvasFrame.contentWindow?.innerHeight || canvasFrame.clientHeight)
  const widths = [
    ...new Set([
      ...breakpointPair('mobile'),
      ...breakpointPair('tablet'),
      ...(options.activeWidth === undefined ? [] : [options.activeWidth]),
    ]),
  ].sort((a, b) => a - b)
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-layer-compare sigil-layer-width-review'
  dialog.classList.toggle('sigil-theme-dark', mount.classList.contains('sigil-theme-dark'))
  const css = doc.createElement('style')
  css.textContent = styles
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-layer-widths-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const dismiss = doc.createElement('button')
  dismiss.type = 'button'
  header.append(title, dismiss)
  const label = doc.createElement('label')
  label.className = 'sigil-layer-width-property'
  const caption = doc.createElement('span')
  const select = doc.createElement('select')
  const all = doc.createElement('option')
  all.value = ''
  select.append(all)
  for (const property of [...properties].sort()) {
    const option = doc.createElement('option')
    option.value = option.textContent = property
    select.append(option)
  }
  if (options.initialProperty && properties.includes(options.initialProperty))
    select.value = options.initialProperty
  label.append(caption, select)
  const status = doc.createElement('p')
  status.className = 'sigil-layer-compare-status'
  status.setAttribute('role', 'status')
  const table = doc.createElement('table')
  const heading = table.createTHead().insertRow()
  function headerCell() {
    const th = doc.createElement('th')
    th.scope = 'col'
    heading.append(th)
    return th
  }
  const widthHeading = headerCell()
  for (const { pane, location } of columns) {
    const cell = headerCell()
    cell.textContent = pane
    if (location) {
      const path = doc.createElement('small')
      path.textContent = location
      cell.append(path)
    }
  }
  const body = table.createTBody()
  const rows = widths.map((width) => {
    const row = body.insertRow()
    const th = doc.createElement('th')
    th.scope = 'row'
    row.append(th)
    const button = doc.createElement('button')
    button.type = 'button'
    button.textContent = formatViewportSize(width)
    if (width === options.activeWidth) button.setAttribute('aria-current', 'true')
    button.addEventListener('click', () => {
      if (closed || !samples.has(width) || !table.isConnected) return
      if (!options.isCurrent()) return stop('stale')
      close()
      options.onInspect(width, select.value || undefined)
    })
    const note = doc.createElement('small')
    th.append(button, note)
    return { width, row, button, note, cells: columns.map(() => row.insertCell()) }
  })
  const host = doc.createElement('div')
  host.inert = true
  host.className = 'sigil-layer-compare-preview'
  host.setAttribute('aria-hidden', 'true')
  const footer = doc.createElement('footer')
  const measurementHeight = doc.createElement('small')
  const download = doc.createElement('button')
  download.type = 'button'
  footer.append(measurementHeight, download)
  dialog.append(css, header, label, status, table, footer, host)
  const samples = new Map<number, WidthSample>()
  let closed = false
  let state: 'pending' | 'ready' | 'failed' | 'stale' = 'pending'
  let downloadStatus: 'downloading' | 'downloadFailed' | undefined
  let preview: ReturnType<typeof createDeviceCompareFrame> | undefined
  let request: number | undefined

  function t(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'layers.width_review_' + key,
      labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }

  function render() {
    title.textContent = t('title')
    dismiss.textContent = t('close')
    caption.textContent = t('property')
    all.textContent = t('all')
    widthHeading.textContent = t('width')
    measurementHeight.textContent = t('measurementHeight').replace('{height}', String(height))
    download.textContent = t('download')
    download.disabled = state !== 'ready'
    table.setAttribute('aria-label', t('title'))
    table.setAttribute('aria-busy', String(state === 'pending'))
    const stopped = state === 'failed' || state === 'stale'
    const message = state === 'ready' ? (downloadStatus ? t(downloadStatus) : '') : t(state)
    if (status.textContent !== message) status.textContent = message
    table.hidden = stopped
    label.hidden = stopped
    footer.hidden = stopped
    const property = properties.indexOf(select.value)
    for (const { width, row, button, note, cells } of rows) {
      const result = samples.get(width)
      const differences = result?.differences
      const count =
        differences && (property < 0 ? differences.length : Number(differences.includes(property)))
      const device = deviceLabel(deviceForViewportWidth(width), i18n)
      button.setAttribute(
        'aria-label',
        t('inspect').replace('{width}', button.textContent!).replace('{device}', device),
      )
      button.disabled = !result || stopped
      note.textContent =
        count === undefined
          ? device
          : `${device} · ${t(count === 0 ? 'equal' : count === 1 ? 'one' : 'differences').replace('{count}', String(count))}`
      row.toggleAttribute('data-different', !!count)
      for (const [index, cell] of cells.entries()) {
        const reading = result?.readings[index]
        const value = reading?.values?.[property]
        cell.textContent = reading?.unavailable
          ? t(reading.unavailable)
          : property < 0 && reading
            ? t('visible')
            : value || '—'
        cell.toggleAttribute('data-missing', !reading?.values)
      }
    }
  }

  function exportResults() {
    if (closed || state !== 'ready') return
    if (!options.isCurrent()) return stop('stale')
    const property = properties.indexOf(select.value)
    const report: (string | number)[][] = [
      [
        t('reportWidth'),
        t('reportHeight'),
        t('reportDevice'),
        t('property'),
        ...columns.flatMap(({ pane, location }) => {
          const layer = location ? `${pane} · ${location}` : pane
          return [`${layer} · ${t('reportValue')}`, `${layer} · ${t('reportStatus')}`]
        }),
        t('reportComparison'),
      ],
    ]
    for (const width of widths) {
      const sample = samples.get(width)!
      const { differences, readings } = sample
      const changes = property >= 0 ? [property] : (differences ?? [])
      const context = [width, height, deviceLabel(deviceForViewportWidth(width), i18n)]
      for (const index of changes.length ? changes : [-1]) {
        report.push([
          ...context,
          properties[index] ?? '',
          ...readings.flatMap(({ unavailable, values }) => [
            values?.[index] ?? '',
            t(unavailable ?? 'visible'),
          ]),
          t(!differences ? 'notCompared' : differences.includes(index) ? 'different' : 'equal'),
        ])
      }
    }
    const started = downloadSpreadsheetText(
      dialog,
      writeTsvRows(report),
      'sigil-layer-width-comparison.tsv',
    )
    downloadStatus = started ? 'downloading' : 'downloadFailed'
    render()
  }

  function disposePreview() {
    if (request !== undefined) win.cancelAnimationFrame(request)
    request = undefined
    preview?.destroy()
    preview = undefined
  }

  function stop(next: typeof state) {
    if (closed) return
    state = next
    disposePreview()
    if (
      next !== 'ready' &&
      (table.contains(doc.activeElement) ||
        label.contains(doc.activeElement) ||
        footer.contains(doc.activeElement))
    )
      dismiss.focus()
    render()
  }

  function measure() {
    if (!preview || state !== 'pending' || request !== undefined) return
    const width = widths[samples.size]
    if (width === undefined) return stop('ready')
    preview.setDevice(deviceForViewportWidth(width), t('title'), width)
    request = win.requestAnimationFrame(() => {
      request = win.requestAnimationFrame(() => {
        request = undefined
        if (!preview || state !== 'pending') return
        if (!options.isCurrent()) return stop('stale')
        const canvas = preview.frame.contentDocument
        const readings = columns.map(({ id }) => readLayerComputedStyles(canvas, id, properties))
        const [first, second] = readings.map(({ values }) => values)
        const differences =
          first && second
            ? first.flatMap((value, index) => (value === second[index] ? [] : [index]))
            : undefined
        samples.set(width, { readings, differences })
        render()
        measure()
      })
    })
  }

  function close(restoreFocus = true) {
    if (closed) return
    closed = true
    disposePreview()
    stopLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (restoreFocus && trigger.isConnected) trigger.focus({ preventScroll: true })
    options.onClose()
  }

  const stopLocale = subscribeLocale(i18n, render)
  dismiss.addEventListener('click', () => close())
  select.addEventListener('change', () => {
    downloadStatus = undefined
    render()
  })
  download.addEventListener('click', exportResults)
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    close()
  })
  dialog.addEventListener('close', () => close())
  mount.append(dialog)
  render()
  dialog.showModal()
  select.focus()
  try {
    let unavailable = false
    const width = widths[0]!
    preview = createDeviceCompareFrame(host, {
      canvasFrame,
      root: snapshot.root,
      stylesheets: snapshot.stylesheets,
      richText: options.richText,
      device: deviceForViewportWidth(width),
      viewportWidth: width,
      viewportHeight: height,
      title: t('title'),
      onReady: measure,
      onUnavailable() {
        if (preview) stop('failed')
        else unavailable = true
      },
    })
    if (unavailable) stop('failed')
  } catch {
    stop('failed')
  }
  return {
    close,
    invalidate: () => {
      if (state !== 'stale') stop('stale')
    },
  }
}
