import {
  createId,
  findComponentPath,
  findNode,
  getEffectiveStyle,
  getStyleSource,
  type ComponentNode,
  type Engine,
  type EngineEvent,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import {
  deviceDeclarations,
  openDeviceDeclarationsDialog,
  ownDeviceStyle,
} from './device-declarations-dialog.js'
import { createDeviceOverrideRemoval } from './device-override-removal.js'
import { uiText } from './i18n.js'
import { openPastedStyleDialog } from './pasted-style-dialog.js'
import { openResponsiveDeclarationEditor } from './responsive-declaration-editor.js'
import { laterShorthandDeclarations } from './style-declaration-order.js'
import { deviceLabel } from './style-device.js'
import { styleChangesPreviewStyles } from './style-transfer-preview-panel.js'
import type { StyleFieldLocation } from './style-search.js'

const devices = ['desktop', 'tablet', 'mobile'] as const
const differenceOptions = [
  { id: 'all_declarations', ranges: [] },
  {
    id: 'any_difference',
    ranges: [
      [0, 1],
      [1, 2],
    ],
  },
  { id: 'desktop_tablet', ranges: [[0, 1]] },
  { id: 'tablet_mobile', ranges: [[1, 2]] },
  { id: 'desktop_mobile', ranges: [[0, 2]] },
  { id: 'same_fallback_overrides', ranges: [] },
  { id: 'later_shorthands', ranges: [] },
] as const
type DifferenceScope = (typeof differenceOptions)[number]['id']
type DeclarationSource = { device: ResponsiveDevice; value: string }

function declarationSources(values: readonly (string | undefined)[]) {
  let source: DeclarationSource | undefined
  return devices.map((device, index) => {
    const stored = values[index]
    if (stored !== undefined) source = { device, value: stored }
    return source
  })
}

function matchingFallback(stored: string | undefined, inherited: DeclarationSource | undefined) {
  if (stored !== undefined && inherited?.value === stored) return inherited
}

function matchesDeclarationQuery(
  query: string,
  property: string,
  field: string | undefined,
  values: readonly (string | undefined)[],
): boolean {
  return (
    !query ||
    [property, field, ...values].some((value) =>
      value?.normalize('NFKC').toLowerCase().includes(query),
    )
  )
}

export interface DeclarationComparisonReturn {
  rootId: string
  nodeId: string
  query: string
  overridesOnly: boolean
  showFallbacks?: boolean
  differenceScope?: DifferenceScope
  scrollTop: number
  device: ResponsiveDevice
  column?: ResponsiveDevice
  action?: 'override'
  property: string
  value: string | undefined
}

export interface DeclarationComparisonSession {
  current?: DeclarationComparisonReturn
}

export interface DeclarationComparisonLaunch {
  property: string
  device: ResponsiveDevice
  onBack(): void
}

type ComparisonCell = Omit<DeclarationComparisonReturn, 'action'> & {
  action?: 'override' | 'edit' | 'create' | 'edit-shorthand' | 'edit-all'
  shorthandProperty?: string
}

const messages = {
  title: ['裝置宣告對照', 'Compare device declarations'],
  scope: [
    '各欄顯示該裝置層儲存的值。',
    'Each column shows the values stored at that device level.',
  ],
  navigableScope: [
    '各欄顯示儲存的值。選取值可跳到該裝置的樣式欄位。',
    'Each column shows stored values. Select a value to open its style field on that device.',
  ],
  fallbackScope: [
    '未設定的欄位會顯示上層宣告及其來源。',
    'Unset values show the fallback and its source.',
  ],
  sameFallbackScope: ['覆寫與較寬裝置的同名宣告同值。', 'Same stored value as a wider device.'],
  shorthandScope: ['顯示後續簡寫及其展開值。', 'Shows later shorthands and their expanded values.'],
  search: ['搜尋屬性或宣告值', 'Search properties or values'],
  overrides: ['只看平板或手機覆寫', 'Tablet or mobile overrides only'],
  fallbacks: ['顯示上層宣告', 'Show fallback declarations'],
  difference_filter: ['裝置值差異', 'Differences between devices'],
  all_declarations: ['所有宣告', 'All declarations'],
  any_difference: ['任何裝置值有變化', 'Any device value changes'],
  desktop_tablet: ['桌面 → 平板', 'Desktop → Tablet'],
  tablet_mobile: ['平板 → 手機', 'Tablet → Mobile'],
  desktop_mobile: ['桌面 → 手機', 'Desktop → Mobile'],
  same_fallback_overrides: ['與上層同值的覆寫', 'Overrides matching their fallback'],
  later_shorthands: ['有後續簡寫的宣告', 'Declarations with later shorthands'],
  later_shorthand: ['{property}（{device}）→ {value}', '{property} ({device}) → {value}'],
  value_differs: ['值有變化', 'Value differs'],
  same_as_device: ['與{device}同值', 'Same value as {device}'],
  from_device: ['來自{device}', 'From {device}'],
  countOne: ['1 個屬性', '1 property'],
  count: ['{count} 個屬性', '{count} properties'],
  noMatches: ['找不到符合的宣告。', 'No matching declarations.'],
  unset: ['未設定', 'Unset'],
  change: ['{device}從 {before} 改為 {after}', '{device} changed from {before} to {after}'],
  change_shorthand: [
    '{device}的 {property} 從 {before} 改為 {after}',
    '{property} on {device} changed from {before} to {after}',
  ],
  reveal: ['定位{device}的 {property}', 'Go to {property} on {device}'],
  edit: ['編輯', 'Edit'],
  edit_device: ['編輯{device}的 {property}', 'Edit {property} on {device}'],
  edit_all: ['調整各裝置', 'Edit device values'],
  edit_property_all: ['調整 {property} 的各裝置值', 'Edit device values for {property}'],
  edited_all: [
    '已更新 {property} 的裝置值，可一次復原。',
    'Updated device values for {property}. Undo restores them in one step.',
  ],
  override: ['覆寫', 'Set override'],
  override_device: ['在{device}覆寫 {property}', 'Set {property} override on {device}'],
  remove: ['批次移除覆寫', 'Remove overrides'],
  remove_matched: ['核對相符覆寫', 'Review matching overrides'],
  copy_matched: ['複製相符宣告', 'Copy matching declarations'],
  copied: [
    '已複製宣告至{device}，可一次復原。',
    'Copied declarations to {device}. You can undo the change.',
  ],
  removed_one: ['已移除 1 項覆寫，可一次復原。', 'Removed 1 override. You can undo the change.'],
  removed: [
    '已移除 {count} 項覆寫，可一次復原。',
    'Removed {count} overrides. Undo restores them in one step.',
  ],
  close: ['關閉', 'Close'],
  back_to_overrides: ['返回裝置覆寫檢查', 'Return to device override review'],
} as const

const styles = `
${styleChangesPreviewStyles}
.sigil-declaration-comparison {
  color-scheme:light; box-sizing:border-box; inline-size:min(42rem,calc(100% - 24px));
  max-block-size:calc(100dvh - 24px); padding:0; overflow:auto;
  border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:var(--sigil-radius-md,10px);
  color:var(--sigil-color-text,#0f172a);background:var(--sigil-color-surface,#fff);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif); box-shadow:0 16px 56px #0f172a35;
  --comparison-muted:var(--sigil-color-muted,#475569);
}
.sigil-declaration-comparison.sigil-theme-dark {
  color-scheme:dark;color:var(--sigil-color-text,#f8fafc);background:var(--sigil-color-surface,#1e293b);
  --comparison-muted:var(--sigil-color-muted,#cbd5e1);
}
.sigil-declaration-comparison:has(.sigil-device-override-removal[data-previewing]) {
  inline-size:min(58rem,calc(100% - 24px));
}
.sigil-override-removal-preview {
  --st-bg:var(--sigil-color-surface,#fff);--st-soft:var(--sigil-color-surface-2,#f1f5f9);
  --st-line:var(--sigil-color-border,#cbd5e1);--st-muted:var(--comparison-muted);
  --st-accent:var(--sigil-color-accent,#4338ca);
}
.sigil-theme-dark .sigil-override-removal-preview {
  --st-bg:var(--sigil-color-surface,#1e293b);--st-soft:var(--sigil-color-surface-2,#27364a);
  --st-accent:var(--sigil-color-accent,#a5b4fc);
}
.sigil-override-removal-preview select {
  min-block-size:36px;padding:4px 8px;color:inherit;background:var(--st-bg);font:inherit;
  border:1px solid var(--sigil-color-border-strong,#64748b);border-radius:6px;
}
.sigil-override-removal-preview select:focus-visible {
  outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:-2px;
}
.sigil-override-removal-preview .sigil-style-preview-location {display:none;}
.sigil-override-removal-preview .sigil-style-preview-viewport {
  flex:1 1 clamp(126px,43dvh,410px);background:var(--st-soft);
}
.sigil-declaration-comparison::backdrop {background:#0f172a70;}
:is(.sigil-app,.sigil-sdk,body):has(> .sigil-declaration-comparison[open]) .sigil-return-declaration-comparison {
  visibility:hidden;position:static;z-index:auto;
}
.sigil-declaration-comparison * {box-sizing:border-box;}
.sigil-declaration-comparison section {display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:10px;padding:14px;max-block-size:calc(100dvh - 26px);}
.sigil-declaration-comparison header {display:grid;gap:5px;}
.sigil-declaration-comparison :is(h2,h3,p,dl,dd) {margin:0;overflow-wrap:anywhere;}
.sigil-declaration-comparison h2 {font-size:1.125rem;}
.sigil-declaration-comparison h3 {font-size:inherit;display:flex;flex-wrap:wrap;gap:2px 8px;}
.sigil-declaration-row-header {display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:4px 8px;}
.sigil-declaration-row-header h3 {min-inline-size:0;overflow-wrap:anywhere;}
.sigil-declaration-comparison :is(small,p,dt,.sigil-declaration-unset) {color:var(--comparison-muted);}
.sigil-declaration-comparison h3 small {font-weight:400;}
.sigil-declaration-comparison :is(input[type=search],.sigil-declaration-difference select) {
  inline-size:100%;min-inline-size:0;min-block-size:36px;padding:6px 8px;
  color:inherit;background:transparent;border:1px solid var(--sigil-color-border-strong,#64748b);
  border-radius:6px;font:inherit;
}
.sigil-comparison-filters {display:flex;flex-wrap:wrap;gap:0 14px;}
.sigil-comparison-filters label {display:flex;align-items:center;gap:8px;min-block-size:28px;cursor:pointer;}
.sigil-declaration-difference {display:grid;gap:4px;}
.sigil-declaration-difference select {color-scheme:inherit;background:var(--sigil-color-surface,#fff);}
.sigil-theme-dark .sigil-declaration-difference select {background:var(--sigil-color-surface,#1e293b);}
.sigil-declaration-comparison .sigil-declaration-difference-mark {
  display:block;color:var(--sigil-color-accent,#4338ca);font-weight:600;
}
.sigil-theme-dark .sigil-declaration-difference-mark {color:var(--sigil-color-accent,#a5b4fc);}
.sigil-declaration-comparison input[type=checkbox] {margin:0;accent-color:var(--sigil-color-accent,#4338ca);}
.sigil-declaration-comparison ul {
  min-block-size:0;max-block-size:52dvh;overflow:auto;overscroll-behavior:contain;
  margin:0;padding:0;list-style:none;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:6px;
}
.sigil-declaration-comparison li {padding:8px;}
.sigil-declaration-comparison li + li {border-block-start:1px solid var(--sigil-color-border,#cbd5e1);}
.sigil-declaration-comparison dl {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-block-start:4px;}
.sigil-declaration-comparison dt {font-size:.875em;overflow-wrap:anywhere;}
.sigil-declaration-comparison dd {display:grid;}
.sigil-declaration-comparison button {
  min-inline-size:0;min-block-size:36px;padding:4px 8px;background:transparent;color:inherit;
  border:1px solid var(--sigil-color-border-strong,#64748b);border-radius:6px;font:inherit;cursor:pointer;
}
.sigil-declaration-comparison dd button {text-align:start;overflow-wrap:anywhere;}
.sigil-declaration-comparison .sigil-declaration-fallback {display:block;color:var(--comparison-muted);font-size:.85em;}
.sigil-declaration-comparison button.sigil-declaration-edit {
  margin-block-start:3px;border-color:transparent;color:var(--sigil-color-focus,#4f46e5);
  font-size:.875em;text-decoration:underline;text-underline-offset:2px;
}
.sigil-declaration-comparison.sigil-theme-dark button.sigil-declaration-edit {
  color:var(--sigil-color-accent,#a5b4fc);
}
.sigil-declaration-comparison button.sigil-declaration-shorthand {
  margin-block-start:2px;padding:1px 2px;
  font-weight:600;font-size:.85em;
}
.sigil-declaration-comparison button:hover:not(:disabled) {background:var(--sigil-color-accent-soft,#6366f123);}
.sigil-declaration-comparison button:disabled {opacity:.6;cursor:default;}
.sigil-declaration-comparison code {font-family:var(--sigil-font-mono,monospace);}
.sigil-declaration-comparison :is(button,input,select,ul):focus-visible,
.sigil-declaration-comparison li:focus {outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:-2px;}
.sigil-declaration-comparison .sigil-declaration-change {font-size:.875em;margin-block-start:6px;}
.sigil-declaration-comparison footer {
  display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;
}
.sigil-comparison-actions {display:flex;flex-wrap:wrap;gap:8px;margin-inline-start:auto;}
.sigil-declaration-comparison .sigil-override-removal-choice {
  display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:10px;cursor:pointer;
  padding:8px;
}
.sigil-device-override-removal li:has(.sigil-override-removal-choice) {padding:0;}
.sigil-override-removal-choice:has(input:checked) {
  background:var(--sigil-color-accent-soft,#6366f123);
}
.sigil-override-removal-value {display:flex;flex-wrap:wrap;align-items:baseline;gap:3px 9px;overflow-wrap:anywhere;}
.sigil-override-removal-value code {flex:0 0 100%;}
.sigil-device-override-removal h2:focus {outline:none;}
.sigil-declaration-comparison button.sigil-override-remove-confirm:not(:disabled) {
  color:#fff;background:#b91c1c;border-color:#b91c1c;
}
.sigil-declaration-comparison button.sigil-override-remove-confirm:is(:hover,:active):not(:disabled) {
  background:#991b1b;border-color:#991b1b;
}
.sigil-declaration-comparison [hidden] {display:none;}
@media (pointer:coarse), (max-width:480px) {
  .sigil-declaration-comparison :is(button,.sigil-comparison-filters label,input[type=search],.sigil-declaration-difference select,.sigil-override-removal-choice,.sigil-override-removal-preview select) {min-block-size:44px;min-inline-size:44px;}
}
@media (max-height:640px) {
  .sigil-declaration-comparison > section:not(.sigil-device-override-removal) {max-block-size:none;}
  .sigil-declaration-comparison > section:not(.sigil-device-override-removal) > footer {
    position:sticky;inset-block-end:0;z-index:1;padding-block:6px;
    background:var(--sigil-color-surface,#fff);
  }
  .sigil-declaration-comparison.sigil-theme-dark > section:not(.sigil-device-override-removal) > footer {
    background:var(--sigil-color-surface,#1e293b);
  }
}
@media (max-height:410px) {
  .sigil-declaration-comparison section {max-block-size:none;}
}
`

export function openDeviceDeclarationComparison(options: {
  engine: Engine
  nodeId: string
  device: ResponsiveDevice
  trigger: HTMLButtonElement
  fallback: HTMLElement
  signal: AbortSignal
  canvasFrame?: HTMLIFrameElement
  findField(property: string): StyleFieldLocation | undefined
  returnState?: DeclarationComparisonReturn
  launch?: DeclarationComparisonLaunch
  reveal?: (state: DeclarationComparisonReturn) => void
  acceptsStyleDeclaration?(property: string, value: string): boolean
  i18n?: I18n
}): boolean {
  const {
    engine,
    nodeId,
    trigger,
    fallback,
    signal,
    findField,
    returnState,
    launch,
    reveal,
    i18n,
  } = options
  const doc = trigger.ownerDocument
  const mount = trigger.closest('.sigil-app,.sigil-sdk') ?? doc.body
  const rootId = engine.getTree().id
  const initial = currentNode()
  if (
    !initial ||
    !trigger.isConnected ||
    trigger.closest('[hidden],[inert]') ||
    mount.querySelector(
      '.sigil-declaration-comparison[open],.sigil-device-declarations-dialog[open]',
    )
  )
    return false

  let returned: ComparisonCell | undefined =
    returnState?.rootId === rootId && returnState.nodeId === nodeId ? returnState : undefined
  if (launch) {
    const { device, property } = launch
    returned = {
      rootId,
      nodeId,
      query: property,
      overridesOnly: false,
      showFallbacks: true,
      scrollTop: 0,
      device,
      property,
      value: ownDeviceStyle(initial, device)?.[property],
    }
  }

  function currentNode(): ComponentNode | undefined {
    const tree = engine.getTree()
    if (!signal.aborted && tree.id === rootId && engine.getSelection() === nodeId)
      return findNode(tree, nodeId) ?? undefined
  }

  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  function label(key: keyof typeof messages): string {
    return uiText(
      i18n,
      'style.declaration_comparison_' + key,
      messages[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }

  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-declaration-comparison'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const section = doc.createElement('section')
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-declaration-comparison-' + createId()
  title.textContent = label('title')
  title.tabIndex = -1
  dialog.setAttribute('aria-labelledby', title.id)
  const context = doc.createElement('p')
  const scope = doc.createElement('p')
  const searchLabel = doc.createElement('label')
  searchLabel.textContent = label('search')
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  search.spellcheck = false
  search.value = returned?.query ?? ''
  const onTouch = doc.defaultView?.matchMedia('(pointer:coarse), (max-width:480px)').matches
  const initialFocus = onTouch ? title : search
  initialFocus.autofocus = true
  searchLabel.append(search)
  const overridesLabel = doc.createElement('label')
  const overrides = doc.createElement('input')
  overrides.type = 'checkbox'
  overrides.checked = returned?.overridesOnly ?? false
  overridesLabel.append(overrides, label('overrides'))
  const fallbackLabel = doc.createElement('label')
  const fallbacks = doc.createElement('input')
  fallbacks.type = 'checkbox'
  fallbacks.checked = returned?.showFallbacks ?? false
  fallbackLabel.append(fallbacks, label('fallbacks'))
  const filters = doc.createElement('div')
  filters.className = 'sigil-comparison-filters'
  filters.append(overridesLabel, fallbackLabel)
  const differenceLabel = doc.createElement('label')
  differenceLabel.className = 'sigil-declaration-difference'
  differenceLabel.textContent = label('difference_filter')
  const differences = doc.createElement('select')
  for (const { id } of differenceOptions) {
    const option = doc.createElement('option')
    option.value = id
    option.textContent = label(id)
    differences.append(option)
  }
  differences.value = returned?.differenceScope ?? 'all_declarations'
  differenceLabel.append(differences)
  header.append(title, context, scope, searchLabel, differenceLabel, filters)
  const list = doc.createElement('ul')
  list.setAttribute('role', 'list')
  list.setAttribute('aria-label', label('title'))
  list.tabIndex = 0
  const footer = doc.createElement('footer')
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const actions = doc.createElement('div')
  actions.className = 'sigil-comparison-actions'
  const copy = doc.createElement('button')
  copy.type = 'button'
  copy.textContent = label('copy_matched')
  copy.setAttribute('aria-haspopup', 'dialog')
  const remove = doc.createElement('button')
  remove.type = 'button'
  remove.textContent = label('remove')
  const close = doc.createElement('button')
  close.type = 'button'
  close.textContent = label(launch ? 'back_to_overrides' : 'close')
  actions.append(copy, remove, close)
  footer.append(status, actions)
  section.append(header, list, footer)
  dialog.append(style, section)

  let closed = false
  let node = initial
  let removal: ReturnType<typeof createDeviceOverrideRemoval> | undefined
  let copyDialog: ReturnType<typeof openDeviceDeclarationsDialog>
  let editDialog: ReturnType<typeof openPastedStyleDialog>
  let responsiveEditor: ReturnType<typeof openResponsiveDeclarationEditor>
  let resultMessage = ''
  let parentAtRender: ComponentNode | undefined
  let editableAtRender = false
  let orderAudit:
    { node: ComponentNode; byDevice: ReturnType<typeof laterShorthandDeclarations>[] } | undefined

  function currentPath(): ComponentNode[] {
    const tree = engine.getTree()
    if (signal.aborted || closed || tree.id !== rootId || engine.getSelection() !== nodeId)
      return []
    return findComponentPath(tree, nodeId)
  }

  function unlockedNode(path = currentPath()) {
    if (!path.some((item) => item.locked)) return path.at(-1)
  }

  function editableNode() {
    return unlockedNode()
  }

  function update(path = currentPath()): HTMLElement | undefined {
    const scrollTop = list.scrollTop
    const parent = path.at(-2)
    const editable = !!unlockedNode(path)
    parentAtRender = parent
    editableAtRender = editable
    context.textContent = componentDisplayName(node, { i18n, root: nodeId === rootId })
    const comparison = differenceOptions[differences.selectedIndex] ?? differenceOptions[0]
    const copyPair = comparison.ranges.length === 1 ? comparison.ranges[0] : undefined
    const showingDifferences = comparison.ranges.length > 0
    const showingMatchingFallbacks = comparison.id === 'same_fallback_overrides'
    const showingShorthands = comparison.id === 'later_shorthands'
    const scoped = showingDifferences || showingMatchingFallbacks
    const showFallbacks = fallbacks.checked || scoped || showingShorthands
    fallbackLabel.hidden = scoped || showingShorthands
    filters.hidden = showingMatchingFallbacks
    const guidance = label(
      showingMatchingFallbacks
        ? 'sameFallbackScope'
        : showingShorthands
          ? 'shorthandScope'
          : showFallbacks
            ? 'fallbackScope'
            : reveal
              ? 'navigableScope'
              : 'scope',
    )
    if (scope.textContent !== guidance) scope.textContent = guidance
    const layers = devices.map((device) => new Map(deviceDeclarations(node, device)))
    if (orderAudit?.node !== node)
      orderAudit = {
        node,
        byDevice: devices.map((device) =>
          laterShorthandDeclarations(doc, getEffectiveStyle(node, device)),
        ),
      }
    remove.hidden = !layers.slice(1).some((layer) => layer.size)
    remove.disabled = !remove.hidden && !editable
    remove.textContent = label(scoped ? 'remove_matched' : 'remove')
    const compatibleLayout =
      showFallbacks && reveal && editable
        ? devices.map((device) => {
            const display = (layer?: ComponentNode, at = device) =>
              layer && getEffectiveStyle(layer, at).display
            return (
              display(node) === display(node, options.device) &&
              display(parent) === display(parent, options.device)
            )
          })
        : undefined
    const properties = new Set(layers.flatMap((layer) => [...layer.keys()]))
    if (returned) properties.add(returned.property)
    const query = search.value.trim().normalize('NFKC').toLowerCase()
    const active = doc.activeElement
    const restore =
      active instanceof HTMLElement && list.contains(active) && active !== list
        ? active.dataset
        : undefined
    let nextFocus: HTMLElement | undefined
    let returnFocus: HTMLElement | undefined
    const fragment = doc.createDocumentFragment()
    let count = 0
    let copyAvailable = false
    for (const property of [...properties].sort()) {
      const values = layers.map((layer) => layer.get(property))
      const sources = declarationSources(values)
      const changes = comparison.ranges.filter(
        ([from, to]) => sources[from]?.value !== sources[to]?.value,
      )
      const matchingFallbacks = showingMatchingFallbacks
        ? values.map((value, index) => matchingFallback(value, sources[index - 1]))
        : undefined
      const shorthands = orderAudit.byDevice.map((layer) => layer.get(property))
      const searchableValues = showingShorthands
        ? [...values, ...shorthands.flatMap((item) => (item ? [item.property, item.value] : []))]
        : values
      const previous = returned?.property === property ? returned : undefined
      const location = findField(property)
      const field = location?.label
      // Layout fields can disappear when the component or its parent switches display modes.
      const layoutField = /^(?:grid-|flex-|align-|justify-|place-|(?:row-|column-)?gap$)/.test(
        property,
      )
      const matches =
        (!showingDifferences || !!changes.length) &&
        (!matchingFallbacks || matchingFallbacks.some(Boolean)) &&
        (!showingShorthands || shorthands.some(Boolean)) &&
        (!overrides.checked || values[1] !== undefined || values[2] !== undefined) &&
        matchesDeclarationQuery(query, property, field, searchableValues)
      if (!matches && !previous) continue
      if (copyPair && matches && values[copyPair[0]] !== undefined) copyAvailable = true
      const row = doc.createElement('li')
      if (previous) {
        row.tabIndex = -1
        row.dataset.property = property
        returnFocus = row
        if (restore?.property === property) nextFocus = row
      }
      const heading = doc.createElement('h3')
      const name = doc.createElement('code')
      name.textContent = property
      heading.append(name)
      if (field && field !== property) {
        const fieldName = doc.createElement('small')
        fieldName.textContent = field
        heading.append(fieldName)
      }
      const rowHeader = doc.createElement('div')
      rowHeader.className = 'sigil-declaration-row-header'
      rowHeader.append(heading)
      function point(device: ResponsiveDevice, value?: string): DeclarationComparisonReturn {
        return {
          rootId,
          nodeId,
          query: search.value,
          overridesOnly: overrides.checked,
          showFallbacks: fallbacks.checked,
          differenceScope: comparison.id,
          scrollTop: list.scrollTop,
          device,
          property,
          value,
        }
      }
      let editAll: HTMLButtonElement | undefined
      if (editable) {
        editAll = doc.createElement('button')
        editAll.type = 'button'
        editAll.className = 'sigil-declaration-edit'
        editAll.dataset.property = property
        editAll.dataset.action = 'edit-all'
        editAll.textContent = label('edit_all')
        editAll.setAttribute('aria-haspopup', 'dialog')
        editAll.setAttribute(
          'aria-label',
          label('edit_property_all').replace('{property}', () => property),
        )
        editAll.addEventListener('click', () => {
          if (editableNode() !== node) return sync()
          editDeviceValues({ ...point(options.device), action: 'edit-all' })
        })
        rowHeader.append(editAll)
      }
      const cells = doc.createElement('dl')
      function fieldButton(
        column: ResponsiveDevice,
        device: ResponsiveDevice,
        value: string | undefined,
        action?: Exclude<ComparisonCell['action'], 'edit-all'>,
        shorthandProperty?: string,
      ) {
        const control = doc.createElement('button')
        control.type = 'button'
        control.dataset.device = column
        control.dataset.property = property
        if (action) control.dataset.action = action
        if (shorthandProperty) control.dataset.shorthandProperty = shorthandProperty
        control.addEventListener('click', () => {
          if (currentNode() !== node || (action && editableNode() !== node)) return sync()
          const visit = {
            ...point(device, value),
            ...(column !== device && { column }),
            ...(shorthandProperty && { shorthandProperty }),
          }
          if (action === 'edit' || action === 'create' || action === 'edit-shorthand')
            return editDeclaration(control, { ...visit, action })
          finish(false)
          reveal?.({ ...visit, ...(action && { action }) })
        })
        if (
          restore?.device === column &&
          restore.property === property &&
          (!nextFocus ||
            nextFocus === row ||
            (restore.action === action && restore.shorthandProperty === shorthandProperty))
        )
          nextFocus = control
        if (
          previous &&
          (previous.column ?? previous.device) === column &&
          (returnFocus === row ||
            (previous.action === action && previous.shorthandProperty === shorthandProperty))
        )
          returnFocus = control
        return control
      }
      for (const [index, device] of devices.entries()) {
        const cell = doc.createElement('div')
        const term = doc.createElement('dt')
        const destination = deviceLabel(device, i18n)
        term.textContent = destination
        const changed = changes.some(([, to]) => to === index)
        const sameAs = matchingFallbacks?.[index]
        const detail = doc.createElement('dd')
        let edit: HTMLButtonElement | undefined
        const stored = values[index]
        const shown = stored !== undefined || showFallbacks ? sources[index] : undefined
        const shorthand = shown && shorthands[index]
        const shorthandDevice = shorthand && getStyleSource(node, device, shorthand.property)
        const shorthandText =
          shorthand && shorthandDevice
            ? label('later_shorthand')
                .replace('{device}', deviceLabel(shorthandDevice, i18n))
                .replace('{property}', () => shorthand.property)
                .replace('{value}', () => shorthand.value)
            : ''
        const differenceText = sameAs
          ? label('same_as_device').replace('{device}', deviceLabel(sameAs.device, i18n))
          : changed
            ? label('value_differs')
            : ''
        if (!shown) {
          detail.className = 'sigil-declaration-unset'
          detail.textContent = label('unset')
        } else {
          const { device: sourceDevice, value } = shown
          const code = doc.createElement('code')
          code.textContent = value
          const fallback = sourceDevice !== device ? doc.createElement('small') : undefined
          if (fallback) {
            fallback.className = 'sigil-declaration-fallback'
            fallback.textContent = label('from_device').replace(
              '{device}',
              deviceLabel(sourceDevice, i18n),
            )
          }
          if (reveal) {
            const go = fieldButton(device, sourceDevice, value)
            const action = label('reveal')
              .replace('{device}', deviceLabel(sourceDevice, i18n))
              .replace('{property}', property)
            go.setAttribute(
              'aria-label',
              [fallback && destination, value, fallback?.textContent, action]
                .filter(Boolean)
                .join(' · '),
            )
            go.title = action
            const description = [differenceText, shorthandText].filter(Boolean).join(' · ')
            if (description) go.setAttribute('aria-description', description)
            go.append(code)
            if (fallback) go.append(fallback)
            detail.append(go)
          } else {
            detail.append(code)
            if (fallback) detail.append(fallback)
          }
          if (editable && (!fallback || !reveal || !layoutField || compatibleLayout?.[index])) {
            const action = !fallback ? 'edit' : reveal && location?.focus ? 'override' : 'create'
            edit = fieldButton(device, device, stored, action)
            edit.className = 'sigil-declaration-edit'
            edit.textContent = label(fallback ? 'override' : 'edit')
            if (action !== 'override') edit.setAttribute('aria-haspopup', 'dialog')
            edit.setAttribute(
              'aria-label',
              label(fallback ? 'override_device' : 'edit_device')
                .replace('{device}', destination)
                .replace('{property}', () => property),
            )
            detail.append(edit)
          }
        }
        if (differenceText) {
          const marker = doc.createElement('small')
          marker.className = 'sigil-declaration-difference-mark'
          marker.textContent = differenceText
          detail.insertBefore(marker, edit ?? null)
        }
        if (shorthand && shorthandDevice) {
          const value = ownDeviceStyle(node, shorthandDevice)?.[shorthand.property]
          if (editable && value !== undefined) {
            const control = fieldButton(
              device,
              shorthandDevice,
              value,
              'edit-shorthand',
              shorthand.property,
            )
            const editLabel = label('edit_device')
              .replace('{device}', deviceLabel(shorthandDevice, i18n))
              .replace('{property}', () => shorthand.property)
            control.className = 'sigil-declaration-edit sigil-declaration-shorthand'
            control.textContent = shorthandText
            control.title = editLabel
            control.setAttribute('aria-label', `${shorthandText} · ${editLabel}`)
            control.setAttribute('aria-haspopup', 'dialog')
            detail.insertBefore(control, edit ?? null)
          } else {
            const marker = doc.createElement('small')
            marker.className = 'sigil-declaration-difference-mark'
            marker.textContent = shorthandText
            detail.insertBefore(marker, edit ?? null)
          }
        }
        cell.append(term, detail)
        cells.append(cell)
      }
      if (editAll && restore?.property === property && restore.action === 'edit-all')
        nextFocus = editAll
      if (editAll && previous?.action === 'edit-all') returnFocus = editAll
      row.append(rowHeader, cells)
      if (previous && previous.action !== 'edit-all') {
        const targetProperty = previous.shorthandProperty ?? property
        const currentValue = layers[devices.indexOf(previous.device)]?.get(targetProperty)
        if (currentValue !== previous.value) {
          const change = doc.createElement('p')
          change.className = 'sigil-declaration-change'
          const values: Record<string, string> = {
            device: deviceLabel(previous.device, i18n),
            property: targetProperty,
            before: previous.value ?? label('unset'),
            after: currentValue ?? label('unset'),
          }
          change.textContent = label(
            previous.shorthandProperty ? 'change_shorthand' : 'change',
          ).replace(
            /\{(device|property|before|after)\}/g,
            (token, key: string) => values[key] ?? token,
          )
          row.append(change)
        }
      }
      fragment.append(row)
      count++
    }
    copy.hidden = !copyPair || !copyAvailable
    copy.disabled = !editable
    list.hidden = count === 0
    list.replaceChildren(fragment)
    list.scrollTop = scrollTop
    const message =
      resultMessage ||
      (count
        ? label(count === 1 ? 'countOne' : 'count').replace('{count}', String(count))
        : label('noMatches'))
    if (message !== status.textContent) status.textContent = message
    if (restore) (nextFocus ?? search).focus({ preventScroll: true })
    return returnFocus
  }

  function sync(event?: EngineEvent) {
    const latest = currentNode()
    if (!latest) {
      finish(false)
      return
    }
    const path = currentPath()
    const parent = path.at(-2)
    const changedParent =
      parent?.id !== parentAtRender?.id ||
      parent?.style !== parentAtRender?.style ||
      parent?.responsiveStyles !== parentAtRender?.responsiveStyles
    if (latest !== node || !!unlockedNode(path) !== editableAtRender || changedParent) {
      node = latest
      update(path)
    }
    removal?.sync(event?.type === 'metadata')
  }

  function returnToCell(cell: HTMLElement, scrollTop: number) {
    list.scrollTop = scrollTop
    cell.focus({ preventScroll: true })
    const row = cell.closest('li')
    const readable = row && row.offsetHeight <= list.clientHeight ? row : cell
    readable.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  function editDeclaration(control: HTMLButtonElement, visit: ComparisonCell) {
    if (editDialog || copyDialog || removal || responsiveEditor) return
    let appliedFocus: HTMLElement | undefined
    editDialog = openPastedStyleDialog({
      engine,
      nodeId,
      device: visit.device,
      trigger: control,
      signal,
      property: visit.shorthandProperty ?? visit.property,
      createOverride: visit.action === 'create',
      canvasFrame: options.canvasFrame,
      canvasDevice: options.device,
      initialPreviewDevice: visit.column ?? visit.device,
      comparisonProperty: visit.shorthandProperty ? visit.property : undefined,
      accepts: options.acceptsStyleDeclaration,
      i18n,
      fallbackFocus() {
        if (appliedFocus) return appliedFocus
        const controls = [
          ...list.querySelectorAll<HTMLButtonElement>('button[data-action]'),
        ].filter(
          (cell) =>
            cell.dataset.property === visit.property &&
            cell.dataset.device === (visit.column ?? visit.device),
        )
        return (
          controls.find(
            (cell) =>
              cell.dataset.action === visit.action &&
              cell.dataset.shorthandProperty === visit.shorthandProperty,
          ) ??
          controls.find((cell) => cell.dataset.action === 'edit') ??
          search
        )
      },
      onClose(applied) {
        editDialog = undefined
        if (!applied || closed) return
        returned = { ...visit, action: visit.action === 'create' ? 'edit' : visit.action }
        resultMessage = ''
        appliedFocus = update()
        if (appliedFocus) returnToCell(appliedFocus, visit.scrollTop)
      },
    })
  }

  function editDeviceValues(visit: ComparisonCell) {
    if (editDialog || copyDialog || removal || responsiveEditor) return
    responsiveEditor = openResponsiveDeclarationEditor({
      mount,
      engine,
      nodeId,
      property: visit.property,
      device: options.device,
      canvasFrame: options.canvasFrame,
      accepts: options.acceptsStyleDeclaration,
      i18n,
      onClose(applied, restoreFocus) {
        responsiveEditor = undefined
        if (closed) return
        if (applied) {
          returned = visit
          resultMessage = label('edited_all').replace('{property}', () => visit.property)
          update()
        }
        if (!restoreFocus) return
        const button = [
          ...list.querySelectorAll<HTMLButtonElement>('[data-action="edit-all"]'),
        ].find((control) => control.dataset.property === visit.property)
        if (button) returnToCell(button, visit.scrollTop)
        else search.focus({ preventScroll: true })
      },
    })
  }

  function finish(restoreFocus = true) {
    if (closed) return
    closed = true
    editDialog?.close(false)
    responsiveEditor?.close(false)
    copyDialog?.close(false)
    removal?.destroy()
    unsubscribe()
    signal.removeEventListener('abort', abort)
    if (dialog.open) dialog.close()
    dialog.remove()
    const focus = trigger.hidden ? fallback : trigger
    if (restoreFocus && focus.isConnected && !focus.closest('[hidden],[inert]'))
      focus.focus({ preventScroll: true })
  }

  const abort = () => finish(false)
  const unsubscribe = engine.subscribe(sync)
  signal.addEventListener('abort', abort, { once: true })
  function filter() {
    returned = undefined
    resultMessage = ''
    update()
    list.scrollTop = 0
  }
  search.addEventListener('input', filter)
  search.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !search.value || event.isComposing || event.keyCode === 229)
      return
    event.preventDefault()
    event.stopPropagation()
    search.value = ''
    filter()
  })
  overrides.addEventListener('change', filter)
  differences.addEventListener('change', filter)
  fallbacks.addEventListener('change', () => update())
  copy.addEventListener('click', () => {
    const comparison = differenceOptions[differences.selectedIndex] ?? differenceOptions[0]
    if (
      copy.hidden ||
      copy.disabled ||
      copyDialog ||
      !editableNode() ||
      comparison.ranges.length !== 1
    )
      return
    const [from, to] = comparison.ranges[0]!
    const query = search.value.trim().normalize('NFKC').toLowerCase()
    const overridesOnly = overrides.checked
    copyDialog = openDeviceDeclarationsDialog({
      engine,
      nodeId,
      device: devices[from],
      layerName: deviceLabel(devices[from], i18n),
      trigger: copy,
      fallback: search,
      signal,
      canvasFrame: options.canvasFrame,
      selectAllInitially: true,
      copy: {
        comparison: {
          destination: devices[to],
          includes(current, property) {
            const values = devices.map(
              (device) => ownDeviceStyle(current, device)?.[property] || undefined,
            )
            return (
              values[from] !== undefined &&
              values[from] !== declarationSources(values)[to]?.value &&
              (!overridesOnly || values[1] !== undefined || values[2] !== undefined) &&
              matchesDeclarationQuery(query, property, findField(property)?.label, values)
            )
          },
        },
        onApplied() {
          resultMessage = label('copied').replace('{device}', () => deviceLabel(devices[to], i18n))
          update()
        },
      },
      onClose() {
        copyDialog = undefined
      },
      i18n,
    })
  })
  remove.addEventListener('click', () => {
    const initial = editableNode()
    if (!initial || removal) return
    const scrollTop = list.scrollTop
    const comparison = differenceOptions[differences.selectedIndex] ?? differenceOptions[0]
    const showingMatchingFallbacks = comparison.id === 'same_fallback_overrides'
    const scoped = showingMatchingFallbacks || comparison.ranges.length > 0
    const searchValue = search.value
    const query = searchValue.trim().normalize('NFKC').toLowerCase()
    resultMessage = ''
    removal = createDeviceOverrideRemoval({
      doc,
      engine,
      initial,
      editableNode,
      canvasFrame: options.canvasFrame,
      device: options.device,
      query: scoped ? '' : searchValue,
      ...(scoped && {
        scope: {
          label: label(comparison.id),
          includes(node, { device, property }) {
            const values = devices.map((at) => ownDeviceStyle(node, at)?.[property] || undefined)
            const sources = declarationSources(values)
            const index = devices.indexOf(device)
            const matches = showingMatchingFallbacks
              ? !!matchingFallback(values[index], sources[index - 1])
              : comparison.ranges.some(
                  ([from, to]) =>
                    devices[to] === device && sources[from]?.value !== sources[to]?.value,
                )
            return (
              matches &&
              matchesDeclarationQuery(query, property, findField(property)?.label, values)
            )
          },
        },
      }),
      fieldLabel: (property) => findField(property)?.label,
      i18n,
      onClose(removed) {
        removal?.destroy()
        removal?.section.remove()
        removal = undefined
        if (closed) return
        section.hidden = false
        dialog.setAttribute('aria-labelledby', title.id)
        if (removed)
          resultMessage = label(removed === 1 ? 'removed_one' : 'removed').replace(
            '{count}',
            String(removed),
          )
        update()
        list.scrollTop = scrollTop
        ;(remove.hidden || remove.disabled ? close : remove).focus({ preventScroll: true })
      },
    })
    section.hidden = true
    dialog.append(removal.section)
    dialog.setAttribute('aria-labelledby', removal.title.id)
    removal.title.focus({ preventScroll: true })
  })
  function dismiss() {
    if (closed) return
    if (!launch || !currentNode()) {
      finish()
      return
    }
    finish(false)
    launch.onBack()
  }
  close.addEventListener('click', dismiss)
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (removal) removal.cancel()
    else dismiss()
  })
  dialog.addEventListener('close', () => finish())
  mount.append(dialog)
  const returnFocus = update()
  dialog.showModal()
  if (returned && returnFocus) returnToCell(returnFocus, returned.scrollTop)
  else initialFocus.focus({ preventScroll: true })
  return true
}
