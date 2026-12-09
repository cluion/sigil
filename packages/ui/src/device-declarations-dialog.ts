import {
  createId,
  findComponentPath,
  mergeStyle,
  type ComponentNode,
  type ComponentUpdate,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import { subscribeLocale, uiText } from './i18n.js'
import { deviceLabel } from './style-device.js'
import {
  createStyleChangesPreviewPanel,
  previewCaptions,
  styleChangesPreviewStyles,
} from './style-transfer-preview-panel.js'
import { COMPARE_DEVICE_WIDTHS } from './viewport-width.js'

type Declaration = [property: string, value: string]
type Destination = ResponsiveDevice | 'both'
type DeclarationPreview = {
  row: HTMLElement
  label: HTMLElement
  value: HTMLElement
  fallback?: HTMLElement
}
const devices: readonly ResponsiveDevice[] = ['desktop', 'tablet', 'mobile']

export function ownDeviceStyle(node: ComponentNode, device: ResponsiveDevice) {
  return device === 'desktop' ? node.style : node.responsiveStyles?.[device]
}

export function deviceDeclarations(node: ComponentNode, device: ResponsiveDevice): Declaration[] {
  return Object.entries(ownDeviceStyle(node, device) ?? {}).filter(([, value]) => value !== '')
}

export function hasDeviceDeclarations(node: ComponentNode | null | undefined): boolean {
  return !!node && devices.some((device) => deviceDeclarations(node, device).length > 0)
}

function sameDeclarations(first: Declaration[], second: Declaration[]): boolean {
  return (
    first.length === second.length &&
    first.every(
      ([property, value], index) => second[index]?.[0] === property && second[index]?.[1] === value,
    )
  )
}

const captions = {
  title: ['批次移除樣式宣告', 'Remove style declarations'],
  all: ['全選宣告', 'Select all declarations'],
  count: ['已選 {count} 項', '{count} selected'],
  search: ['搜尋宣告', 'Search declarations'],
  all_results: ['全選搜尋結果', 'Select all results'],
  one_match: ['1 筆相符', '1 match'],
  matches: ['{count} 筆相符', '{count} matches'],
  outside_filter: ['{count} 項在搜尋範圍外', '{count} outside the filter'],
  only_selected: ['只看已選', 'Show selected'],
  back_to_search: ['返回搜尋', 'Back to search'],
  no_matches: ['沒有相符的宣告。', 'No matching declarations.'],
  no_selection: ['目前沒有勾選的宣告。', 'Nothing is selected.'],
  clear_search: ['清除搜尋', 'Clear search'],
  cancel: ['取消', 'Cancel'],
  apply: ['移除所選', 'Remove selected'],
  reload: ['重新載入', 'Reload declarations'],
  changed: ['樣式宣告已變更，請重新載入後確認。', 'Declarations changed. Reload them to continue.'],
  unavailable: ['目前無法編輯此元件的樣式。', 'Styles for this component are unavailable.'],
  failed: [
    '未能移除所選宣告，請核對後再試。',
    'Could not remove the selected declarations. Review them and try again.',
  ],
  empty: ['這一層沒有可移除的宣告。', 'There are no declarations to remove at this level.'],
  preview_before: ['移除前', 'Before removal'],
  preview_after: ['移除後', 'After removal'],
  preview_device: ['預覽裝置', 'Preview device'],
  preview_failed: ['目前無法顯示移除後的版面。', 'Could not preview the removal.'],
} as const

const copyCaptions = {
  title: ['複製樣式宣告', 'Copy style declarations'],
  apply: ['複製所選', 'Copy selected'],
  failed: [
    '複製失敗，請核對宣告後再試。',
    'Could not copy the declarations. Review them and try again.',
  ],
  empty: ['這一層沒有可複製的宣告。', 'There are no declarations to copy at this level.'],
  destination: ['目標裝置', 'Destination'],
  values: ['目標目前值 → 寫入值', 'Current destination value → Value to copy'],
  unset: ['未設定', 'Unset'],
  fallback: ['沿用{device}', 'From {device}'],
  same: ['目標裝置已有相同的宣告。', 'The destination already has these declarations.'],
  both: ['{first}與{second}', '{first} and {second}'],
  both_same: ['兩個目標裝置已有相同的宣告。', 'Both destinations already have these declarations.'],
  preview: ['預覽版面', 'Preview layout'],
  preview_destination: ['預覽裝置', 'Preview device'],
  back: ['返回宣告', 'Back to declarations'],
  preview_changed: ['頁面已變更，請重新開啟預覽。', 'The page changed. Open the preview again.'],
  preview_failed: ['目前無法顯示目標版面。', 'Could not preview the destination layout.'],
} as const

const moveCaptions = {
  option: [
    '複製後移除{device}的所選宣告',
    'Remove selected declarations from {device} after copying',
  ],
  title: ['移動樣式宣告', 'Move style declarations'],
  apply: ['移動所選', 'Move selected'],
  failed: [
    '移動失敗，請核對宣告後再試。',
    'Could not move the declarations. Review them and try again.',
  ],
  empty: ['這一層沒有可移動的宣告。', 'There are no declarations to move at this level.'],
  scope: ['從{source}移動到{destinations}', 'Move from {source} to {destinations}'],
  before: ['移動前', 'Before move'],
  after: ['移動後', 'After move'],
} as const

const styles = `
${styleChangesPreviewStyles}
.sigil-device-declarations-dialog {
  color-scheme:light; box-sizing:border-box; inline-size:min(34rem,calc(100% - 24px));
  max-block-size:calc(100dvh - 24px); padding:14px; overflow:auto;
  border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:var(--sigil-radius-md,10px);
  color:var(--sigil-color-text,#0f172a); background:var(--sigil-color-surface,#fff);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif); box-shadow:0 16px 56px #0f172a35;
}
.sigil-device-declarations-dialog.sigil-theme-dark {
  color-scheme:dark; background:var(--sigil-color-surface,#1e293b); color:var(--sigil-color-text,#f8fafc);
  --declarations-muted:var(--sigil-color-muted,#cbd5e1);
  --declarations-selected:var(--sigil-color-accent-soft,#363658);
}
.sigil-device-declarations-dialog::backdrop { background:#0f172a70; }
.sigil-device-declarations-dialog [hidden] {display:none;}
.sigil-device-declarations-dialog form,.sigil-declarations-selection {display:grid;gap:8px;}
.sigil-device-declarations-dialog[data-previewing] {inline-size:min(58rem,calc(100% - 24px));}
.sigil-declarations-preview {
  --st-bg:var(--sigil-color-surface,#fff);
  --st-text:var(--sigil-color-text,#0f172a);
  --st-soft:var(--sigil-color-surface-2,#f1f5f9);
  --st-accent:var(--sigil-color-accent,#4338ca);
  --st-muted:var(--sigil-color-muted,#475569);
  --st-line:var(--sigil-color-border,#cbd5e1);
}
.sigil-theme-dark .sigil-declarations-preview {
  --st-bg:var(--sigil-color-surface,#1e293b);
  --st-text:var(--sigil-color-text,#f8fafc);
  --st-soft:var(--sigil-color-surface-2,#334155);
  --st-accent:var(--sigil-color-accent,#a5b4fc);
  --st-muted:var(--sigil-color-muted,#cbd5e1);
}
.sigil-declarations-preview .sigil-style-preview-location {display:none;}
.sigil-declarations-preview .sigil-style-preview-viewport {flex:none;block-size:clamp(140px,47dvh,440px);}
.sigil-device-declarations-dialog :is(h2,p) {margin:0;overflow-wrap:anywhere;}
.sigil-device-declarations-dialog h2 {font-size:1.125rem;}
.sigil-device-declarations-dialog :is(p,.sigil-declarations-choice code) {
  color:var(--declarations-muted,var(--sigil-color-muted,#475569));
}
.sigil-declarations-pick,.sigil-declarations-actions {display:flex;flex-wrap:wrap;align-items:center;gap:8px;}
.sigil-declarations-pick {justify-content:space-between;}
.sigil-declarations-actions {justify-content:flex-end;}
.sigil-declarations-filter {display:grid;grid-template-columns:minmax(0,1fr) fit-content(50%);align-items:end;gap:8px;}
.sigil-declarations-filter label {display:grid;gap:4px;min-inline-size:0;}
.sigil-declarations-filter input {
  box-sizing:border-box;width:100%;min-inline-size:0;min-block-size:36px;padding:4px 8px;
  border:1px solid var(--sigil-color-border-strong,#64748b);border-radius:6px;
  color:inherit;background:transparent;font:inherit;
}
.sigil-declarations-filter button {overflow-wrap:anywhere;}
.sigil-declarations-filter[data-reviewing] {grid-template-columns:1fr;justify-items:start;}
.sigil-declarations-empty-results {display:flex;align-items:center;flex-wrap:wrap;gap:8px;}
.sigil-declarations-choices {
  padding:0;margin:0;list-style:none;min-block-size:0;max-block-size:min(42dvh,20rem);overflow:auto;
  overscroll-behavior:contain;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:6px;
}
.sigil-declarations-choice {
  box-sizing:border-box;display:grid;grid-template-columns:auto minmax(0,1fr);gap:2px 8px;
  align-items:center;padding:6px 9px;overflow-wrap:anywhere;cursor:pointer;
  -webkit-tap-highlight-color:transparent;
}
.sigil-declarations-choice:has(input:checked) {
  background:var(--declarations-selected,var(--sigil-color-accent-soft,#eef2ff));
}
.sigil-declarations-choice input {grid-row:span 2;}
.sigil-declarations-choice strong {font-family:var(--sigil-font-mono,monospace);}
.sigil-declarations-choices li + li {border-block-start:1px solid var(--sigil-color-border,#cbd5e1);}
.sigil-declarations-pick label,.sigil-declarations-remove-source {display:inline-flex;align-items:center;gap:8px;cursor:pointer;overflow-wrap:anywhere;}
.sigil-declarations-destination {display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;}
.sigil-declarations-device-control {display:inline-grid;align-items:center;position:relative;}
.sigil-declarations-device-control::after {
  content:'';position:absolute;inset-inline-end:11px;pointer-events:none;
  width:6px;height:6px;border-right:1.5px solid;border-bottom:1.5px solid;
  transform:translateY(-2px) rotate(45deg);
}
.sigil-declarations-destination select {
  appearance:none;box-sizing:border-box;min-height:36px;min-width:7.5em;
  padding-block:4px;padding-inline:8px 26px;
  color:inherit;background:transparent;font:inherit;
  border:1px solid var(--sigil-color-border-strong,#64748b);border-radius:6px;
}
.sigil-device-declarations-dialog .sigil-declarations-values {font-size:.875em;}
.sigil-declarations-comparisons {display:grid;gap:3px;min-inline-size:0;}
.sigil-declarations-comparison {display:flex;flex-wrap:wrap;gap:0 6px;min-inline-size:0;}
.sigil-declarations-target {font-size:.875em;font-weight:600;}
.sigil-declarations-comparison small {color:var(--declarations-muted,var(--sigil-color-muted,#475569));}
.sigil-device-declarations-dialog input {margin:0;accent-color:var(--sigil-color-accent,#4338ca);}
.sigil-device-declarations-dialog button {
  box-sizing:border-box;min-height:36px;padding:4px 10px;cursor:pointer;
  background:transparent;color:inherit;font:inherit;
  border:1px solid var(--sigil-color-border-strong,#64748b);border-radius:6px;
}
.sigil-device-declarations-dialog button[type=submit]:not(:disabled) {
  color:var(--sigil-color-on-accent,#fff);background:var(--sigil-color-accent,#4338ca);border-color:transparent;
}
.sigil-device-declarations-dialog.sigil-theme-dark button[type=submit]:not(:disabled) {
  color:var(--sigil-color-on-accent,#111827);background:var(--sigil-color-accent,#a5b4fc);
}
.sigil-device-declarations-dialog button:disabled {opacity:.55;cursor:default;}
.sigil-device-declarations-dialog :is(button,input,select,ul):focus-visible {
  outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:1px;
}
@media (pointer:coarse), (max-width:480px) {
  .sigil-device-declarations-dialog :is(button,select,.sigil-declarations-pick label,.sigil-declarations-choice,.sigil-declarations-remove-source) {min-height:44px;min-width:44px;}
  .sigil-declarations-filter input {min-block-size:44px;font-size:16px;}
}
`

export function openDeviceDeclarationsDialog(options: {
  engine: Engine
  nodeId: string
  device: ResponsiveDevice
  layerName: string
  trigger: HTMLButtonElement
  fallback: HTMLElement
  signal: AbortSignal
  canvasFrame?: HTMLIFrameElement
  selectAllInitially?: boolean
  copy?: {
    onApplied: (devices: readonly ResponsiveDevice[], operation: 'copy' | 'move') => void
    comparison?: {
      destination: ResponsiveDevice
      includes(node: ComponentNode, property: string): boolean
    }
  }
  onClose?(): void
  i18n?: I18n
}): { close(restoreFocus?: boolean): void } | undefined {
  const { engine, nodeId, device, layerName, trigger, fallback, signal, copy, canvasFrame, i18n } =
    options
  const rootId = engine.getTree().id
  const doc = trigger.ownerDocument
  const mount = trigger.closest('.sigil-app,.sigil-sdk') ?? doc.body
  function target(): ComponentNode | undefined {
    const tree = engine.getTree()
    if (signal.aborted || tree.id !== rootId || engine.getSelection() !== nodeId) return
    const path = findComponentPath(tree, nodeId)
    if (!path.some((node) => node.locked)) return path.at(-1)
  }
  const initial = target()
  if (
    !initial ||
    !trigger.isConnected ||
    trigger.closest('[hidden],[inert]') ||
    mount.querySelector('.sigil-device-declarations-dialog[open]')
  )
    return

  const comparison = copy?.comparison
  if (comparison?.destination === device) return
  function availableRows(node: ComponentNode) {
    const stored = deviceDeclarations(node, device)
    return comparison ? stored.filter(([property]) => comparison.includes(node, property)) : stored
  }
  function readComparedLayers(node: ComponentNode) {
    if (comparison) return new Map(devices.map((item) => [item, deviceDeclarations(node, item)]))
  }
  let rows = availableRows(initial)
  if (!rows.length) return
  const otherDevices = devices.filter((option) => option !== device)
  let destination: Destination =
    comparison?.destination ?? (device === 'tablet' ? 'mobile' : 'tablet')
  let comparedLayers = readComparedLayers(initial)
  let destinationRows = copy
    ? readDestinations(initial)
    : new Map<ResponsiveDevice, Declaration[]>()
  const checked = new Map<string, string>(options.selectAllInitially ? rows : [])
  const controls = new Map<string, { item: HTMLLIElement; checkbox: HTMLInputElement }>()
  const comparisons = new Map<string, Map<ResponsiveDevice, DeclarationPreview>>()
  let visibleRows = rows
  let selectedOnly = false
  let stale = false
  let failed = false
  let applying = false
  let closed = false
  let previewIssue: 'preview_changed' | 'preview_failed' | undefined
  let preview: ReturnType<typeof createStyleChangesPreviewPanel> | undefined
  let previewWidths: ReadonlyMap<ResponsiveDevice, number> | undefined
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-device-declarations-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const form = doc.createElement('form')
  const title = doc.createElement('h2')
  title.id = 'sigil-review-declarations-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const context = doc.createElement('p')
  const selection = doc.createElement('div')
  selection.className = 'sigil-declarations-selection'
  const destinationLabel = doc.createElement('label')
  destinationLabel.className = 'sigil-declarations-destination'
  const destinationCaption = doc.createElement('span')
  const destinationField = doc.createElement('span')
  destinationField.className = 'sigil-declarations-device-control'
  const destinationControl = doc.createElement('select')
  destinationField.append(destinationControl)
  destinationLabel.append(destinationCaption, destinationField)
  const moveLabel = doc.createElement('label')
  moveLabel.className = 'sigil-declarations-remove-source'
  const moveSource = doc.createElement('input')
  moveSource.type = 'checkbox'
  const moveCaption = doc.createElement('span')
  moveLabel.append(moveSource, moveCaption)
  const values = doc.createElement('p')
  values.className = 'sigil-declarations-values'
  values.id = 'sigil-declarations-values-' + createId()
  const filterBar = doc.createElement('div')
  filterBar.className = 'sigil-declarations-filter'
  const searchLabel = doc.createElement('label')
  const searchCaption = doc.createElement('span')
  const search = doc.createElement('input')
  search.type = 'search'
  const review = doc.createElement('button')
  review.type = 'button'
  searchLabel.append(searchCaption, search)
  filterBar.append(searchLabel, review)
  const pick = doc.createElement('div')
  pick.className = 'sigil-declarations-pick'
  const allLabel = doc.createElement('label')
  const allCaption = doc.createElement('span')
  const all = doc.createElement('input')
  all.type = 'checkbox'
  allLabel.append(all, allCaption)
  const count = doc.createElement('span')
  count.setAttribute('role', 'status')
  count.setAttribute('aria-atomic', 'true')
  pick.append(allLabel, count)
  const list = doc.createElement('ul')
  list.id = 'sigil-declaration-choices-' + createId()
  list.className = 'sigil-declarations-choices'
  list.setAttribute('role', 'list')
  list.tabIndex = 0
  review.setAttribute('aria-controls', list.id)
  const emptyResults = doc.createElement('div')
  emptyResults.className = 'sigil-declarations-empty-results'
  const emptyCaption = doc.createElement('p')
  const clearSearch = doc.createElement('button')
  clearSearch.type = 'button'
  emptyResults.append(emptyCaption, clearSearch)
  const notice = doc.createElement('p')
  notice.setAttribute('role', 'alert')
  const actions = doc.createElement('div')
  actions.className = 'sigil-declarations-actions'
  const reload = doc.createElement('button')
  const cancel = doc.createElement('button')
  const apply = doc.createElement('button')
  const showPreview = doc.createElement('button')
  const back = doc.createElement('button')
  reload.type = cancel.type = showPreview.type = back.type = 'button'
  apply.type = 'submit'
  actions.append(showPreview, back, reload, cancel, apply)
  const previewSection = doc.createElement('div')
  const previewMount = doc.createElement('div')
  previewMount.className = 'sigil-style-target-preview sigil-declarations-preview'
  previewSection.append(previewMount)
  previewSection.hidden = true
  form.append(title, context)
  if (copy) {
    if (!comparison) {
      for (const optionDevice of [...otherDevices, 'both'] as const) {
        const option = doc.createElement('option')
        option.value = optionDevice
        destinationControl.append(option)
      }
      destinationControl.value = destination
      selection.append(destinationLabel, moveLabel)
    }
    list.setAttribute('aria-describedby', values.id)
    selection.append(values)
  }
  selection.append(filterBar, pick, list, emptyResults)
  form.append(selection, previewSection, notice, actions)
  dialog.append(style, form)

  function text(key: keyof typeof captions) {
    if (moving() && (key === 'title' || key === 'apply' || key === 'failed' || key === 'empty'))
      return moveText(key)
    if (copy && (key === 'title' || key === 'apply' || key === 'failed' || key === 'empty'))
      return copyText(key)
    return uiText(i18n, 'style.declarations_batch_' + key, captions[key][language()])
  }

  function language() {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return /^en(?:-|$)/i.test(locale) ? 1 : 0
  }

  function copyText(key: keyof typeof copyCaptions) {
    return uiText(i18n, 'style.declarations_copy_' + key, copyCaptions[key][language()])
  }

  function moveText(key: keyof typeof moveCaptions) {
    return uiText(i18n, 'style.declarations_move_' + key, moveCaptions[key][language()])
  }

  function selectedRows(): Declaration[] {
    return rows.filter(([property]) => checked.has(property))
  }

  function filterWords(value: string) {
    return value.normalize('NFKC').toLowerCase().trim().split(/\s+/).filter(Boolean)
  }

  function matchingRows(words: string[]) {
    if (selectedOnly) return selectedRows()
    if (!words.length) return rows
    const destinations = [...destinationRows.values()].map((declarations) => new Map(declarations))
    return rows.filter(([property, source]) => {
      const values = [property, source, ...destinations.map((layer) => layer.get(property))]
      const normalized = values.map((value) => value?.normalize('NFKC').toLowerCase())
      return words.every((word) => normalized.some((value) => value?.includes(word)))
    })
  }

  function refreshChoices(editable: boolean, unchanged: boolean) {
    const words = selectedOnly ? [] : filterWords(search.value)
    const active = doc.activeElement
    const previousIndex =
      active && list.contains(active)
        ? visibleRows.findIndex(([property]) => controls.get(property)?.checkbox === active)
        : -1
    const previousProperty = visibleRows[previousIndex]?.[0]
    visibleRows = matchingRows(words)
    const shown = new Set(visibleRows.map(([property]) => property))
    const visibleCount = visibleRows.reduce(
      (sum, [property]) => sum + Number(checked.has(property)),
      0,
    )
    const hiddenCount = checked.size - visibleCount
    const filtered = words.length > 0
    searchCaption.textContent = text('search')
    search.disabled = !editable || selectedOnly
    searchLabel.hidden = selectedOnly
    filterBar.toggleAttribute('data-reviewing', selectedOnly)
    review.textContent = text(selectedOnly ? 'back_to_search' : 'only_selected')
    review.disabled = !editable || (!selectedOnly && !checked.size)
    filterBar.hidden = !rows.length
    allLabel.hidden = selectedOnly
    allCaption.textContent = text(filtered ? 'all_results' : 'all')
    all.checked = visibleCount > 0 && visibleCount === visibleRows.length
    all.indeterminate = visibleCount > 0 && !all.checked
    all.disabled = !editable || !visibleRows.length || selectedOnly
    const summary =
      checked.size && unchanged
        ? copyText(destination === 'both' ? 'both_same' : 'same')
        : text('count').replace('{count}', String(checked.size))
    const message = [
      filtered &&
        text(visibleRows.length === 1 ? 'one_match' : 'matches').replace(
          '{count}',
          String(visibleRows.length),
        ),
      summary,
      filtered && hiddenCount > 0 && text('outside_filter').replace('{count}', String(hiddenCount)),
    ]
      .filter(Boolean)
      .join(' · ')
    if (count.textContent !== message) count.textContent = message
    count.hidden = selectedOnly && !checked.size
    pick.hidden = !rows.length
    list.hidden = !shown.size
    list.setAttribute('aria-label', layerName)
    for (const [property, { item, checkbox }] of controls) {
      item.hidden = !shown.has(property)
      checkbox.checked = checked.has(property)
      checkbox.disabled = !editable
    }
    emptyResults.hidden = !rows.length || shown.size > 0
    emptyCaption.textContent = text(selectedOnly ? 'no_selection' : 'no_matches')
    clearSearch.hidden = selectedOnly || !editable || !filtered
    clearSearch.textContent = text('clear_search')
    if (editable && previousProperty && !shown.has(previousProperty)) {
      const next = visibleRows[Math.min(previousIndex, visibleRows.length - 1)]?.[0]
      const focus =
        next === undefined ? (selectedOnly ? review : search) : controls.get(next)?.checkbox
      focus?.focus()
    }
  }

  function destinations(): readonly ResponsiveDevice[] {
    return destination === 'both' ? otherDevices : [destination]
  }

  function moving() {
    return !!copy && !comparison && moveSource.checked
  }

  function readDestinations(node: ComponentNode): Map<ResponsiveDevice, Declaration[]> {
    return new Map(destinations().map((item) => [item, deviceDeclarations(node, item)]))
  }

  function copiedRows(before: Declaration[], selected: Declaration[]): Declaration[] {
    return Object.entries(
      mergeStyle(Object.fromEntries(before), Object.fromEntries(selected), true),
    )
  }

  function editPlan(selected = selectedRows()) {
    const expected = new Map<ResponsiveDevice, Declaration[]>()
    const changes = new Map<ResponsiveDevice, Declaration[]>()
    if (selected.length) {
      for (const [item, before] of destinationRows) {
        const after = copiedRows(before, selected)
        expected.set(item, after)
        if (!sameDeclarations(before, after)) changes.set(item, selected)
      }
      if (!copy || moving()) {
        expected.set(
          device,
          rows.filter(([property]) => !checked.has(property)),
        )
        changes.set(
          device,
          selected.map(([property]) => [property, '']),
        )
      }
    }
    const update: ComponentUpdate = copy ? { appendStyleDeclarations: true } : {}
    for (const [item, values] of changes) {
      const patch = Object.fromEntries(values)
      if (item === 'desktop') update.style = patch
      else (update.responsiveStyles ??= {})[item] = patch
    }
    return { expected, writes: [...changes.keys()], update }
  }

  function setPreviewLayout(active: boolean) {
    dialog.toggleAttribute('data-previewing', active)
    selection.hidden = active
    previewSection.hidden = !active
    showPreview.hidden = active || !canvasFrame
    back.hidden = !active
  }

  function stopPreview(restoreFocus = true) {
    if (preview) previewWidths = preview.getCustomWidths()
    preview?.destroy()
    preview = undefined
    setPreviewLayout(false)
    if (restoreFocus && !showPreview.disabled) showPreview.focus({ preventScroll: true })
  }

  function openPreview() {
    if (!canvasFrame || preview || closed || showPreview.disabled) return
    const node = target()
    if (!node || !matches(node)) return reviewChanges()
    const { update, writes } = editPlan()
    if (!writes.length) return
    const isMove = moving()
    const previewDevice = copy && !isMove ? destinations()[0]! : device
    previewIssue = undefined
    const snapshot = engine.toJSON()
    const targets = [{ id: nodeId, path: context.textContent ?? '' }]
    setPreviewLayout(true)
    try {
      preview = createStyleChangesPreviewPanel(previewMount, {
        canvasFrame,
        root: snapshot.root,
        stylesheets: snapshot.stylesheets,
        device: previewDevice,
        viewportWidth: copy && !isMove ? COMPARE_DEVICE_WIDTHS[previewDevice] : undefined,
        previewDeviceLabel: (item) => deviceLabel(item, i18n),
        applyingDevices: writes,
        widthControl: { mount: dialog, i18n, initialWidths: previewWidths },
        styleLayers: new Map([
          [nodeId, { style: update.style, responsiveStyles: update.responsiveStyles }],
        ]),
        targets,
        text(key) {
          if (key === 'preview_device')
            return copy ? copyText('preview_destination') : text('preview_device')
          if (isMove && (key === 'before' || key === 'after')) return moveText(key)
          if (isMove && key === 'editing_device') {
            return moveText('scope')
              .replace('{source}', () => deviceLabel(device, i18n))
              .replace('{destinations}', () =>
                destinations()
                  .map((item) => deviceLabel(item, i18n))
                  .join(' / '),
              )
          }
          if (!copy && (key === 'before' || key === 'after'))
            return text(key === 'before' ? 'preview_before' : 'preview_after')
          return uiText(i18n, 'style.bulk_' + key, previewCaptions[key][language()])
        },
        onEscape: () => stopPreview(),
      })
      refresh()
      preview.focus()
    } catch {
      previewMount.replaceChildren()
      previewIssue = 'preview_failed'
      stopPreview()
      refresh()
    }
  }

  function refresh() {
    const node = target()
    title.textContent = text('title')
    context.textContent = [
      componentDisplayName(node ?? initial!, { i18n, root: nodeId === rootId }),
      comparison
        ? [device, comparison.destination].map((item) => deviceLabel(item, i18n)).join(' → ')
        : layerName,
    ].join(' · ')
    const selected = selectedRows()
    const unchanged = !!copy && selected.length > 0 && !editPlan(selected).writes.length
    if (copy) {
      destinationCaption.textContent = copyText('destination')
      destinationControl.disabled = stale || !node
      moveSource.disabled = stale || !node || !rows.length
      moveCaption.textContent = moveText('option').replace('{device}', () =>
        deviceLabel(device, i18n),
      )
      for (const option of destinationControl.options) {
        option.textContent =
          option.value === 'both'
            ? copyText('both')
                .replace('{first}', deviceLabel(otherDevices[0]!, i18n))
                .replace('{second}', deviceLabel(otherDevices[1]!, i18n))
            : deviceLabel(option.value as ResponsiveDevice, i18n)
      }
      values.textContent = copyText('values')
      values.hidden = !rows.length
      for (const item of otherDevices) {
        const before = destinationRows.get(item)
        const current = before && new Map(before)
        const label = deviceLabel(item, i18n)
        const inherited = new Map<string, { device: ResponsiveDevice; value: string }>()
        if (comparedLayers && current) {
          for (const wider of devices.slice(0, devices.indexOf(item))) {
            for (const [property, value] of comparedLayers.get(wider) ?? [])
              inherited.set(property, { device: wider, value })
          }
        }
        for (const [property, previews] of comparisons) {
          const preview = previews.get(item)!
          preview.row.hidden = !before
          preview.label.hidden = destination !== 'both'
          preview.label.textContent = label
          if (!current) continue
          const own = current.get(property)
          const source = own === undefined ? inherited.get(property) : undefined
          preview.value.textContent = own ?? source?.value ?? copyText('unset')
          if (preview.fallback) {
            preview.fallback.hidden = !source
            preview.fallback.textContent = source
              ? copyText('fallback').replace('{device}', () => deviceLabel(source.device, i18n))
              : ''
          }
        }
      }
    }
    refreshChoices(!stale && !!node, unchanged)
    const feedback = !node
      ? text('unavailable')
      : stale
        ? text('changed')
        : failed
          ? text('failed')
          : previewIssue
            ? !copy && previewIssue === 'preview_failed'
              ? text(previewIssue)
              : copyText(previewIssue)
            : !rows.length
              ? text('empty')
              : ''
    if (notice.textContent !== feedback) notice.textContent = feedback
    notice.hidden = !feedback
    reload.hidden = !node || !stale
    reload.textContent = text('reload')
    cancel.textContent = text('cancel')
    apply.textContent = text('apply')
    apply.disabled = stale || !node || !checked.size || unchanged
    showPreview.textContent = copyText('preview')
    showPreview.disabled = apply.disabled
    back.textContent = copyText('back')
    preview?.translate([{ id: nodeId, path: context.textContent ?? '' }])
  }

  function renderRows() {
    controls.clear()
    comparisons.clear()
    const fragment = doc.createDocumentFragment()
    for (const [property, value] of rows) {
      const item = doc.createElement('li')
      const label = doc.createElement('label')
      label.className = 'sigil-declarations-choice'
      const checkbox = doc.createElement('input')
      checkbox.type = 'checkbox'
      const name = doc.createElement('strong')
      name.textContent = property
      const stored = doc.createElement('code')
      stored.textContent = value
      label.append(checkbox, name)
      if (copy) {
        const previews = doc.createElement('span')
        previews.className = 'sigil-declarations-comparisons'
        const byDevice = new Map<ResponsiveDevice, DeclarationPreview>()
        for (const item of otherDevices) {
          const row = doc.createElement('span')
          row.className = 'sigil-declarations-comparison'
          const target = doc.createElement('span')
          target.className = 'sigil-declarations-target'
          const previous = doc.createElement('code')
          const arrow = doc.createElement('span')
          arrow.textContent = '→'
          row.append(target, previous)
          const fallback = comparison ? doc.createElement('small') : undefined
          if (fallback) row.append(fallback)
          row.append(arrow, stored.cloneNode(true))
          previews.append(row)
          byDevice.set(item, { row, label: target, value: previous, fallback })
        }
        label.append(previews)
        comparisons.set(property, byDevice)
      } else label.append(stored)
      item.append(label)
      fragment.append(item)
      controls.set(property, { item, checkbox })
      checkbox.addEventListener('change', () => {
        if (checkbox.checked) checked.set(property, value)
        else checked.delete(property)
        failed = false
        refresh()
      })
    }
    list.replaceChildren(fragment)
    refresh()
  }

  function matches(node: ComponentNode) {
    if (comparedLayers)
      return [...comparedLayers].every(([item, before]) =>
        sameDeclarations(deviceDeclarations(node, item), before),
      )
    return (
      sameDeclarations(deviceDeclarations(node, device), rows) &&
      [...destinationRows].every(([item, before]) =>
        sameDeclarations(deviceDeclarations(node, item), before),
      )
    )
  }

  function reviewChanges() {
    const focused = doc.activeElement
    const wasPreviewing = !!preview
    if (wasPreviewing) stopPreview(false)
    stale = true
    refresh()
    if (
      wasPreviewing ||
      focused === showPreview ||
      focused === apply ||
      focused === all ||
      focused === search ||
      focused === review ||
      focused === clearSearch ||
      focused === destinationControl ||
      focused === moveSource ||
      list.contains(focused) ||
      (focused === reload && reload.hidden)
    )
      (reload.hidden ? cancel : reload).focus({ preventScroll: true })
  }

  function finish(restoreFocus = true) {
    if (closed) return
    closed = true
    stopPreview(false)
    unsubscribe()
    stopLocale()
    signal.removeEventListener('abort', abort)
    if (dialog.open) dialog.close()
    dialog.remove()
    options.onClose?.()
    if (!restoreFocus || signal.aborted) return
    const focus = trigger.disabled || trigger.hidden ? fallback : trigger
    if (focus.isConnected && !focus.closest('[hidden],[inert]'))
      focus.focus({ preventScroll: true })
  }

  const abort = () => finish(false)
  const unsubscribe = engine.subscribe((event) => {
    if (
      closed ||
      applying ||
      (event.type !== 'tree' &&
        event.type !== 'patch' &&
        event.type !== 'selection' &&
        event.type !== 'metadata')
    )
      return
    const node = target()
    if (stale || !node || !matches(node)) reviewChanges()
    else if (preview && event.type !== 'selection') {
      previewIssue = 'preview_changed'
      stopPreview()
      refresh()
    }
  })
  const stopLocale = subscribeLocale(i18n, refresh)
  signal.addEventListener('abort', abort, { once: true })
  all.addEventListener('change', () => {
    for (const [property, value] of visibleRows) {
      if (all.checked) checked.set(property, value)
      else checked.delete(property)
    }
    failed = false
    refresh()
  })
  function filter() {
    refresh()
    list.scrollTop = 0
  }
  function resetSearch() {
    search.value = ''
    filter()
    search.focus()
  }
  search.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) filter()
  })
  search.addEventListener('compositionend', filter)
  search.addEventListener('keydown', (event) => {
    if (event.isComposing || event.keyCode === 229) return
    if (event.key === 'Enter') event.preventDefault()
    if (event.key === 'Escape' && search.value) {
      event.preventDefault()
      resetSearch()
    }
  })
  clearSearch.addEventListener('click', resetSearch)
  review.addEventListener('click', () => {
    selectedOnly = !selectedOnly
    filter()
    if (review.disabled && !search.disabled) search.focus()
  })
  destinationControl.addEventListener('change', () => {
    if (comparison) return
    const value = destinationControl.value
    const next = value === 'both' ? value : otherDevices.find((option) => option === value)
    const node = target()
    if (!node || !matches(node)) {
      destinationControl.value = destination
      reviewChanges()
      return
    }
    if (!next || stale) return
    destination = next
    destinationRows = readDestinations(node)
    failed = false
    refresh()
  })
  moveSource.addEventListener('change', () => {
    failed = false
    refresh()
  })
  reload.addEventListener('click', () => {
    const node = target()
    if (!node) return
    rows = availableRows(node)
    comparedLayers = readComparedLayers(node)
    if (copy) destinationRows = readDestinations(node)
    const latest = new Map(rows)
    for (const [property, value] of checked)
      if (latest.get(property) !== value) checked.delete(property)
    stale = failed = false
    previewIssue = undefined
    renderRows()
    const focus = !rows.length ? cancel : selectedOnly ? review : all.disabled ? search : all
    focus.focus({ preventScroll: true })
  })
  cancel.addEventListener('click', () => finish())
  showPreview.addEventListener('click', openPreview)
  back.addEventListener('click', () => stopPreview())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (preview) stopPreview()
    else if (selectedOnly && !review.disabled) review.click()
    else finish()
  })
  dialog.addEventListener('close', () => finish())
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (stale || applying || closed || !checked.size || doc.activeElement === search) return
    const node = target()
    if (!node || !matches(node)) {
      reviewChanges()
      return
    }
    const { expected, writes, update } = editPlan()
    if (!writes.length) return
    const isMove = moving()
    applying = true
    try {
      engine.update(nodeId, update)
    } catch {
      failed = true
    } finally {
      applying = false
    }
    const latest = target()
    if (closed) return
    if (
      latest &&
      [...expected].every(([item, result]) =>
        sameDeclarations(deviceDeclarations(latest, item), result),
      )
    ) {
      if (
        (!copy && (expected.get(device)?.length ?? 0) < (options.selectAllInitially ? 1 : 2)) ||
        (isMove && !expected.get(device)?.length)
      )
        trigger.disabled = true
      finish()
      copy?.onApplied(isMove ? destinations() : writes, isMove ? 'move' : 'copy')
      return
    }
    if (!latest || !matches(latest)) reviewChanges()
    else {
      failed = true
      if (preview) stopPreview(false)
      refresh()
    }
  })

  mount.append(dialog)
  setPreviewLayout(false)
  renderRows()
  dialog.showModal()
  ;(copy && !comparison ? destinationControl : all).focus({ preventScroll: true })
  return { close: finish }
}
