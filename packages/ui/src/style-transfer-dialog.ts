import {
  createId,
  findNode,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import {
  createStyleChangesPreviewPanel,
  previewCaptions,
  styleChangesPreviewStyles,
  type StylePreviewView,
} from './style-transfer-preview-panel.js'
import {
  applyStyleTransferTargets,
  collectStyleTransferLayers,
  collectStyleTransferTargets,
  collectStyleTransferUpdates,
  filterStyleTransferTargets,
  previewSelectedStyle,
  styleTransferDeviceOrder,
  writeStyleTransferChanges,
  type StyleTransferSnapshot,
  type StyleTransferTarget,
} from './style-transfer-targets.js'
import {
  styleTransferChanges,
  styleTransferComparisonProperties,
  styleTransferGroup,
  styleTransferGroups,
} from './style-transfer-values.js'
import { COMPARE_DEVICE_WIDTHS } from './viewport-width.js'

interface StyleTransferDialogOptions {
  mount: HTMLElement
  engine: Engine
  device: ResponsiveDevice
  snapshot: StyleTransferSnapshot
  trigger: HTMLElement
  canvasFrame?: HTMLIFrameElement
  previewViewportWidth?: number
  previewTargetId?: string
  presetChoices?: {
    selected: string
    entries: readonly { id: string; snapshot: StyleTransferSnapshot }[]
    onApplied(id: string): void
  }
  chooseDeclarations?: { targetName: string; initialSelection?: readonly string[] }
  targetScope?: ReadonlySet<string>
  getTrigger?: () => HTMLElement | undefined
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  canApply?: () => boolean
  onApplied?: (count: number) => void
  onClose?: () => void
}

const captions = {
  ...previewCaptions,
  title: ['批次套用樣式', 'Apply styles to multiple components'],
  scopedTitle: ['套用樣式至相符圖層', 'Apply styles to search matches'],
  singleTitle: ['預覽套用樣式', 'Preview style application'],
  pairTitle: ['沿用圖層樣式', 'Use layer styles'],
  destination: ['套用至「{name}」', 'Apply to “{name}”'],
  origin: ['複製自「{name}」的{device}樣式', 'Copied from {name} on {device}'],
  preset: ['樣式預設「{name}」 · {device}', 'Style preset “{name}” · {device}'],
  choosePreset: ['切換預設', 'Switch preset'],
  comparePreset: ['對照預設', 'Compare with'],
  currentStyle: ['目前樣式', 'Current styles'],
  scope: ['套用至{device} · {groups}', 'Apply on {device} · {groups}'],
  declarations: ['CSS 宣告（{count}/{total}）', 'CSS declarations ({count}/{total})'],
  noDeclarations: ['尚未勾選宣告', 'No declarations selected'],
  targets: ['套用裝置', 'Apply on devices'],
  deviceImpact: ['各裝置變更', 'Changes by device'],
  writeOne: ['寫入 1 個元件', 'Writes to 1 component'],
  writeMany: ['寫入 {count} 個元件', 'Writes to {count} components'],
  inheritOne: ['1 個元件沿用寬版變更', '1 component inherits updates'],
  inheritMany: ['{count} 個元件沿用寬版變更', '{count} components inherit updates'],
  noDeviceChanges: ['無變更', 'No changes'],
  search: ['搜尋元件', 'Search components'],
  searchSelected: ['搜尋已選元件', 'Search selected components'],
  hint: ['名稱、類型或路徑', 'Name, type or path'],
  review: ['查看已選（{count}）', 'Review selected ({count})'],
  match: ['勾選相符元件（{count}）', 'Select matches ({count})'],
  unmatch: ['取消勾選相符元件（{count}）', 'Deselect matches ({count})'],
  results: ['{count} 個結果', '{count} results'],
  empty: ['沒有符合的元件', 'No matching components'],
  none: ['尚未勾選元件', 'No components selected'],
  more: ['顯示更多元件', 'Show more components'],
  source: ['樣式來源', 'Style source'],
  locked: ['已鎖定', 'Locked'],
  same: ['樣式已相同', 'Already matches'],
  stale: [
    '部分元件已無法套用，已更新選取範圍。',
    'Some components are no longer eligible. Your selection has been updated.',
  ],
  singleStale: ['目前沒有可預覽的樣式變更。', 'There are no available style changes to preview.'],
  failed: [
    '暫時無法套用樣式，請確認目前選取的元件。',
    'Could not apply styles. Check the selected components.',
  ],
  preview: ['預覽變更', 'Preview changes'],
  back: ['返回選取', 'Back to selection'],
  backDeclarations: ['返回 CSS 宣告', 'Back to CSS declarations'],
  changed: [
    '頁面已更新，請重新預覽。',
    'The page changed. Preview again to see the latest styles.',
  ],
  previewFailed: ['無法開啟樣式預覽。', 'Could not open the style preview.'],
  cancel: ['取消', 'Cancel'],
  apply: ['套用至 {count} 個元件', 'Apply to {count} components'],
  applyOne: ['套用至 1 個元件', 'Apply to 1 component'],
  applySelected: ['套用樣式', 'Apply styles'],
  applyPreset: ['套用「{name}」', 'Apply “{name}”'],
} as const

const deviceNames = {
  desktop: ['桌面', 'desktop'],
  tablet: ['平板', 'tablet'],
  mobile: ['手機', 'mobile'],
} as const
const groupNames = {
  appearance: ['外觀', 'Appearance'],
  typography: ['文字排版', 'Typography'],
  spacing: ['內外距', 'Spacing'],
  layout: ['版面配置', 'Layout'],
  other: ['其他樣式', 'Other styles'],
} as const
const pageSize = 40

const styles = `
.sigil-style-target-dialog {
  --st-bg:var(--sigil-color-surface,#fff);--st-text:var(--sigil-color-text,#172033);--st-muted:var(--sigil-color-muted,#475569);
  --st-line:var(--sigil-color-border,#cbd5e1);--st-accent:var(--sigil-color-accent,#4338ca);
  --st-soft:var(--sigil-color-accent-soft,#eef2ff);--st-on-accent:#fff;
  color-scheme:light;box-sizing:border-box;inline-size:min(34rem,calc(100% - 20px));max-inline-size:100%;
  max-block-size:calc(100dvh - 20px);padding:0;margin:auto;border:1px solid var(--st-line);border-radius:10px;
  overflow:auto;overscroll-behavior:contain;background:var(--st-bg);color:var(--st-text);
  box-shadow:0 16px 48px #0f172a42;font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-theme-dark .sigil-style-target-dialog,.sigil-style-target-dialog.sigil-theme-dark {
  color-scheme:dark;--st-bg:var(--sigil-color-surface,#1e293b);--st-text:var(--sigil-color-text,#f1f5f9);
  --st-muted:var(--sigil-color-muted,#bac7d7);--st-line:var(--sigil-color-border-strong,#64748b);
  --st-accent:var(--sigil-color-accent,#a5b4fc);--st-soft:var(--sigil-color-accent-soft,#343557);--st-on-accent:#111827;
}
.sigil-style-target-dialog::backdrop {background:#0f172a70;}
.sigil-style-target-dialog [hidden] {display:none;}
.sigil-style-target-dialog[open] {display:flex;flex-direction:column;}
.sigil-style-target-head,.sigil-style-target-tools,.sigil-style-target-foot {flex:none;padding:12px 16px;}
.sigil-style-target-head {border-bottom:1px solid var(--st-line);}
.sigil-style-target-dialog h2 {margin:0 0 6px;font-size:1.125rem;}
.sigil-style-target-dialog p {margin:0;overflow-wrap:anywhere;}
.sigil-style-target-origin,.sigil-style-target-path,.sigil-style-target-results {color:var(--st-muted);}
.sigil-style-target-tools {display:grid;gap:8px;}
.sigil-style-target-devices {display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:8px;}
.sigil-style-target-presets {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),1fr));gap:6px;margin-block-end:4px;}
.sigil-style-target-dialog :is(.sigil-style-target-devices,.sigil-style-preview-device > label) {position:relative;}
.sigil-style-target-dialog :is(.sigil-style-target-devices,.sigil-style-preview-device > label)::after {
  content:'';pointer-events:none;position:absolute;inset-inline-end:12px;inset-block-end:19px;
  inline-size:6px;block-size:6px;border-right:2px solid var(--st-muted);
  border-bottom:2px solid var(--st-muted);transform:rotate(45deg);}
.sigil-style-target-dialog :is(.sigil-style-target-devices,.sigil-style-preview-device) select {
  appearance:none;box-sizing:border-box;min-block-size:44px;min-inline-size:0;max-inline-size:100%;padding-inline:8px 26px;
  border:1px solid var(--st-line);border-radius:6px;background:var(--st-bg);color:inherit;font:inherit;}
.sigil-style-target-dialog button,.sigil-style-target-dialog input[type=search] {
  box-sizing:border-box;min-height:44px;min-width:0;padding:5px 10px;border:1px solid var(--st-line);
  border-radius:6px;background:var(--st-bg);color:inherit;font:inherit;
}
.sigil-style-target-dialog input[type=search] {width:100%;}
.sigil-style-target-dialog button {cursor:pointer;}
.sigil-style-target-dialog button:disabled {opacity:.55;cursor:default;}
.sigil-style-target-dialog :is(input,button,select):focus-visible,.sigil-style-target-row:has(input:focus-visible) {
  outline:2px solid var(--st-accent);outline-offset:-2px;
}
.sigil-style-target-options,.sigil-style-target-actions {display:flex;align-items:center;flex-wrap:wrap;gap:6px;}
.sigil-style-target-results {margin-inline-end:auto;font-size:.85rem;}
.sigil-style-target-options button {padding-inline:8px;}
.sigil-style-target-options [aria-pressed=true] {background:var(--st-soft);border-color:var(--st-accent);color:var(--st-accent);}
.sigil-style-target-declarations {min-inline-size:0;border:1px solid var(--st-line);border-radius:6px;}
.sigil-style-target-declarations summary {min-block-size:44px;align-content:center;padding:0 8px;cursor:pointer;}
.sigil-style-target-declarations summary:focus-visible {outline:2px solid var(--st-accent);outline-offset:-2px;}
.sigil-style-target-declaration-list {max-block-size:min(11rem,28dvh);overflow:auto;overscroll-behavior:contain;}
.sigil-style-target-declaration-list label {
  display:grid;grid-template-columns:auto minmax(0,3fr) minmax(0,2fr);align-items:center;gap:8px;
  min-block-size:44px;padding:4px 8px;border-block-start:1px solid var(--st-line);cursor:pointer;}
.sigil-style-target-declaration-list input {margin:0;accent-color:var(--st-accent);}
.sigil-style-target-declaration-list code {overflow-wrap:anywhere;}
.sigil-style-target-declaration-list code:last-child {color:var(--st-muted);text-align:end;}
.sigil-style-target-scroll {min-block-size:4rem;max-block-size:46dvh;overflow-y:auto;overscroll-behavior:contain;
  border-block:1px solid var(--st-line);scrollbar-gutter:stable;}
.sigil-style-target-list {margin:0;padding:0;list-style:none;}
.sigil-style-target-list li + li {border-top:1px solid var(--st-line);}
.sigil-style-target-row {box-sizing:border-box;display:flex;align-items:center;min-block-size:48px;gap:10px;
  padding:6px 16px;cursor:pointer;}
.sigil-style-target-row:has(input:checked) {background:var(--st-soft);}
.sigil-style-target-row:has(input:disabled) {cursor:default;}
.sigil-style-target-row input {flex:none;inline-size:17px;block-size:17px;margin:0;accent-color:var(--st-accent);}
.sigil-style-target-label {flex:1;min-inline-size:0;overflow-wrap:anywhere;}
.sigil-style-target-label strong,.sigil-style-target-path {display:block;}
.sigil-style-target-path,.sigil-style-target-reason {font-size:.8125rem;color:var(--st-muted);}
.sigil-style-target-reason {max-inline-size:32%;text-align:end;overflow-wrap:anywhere;}
.sigil-style-target-more {margin:6px 16px;}
.sigil-style-target-empty {padding:16px;}
.sigil-style-target-foot {display:grid;gap:6px;}
.sigil-style-target-device-impact {min-inline-size:0;border:1px solid var(--st-line);border-radius:6px;}
.sigil-style-target-device-impact summary {min-block-size:44px;align-content:center;cursor:pointer;padding:0 8px;}
.sigil-style-target-device-impact summary:focus-visible {outline:2px solid var(--st-accent);outline-offset:-2px;}
.sigil-style-target-device-impact dl {margin:0;padding:0 8px;max-block-size:min(8rem,25dvh);overflow:auto;}
.sigil-style-target-device-impact dl > div:not([hidden]) {
  display:grid;grid-template-columns:minmax(5ch,auto) minmax(0,1fr);gap:8px;border-block-start:1px solid var(--st-line);padding:5px 0;}
.sigil-style-target-device-impact dd {margin:0;overflow-wrap:anywhere;color:var(--st-muted);}
.sigil-style-target-actions {justify-content:flex-end;}
.sigil-style-target-dialog .sigil-style-target-apply {background:var(--st-accent);border-color:var(--st-accent);color:var(--st-on-accent);font-weight:600;}
.sigil-style-target-dialog:has(.sigil-style-target-presets) .sigil-style-target-apply {max-inline-size:100%;overflow-wrap:anywhere;}
.sigil-style-target-dialog.sigil-style-preview-open {inline-size:min(71rem,calc(100% - 20px));block-size:min(52rem,calc(100dvh - 20px));}
${styleChangesPreviewStyles}
.sigil-style-target-actions .sigil-style-target-back {margin-inline-end:auto;}
.sigil-style-target-dialog[data-preview-selection] .sigil-style-preview-location strong {display:none;}
@media (max-width:620px),(max-height:440px) {
  .sigil-style-target-dialog.sigil-style-preview-open {overflow:hidden;}
  .sigil-style-preview-open > .sigil-style-target-preview:not([hidden]) {flex:1 1 0;min-block-size:0;overflow:auto;overscroll-behavior:contain;}
  .sigil-style-preview-open .sigil-style-preview-location {flex:none;}
  .sigil-style-preview-open .sigil-style-preview-viewport {min-block-size:8rem;}
  .sigil-style-preview-open .sigil-style-preview-viewport:has([data-comparing]) {min-block-size:12rem;}
}
@media (max-width:520px) {
  .sigil-style-target-dialog.sigil-style-preview-open {inline-size:calc(100% - 8px);block-size:calc(100dvh - 8px);max-block-size:calc(100dvh - 8px);}
  .sigil-style-target-dialog :is(input[type=search],select) {font-size:16px;}
  .sigil-style-target-head,.sigil-style-target-tools,.sigil-style-target-foot {padding:8px 10px;}
  .sigil-style-target-row {padding-inline:10px;}
  .sigil-style-preview-open .sigil-style-preview-location {display:grid;grid-template-columns:auto minmax(0,1fr);gap:2px 8px;}
  .sigil-style-preview-open .sigil-style-preview-location span {grid-column:2;}
  .sigil-style-preview-open .sigil-style-preview-size-change {grid-column:2;margin-inline-start:0;}
}
@media (orientation:landscape) and (max-height:440px) {
  .sigil-style-target-dialog.sigil-style-preview-open {inline-size:calc(100% - 8px);block-size:calc(100dvh - 8px);max-block-size:calc(100dvh - 8px);}
  .sigil-style-preview-open .sigil-style-target-head {display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:0 12px;padding:4px 10px;}
  .sigil-style-preview-open .sigil-style-target-head h2 {grid-row:span 2;margin:0;}
  .sigil-style-preview-open .sigil-style-target-head p {overflow:hidden;white-space:nowrap;text-overflow:ellipsis;}
  .sigil-style-preview-open .sigil-style-target-foot {padding:4px 10px;}
}
`

export function openStyleTransferDialog(opts: StyleTransferDialogOptions): { close(): void } {
  const { mount, engine, device, snapshot: initialSnapshot, trigger, i18n, previewTargetId } = opts
  const targetName = previewTargetId ? opts.chooseDeclarations?.targetName : undefined
  const chooseDeclarations = targetName !== undefined
  const initialSelection = chooseDeclarations
    ? opts.chooseDeclarations?.initialSelection
    : undefined
  const canReturnToSelection = !previewTargetId || chooseDeclarations
  const doc = mount.ownerDocument
  const sessionRoot = engine.getTree().id
  const events = new AbortController()
  const { signal } = events
  const id = 'sigil-style-targets-' + createId()
  function withClass<T extends HTMLElement>(el: T, part: string): T {
    el.className = 'sigil-style-target-' + part
    return el
  }
  function button(part?: string) {
    const el = doc.createElement('button')
    if (part) withClass(el, part)
    el.type = 'button'
    return el
  }
  const dialog = withClass(doc.createElement('dialog'), 'dialog')
  const targetScope = opts.targetScope && new Set(opts.targetScope)
  dialog.toggleAttribute('data-preview-selection', previewTargetId !== undefined)
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  dialog.setAttribute('aria-modal', 'true')
  const style = doc.createElement('style')
  style.textContent = styles
  const head = withClass(doc.createElement('header'), 'head')
  const title = doc.createElement('h2')
  title.id = id + '-title'
  dialog.setAttribute('aria-labelledby', title.id)
  const origin = withClass(doc.createElement('p'), 'origin')
  const destination = withClass(doc.createElement('p'), 'destination')
  destination.hidden = !chooseDeclarations
  const scope = doc.createElement('p')
  head.append(title, origin, destination, scope)
  const presetChoices = opts.presetChoices
  const presetSelect = presetChoices && doc.createElement('select')
  const presetCaption = presetSelect && doc.createElement('span')
  const referenceSelect = presetChoices && doc.createElement('select')
  const referenceCaption = referenceSelect && doc.createElement('span')
  const currentOption = referenceSelect?.appendChild(doc.createElement('option'))
  if (currentOption) currentOption.value = ''
  let activePreset = presetChoices?.selected
  let referencePreset = ''
  const presetOptions = presetChoices?.entries.map(({ id, snapshot }) => {
    const option = doc.createElement('option')
    const reference = doc.createElement('option')
    option.value = reference.value = id
    presetSelect?.append(option)
    referenceSelect?.append(reference)
    return { id, snapshot, option, reference }
  })
  if (presetSelect && presetCaption && referenceSelect && referenceCaption) {
    const selectors = withClass(doc.createElement('div'), 'presets')
    const field = withClass(doc.createElement('label'), 'devices')
    field.append(presetCaption, presetSelect)
    const against = withClass(doc.createElement('label'), 'devices')
    against.append(referenceCaption, referenceSelect)
    selectors.append(field, against)
    head.insertBefore(selectors, origin)
    origin.hidden = true
  }
  const tools = withClass(doc.createElement('div'), 'tools')
  const search = doc.createElement('input')
  search.type = 'search'
  search.setAttribute('aria-keyshortcuts', 'ArrowDown')
  const deviceField = withClass(doc.createElement('label'), 'devices')
  const deviceCaption = doc.createElement('span')
  const deviceSelect = doc.createElement('select')
  const scopes = styleTransferDeviceOrder.map((target) => [target])
  if (engine.updateStyleLayers) {
    scopes.push(
      styleTransferDeviceOrder.filter((target) => target !== 'desktop'),
      styleTransferDeviceOrder.filter((target) => target !== 'tablet'),
      styleTransferDeviceOrder.filter((target) => target !== 'mobile'),
      [...styleTransferDeviceOrder],
    )
  }
  const scopeOptions = scopes.map((targets) => {
    const option = doc.createElement('option')
    option.value = targets.join('+')
    deviceSelect.append(option)
    return { option, targets }
  })
  deviceField.append(deviceCaption, deviceSelect)
  deviceSelect.value = device
  const declarations = withClass(doc.createElement('details'), 'declarations')
  const declarationSummary = doc.createElement('summary')
  const declarationList = withClass(doc.createElement('div'), 'declaration-list')
  const declarationEntries = canReturnToSelection
    ? Object.entries(initialSnapshot.values).filter(([key]) =>
        initialSnapshot.selected.has(styleTransferGroup(key)),
      )
    : []
  const declarationControls = declarationEntries.map(([key, value], index) => {
    const row = doc.createElement('label')
    const input = doc.createElement('input')
    input.type = 'checkbox'
    input.checked = initialSelection?.includes(key) ?? true
    const name = doc.createElement('code')
    name.id = `${id}-declaration-${index}`
    name.textContent = key
    const authored = doc.createElement('code')
    authored.id = `${name.id}-value`
    authored.textContent = value
    input.setAttribute('aria-labelledby', name.id)
    input.setAttribute('aria-describedby', authored.id)
    row.append(input, name, authored)
    declarationList.append(row)
    return { key, value, input }
  })
  declarations.hidden = declarationEntries.length < (chooseDeclarations ? 1 : 2)
  declarations.open = chooseDeclarations
  declarations.append(declarationSummary, declarationList)
  const options = withClass(doc.createElement('div'), 'options')
  const count = withClass(doc.createElement('span'), 'results')
  count.setAttribute('role', 'status')
  const selectMatches = button()
  const review = button()
  options.append(count, selectMatches, review)
  tools.append(search, deviceField, declarations, options)
  search.hidden = deviceField.hidden = options.hidden = chooseDeclarations
  const scroll = withClass(doc.createElement('div'), 'scroll')
  const list = withClass(doc.createElement('ul'), 'list')
  list.id = id + '-list'
  search.setAttribute('aria-controls', list.id)
  review.setAttribute('aria-controls', list.id)
  const empty = withClass(doc.createElement('p'), 'empty')
  const more = button('more')
  scroll.append(list, empty, more)
  const foot = withClass(doc.createElement('footer'), 'foot')
  const previewMount = withClass(doc.createElement('div'), 'preview')
  previewMount.hidden = true
  const message = doc.createElement('p')
  message.setAttribute('role', 'status')
  const deviceImpact = withClass(doc.createElement('details'), 'device-impact')
  const impactSummary = doc.createElement('summary')
  const impactList = doc.createElement('dl')
  const impactRows = styleTransferDeviceOrder.map((device) => {
    const row = doc.createElement('div')
    const name = doc.createElement('dt')
    const description = doc.createElement('dd')
    row.append(name, description)
    impactList.append(row)
    return { device, row, name, description }
  })
  deviceImpact.append(impactSummary, impactList)
  deviceImpact.hidden = true
  const actions = withClass(doc.createElement('div'), 'actions')
  const cancel = button()
  const apply = button('apply')
  const showPreview = button()
  showPreview.hidden = !opts.canvasFrame
  const back = button('back')
  back.hidden = true
  actions.append(back, cancel, showPreview, apply)
  foot.append(message, deviceImpact, actions)
  dialog.append(style, head, tools, scroll, previewMount, foot)
  const chosen = new Set<string>()
  const retained = new Set(targetScope)
  const includes = (target: StyleTransferTarget) =>
    retained.has(target.id) && (target.status === 'ready' || target.status === 'same')
  function selectTarget(target: StyleTransferTarget, selected: boolean) {
    if (selected) {
      if (target.status === 'ready') chosen.add(target.id)
      retained.add(target.id)
    } else {
      chosen.delete(target.id)
      retained.delete(target.id)
    }
  }
  function readSelectedDeclarations(): StyleTransferSnapshot {
    const checked = declarationControls.filter(({ input }) => input.checked)
    return {
      ...initialSnapshot,
      values: Object.fromEntries(checked.map(({ key, value }) => [key, value])),
      selected: new Set(checked.map(({ key }) => styleTransferGroup(key))),
    }
  }
  let snapshot = initialSelection ? readSelectedDeclarations() : initialSnapshot
  let hasDeclarations = !initialSelection || snapshot.selected.size > 0
  let destinations: readonly ResponsiveDevice[] = [device]
  let cachedMultiDevicePlan: ReturnType<typeof createMultiDevicePlan> | undefined
  let candidates: StyleTransferTarget[] = []
  let matches: readonly StyleTransferTarget[] = []
  let eligibleMatches: StyleTransferTarget[] = []
  const allView = { query: '', limit: pageSize, scrollTop: 0 }
  const selectedView = { query: '', limit: pageSize, scrollTop: 0 }
  let reviewing = false
  const currentView = () => (reviewing ? selectedView : allView)
  const batchMatches = () => (reviewing ? matches : eligibleMatches)
  let closed = false
  let submitting = false
  let pending = false
  let composing = false
  let failure: 'stale' | 'failed' | 'changed' | 'previewFailed' | undefined
  let preview: ReturnType<typeof createStyleChangesPreviewPanel> | undefined
  let savedPreview: StylePreviewView | undefined
  let previewRoot: ReturnType<Engine['getTree']> | undefined
  let selectedPlan: ReturnType<typeof previewSelectedStyle>
  let pageRevision = 0
  let previewRevision = 0
  let savedListScroll = 0
  let lang: 0 | 1 = 0
  const labelDevice = (key: ResponsiveDevice) =>
    uiText(i18n, 'device.' + key, deviceNames[key][lang])
  const labelsFor = (devices: readonly ResponsiveDevice[]) =>
    devices.map(labelDevice).join(lang ? ' / ' : '、')
  const controls = new Map<string, HTMLInputElement>()
  const currentTrigger = () => (opts.getTrigger ? opts.getTrigger() : trigger)
  const watched = new Set<Node>()
  function hostPath(): Set<Node> | undefined {
    const active = currentTrigger()
    if (
      !active?.isConnected ||
      !dialog.isConnected ||
      dialog.parentNode !== mount ||
      opts.canApply?.() === false
    )
      return
    const path = new Set<Node>()
    for (const start of [mount, active]) {
      let node: Node | null = start
      while (node && !path.has(node)) {
        if (node.nodeType === 1 && (node as Element).matches('[hidden],[inert]')) return
        path.add(node)
        node = node.parentNode ?? (node as ShadowRoot).host ?? null
      }
    }
    return path
  }
  function watchHost() {
    const path = hostPath()
    if (!path) return close()
    if (path.size === watched.size && [...path].every((node) => watched.has(node))) return
    hostObserver.disconnect()
    watched.clear()
    for (const node of path) {
      watched.add(node)
      hostObserver.observe(node, { childList: true, attributeFilter: ['hidden', 'inert'] })
    }
  }
  const hostObserver = new MutationObserver((records) => {
    if (closed) return
    if (
      records.some(
        (record) =>
          record.type === 'attributes' ||
          Array.from(record.removedNodes).some((node) => node === dialog || watched.has(node)),
      )
    )
      watchHost()
  })

  function t(key: keyof typeof captions, n?: number) {
    const label = uiText(i18n, 'style.bulk_' + key, captions[key][lang])
    return n === undefined ? label : label.replaceAll('{count}', String(n))
  }

  function createMultiDevicePlan(root: ComponentNode) {
    const ids = new Set(chosen)
    const effects = new Map(
      styleTransferDeviceOrder.map((device) => [device, { write: 0, inherit: 0 }]),
    )
    const layers = collectStyleTransferLayers(root, snapshot, destinations, ids, {
      richText: opts.richText,
      onDeviceEffect(device, effect) {
        effects.get(device)![effect]++
      },
    })
    return { root, destinations, ids, layers, effects }
  }

  function multiDevicePlan(root: ComponentNode) {
    const cached = cachedMultiDevicePlan
    if (
      cached?.root === root &&
      cached.destinations === destinations &&
      cached.ids.size === chosen.size &&
      [...chosen].every((id) => cached.ids.has(id))
    )
      return cached
    cachedMultiDevicePlan = createMultiDevicePlan(root)
    return cachedMultiDevicePlan
  }

  function refreshDeviceImpact() {
    const hadFocus = deviceImpact.contains(doc.activeElement)
    deviceImpact.hidden =
      !!previewTargetId || !hasDeclarations || destinations.length < 2 || !chosen.size
    if (deviceImpact.hidden) {
      if (hadFocus && !tools.hidden) deviceSelect.focus({ preventScroll: true })
      return
    }
    if (!deviceImpact.open) return
    const { effects } = multiDevicePlan(engine.getTree())
    for (const { device, row, name, description } of impactRows) {
      row.hidden = !destinations.includes(device)
      if (row.hidden) continue
      const { write, inherit } = effects.get(device)!
      const details = []
      if (write) details.push(t(write === 1 ? 'writeOne' : 'writeMany', write))
      if (inherit) details.push(t(inherit === 1 ? 'inheritOne' : 'inheritMany', inherit))
      name.textContent = labelDevice(device)
      description.textContent = details.length ? details.join(' · ') : t('noDeviceChanges')
    }
  }

  function refreshActions() {
    const includedCount = candidates.filter(includes).length
    review.textContent = t('review', includedCount)
    review.disabled = !includedCount && !reviewing
    review.setAttribute('aria-pressed', String(reviewing))
    const matching = batchMatches()
    selectMatches.hidden = !search.value.trim() || !matching.length
    const all = matching.length > 0 && matching.every(includes)
    selectMatches.textContent = t(all ? 'unmatch' : 'match', matching.length)
    apply.textContent = referencePreset
      ? t('applyPreset').replace('{name}', () => snapshot.name)
      : previewTargetId
        ? t('applySelected')
        : chosen.size === 1
          ? t('applyOne')
          : t('apply', chosen.size)
    apply.disabled =
      submitting || !hasDeclarations || (previewTargetId ? !preview || !selectedPlan : !chosen.size)
    showPreview.disabled =
      submitting || !hasDeclarations || (previewTargetId ? !selectedPlan : !chosen.size)
    message.hidden = !failure
    message.textContent = failure
      ? t(previewTargetId && failure === 'stale' ? 'singleStale' : failure)
      : ''
    refreshDeviceImpact()
  }
  function renderRows() {
    const { limit } = currentView()
    const focused = doc.activeElement as HTMLInputElement | null
    const focusedRow = focused && list.contains(focused) ? focused.closest('li') : null
    const focusCandidates = focusedRow
      ? [
          focused!.value,
          (focusedRow.nextElementSibling as HTMLElement | null)?.dataset.styleTarget,
          (focusedRow.previousElementSibling as HTMLElement | null)?.dataset.styleTarget,
        ]
      : []
    controls.clear()
    const rows = doc.createDocumentFragment()
    for (const target of matches.slice(0, limit)) {
      const item = doc.createElement('li')
      item.dataset.styleTarget = target.id
      const row = withClass(doc.createElement('label'), 'row')
      const check = doc.createElement('input')
      check.type = 'checkbox'
      check.value = target.id
      check.checked = includes(target)
      check.disabled = target.status !== 'ready' && !(reviewing && check.checked)
      const label = withClass(doc.createElement('span'), 'label')
      const name = doc.createElement('strong')
      name.textContent = target.name
      const path = withClass(doc.createElement('span'), 'path')
      path.id = id + '-path-' + controls.size
      path.textContent = target.path
      label.append(name, path)
      check.setAttribute('aria-label', target.name)
      check.setAttribute('aria-describedby', path.id)
      row.append(check, label)
      if (target.status !== 'ready') {
        const reason = withClass(doc.createElement('span'), 'reason')
        reason.id = path.id + '-reason'
        reason.textContent = t(target.status)
        check.setAttribute('aria-describedby', path.id + ' ' + reason.id)
        row.append(reason)
      }
      controls.set(target.id, check)
      item.append(row)
      rows.append(item)
    }
    list.replaceChildren(rows)
    more.hidden = matches.length <= limit
    empty.hidden = matches.length > 0
    empty.textContent = t(reviewing && !candidates.some(includes) ? 'none' : 'empty')
    count.textContent = t('results', matches.length)
    refreshActions()
    if (focusCandidates.length) {
      const next = focusCandidates
        .map((key) => key && controls.get(key))
        .find((input) => input && !input.disabled)
      if (next) next.focus({ preventScroll: true })
      else if (reviewing) review.focus({ preventScroll: true })
      else search.focus({ preventScroll: true })
    }
  }
  function filter() {
    const scope = reviewing ? candidates.filter(includes) : candidates
    matches = filterStyleTransferTargets(scope, search.value)
    eligibleMatches = matches.filter((target) => target.status === 'ready')
    search.setAttribute('aria-label', t(reviewing ? 'searchSelected' : 'search'))
    search.placeholder = t(reviewing ? 'searchSelected' : 'hint')
    renderRows()
  }
  const selectedTargets = () => candidates.filter((target) => chosen.has(target.id))
  function setPreviewLayout(open: boolean) {
    dialog.classList.toggle('sigil-style-preview-open', open)
    previewMount.hidden = !open
    back.hidden = !open || !canReturnToSelection
    showPreview.hidden = open || !opts.canvasFrame
    tools.hidden = open || !canReturnToSelection
    scroll.hidden = open || !!previewTargetId
    apply.hidden = chooseDeclarations && !open
  }
  function focusSelection() {
    const control = chooseDeclarations
      ? (declarationControls.find(({ input }) => input.checked)?.input ??
        declarationControls[0]?.input ??
        cancel)
      : previewTargetId
        ? showPreview.disabled
          ? cancel
          : showPreview
        : !showPreview.disabled
          ? showPreview
          : reviewing
            ? review
            : search
    control.focus({ preventScroll: true })
  }
  function leavePreview(focus = true) {
    if (preview) savedPreview = preview.captureView()
    preview?.destroy()
    preview = undefined
    previewRoot = undefined
    setPreviewLayout(false)
    scroll.scrollTop = savedListScroll
    if (focus) focusSelection()
  }
  function openPreview(focus = true) {
    if (preview || !opts.canvasFrame) return
    if (engine.getTree().id !== sessionRoot || !hostPath()) return close()
    refresh()
    if (closed || showPreview.disabled) return
    const draft = engine.toJSON()
    previewRevision = pageRevision
    savedListScroll = scroll.scrollTop
    failure = undefined
    refreshActions()
    setPreviewLayout(true)
    const multiple = destinations.length > 1
    const target = destinations.includes(device) ? device : destinations[0]!
    try {
      const canvas = opts.canvasFrame.contentDocument
      const reference = presetOptions?.find(({ id }) => id === referencePreset)?.snapshot
      const referencePlan =
        reference &&
        selectedPlan &&
        previewSelectedStyle(draft.root, selectedPlan.target.id, reference, device, {
          i18n,
          richText: opts.richText,
        })
      const allProperties =
        [snapshot, reference].some(
          (style) => style && Object.keys(style.values).some((key) => key.toLowerCase() === 'all'),
        ) &&
        canvas?.defaultView &&
        canvas.documentElement
          ? Array.from(canvas.defaultView.getComputedStyle(canvas.documentElement))
          : []
      const properties = styleTransferComparisonProperties(
        snapshot.values,
        snapshot.selected,
        allProperties,
      )
      if (reference)
        properties.push(
          ...styleTransferComparisonProperties(reference.values, reference.selected, allProperties),
        )
      preview = createStyleChangesPreviewPanel(previewMount, {
        canvasFrame: opts.canvasFrame,
        root: draft.root,
        stylesheets: draft.stylesheets,
        device: multiple ? device : target,
        viewportWidth:
          multiple || target === device ? opts.previewViewportWidth : COMPARE_DEVICE_WIDTHS[target],
        changes: selectedPlan
          ? new Map([[selectedPlan.target.id, selectedPlan.changes]])
          : !multiple
            ? collectStyleTransferUpdates(draft.root, snapshot, target, chosen, {
                richText: opts.richText,
              })
            : undefined,
        styleLayers: multiple ? multiDevicePlan(draft.root).layers : undefined,
        initialPreviewDevice: target,
        previewDeviceLabel: labelDevice,
        applyingDevices: destinations,
        widthControl: { mount: dialog, i18n },
        comparisonProperties: reference ? [...new Set(properties)] : properties,
        referenceChanges:
          reference &&
          new Map(referencePlan ? [[referencePlan.target.id, referencePlan.changes]] : []),
        targets: selectedPlan ? [selectedPlan.target] : selectedTargets(),
        initialView: savedPreview,
        text: (key) =>
          reference && key === 'before'
            ? reference.name
            : reference && key === 'after'
              ? snapshot.name
              : t(key),
        onEscape: () => (canReturnToSelection ? leavePreview() : close()),
      })
      previewRoot = draft.root
      refreshActions()
      if (focus) preview.focus()
    } catch {
      previewMount.replaceChildren()
      leavePreview()
      failure = 'previewFailed'
      refreshActions()
    }
  }
  function refresh() {
    const root = engine.getTree()
    if (
      root.id !== sessionRoot ||
      !mount.isConnected ||
      mount.closest('[hidden],[inert]') ||
      (targetScope && opts.canApply?.() === false)
    ) {
      close()
      return
    }
    let invalidated = !!preview && (previewRevision !== pageRevision || previewRoot !== root)
    if (invalidated) failure = 'changed'
    if (previewTargetId) {
      selectedPlan = previewSelectedStyle(root, previewTargetId, snapshot, device, {
        i18n,
        richText: opts.richText,
      })
      if (!selectedPlan && hasDeclarations) failure = 'stale'
      if (invalidated) leavePreview(false)
      refreshActions()
      if (invalidated) focusSelection()
      else if (selectedPlan) preview?.translate([selectedPlan.target])
      return
    }
    candidates = collectStyleTransferTargets(
      root,
      hasDeclarations ? snapshot : initialSnapshot,
      destinations.length === 1 ? destinations[0]! : destinations,
      { i18n, richText: opts.richText, targetIds: targetScope },
    )
    const ready = new Set(
      candidates.filter((target) => target.status === 'ready').map((target) => target.id),
    )
    if (!targetScope) {
      const selectable = new Set(candidates.filter(includes).map((target) => target.id))
      for (const key of retained)
        if (!selectable.has(key)) {
          retained.delete(key)
          failure = 'stale'
          if (preview) invalidated = true
        }
    }
    chosen.clear()
    for (const key of retained) if (ready.has(key)) chosen.add(key)
    if (invalidated) leavePreview(false)
    filter()
    if (invalidated) focusSelection()
    else if (preview) preview.translate(selectedTargets())
  }
  function translate() {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    lang = /^en(?:-|$)/i.test(locale) ? 1 : 0
    title.textContent = t(
      chooseDeclarations
        ? 'pairTitle'
        : previewTargetId
          ? 'singleTitle'
          : targetScope
            ? 'scopedTitle'
            : 'title',
    )
    origin.textContent = t(snapshot.id === undefined ? 'preset' : 'origin').replace(
      /\{(name|device)\}/g,
      (_, key) => (key === 'name' ? snapshot.name : labelDevice(snapshot.device)),
    )
    if (presetCaption && presetSelect && presetOptions) {
      presetCaption.textContent = t('choosePreset')
      for (const { id, snapshot, option, reference } of presetOptions) {
        option.textContent =
          reference.textContent = `${snapshot.name} · ${labelDevice(snapshot.device)}`
        reference.disabled = id === activePreset
      }
      presetSelect.value = activePreset ?? ''
    }
    if (referenceCaption && referenceSelect && currentOption) {
      referenceCaption.textContent = t('comparePreset')
      currentOption.textContent = t('currentStyle')
      referenceSelect.value = referencePreset
    }
    if (targetName !== undefined)
      destination.textContent = t('destination').replace('{name}', () => targetName)
    const groups = styleTransferGroups
      .filter((group) => snapshot.selected.has(group))
      .map((group) => uiText(i18n, 'style.transfer_group.' + group, groupNames[group][lang]))
    scope.textContent = t('scope')
      .replace('{device}', labelsFor(destinations))
      .replace('{groups}', hasDeclarations ? groups.join(lang ? ', ' : '、') : t('noDeclarations'))
    declarationSummary.textContent = t(
      'declarations',
      declarationControls.filter(({ input }) => input.checked).length,
    ).replace('{total}', String(declarationControls.length))
    deviceCaption.textContent = t('targets')
    for (const { option, targets: devices } of scopeOptions) option.textContent = labelsFor(devices)
    more.textContent = t('more')
    impactSummary.textContent = t('deviceImpact')
    cancel.textContent = t('cancel')
    showPreview.textContent = t('preview')
    back.textContent = t(chooseDeclarations ? 'backDeclarations' : 'back')
    refresh()
  }
  function close() {
    if (closed) return
    closed = true
    events.abort()
    hostObserver.disconnect()
    watched.clear()
    stopEngine()
    stopLocale()
    const returnTo = currentTrigger()
    const restore =
      !!hostPath() &&
      (dialog.contains(doc.activeElement) ||
        doc.activeElement === doc.body ||
        doc.activeElement === returnTo)
    preview?.destroy()
    preview = undefined
    if (dialog.open) dialog.close()
    dialog.remove()
    if (restore && returnTo?.isConnected && !returnTo.matches(':disabled'))
      returnTo.focus({ preventScroll: true })
    opts.onClose?.()
  }
  const stopEngine = engine.subscribe((event) => {
    if (
      closed ||
      submitting ||
      (event.type !== 'patch' &&
        event.type !== 'tree' &&
        event.type !== 'metadata' &&
        event.type !== 'stylesheets')
    )
      return
    pageRevision++
    if (pending) return
    pending = true
    queueMicrotask(() => {
      pending = false
      if (!closed) refresh()
    })
  })
  const stopLocale = subscribeLocale(i18n, translate)
  function searchResults() {
    if (composing) return
    currentView().limit = pageSize
    filter()
    scroll.scrollTop = 0
  }
  search.addEventListener('input', searchResults, { signal })
  search.addEventListener(
    'compositionstart',
    () => {
      composing = true
    },
    { signal },
  )
  search.addEventListener(
    'compositionend',
    () => {
      composing = false
      searchResults()
    },
    { signal },
  )
  review.addEventListener(
    'click',
    (event) => {
      const previous = currentView()
      previous.query = search.value
      previous.scrollTop = scroll.scrollTop
      reviewing = !reviewing
      const next = currentView()
      search.value = next.query
      filter()
      scroll.scrollTop = next.scrollTop
      if (!reviewing || event.detail === 0) search.focus({ preventScroll: true })
    },
    { signal },
  )
  more.addEventListener(
    'click',
    () => {
      const view = currentView()
      const firstNew = view.limit
      view.limit += pageSize
      renderRows()
      const next = matches.slice(firstNew, view.limit).find((target) => target.status === 'ready')
      if (next) controls.get(next.id)?.focus()
      else if (more.hidden) (reviewing ? review : search).focus()
    },
    { signal },
  )
  selectMatches.addEventListener(
    'click',
    () => {
      const matching = batchMatches()
      const remove = matching.every(includes)
      for (const target of matching) {
        selectTarget(target, !remove)
        const check = controls.get(target.id)
        if (check) check.checked = !remove
      }
      failure = undefined
      if (reviewing) {
        const restoreFocus = doc.activeElement === selectMatches
        filter()
        if (selectMatches.hidden && restoreFocus) search.focus({ preventScroll: true })
      } else refreshActions()
    },
    { signal },
  )
  list.addEventListener(
    'change',
    (e) => {
      const input = e.target as HTMLInputElement | null
      if (!input || controls.get(input.value) !== input || input.disabled) return
      const target = matches.find(({ id }) => id === input.value)
      if (!target) return
      selectTarget(target, input.checked)
      failure = undefined
      if (reviewing) filter()
      else refreshActions()
    },
    { signal },
  )
  cancel.addEventListener('click', close, { signal })
  declarationList.addEventListener(
    'change',
    () => {
      if (closed || preview || submitting) return
      snapshot = readSelectedDeclarations()
      hasDeclarations = snapshot.selected.size > 0
      cachedMultiDevicePlan = undefined
      failure = undefined
      translate()
    },
    { signal },
  )
  deviceSelect.addEventListener(
    'change',
    () => {
      const next = scopeOptions.find(({ option }) => option.value === deviceSelect.value)?.targets
      if (closed || preview || submitting || !next) return
      destinations = next
      failure = undefined
      translate()
    },
    { signal },
  )
  function rebuildPresetPreview() {
    if (preview) leavePreview(false)
    failure = undefined
    translate()
    openPreview(false)
  }
  presetSelect?.addEventListener(
    'change',
    () => {
      const next = presetOptions?.find(({ id }) => id === presetSelect.value)
      if (closed || submitting || !next || next.id === activePreset) return
      if (next.id === referencePreset) referencePreset = activePreset ?? ''
      snapshot = next.snapshot
      activePreset = next.id
      hasDeclarations = snapshot.selected.size > 0
      rebuildPresetPreview()
    },
    { signal },
  )
  referenceSelect?.addEventListener(
    'change',
    () => {
      if (
        closed ||
        submitting ||
        referenceSelect.value === activePreset ||
        referenceSelect.value === referencePreset
      )
        return
      referencePreset = referenceSelect.value
      rebuildPresetPreview()
    },
    { signal },
  )
  showPreview.addEventListener('click', () => openPreview(), { signal })
  back.addEventListener('click', () => leavePreview(), { signal })
  deviceImpact.addEventListener('toggle', refreshDeviceImpact, { signal })
  apply.addEventListener(
    'click',
    () => {
      if (closed || submitting || apply.disabled) return
      if (engine.getTree().id !== sessionRoot || !hostPath()) return close()
      if (preview && (previewRevision !== pageRevision || previewRoot !== engine.getTree()))
        return refresh()
      let changed: number
      submitting = true
      apply.disabled = true
      try {
        if (previewTargetId && selectedPlan) {
          writeStyleTransferChanges(engine, previewTargetId, device, selectedPlan.changes)
          const node = findNode(engine.getTree(), previewTargetId)
          changed =
            node &&
            !Object.keys(styleTransferChanges(snapshot.values, node, device, snapshot.selected))
              .length
              ? 1
              : 0
        } else if (destinations.length === 1) {
          changed = applyStyleTransferTargets(engine, snapshot, destinations[0]!, chosen, {
            i18n,
            richText: opts.richText,
          })
        } else {
          const root = engine.getTree()
          const { layers } = multiDevicePlan(root)
          changed = layers.size && engine.updateStyleLayers?.(root, layers) ? layers.size : 0
        }
      } catch {
        failure = 'failed'
        refresh()
        return
      } finally {
        submitting = false
        if (!closed) refreshActions()
      }
      if (closed) return
      if (!changed) {
        failure = 'stale'
        refresh()
        return
      }
      if (activePreset !== undefined) presetChoices?.onApplied(activePreset)
      close()
      opts.onApplied?.(changed)
    },
    { signal },
  )
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault()
      if (!composing) {
        if (preview && canReturnToSelection) leavePreview()
        else close()
      }
    },
    { signal },
  )
  dialog.addEventListener('close', close, { signal })
  dialog.addEventListener(
    'keydown',
    (event) => {
      if (event.defaultPrevented || composing || event.isComposing || event.keyCode === 229) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        if (preview && canReturnToSelection) leavePreview()
        else close()
      } else if (event.key === 'Tab') {
        const first =
          presetSelect ??
          preview?.firstControl ??
          (chooseDeclarations ? declarationSummary : previewTargetId ? cancel : search)
        const last =
          previewTargetId && !preview && !showPreview.disabled
            ? showPreview
            : apply.disabled
              ? cancel
              : apply
        if (
          (doc.activeElement === first && event.shiftKey) ||
          (doc.activeElement === last && !event.shiftKey)
        ) {
          event.preventDefault()
          ;(event.shiftKey ? last : first).focus()
        }
      } else if (event.key === 'ArrowDown' && doc.activeElement === search) {
        const first = [...controls.values()].find((input) => !input.disabled)
        if (first) {
          event.preventDefault()
          first.focus()
        }
      }
    },
    { signal },
  )
  try {
    mount.append(dialog)
    setPreviewLayout(false)
    translate()
    if (!closed) watchHost()
    if (!closed) {
      dialog.showModal()
      if (previewTargetId) {
        if (!chooseDeclarations || initialSelection) openPreview()
        if (!preview) focusSelection()
      } else search.focus({ preventScroll: true })
    }
  } catch (error) {
    close()
    throw error
  }
  return { close }
}
