import {
  createId,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import {
  createDeviceCompareFrame,
  type CompareComponentSize,
  type DeviceCompareFrameView,
} from './device-compare-frame.js'
import { layoutChecks, measuredAmount, type LayoutCheck } from './device-compare-overflow-dialog.js'
import { createCompareSizePair, type CompareSizePair } from './device-compare-width-pairs.js'
import { subscribeLocale, uiText } from './i18n.js'
import { downloadSpreadsheetText, writeTsvRows } from './spreadsheet-tsv.js'
import { deviceLabel } from './style-device.js'
import {
  breakpointPair,
  COMPARE_DEVICE_WIDTHS,
  deviceForViewportWidth,
  formatViewportSize,
  isViewportDimension,
  isViewportWidth,
  MAX_VIEWPORT_WIDTH,
  MIN_VIEWPORT_WIDTH,
} from './viewport-width.js'

const labels = {
  title: ['掃描元件寬度', 'Scan component widths'],
  overviewTitle: ['跨寬度版面總覽', 'Layout scan overview'],
  overflow_title: ['掃描整頁橫向溢出', 'Scan page overflow'],
  clipping_title: ['掃描文字裁切', 'Scan clipped text'],
  touch_title: ['掃描觸控尺寸', 'Scan touch targets'],
  spacing_title: ['掃描觸控間距', 'Scan touch spacing'],
  overlap_title: ['掃描格線重疊', 'Scan grid overlaps'],
  crop_title: ['掃描圖片裁切', 'Scan image crops'],
  close: ['關閉', 'Close'],
  fixedHeight: ['固定高度 {height} px', 'Fixed height {height} px'],
  changeHeight: ['更改高度', 'Change height'],
  heightInput: ['掃描高度（px）', 'Scan height (px)'],
  scanHeight: ['以此高度重掃', 'Scan at this height'],
  previewHeight: ['使用原預覽高度', 'Use original preview height'],
  useBaselineHeight: ['使用基準高度', 'Use baseline height'],
  hint: [
    '點選寬度，以掃描尺寸在{pane}查看。',
    'Choose a width to open the measured size in {pane}.',
  ],
  layoutHint: [
    '點選寬度，在{pane}查看該尺寸的檢查結果。',
    'Choose a width to inspect its findings in {pane}.',
  ],
  overviewHint: ['展開寬度可開啟各項檢查。', 'Expand a width to open its individual checks.'],
  overviewExpand: ['查看 {width} px 的檢查', 'Show checks at {width} px'],
  overviewOpen: ['開啟 {width} px 的{check}', 'Open {check} at {width} px'],
  overviewIssueCount: ['有問題的檢查', 'Checks with issues'],
  overviewIncomplete: ['未完成的檢查', 'Incomplete'],
  overviewCheck: ['檢查項目', 'Check'],
  overviewAmount: ['量測值', 'Maximum amount'],
  overviewUnit: ['單位', 'Unit'],
  overviewAffected: ['{count} 個元件', '{count} affected'],
  overviewNeedsAttention: ['只看待處理', 'Needs attention'],
  overflow_name: ['橫向溢出', 'Horizontal overflow'],
  clipping_name: ['文字裁切', 'Clipped text'],
  touch_name: ['觸控尺寸', 'Touch targets'],
  spacing_name: ['觸控間距', 'Touch spacing'],
  overlap_name: ['格線重疊', 'Grid overlaps'],
  crop_name: ['圖片裁切', 'Image crops'],
  open: ['在{pane}查看 {width} px', 'Open {width} px in {pane}'],
  compareWidths: ['並排比較', 'Compare two widths'],
  compareSizes: ['並排比較', 'Compare two sizes'],
  cancelPair: ['取消', 'Cancel'],
  firstWidth: ['第一欄寬度', 'First preview width'],
  secondWidth: ['第二欄寬度', 'Second preview width'],
  firstSize: ['第一欄尺寸', 'First preview size'],
  secondSize: ['第二欄尺寸', 'Second preview size'],
  chooseWidth: ['選擇寬度', 'Choose…'],
  chooseSize: ['選擇尺寸', 'Choose…'],
  applyPair: ['套用雙欄', 'Apply to both previews'],
  pairHeight: ['兩欄都會使用掃描高度。', 'Both previews will use the scan height.'],
  pairSizes: ['每欄會使用選取的寬高。', 'Each preview uses the selected width and height.'],
  distinctWidths: ['請選擇兩個不同寬度。', 'Choose two different widths.'],
  distinctSizes: ['請選擇兩個不同的寬高組合。', 'Choose two different viewport sizes.'],
  previousScan: ['上次掃描 · {height} px 高', 'Previous scan · {height} px tall'],
  currentScan: ['目前掃描 · {height} px 高', 'Current scan · {height} px tall'],
  progress: ['已量測 {measured}／{total} 個寬度', 'Measured {measured} of {total} widths'],
  loadingImages: [
    '正在載入 {width} px 的圖片 · 已量測 {measured}／{total} 個寬度',
    'Loading images at {width} px · {measured} of {total} widths checked',
  ],
  overflowSummary: [
    '有 {affected}／{total} 個寬度出現溢出',
    'Overflow at {affected} of {total} widths',
  ],
  layoutSummary: [
    '有 {affected}／{total} 個寬度出現問題',
    'Issues at {affected} of {total} widths',
  ],
  stale: ['頁面已變更，請重新開啟裝置比較。', 'The page changed. Reopen the device comparison.'],
  unavailable: ['無法量測', 'Unavailable'],
  hidden: ['隱藏', 'Hidden'],
  collapsed: ['位於收合內容', 'Inside collapsed content'],
  no_box: ['沒有外框', 'No outer bounds'],
  pending: ['待量測', 'Pending'],
  width: ['預覽寬度', 'Preview width'],
  bounds: ['外框尺寸', 'Outer bounds'],
  lines: ['行數', 'Lines'],
  overflow_amount: ['整頁溢出', 'Page overflow'],
  clipping_amount: ['最大裁切量', 'Max clipped'],
  touch_amount: ['最大尺寸差距', 'Max shortfall'],
  spacing_amount: ['最大間距差距', 'Max gap shortfall'],
  overlap_amount: ['最大重疊短邊', 'Overlap short edge'],
  crop_amount: ['最大裁切比例', 'Max crop'],
  affected: ['元件數', 'Affected items'],
  overflow_pass: ['符合寬度', 'Fits'],
  clipping_pass: ['無文字裁切', 'No clipping'],
  touch_pass: ['符合建議尺寸', 'All meet size'],
  spacing_pass: ['符合建議間距', 'All meet spacing'],
  overlap_pass: ['無重疊', 'No overlaps'],
  crop_pass: ['無裁切', 'No crops'],
  cropPartial: ['部分已量測', 'Partial measurement'],
  cropUnmeasured: ['圖片未量測', 'Images unmeasured'],
  unmeasured: ['未量測 {count} 張', '{count} unmeasured'],
  reportUnmeasured: ['未量測圖片數', 'Unmeasured images'],
  retryImages: ['重測未完成圖片', 'Retry unmeasured images'],
  retryChecks: ['重測未完成檢查', 'Retry incomplete checks'],
  beforeCropAmount: ['基準裁切比例 (%)', 'Baseline crop (%)'],
  overviewBeforeAmount: ['基準量測值', 'Baseline amount'],
  noEligible: ['無可量測元件', 'No eligible components'],
  issuesOnly: ['只看問題', 'Issues only'],
  issuesBeforeOrAfter: ['只看前後有問題', 'Issues before or after'],
  noAffectedWidths: ['沒有出現問題的寬度。', 'No widths with issues.'],
  saveBaseline: ['儲存基準', 'Save baseline'],
  clearBaseline: ['清除基準', 'Clear baseline'],
  baselineSaved: ['已儲存目前的量測為基準。', 'Current measurements saved as baseline.'],
  baselineCleared: ['已清除掃描基準。', 'Scan baseline cleared.'],
  baselineWidth: ['基準', 'Baseline'],
  baselineHeight: [
    '基準高度為 {height} px。採用相同高度即可比較。',
    'The baseline uses {height} px height. Use the same height to compare.',
  ],
  baselineSummary: [
    '{better} 個改善 · {worse} 個變差 · {same} 個相同',
    '{better} improved · {worse} worsened · {same} unchanged',
  ],
  overviewBaselineSummary: [
    '各寬度的檢查變化 · {better} 改善 · {worse} 退步 · {mixed} 有好有壞 · {same} 相同',
    'Checks across widths · {better} improved · {worse} worsened · {mixed} mixed · {same} unchanged',
  ],
  betterCount: ['{count} 改善', '{count} improved'],
  worseCount: ['{count} 退步', '{count} worsened'],
  mixedCount: ['{count} 有好有壞', '{count} mixed'],
  mixedWidths: ['{count} 個變化不一', '{count} mixed'],
  baselineIncomparable: [
    '沒有可比較的同尺寸量測。',
    'No comparable measurements at matching sizes.',
  ],
  beforeAmount: ['基準量測值 (px)', 'Baseline amount (px)'],
  beforeItems: ['基準元件數', 'Baseline affected items'],
  change: ['變化', 'Change'],
  beforeValue: ['基準 {value}', 'Before {value}'],
  better: ['改善', 'Improved'],
  worse: ['變差', 'Worsened'],
  mixed: ['變化不一', 'Mixed'],
  same: ['相同', 'Unchanged'],
  download: ['下載 TSV', 'Download TSV'],
  downloading: ['已開始下載掃描結果。', 'Scan results download started.'],
  downloadFailed: ['無法下載掃描結果。', 'Could not download scan results.'],
  reportName: ['元件名稱', 'Component name'],
  reportId: ['元件 ID', 'Component ID'],
  reportWidth: ['預覽寬度 (px)', 'Viewport width (px)'],
  reportHeight: ['預覽高度 (px)', 'Viewport height (px)'],
  reportDevice: ['裝置', 'Device'],
  reportResult: ['量測狀態', 'Result'],
  reportOuterWidth: ['外框寬度 (px)', 'Outer width (px)'],
  reportOuterHeight: ['外框高度 (px)', 'Outer height (px)'],
  reportMeasured: ['已量測', 'Measured'],
  reportIssue: ['發現問題', 'Issues found'],
  custom: ['加測寬度（px）', 'Additional width (px)'],
  add: ['加入', 'Add width'],
  customWidth: ['自訂', 'Custom'],
  clearWidths: ['清除自訂寬度', 'Clear custom widths'],
  widthsCleared: ['已清除自訂寬度。', 'Custom widths cleared.'],
  duplicate: ['此寬度已在清單中。', 'This width is already listed.'],
  invalid: ['請輸入 {min} 到 {max} 的整數。', 'Enter a whole number from {min} to {max}.'],
  limit: ['最多保留 {max} 個自訂寬度。', 'You can keep up to {max} custom widths.'],
} as const

const maxCustomWidths = 5
const cropWaitBudget = 5000
type ScannedWidths = { readonly height: number; readonly widths: readonly number[] }
interface LayoutWidthReading {
  readonly excess: number
  readonly count: number
  readonly checked?: number
}
type LayoutWidthMeasurement = LayoutWidthReading & {
  kind: 'layout'
  check: LayoutCheck
  unmeasured?: number
}
type WidthOverviewMeasurement = {
  kind: 'overview'
  reports: Readonly<Partial<Record<LayoutCheck, LayoutWidthMeasurement>>>
  issues: number
  incomplete: number
}
type WidthMeasurement = CompareComponentSize | LayoutWidthMeasurement | WidthOverviewMeasurement
type WidthChange = 'better' | 'worse' | 'mixed' | 'same'

export interface WidthScanBaseline {
  readonly height: number
  readonly widths: readonly (LayoutWidthReading & { readonly width: number })[]
}

type OverviewBaselineReports = Readonly<Partial<Record<LayoutCheck, LayoutWidthReading>>>

export interface WidthScanOverviewBaseline {
  readonly height: number
  readonly widths: readonly { readonly width: number; readonly reports: OverviewBaselineReports }[]
}

function widthChange(
  before: LayoutWidthReading,
  after: LayoutWidthMeasurement,
): WidthChange | undefined {
  if (before.checked === 0 || after.checked === 0 || after.unmeasured) return
  const amount =
    measuredAmount(after.check, after.excess) - measuredAmount(after.check, before.excess)
  const count = after.count - before.count
  if (amount * count < 0) return 'mixed'
  if (amount < 0 || count < 0) return 'better'
  if (amount > 0 || count > 0) return 'worse'
  return 'same'
}

function hasIssue(result?: WidthMeasurement): boolean {
  if (result?.kind === 'overview') return result.issues > 0
  return result?.kind === 'layout' && result.excess > 0
}

function resultLabel(result: WidthMeasurement): keyof typeof labels {
  if (result.kind === 'box') return 'reportMeasured'
  if (result.kind === 'overview') return result.issues ? 'reportIssue' : 'reportMeasured'
  if (result.kind !== 'layout') return result.kind
  if (result.unmeasured) return result.checked ? 'cropPartial' : 'cropUnmeasured'
  if (result.excess > 0) return 'reportIssue'
  return result.checked === 0 ? 'noEligible' : `${result.check}_pass`
}

function layoutAmount(check: LayoutCheck, amount: number): string {
  return `${measuredAmount(check, amount)}${check === 'crop' ? '%' : ' px'}`
}

function canSaveReading(result?: WidthMeasurement): result is LayoutWidthMeasurement {
  return result?.kind === 'layout' && !result.unmeasured
}

function incompleteReading(result?: WidthMeasurement): boolean {
  if (result?.kind === 'overview') return result.incomplete > 0
  return result?.kind === 'unavailable' || (result?.kind === 'layout' && !!result.unmeasured)
}

function boxLength(value: number): string {
  return String(Number(value.toFixed(1)))
}

const defaults = [
  320,
  ...Object.values(COMPARE_DEVICE_WIDTHS),
  ...breakpointPair('mobile'),
  ...breakpointPair('tablet'),
]
const maxScanWidths = new Set(defaults).size + 2 + maxCustomWidths

export function readWidthScanCustomWidths(value: unknown): readonly number[] {
  if (!Array.isArray(value)) return []
  return [
    ...new Set(value.filter((width) => isViewportWidth(width) && !defaults.includes(width))),
  ].slice(0, maxCustomWidths)
}

export function readWidthScanBaseline(
  value: WidthScanBaseline | undefined,
): WidthScanBaseline | undefined {
  if (!value || !isViewportWidth(value.height) || !Array.isArray(value.widths)) return
  const widths = value.widths
    .slice(0, maxScanWidths)
    .filter((entry) => isViewportWidth(entry?.width) && isBaselineReading(entry))
  if (widths.length)
    return {
      height: value.height,
      widths: [
        ...new Map(
          widths.map(({ width, excess, count, checked }) => [
            width,
            { width, excess, count, checked },
          ]),
        ).values(),
      ],
    }
}

function isBaselineReading(entry: LayoutWidthReading | undefined): entry is LayoutWidthReading {
  return (
    !!entry &&
    Number.isFinite(entry.excess) &&
    entry.excess >= 0 &&
    Number.isSafeInteger(entry.count) &&
    entry.count >= 0 &&
    (entry.checked === undefined || (Number.isSafeInteger(entry.checked) && entry.checked >= 0))
  )
}

export function readWidthScanOverviewBaseline(
  value: WidthScanOverviewBaseline | undefined,
): WidthScanOverviewBaseline | undefined {
  if (!value || !isViewportWidth(value.height) || !Array.isArray(value.widths)) return
  const widths = new Map<number, WidthScanOverviewBaseline['widths'][number]>()
  for (const entry of value.widths.slice(0, maxScanWidths)) {
    if (!entry || !isViewportWidth(entry.width)) continue
    const reports: Partial<Record<LayoutCheck, LayoutWidthReading>> = {}
    for (const check of layoutChecks) {
      const reading = entry.reports?.[check]
      if (!isBaselineReading(reading)) continue
      const { excess, count, checked } = reading
      reports[check] = { excess, count, checked }
    }
    if (Object.keys(reports).length) widths.set(entry.width, { width: entry.width, reports })
  }
  if (widths.size) return { height: value.height, widths: [...widths.values()] }
}

const css = `
.sigil-device-compare .sigil-compare-width-scan {
  box-sizing:border-box;width:min(34rem,calc(100% - 20px));max-height:calc(100dvh - 20px);overflow:auto;
  border:1px solid var(--dc-line);border-radius:10px;padding:12px;background:var(--dc-bg);color:var(--dc-text);
  font:inherit;box-shadow:0 16px 45px #0f172a44;
}
.sigil-compare-width-scan::backdrop {background:#0f172a70;}
.sigil-compare-width-scan[open] {display:grid;gap:8px;}
.sigil-compare-width-scan header {position:sticky;inset-block-start:0;z-index:1;background:var(--dc-bg);
  display:flex;justify-content:space-between;align-items:center;gap:8px;}
.sigil-compare-width-scan header button {flex:none;}
.sigil-compare-width-scan :is(h2,p) {margin:0;overflow-wrap:anywhere;}
.sigil-compare-width-scan h2 {font-size:1.125rem;}
.sigil-compare-width-scan :is(small,p) {color:var(--dc-muted);}
.sigil-width-scan-subject,.sigil-width-scan-baseline-group {display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;}
.sigil-width-scan-subject > p {flex:1 1 7rem;min-inline-size:0;}
.sigil-width-scan-baseline-group > p {flex:1 1 11rem;min-inline-size:0;}
.sigil-compare-width-scan .sigil-width-scan-height {border:1px solid var(--dc-line);border-radius:6px;padding:8px;}
.sigil-width-scan-actions:not([hidden]) {display:flex;flex-wrap:wrap;gap:8px;}
.sigil-width-scan-actions button[aria-pressed=true] {border-color:var(--dc-accent);background:var(--dc-well);}
.sigil-width-scan-pair:not([hidden]) {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;
  border:1px solid var(--dc-line);border-radius:6px;padding:8px;background:var(--dc-well);}
.sigil-width-scan-pair label {display:grid;grid-template-rows:1fr auto;min-inline-size:0;gap:4px;}
.sigil-width-scan-pair select {inline-size:100%;min-inline-size:0;}
.sigil-width-scan-pair :is(.sigil-width-scan-pair-actions,p) {grid-column:1/-1;}
.sigil-width-scan-pair-actions {display:flex;flex-wrap:wrap;gap:8px;}
.sigil-width-scan-pair p:empty {display:none;}
.sigil-width-scan-action-status:empty {display:none;}
.sigil-width-scan-baseline:empty {display:none;}
.sigil-compare-width-scan table {width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;}
.sigil-compare-width-scan :is(th,td) {padding:5px 4px;text-align:start;border-block-end:1px solid var(--dc-line);}
.sigil-compare-width-scan :is(th,td) {overflow-wrap:anywhere;}
.sigil-width-scan-overview thead th:last-child {white-space:nowrap;}
.sigil-width-scan-overview tbody button[aria-expanded=true] {border-color:var(--dc-accent);}
.sigil-compare-width-scan tr[data-issue] td:first-of-type {font-weight:650;}
.sigil-width-scan-checks {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,9rem),1fr));
  gap:8px;padding-block:4px;}
.sigil-width-scan-checks button {display:grid;gap:2px;align-content:center;text-align:start;white-space:normal;}
.sigil-width-scan-checks button[data-issue] {border-color:var(--dc-accent);}
.sigil-compare-width-scan tbody th {font-weight:500;}
.sigil-compare-width-scan tbody th button {padding:4px 7px;line-height:1.25;text-align:start;white-space:nowrap;}
.sigil-compare-width-scan tbody small:not(:empty) {display:block;white-space:normal;}
.sigil-compare-width-scan tbody small:empty {display:none;}
.sigil-compare-width-scan form:not([hidden]) {display:flex;align-items:end;flex-wrap:wrap;gap:8px;}
.sigil-compare-width-scan form label {display:grid;gap:3px;flex:1 1 9rem;min-inline-size:0;}
.sigil-compare-width-scan input {box-sizing:border-box;width:100%;min-height:44px;padding:5px 8px;
  border:1px solid var(--dc-line);border-radius:6px;background:var(--dc-bg);color:inherit;font:inherit;font-size:16px;}
.sigil-compare-width-scan :is(button,input,select):focus-visible {outline:2px solid var(--dc-accent);outline-offset:1px;}
.sigil-compare-width-scan form p {flex-basis:100%;}
.sigil-compare-width-scan form p:empty {display:none;}
.sigil-compare-width-scan [aria-invalid=true] {border-color:var(--sigil-color-danger,#dc2626);}
@media(max-width:420px) {
  .sigil-compare-width-scan {font-size:13px;}
  .sigil-width-scan-actions:not([hidden]) {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;}
  .sigil-width-scan-actions button {min-inline-size:0;white-space:normal;overflow-wrap:anywhere;}
  .sigil-width-scan-pair select {padding-inline:2px;font-size:.8125rem;}
  .sigil-width-scan-pair-actions {display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;}
  .sigil-width-scan-pair-actions button {white-space:normal;overflow-wrap:anywhere;}
  .sigil-compare-width-scan :is(th,td) {padding:2px 3px;}
}
`

export function openCompareWidthScan(options: {
  mount: HTMLElement
  trigger: HTMLButtonElement
  engine: Engine
  canvasFrame: HTMLIFrameElement
  richText?: Pick<RichTextResolver, 'supports'>
  i18n?: I18n
  target:
    | { kind: 'component'; id: string; name: string }
    | { kind: 'layout'; check: LayoutCheck }
    | { kind: 'overview' }
  paneLabel(): string
  height: number
  currentWidths: readonly number[]
  customWidths: readonly number[]
  onCustomWidthsChange(widths: readonly number[]): void
  baseline?: WidthScanBaseline
  onBaselineChange?(baseline: WidthScanBaseline | undefined): void
  overviewBaseline?: WidthScanOverviewBaseline
  onOverviewBaselineChange?(baseline: WidthScanOverviewBaseline | undefined): void
  view?: DeviceCompareFrameView
  onOpen(width: number, height: number, kind: WidthMeasurement['kind'], check?: LayoutCheck): void
  onOpenPair?(pair: CompareSizePair): void
  onClose(): void
}) {
  const { mount, trigger, engine, canvasFrame, i18n, target } = options
  const originalHeight = options.height
  let height = originalHeight
  const check = target.kind === 'layout' ? target.check : undefined
  const overview = target.kind === 'overview'
  const needsImages = overview || check === 'crop'
  const titleKey = overview ? 'overviewTitle' : check ? (`${check}_title` as const) : 'title'
  const doc = mount.ownerDocument
  const win = doc.defaultView!
  const snapshot = engine.toJSON()
  const root = engine.getTree()
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-compare-width-scan'
  const style = doc.createElement('style')
  style.textContent = css
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-compare-width-scan-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const closeButton = doc.createElement('button')
  closeButton.type = 'button'
  header.append(title, closeButton)
  const subject = doc.createElement('p')
  const subjectRow = doc.createElement('div')
  subjectRow.className = 'sigil-width-scan-subject'
  const heightToggle = doc.createElement('button')
  heightToggle.type = 'button'
  const heightForm = doc.createElement('form')
  heightForm.noValidate = true
  heightForm.className = 'sigil-width-scan-height'
  heightForm.id = title.id + '-height'
  heightToggle.setAttribute('aria-controls', heightForm.id)
  subjectRow.append(subject, heightToggle)
  const heightField = doc.createElement('label')
  const heightCaption = doc.createElement('span')
  const heightInput = doc.createElement('input')
  heightInput.type = 'number'
  heightInput.inputMode = 'numeric'
  heightInput.min = String(MIN_VIEWPORT_WIDTH)
  heightInput.max = String(MAX_VIEWPORT_WIDTH)
  heightInput.step = '1'
  heightField.append(heightCaption, heightInput)
  const applyHeight = doc.createElement('button')
  applyHeight.type = 'submit'
  const useOriginalHeight = doc.createElement('button')
  useOriginalHeight.type = 'button'
  const heightError = doc.createElement('p')
  heightError.id = heightForm.id + '-error'
  heightError.setAttribute('role', 'alert')
  heightInput.setAttribute('aria-describedby', heightError.id)
  heightForm.append(heightField, applyHeight, useOriginalHeight, heightError)
  const hint = doc.createElement('p')
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const actions = doc.createElement('div')
  actions.className = 'sigil-width-scan-actions'
  const issues = doc.createElement('button')
  issues.type = 'button'
  issues.hidden = !check && !overview
  const download = doc.createElement('button')
  download.type = 'button'
  const pairToggle = doc.createElement('button')
  pairToggle.type = 'button'
  pairToggle.hidden = !options.onOpenPair
  const pairPanel = doc.createElement('div')
  pairPanel.className = 'sigil-width-scan-pair'
  pairPanel.id = title.id + '-pair'
  pairPanel.hidden = true
  pairToggle.setAttribute('aria-controls', pairPanel.id)
  const pairFields = (
    [
      ['firstWidth', 'firstSize'],
      ['secondWidth', 'secondSize'],
    ] as const
  ).map((keys) => {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    const select = doc.createElement('select')
    label.append(caption, select)
    pairPanel.append(label)
    return { keys, caption, select }
  })
  const applyPair = doc.createElement('button')
  applyPair.type = 'button'
  const cancelPair = doc.createElement('button')
  cancelPair.type = 'button'
  const pairActions = doc.createElement('div')
  pairActions.className = 'sigil-width-scan-pair-actions'
  pairActions.append(applyPair, cancelPair)
  const pairError = doc.createElement('p')
  pairError.id = pairPanel.id + '-error'
  pairError.setAttribute('role', 'status')
  for (const { select } of pairFields) select.setAttribute('aria-describedby', pairError.id)
  pairPanel.append(pairError, pairActions)
  const retry = doc.createElement('button')
  retry.type = 'button'
  retry.hidden = true
  const baselineAction = doc.createElement('button')
  baselineAction.type = 'button'
  baselineAction.hidden = overview ? !options.onOverviewBaselineChange : !options.onBaselineChange
  const baselineStatus = doc.createElement('p')
  baselineStatus.className = 'sigil-width-scan-baseline'
  baselineStatus.setAttribute('role', 'status')
  const baselineGroup = doc.createElement('div')
  baselineGroup.className = 'sigil-width-scan-baseline-group'
  const useBaselineHeight = doc.createElement('button')
  useBaselineHeight.type = 'button'
  baselineGroup.append(baselineStatus, useBaselineHeight)
  const actionStatus = doc.createElement('p')
  actionStatus.className = 'sigil-width-scan-action-status'
  actionStatus.setAttribute('role', 'status')
  const table = doc.createElement('table')
  table.id = title.id + '-results'
  table.classList.toggle('sigil-width-scan-overview', overview)
  issues.setAttribute('aria-controls', table.id)
  actions.append(issues, download, baselineAction, retry, pairToggle)
  const heading = table.createTHead().insertRow()
  const amountKey = overview
    ? 'overviewIssueCount'
    : check
      ? (`${check}_amount` as const)
      : 'bounds'
  const headings = (
    ['width', amountKey, overview ? 'overviewIncomplete' : check ? 'affected' : 'lines'] as const
  ).map((key) => {
    const cell = doc.createElement('th')
    cell.scope = 'col'
    heading.append(cell)
    return { key, cell }
  })
  const body = table.createTBody()
  const overviewRow = overview ? doc.createElement('tr') : undefined
  const overviewCell = overviewRow?.insertCell()
  const overviewGroup = overview ? doc.createElement('div') : undefined
  if (overviewCell && overviewGroup) {
    overviewCell.colSpan = headings.length
    overviewGroup.className = 'sigil-width-scan-checks'
    overviewGroup.id = title.id + '-checks'
    overviewGroup.setAttribute('role', 'group')
    overviewCell.append(overviewGroup)
  }
  const emptyBody = table.createTBody()
  const empty = emptyBody.insertRow().insertCell()
  empty.colSpan = headings.length
  const form = doc.createElement('form')
  form.noValidate = true
  const label = doc.createElement('label')
  const caption = doc.createElement('span')
  const input = doc.createElement('input')
  input.type = 'number'
  input.inputMode = 'numeric'
  input.min = String(MIN_VIEWPORT_WIDTH)
  input.max = String(MAX_VIEWPORT_WIDTH)
  input.step = '1'
  label.append(caption, input)
  const add = doc.createElement('button')
  add.type = 'submit'
  const clear = doc.createElement('button')
  clear.type = 'button'
  clear.setAttribute('aria-controls', table.id)
  const error = doc.createElement('p')
  error.id = title.id + '-error'
  error.setAttribute('role', 'alert')
  input.setAttribute('aria-describedby', error.id)
  form.append(label, add, clear, error)
  const measurement = doc.createElement('div')
  measurement.inert = true
  measurement.setAttribute('aria-hidden', 'true')
  measurement.style.cssText =
    'position:absolute;inset:0 auto auto 0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none'
  dialog.append(
    style,
    header,
    subjectRow,
    heightForm,
    hint,
    status,
    actions,
    pairPanel,
    actionStatus,
    baselineGroup,
    table,
    form,
    measurement,
  )

  const samples = new Map<number, ReturnType<typeof makeRow>>()
  const baseWidths = new Set([...defaults, ...options.currentWidths.filter(isViewportWidth)])
  const customWidths = new Set(options.customWidths)
  let baseline = check ? options.baseline : undefined
  const baselineWidths = new Map<number, LayoutWidthReading>()
  let overviewBaseline = overview ? options.overviewBaseline : undefined
  const overviewBaselineWidths = new Map<number, OverviewBaselineReports>()
  function syncBaselineWidths() {
    baselineWidths.clear()
    overviewBaselineWidths.clear()
    if (baseline?.height === height)
      for (const row of baseline.widths) baselineWidths.set(row.width, row)
    if (overviewBaseline?.height === height)
      for (const row of overviewBaseline.widths) overviewBaselineWidths.set(row.width, row.reports)
  }
  syncBaselineWidths()
  let frame: ReturnType<typeof createDeviceCompareFrame> | undefined
  let request: number | undefined
  let imageWaitTimer: number | undefined
  let waitingWidth: number | undefined
  let expandedWidth: number | undefined
  let imageWaitRemaining = cropWaitBudget
  let ready = false
  let closed = false
  let stopped: 'stale' | 'unavailable' | undefined
  let errorCode: 'duplicate' | 'invalid' | undefined
  let issuesOnly = false
  let pairOpen = false
  let pairChoiceKey = ''
  let previousScan: ScannedWidths | undefined
  let heightOpen = false
  let invalidHeight = false
  function t(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'device_compare.scan_' + key,
      labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }
  const overviewButtons = overviewGroup
    ? layoutChecks.map((check) => {
        const button = doc.createElement('button')
        button.type = 'button'
        const name = doc.createElement('span')
        const detail = doc.createElement('small')
        detail.id = `${overviewGroup.id}-${check}-measurement`
        button.setAttribute('aria-describedby', detail.id)
        button.append(name, detail)
        overviewGroup.append(button)
        button.addEventListener('click', () => {
          const width = expandedWidth
          const result = width === undefined ? undefined : samples.get(width)?.result
          if (
            width === undefined ||
            stopped ||
            engine.getTree() !== root ||
            result?.kind !== 'overview' ||
            !result.reports[check]
          )
            return
          close(false)
          options.onOpen(width, height, result.kind, check)
        })
        return { button, name, detail, check }
      })
    : []
  function makeRow(width: number) {
    const tr = doc.createElement('tr')
    const th = doc.createElement('th')
    th.scope = 'row'
    const button = doc.createElement('button')
    button.type = 'button'
    const dimension = doc.createElement('span')
    dimension.textContent = `${width} px`
    const device = doc.createElement('small')
    button.append(dimension, device)
    th.append(button)
    tr.append(th)
    const amount = doc.createElement('span')
    const beforeAmount = doc.createElement('small')
    tr.insertCell().append(amount, beforeAmount)
    const count = doc.createElement('span')
    const unmeasured = doc.createElement('small')
    const beforeCount = doc.createElement('small')
    tr.insertCell().append(count, unmeasured, beforeCount)
    button.addEventListener('click', () => {
      const result = samples.get(width)?.result
      if (stopped || engine.getTree() !== root || !result || result.kind === 'unavailable') return
      if (result.kind === 'overview') {
        expandedWidth = expandedWidth === width ? undefined : width
        render()
        return
      }
      close(false)
      options.onOpen(width, height, result.kind)
    })
    return {
      tr,
      button,
      amount,
      beforeAmount,
      count,
      unmeasured,
      beforeCount,
      device,
      result: undefined as WidthMeasurement | undefined,
    }
  }
  function insert(width: number) {
    const after = [...samples.keys()]
      .filter((candidate) => candidate > width)
      .sort((a, b) => a - b)[0]
    const row = makeRow(width)
    samples.set(width, row)
    body.insertBefore(row.tr, after === undefined ? null : samples.get(after)!.tr)
  }
  for (const width of new Set([
    ...baseWidths,
    ...customWidths,
    ...baselineWidths.keys(),
    ...overviewBaselineWidths.keys(),
  ]))
    insert(width)

  function readyWidths(): number[] {
    return [...samples]
      .filter(([, row]) => row.result && row.result.kind !== 'unavailable')
      .map(([width]) => width)
      .sort((left, right) => left - right)
  }

  function previousHeightScan() {
    return previousScan?.height !== height ? previousScan : undefined
  }

  function pairScans(): readonly ScannedWidths[] {
    const current = { height, widths: readyWidths() }
    const previous = previousHeightScan()
    return previous ? [previous, current] : [current]
  }

  function scannedSizeKey(width: number, height: number): string {
    return `${width}x${height}`
  }

  function selectedPair(scans: readonly ScannedWidths[]): CompareSizePair | undefined {
    const firstValue = pairFields[0]!.select.value
    const secondValue = pairFields[1]!.select.value
    if (!firstValue || !secondValue || firstValue === secondValue) return
    const sizes = scans.flatMap(({ height, widths }) =>
      widths.map((width) => ({ width, height, key: scannedSizeKey(width, height) })),
    )
    const first = sizes.find(({ key }) => key === firstValue)
    const second = sizes.find(({ key }) => key === secondValue)
    if (first && second)
      return createCompareSizePair(first.width, second.width, [first.height, second.height])
  }

  function renderPairSelection(busy: boolean) {
    if (!options.onOpenPair) return
    const scans = pairScans()
    const mixed = scans.length > 1
    const optionCount = scans.reduce((total, scan) => total + scan.widths.length, 0)
    pairToggle.textContent = t(mixed ? 'compareSizes' : 'compareWidths')
    pairToggle.setAttribute('aria-expanded', String(pairOpen))
    pairToggle.disabled = !!stopped || (!pairOpen && (busy || optionCount < 2))
    actions.hidden = pairOpen
    pairPanel.hidden = !pairOpen
    if (!pairOpen) return
    const choose = t(mixed ? 'chooseSize' : 'chooseWidth')
    const groups = scans.map((scan) => ({
      ...scan,
      label: t(scan.height === height ? 'currentScan' : 'previousScan').replace(
        '{height}',
        String(scan.height),
      ),
    }))
    const key = JSON.stringify([choose, groups])
    for (const { keys, caption, select } of pairFields) {
      caption.textContent = t(keys[mixed ? 1 : 0])
      if (key === pairChoiceKey) continue
      const previous = select.value
      const placeholder = doc.createElement('option')
      placeholder.value = ''
      placeholder.textContent = choose
      select.replaceChildren(
        placeholder,
        ...groups.flatMap<HTMLElement>(({ height, widths, label }) => {
          const options = widths.map((width) => {
            const option = doc.createElement('option')
            option.value = scannedSizeKey(width, height)
            option.textContent = formatViewportSize(width, mixed ? height : null)
            return option
          })
          if (!mixed || !options.length) return options
          const group = doc.createElement('optgroup')
          group.label = label
          group.append(...options)
          return [group]
        }),
      )
      if (Array.from(select.options).some(({ value }) => value === previous))
        select.value = previous
    }
    pairChoiceKey = key
    applyPair.textContent = t('applyPair')
    cancelPair.textContent = t('cancelPair')
    applyPair.disabled = !!stopped || busy || !selectedPair(scans)
    const first = pairFields[0]!.select.value
    const second = pairFields[1]!.select.value
    const duplicate = !!first && first === second
    pairError.textContent = duplicate ? t(mixed ? 'distinctSizes' : 'distinctWidths') : ''
    for (const { select } of pairFields) select.setAttribute('aria-invalid', String(duplicate))
  }

  function showsIssue(width: number, result: WidthMeasurement): boolean {
    return (
      hasIssue(result) ||
      (needsImages && incompleteReading(result)) ||
      (baselineWidths.get(width)?.excess ?? 0) > 0 ||
      Object.values(overviewBaselineWidths.get(width) ?? {}).some((report) => report.excess > 0)
    )
  }

  function removeUnusedWidths() {
    for (const [width, row] of samples) {
      if (
        baseWidths.has(width) ||
        customWidths.has(width) ||
        baselineWidths.has(width) ||
        overviewBaselineWidths.has(width)
      )
        continue
      row.tr.remove()
      samples.delete(width)
    }
  }

  function exportResults() {
    if (download.disabled || engine.getTree() !== root) return
    const component = target.kind === 'component' ? target : undefined
    const dimensions = [t('reportWidth'), t('reportHeight'), t('reportDevice')]
    const base = [...dimensions, t('reportResult')]
    const headers = overview
      ? [
          ...dimensions,
          t('overviewCheck'),
          t('reportResult'),
          t('overviewAmount'),
          t('overviewUnit'),
          t('affected'),
          t('reportUnmeasured'),
        ]
      : component
        ? [
            t('reportName'),
            t('reportId'),
            ...base,
            t('reportOuterWidth'),
            t('reportOuterHeight'),
            t('lines'),
          ]
        : [...base, `${t(amountKey)} (${check === 'crop' ? '%' : 'px'})`, t('affected')]
    if (check === 'crop') headers.push(t('reportUnmeasured'))
    if (baselineWidths.size || overviewBaselineWidths.size)
      headers.push(
        t(
          overview
            ? 'overviewBeforeAmount'
            : check === 'crop'
              ? 'beforeCropAmount'
              : 'beforeAmount',
        ),
        t('beforeItems'),
        t('change'),
      )
    const rows: string[][] = [headers]
    const widths = [...samples.keys()].sort((left, right) => left - right)
    for (const width of widths) {
      const result = samples.get(width)?.result
      if (!result || (issuesOnly && !showsIssue(width, result))) continue
      const size = [String(width), String(height), deviceLabel(deviceForViewportWidth(width), i18n)]
      if (overview) {
        for (const check of layoutChecks) {
          const report = result.kind === 'overview' ? result.reports[check] : undefined
          const measurable = report && !(report.unmeasured && !report.checked)
          const before = overviewBaselineWidths.get(width)?.[check]
          const change = before && report ? widthChange(before, report) : undefined
          rows.push([
            ...size,
            t(`${check}_name`),
            t(report ? resultLabel(report) : 'unavailable'),
            measurable ? String(measuredAmount(check, report.excess)) : '',
            check === 'crop' ? '%' : 'px',
            measurable ? String(report.count) : '',
            check === 'crop' && report ? String(report.unmeasured ?? 0) : '',
            ...(overviewBaselineWidths.size
              ? [
                  before ? String(measuredAmount(check, before.excess)) : '',
                  before ? String(before.count) : '',
                  change ? t(change) : '',
                ]
              : []),
          ])
        }
        continue
      }
      const context = [...size, t(resultLabel(result))]
      if (component) {
        const values =
          result.kind === 'box'
            ? [
                boxLength(result.width),
                boxLength(result.height),
                String(result.typography?.layout?.lines.length ?? ''),
              ]
            : ['', '', '']
        rows.push([component.name, component.id, ...context, ...values])
      } else {
        const values =
          result.kind === 'layout' && !(result.unmeasured && !result.checked)
            ? [String(measuredAmount(result.check, result.excess)), String(result.count)]
            : ['', '']
        if (check === 'crop')
          values.push(result.kind === 'layout' ? String(result.unmeasured ?? 0) : '')
        const before = baselineWidths.get(width)
        const change = before && result.kind === 'layout' ? widthChange(before, result) : undefined
        if (baselineWidths.size)
          values.push(
            before && check ? String(measuredAmount(check, before.excess)) : '',
            before ? String(before.count) : '',
            change ? t(change) : '',
          )
        rows.push([...context, ...values])
      }
    }
    const saved = downloadSpreadsheetText(
      dialog,
      writeTsvRows(rows),
      `sigil-width-scan-${overview ? 'overview' : (check ?? 'component')}.tsv`,
    )
    actionStatus.textContent = t(saved ? 'downloading' : 'downloadFailed')
  }

  function render() {
    title.textContent = t(titleKey)
    closeButton.textContent = t('close')
    const heightLabel = t('fixedHeight').replace('{height}', String(height))
    subject.textContent =
      target.kind === 'component' ? `${target.name} · ${heightLabel}` : heightLabel
    heightToggle.textContent = t('changeHeight')
    heightToggle.disabled = !!stopped
    heightToggle.setAttribute('aria-expanded', String(heightOpen))
    heightForm.hidden = !heightOpen
    heightCaption.textContent = t('heightInput')
    heightInput.setAttribute('aria-invalid', String(invalidHeight))
    applyHeight.textContent = t('scanHeight')
    useOriginalHeight.textContent = t('previewHeight')
    useOriginalHeight.hidden = height === originalHeight
    const heightMessage = invalidHeight
      ? t('invalid')
          .replace('{min}', String(MIN_VIEWPORT_WIDTH))
          .replace('{max}', String(MAX_VIEWPORT_WIDTH))
      : ''
    if (heightError.textContent !== heightMessage) heightError.textContent = heightMessage
    const pane = options.paneLabel()
    hint.textContent = pairOpen
      ? t(previousHeightScan() ? 'pairSizes' : 'pairHeight')
      : t(overview ? 'overviewHint' : check ? 'layoutHint' : 'hint').replace('{pane}', pane)
    caption.textContent = t('custom')
    add.textContent = t('add')
    issues.textContent = t(
      overview
        ? 'overviewNeedsAttention'
        : baselineWidths.size
          ? 'issuesBeforeOrAfter'
          : 'issuesOnly',
    )
    issues.setAttribute('aria-pressed', String(issuesOnly))
    issues.disabled = !!stopped
    download.textContent = t('download')
    retry.textContent = t(overview ? 'retryChecks' : 'retryImages')
    const baselineHeight = overviewBaseline?.height ?? baseline?.height
    baselineAction.textContent = t(baselineHeight !== undefined ? 'clearBaseline' : 'saveBaseline')
    useBaselineHeight.textContent = t('useBaselineHeight')
    useBaselineHeight.hidden =
      !!stopped || baselineHeight === undefined || baselineHeight === height
    empty.textContent = t('noAffectedWidths')
    form.hidden = !!stopped
    clear.textContent = t('clearWidths')
    clear.hidden = customWidths.size === 0
    const atLimit = customWidths.size >= maxCustomWidths
    add.disabled = input.disabled = atLimit
    input.setAttribute('aria-invalid', String(!!errorCode))
    error.textContent =
      errorCode === 'invalid'
        ? t('invalid')
            .replace('{min}', String(MIN_VIEWPORT_WIDTH))
            .replace('{max}', String(MAX_VIEWPORT_WIDTH))
        : errorCode
          ? t(errorCode)
          : atLimit
            ? t('limit').replace('{max}', String(maxCustomWidths))
            : ''
    for (const { cell, key } of headings) cell.textContent = t(key)
    let measured = 0
    let layoutReadings = 0
    let completeLayoutReadings = 0
    let incomplete = 0
    let affectedWidths = 0
    let issueWidths = 0
    const changes: Record<WidthChange, number> = { better: 0, worse: 0, mixed: 0, same: 0 }
    for (const [width, row] of samples) {
      const result = row.result
      const affected = hasIssue(result)
      if (needsImages && incompleteReading(result)) incomplete++
      const issue = !!result && showsIssue(width, result)
      if (issue) issueWidths++
      row.tr.hidden = issuesOnly && !!result && !issue
      if (result) measured++
      const device = deviceLabel(deviceForViewportWidth(width), i18n)
      const before = baselineWidths.get(width)
      const overviewBefore = overviewBaselineWidths.get(width)
      const widthLabel = customWidths.has(width)
        ? t('customWidth')
        : (before || overviewBefore) && !baseWidths.has(width)
          ? t('baselineWidth')
          : ''
      row.device.textContent = widthLabel ? `${device} · ${widthLabel}` : device
      if (widthLabel) row.button.setAttribute('aria-description', widthLabel)
      else row.button.removeAttribute('aria-description')
      row.button.disabled = !!stopped || !result || result.kind === 'unavailable'
      row.button.setAttribute(
        'aria-label',
        t(overview ? 'overviewExpand' : 'open')
          .replace('{width}', String(width))
          .replace('{pane}', pane),
      )
      if (overviewRow && overviewGroup) {
        const expanded =
          expandedWidth === width && !row.tr.hidden && !stopped && result?.kind === 'overview'
        row.button.setAttribute('aria-expanded', String(expanded))
        if (expanded) row.button.setAttribute('aria-controls', overviewGroup.id)
        else row.button.removeAttribute('aria-controls')
      }
      const change = before && result?.kind === 'layout' ? widthChange(before, result) : undefined
      if (change) changes[change]++
      if (before && check && result && change !== 'same') {
        const amount = before.checked === 0 ? t('noEligible') : layoutAmount(check, before.excess)
        row.beforeAmount.textContent =
          t('beforeValue').replace('{value}', amount) + (change ? ' · ' + t(change) : '')
        row.beforeCount.textContent = t('beforeValue').replace('{value}', String(before.count))
      } else {
        row.beforeAmount.textContent = ''
        row.beforeCount.textContent = ''
      }
      if (result?.kind === 'overview') {
        layoutReadings++
        if (Object.values(result.reports).some(canSaveReading)) completeLayoutReadings++
        if (affected) affectedWidths++
        row.tr.toggleAttribute('data-issue', affected)
        row.amount.textContent = String(result.issues)
        row.count.textContent = String(result.incomplete)
        if (overviewBefore) {
          const widthChanges = { better: 0, worse: 0, mixed: 0, same: 0 }
          for (const check of layoutChecks) {
            const previous = overviewBefore[check]
            const report = result.reports[check]
            const change = previous && report ? widthChange(previous, report) : undefined
            if (change) {
              widthChanges[change]++
              changes[change]++
            }
          }
          row.beforeAmount.textContent = (['worse', 'mixed', 'better'] as const)
            .filter((change) => widthChanges[change])
            .map((change) => t(`${change}Count`).replace('{count}', String(widthChanges[change])))
            .join(' · ')
        }
      } else if (result?.kind === 'layout') {
        layoutReadings++
        if (canSaveReading(result)) completeLayoutReadings++
        if (affected) affectedWidths++
        row.tr.toggleAttribute('data-issue', affected)
        row.amount.textContent = affected
          ? layoutAmount(result.check, result.excess)
          : t(resultLabel(result))
        row.count.textContent = result.unmeasured && !result.checked ? '—' : String(result.count)
        row.unmeasured.textContent = result.unmeasured
          ? t('unmeasured').replace('{count}', String(result.unmeasured))
          : ''
      } else if (result?.kind === 'box') {
        row.amount.textContent = `${boxLength(result.width)} × ${boxLength(result.height)} px`
        const lines = result.typography?.layout?.lines.length
        row.count.textContent = lines ? String(lines) : '—'
        row.unmeasured.textContent = ''
      } else {
        row.amount.textContent = t(result?.kind ?? (stopped ? 'unavailable' : 'pending'))
        row.count.textContent = '—'
        row.unmeasured.textContent = ''
      }
    }
    const busy = !stopped && measured < samples.size
    renderOverviewDetails()
    renderPairSelection(busy)
    emptyBody.hidden = !issuesOnly || busy || !!stopped || issueWidths > 0
    download.disabled = !!stopped || busy || (issuesOnly && issueWidths === 0)
    baselineAction.disabled =
      !!stopped || (baselineHeight === undefined && (busy || completeLayoutReadings === 0))
    retry.hidden = !!stopped || incomplete === 0
    retry.disabled = busy
    let message: string
    if (stopped) message = t(stopped)
    else if (!busy && layoutReadings > 0)
      message = t(check === 'overflow' ? 'overflowSummary' : 'layoutSummary')
        .replace('{affected}', String(affectedWidths))
        .replace('{total}', String(layoutReadings))
    else
      message = t(waitingWidth === undefined ? 'progress' : 'loadingImages')
        .replace('{width}', String(waitingWidth))
        .replace('{measured}', String(measured))
        .replace('{total}', String(samples.size))
    if (status.textContent !== message) status.textContent = message
    table.setAttribute('aria-busy', String(busy))
    let comparison = ''
    if (baselineHeight !== undefined && !stopped) {
      if (baselineHeight !== height)
        comparison = t('baselineHeight').replace('{height}', String(baselineHeight))
      else if (!busy)
        comparison =
          changes.better + changes.worse + changes.mixed + changes.same > 0
            ? t(overview ? 'overviewBaselineSummary' : 'baselineSummary')
                .replace('{better}', String(changes.better))
                .replace('{worse}', String(changes.worse))
                .replace('{mixed}', String(changes.mixed))
                .replace('{same}', String(changes.same))
            : t('baselineIncomparable')
      if (!overview && !busy && baselineHeight === height && changes.mixed)
        comparison += ' · ' + t('mixedWidths').replace('{count}', String(changes.mixed))
    }
    if (baselineStatus.textContent !== comparison) baselineStatus.textContent = comparison
    baselineGroup.hidden = pairOpen || !comparison
  }
  function renderOverviewDetails() {
    if (!overviewRow || !overviewGroup) return
    const width = expandedWidth
    const row = width === undefined ? undefined : samples.get(width)
    if (
      width === undefined ||
      stopped ||
      !row ||
      row.tr.hidden ||
      row.result?.kind !== 'overview'
    ) {
      overviewRow.remove()
      return
    }
    if (overviewRow.previousElementSibling !== row.tr) row.tr.after(overviewRow)
    overviewGroup.setAttribute('aria-label', t('overviewExpand').replace('{width}', String(width)))
    const beforeReports = overviewBaselineWidths.get(width)
    for (const { button, name, detail, check } of overviewButtons) {
      const report = row.result.reports[check]
      const before = beforeReports?.[check]
      const label = t(`${check}_name`)
      const issue = hasIssue(report)
      name.textContent = label
      button.disabled = !report
      button.toggleAttribute('data-issue', issue)
      button.setAttribute(
        'aria-label',
        t('overviewOpen').replace('{check}', label).replace('{width}', String(width)),
      )
      const parts =
        report && issue
          ? [
              layoutAmount(check, report.excess),
              t('overviewAffected').replace('{count}', String(report.count)),
            ]
          : [t(report ? resultLabel(report) : 'unavailable')]
      if (report?.unmeasured)
        parts.push(t('unmeasured').replace('{count}', String(report.unmeasured)))
      const change = before && report ? widthChange(before, report) : undefined
      if (before && change && change !== 'same') {
        const original = [
          layoutAmount(check, before.excess),
          t('overviewAffected').replace('{count}', String(before.count)),
        ].join(' · ')
        parts.push(t('beforeValue').replace('{value}', original), t(change))
      }
      detail.textContent = parts.join(' · ')
    }
  }
  function next() {
    if (
      !ready ||
      !frame ||
      closed ||
      stopped ||
      request !== undefined ||
      imageWaitTimer !== undefined
    )
      return
    const width = [...samples.keys()]
      .filter((value) => !samples.get(value)?.result)
      .sort((a, b) => a - b)[0]
    if (width === undefined) return
    const current = frame
    current.setDevice(deviceForViewportWidth(width), t(titleKey), width, undefined, height)
    request = win.requestAnimationFrame(() => {
      request = win.requestAnimationFrame(() => {
        request = undefined
        if (closed || stopped) return
        if (needsImages && samples.has(width)) waitForCropImages(current, width)
        else measureWidth(current, width)
      })
    })
  }

  function waitForCropImages(current: ReturnType<typeof createDeviceCompareFrame>, width: number) {
    const images = current.pendingCropImages({ loadLazy: true })
    if (!images.length || imageWaitRemaining <= 0) {
      measureWidth(current, width)
      return
    }
    waitingWidth = width
    const deadline = win.performance.now() + imageWaitRemaining
    function poll() {
      const remaining = Math.max(0, deadline - win.performance.now())
      if (
        remaining > 0 &&
        samples.has(width) &&
        images.some((image) => image.isConnected && !image.complete)
      ) {
        imageWaitTimer = win.setTimeout(poll, Math.min(100, remaining))
        return
      }
      imageWaitRemaining = remaining
      imageWaitTimer = undefined
      waitingWidth = undefined
      measureWidth(current, width)
    }
    imageWaitTimer = win.setTimeout(poll, Math.min(100, imageWaitRemaining))
    render()
  }

  function measureWidth(current: ReturnType<typeof createDeviceCompareFrame>, width: number) {
    const viewport = current.frame.contentWindow
    let result: WidthMeasurement = { kind: 'unavailable' }
    const sample = samples.get(width)
    if (sample && viewport?.innerWidth === width && viewport.innerHeight === height) {
      if (target.kind === 'component') result = current.measureComponent(target.id, true)
      else if (target.kind === 'layout') result = readLayout(current, target.check) ?? result
      else {
        const reports: Partial<Record<LayoutCheck, LayoutWidthMeasurement>> = {}
        let issues = 0
        let incomplete = 0
        for (const check of layoutChecks) {
          const report = readLayout(current, check)
          if (report) reports[check] = report
          if (hasIssue(report)) issues++
          if (!report || incompleteReading(report)) incomplete++
        }
        result = { kind: 'overview', reports, issues, incomplete }
      }
    }
    if (sample) sample.result = result
    render()
    next()
  }

  function readLayout(
    current: ReturnType<typeof createDeviceCompareFrame>,
    check: LayoutCheck,
  ): LayoutWidthMeasurement | undefined {
    const report = current.readLayoutIssues(check)
    if (report)
      return {
        kind: 'layout',
        check,
        excess: report.excess,
        count: report.targets.length,
        checked: report.checked,
        unmeasured: report.unmeasuredCropIds?.size,
      }
  }

  function cancelMeasurement() {
    if (request !== undefined) win.cancelAnimationFrame(request)
    request = undefined
    win.clearTimeout(imageWaitTimer)
    imageWaitTimer = undefined
    waitingWidth = undefined
  }
  function stop() {
    cancelMeasurement()
    win.clearTimeout(timer)
    frame?.destroy()
    frame = undefined
  }
  function fail(reason: NonNullable<typeof stopped>) {
    stopped = reason
    stop()
    issuesOnly = false
    pairOpen = false
    heightOpen = false
    actionStatus.textContent = ''
    if (
      form.contains(doc.activeElement) ||
      table.contains(doc.activeElement) ||
      actions.contains(doc.activeElement) ||
      pairPanel.contains(doc.activeElement) ||
      heightForm.contains(doc.activeElement) ||
      doc.activeElement === heightToggle ||
      baselineGroup.contains(doc.activeElement)
    )
      closeButton.focus()
    render()
  }
  function close(restoreFocus = true) {
    if (closed) return
    closed = true
    stop()
    stopEngine()
    stopLocale()
    dialog.close()
    dialog.remove()
    options.onClose()
    if (restoreFocus && trigger.isConnected) trigger.focus({ preventScroll: true })
  }
  function setHeightEditor(open: boolean) {
    heightOpen = open
    invalidHeight = false
    if (open) heightInput.value = String(height)
    render()
    ;(open ? heightInput : heightToggle).focus()
  }
  function scanAtHeight(nextHeight: number) {
    if (closed || stopped || engine.getTree() !== root) return
    if (nextHeight !== height && [...samples.values()].every(({ result }) => result)) {
      const widths = readyWidths()
      if (widths.length) previousScan = { height, widths }
    }
    cancelMeasurement()
    height = nextHeight
    imageWaitRemaining = cropWaitBudget
    expandedWidth = undefined
    pairOpen = false
    for (const { select } of pairFields) select.value = ''
    syncBaselineWidths()
    removeUnusedWidths()
    for (const width of [...baselineWidths.keys(), ...overviewBaselineWidths.keys()]) {
      if (!samples.has(width)) insert(width)
    }
    for (const row of samples.values()) row.result = undefined
    actionStatus.textContent = ''
    setHeightEditor(false)
    next()
  }
  heightToggle.addEventListener('click', () => setHeightEditor(!heightOpen))
  heightForm.addEventListener('submit', (event) => {
    event.preventDefault()
    const nextHeight = heightInput.valueAsNumber
    if (isViewportDimension(nextHeight)) scanAtHeight(nextHeight)
    else {
      invalidHeight = true
      render()
      heightInput.focus()
    }
  })
  heightInput.addEventListener('input', () => {
    if (!invalidHeight) return
    invalidHeight = false
    render()
  })
  useOriginalHeight.addEventListener('click', () => scanAtHeight(originalHeight))
  useBaselineHeight.addEventListener('click', () => {
    const savedHeight = (overviewBaseline ?? baseline)?.height
    if (savedHeight !== undefined) scanAtHeight(savedHeight)
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (stopped || customWidths.size >= maxCustomWidths) return
    const width = input.valueAsNumber
    errorCode = !isViewportWidth(width) ? 'invalid' : samples.has(width) ? 'duplicate' : undefined
    if (!errorCode) {
      if (needsImages && [...samples.values()].every(({ result }) => result))
        imageWaitRemaining = cropWaitBudget
      customWidths.add(width)
      insert(width)
      options.onCustomWidthsChange([...customWidths])
      input.value = ''
      issuesOnly = false
      actionStatus.textContent = ''
    }
    render()
    ;(input.disabled ? clear : input).focus()
    next()
  })
  clear.addEventListener('click', () => {
    if (stopped || !customWidths.size) return
    customWidths.clear()
    removeUnusedWidths()
    options.onCustomWidthsChange([])
    errorCode = undefined
    actionStatus.textContent = t('widthsCleared')
    render()
    input.focus()
  })
  baselineAction.addEventListener('click', () => {
    if (baselineAction.disabled || baselineAction.hidden || engine.getTree() !== root) return
    if (baseline || overviewBaseline) {
      baseline = undefined
      baselineWidths.clear()
      overviewBaseline = undefined
      overviewBaselineWidths.clear()
      removeUnusedWidths()
      actionStatus.textContent = t('baselineCleared')
    } else if (overview) {
      const widths: WidthScanOverviewBaseline['widths'][number][] = []
      for (const [width, { result }] of samples) {
        if (result?.kind !== 'overview') continue
        const reports: Partial<Record<LayoutCheck, LayoutWidthReading>> = {}
        for (const check of layoutChecks) {
          const reading = result.reports[check]
          if (!canSaveReading(reading)) continue
          const { excess, count, checked } = reading
          reports[check] = { excess, count, checked }
        }
        if (!Object.keys(reports).length) continue
        overviewBaselineWidths.set(width, reports)
        widths.push({ width, reports })
      }
      if (!widths.length) return
      overviewBaseline = { height, widths }
      actionStatus.textContent = t('baselineSaved')
    } else {
      const widths = [...samples].flatMap(([width, { result }]) => {
        if (!canSaveReading(result)) return []
        const { excess, count, checked } = result
        baselineWidths.set(width, { excess, count, checked })
        return [{ width, excess, count, checked }]
      })
      if (!widths.length) return
      baseline = { height, widths }
      actionStatus.textContent = t('baselineSaved')
    }
    if (overview) options.onOverviewBaselineChange?.(overviewBaseline)
    else options.onBaselineChange?.(baseline)
    render()
  })
  issues.addEventListener('click', () => {
    issuesOnly = !issuesOnly
    actionStatus.textContent = ''
    render()
  })
  download.addEventListener('click', exportResults)
  function cancelPairSelection() {
    pairOpen = false
    for (const { select } of pairFields) select.value = ''
    render()
    pairToggle.focus({ preventScroll: true })
  }
  pairToggle.addEventListener('click', () => {
    if (pairToggle.disabled) return
    pairOpen = true
    render()
    const scans = pairScans()
    const shared = options.currentWidths.find((width) =>
      scans.every((scan) => scan.widths.includes(width)),
    )
    if (scans.length === 2 && shared !== undefined) {
      for (const [index, scan] of scans.entries())
        pairFields[index]!.select.value = scannedSizeKey(shared, scan.height)
      render()
    }
    pairFields[0]!.select.focus({ preventScroll: true })
  })
  cancelPair.addEventListener('click', cancelPairSelection)
  for (const { select } of pairFields) select.addEventListener('change', render)
  applyPair.addEventListener('click', () => {
    const pair = selectedPair(pairScans())
    if (applyPair.disabled || !options.onOpenPair || !pair || engine.getTree() !== root) return
    close(false)
    options.onOpenPair(pair)
  })
  retry.addEventListener('click', () => {
    if (stopped || retry.disabled || retry.hidden) return
    imageWaitRemaining = cropWaitBudget
    for (const sample of samples.values()) {
      if (incompleteReading(sample.result)) sample.result = undefined
    }
    actionStatus.textContent = ''
    if (doc.activeElement === retry) closeButton.focus()
    render()
    next()
  })
  input.addEventListener('input', () => {
    if (errorCode) {
      errorCode = undefined
      render()
    }
  })
  closeButton.addEventListener('click', () => close())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (heightOpen) setHeightEditor(false)
    else if (pairOpen) cancelPairSelection()
    else close()
  })
  dialog.addEventListener('close', () => close())
  const stopLocale = subscribeLocale(i18n, render)
  const stopEngine = engine.subscribe((event) => {
    if (
      !closed &&
      !stopped &&
      (engine.getTree() !== root || event.type === 'metadata' || event.type === 'stylesheets')
    )
      fail('stale')
  })
  mount.append(dialog)
  dialog.showModal()
  closeButton.focus()
  render()
  const timer = win.setTimeout(() => fail('unavailable'), 3000)
  try {
    const width = defaults[0]!
    frame = createDeviceCompareFrame(measurement, {
      canvasFrame,
      root,
      richText: options.richText,
      stylesheets: snapshot.stylesheets,
      device: deviceForViewportWidth(width),
      viewportWidth: width,
      viewportHeight: height,
      title: t(titleKey),
      onReady() {
        if (ready || stopped || !frame) return
        ready = true
        win.clearTimeout(timer)
        if (options.view)
          frame.setDevice(deviceForViewportWidth(width), t(titleKey), width, options.view, height)
        next()
      },
    })
  } catch {
    fail('unavailable')
  }
  return { close }
}
