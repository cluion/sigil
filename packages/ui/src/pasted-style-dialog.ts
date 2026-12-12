import {
  createId,
  findComponentPath,
  getStyleSource,
  mergeStyle,
  type ComponentNode,
  type ComponentUpdate,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type Style,
} from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import { cssDeclarationDialogStyles } from './css-declaration-dialog-styles.js'
import { ownDeviceStyle } from './device-declarations-dialog.js'
import { uiText } from './i18n.js'
import {
  parsePastedStyle,
  type PastedStyleDeclaration,
  type StylePasteIssue,
} from './pasted-style-declarations.js'
import { laterShorthandDeclarations } from './style-declaration-order.js'
import { declarationSearchWords, matchesDeclarationSearch } from './style-declaration-search.js'
import { deviceLabel } from './style-device.js'
import {
  createStyleChangesPreviewPanel,
  previewCaptions,
  styleChangesPreviewStyles,
  type StylePreviewView,
} from './style-transfer-preview-panel.js'
import { COMPARE_DEVICE_WIDTHS, deviceForViewportWidth } from './viewport-width.js'

const labels = {
  title: ['貼上 CSS 宣告', 'Paste CSS declarations'],
  editTitle: ['編輯 CSS 宣告', 'Edit CSS declaration'],
  overrideTitle: ['建立 CSS 覆寫', 'Create CSS override'],
  source: ['CSS 宣告', 'CSS declarations'],
  value: ['CSS 值', 'CSS value'],
  review: ['核對宣告', 'Review declarations'],
  edit: ['編輯 CSS', 'Edit CSS'],
  editValue: ['編輯值', 'Edit value'],
  preview: ['預覽版面', 'Preview layout'],
  back: ['返回核對', 'Back to review'],
  cancel: ['取消', 'Cancel'],
  apply: ['套用宣告', 'Apply declarations'],
  current: ['目前值', 'Current value'],
  pending: ['將套用的值', 'Value to apply'],
  pasted: ['貼上的值', 'Pasted value'],
  search: ['搜尋 CSS 屬性或值', 'Search CSS properties or values'],
  clearSearch: ['清除搜尋', 'Clear search'],
  selectAll: ['全選宣告', 'Select all declarations'],
  selectMatches: ['全選搜尋結果', 'Select all results'],
  showSelected: ['只看已選', 'Show selected'],
  backToSearch: ['返回搜尋', 'Back to search'],
  moveUp: ['上移', 'Move up'],
  moveDown: ['下移', 'Move down'],
  moved: ['{property} 已移到第 {position} 項', '{property} moved to position {position}'],
  selected: ['已選 {count}／{total} 項', '{count} of {total} selected'],
  noSelection: ['目前沒有勾選的宣告。', 'Nothing is selected.'],
  noMatches: ['沒有相符的宣告', 'No matching declarations'],
  outsideSearch: ['{count} 項在搜尋範圍外', '{count} outside search'],
  moveLast: ['移到目前裝置宣告的最後', 'Move to end of device declarations'],
  moveReview: [
    '套用時會將這筆移到目前裝置宣告的最後。',
    'This declaration will be applied last on this device.',
  ],
  laterShorthand: [
    '後面的 {property} 也會設定此屬性。',
    'Later shorthand {property} also sets this property.',
  ],
  selectedShorthand: [
    '後續簡寫 {property} 在此屬性的展開值為 {value}。',
    'Later shorthand {property} expands to {value} for this property.',
  ],
  unset: ['未設定', 'Not set'],
  inherited: ['沿用{device}的 {value}', 'Inheriting {value} from {device}'],
  inheritedFrom: ['沿用{device}', 'From {device}'],
  empty: ['請輸入至少一項 CSS 宣告。', 'Enter at least one CSS declaration.'],
  single: ['請只輸入 {property} 的值。', 'Enter only the value for {property}.'],
  syntax: [
    '第 {line} 行的宣告格式有誤。請貼上屬性和值。',
    'Line {line} is not a complete declaration. Paste properties and their values.',
  ],
  duplicate: [
    '第 {line} 行重複指定 {property}。請保留一組值。',
    'Line {line} repeats {property}. Keep one value per property.',
  ],
  invalid: [
    '第 {line} 行的 {property} 或其值無效。',
    'Line {line} has an invalid {property} declaration.',
  ],
  rejected: [
    '目前工作區不接受第 {line} 行的 {property}。',
    'This workspace does not accept {property} on line {line}.',
  ],
  unchanged: [
    '這一層已使用相同的宣告與順序。',
    'This layer already uses these declarations in the same order.',
  ],
  unchangedValue: ['目前已使用相同的值。', 'This declaration already has that value.'],
  removed: ['這筆宣告已移除。', 'This declaration has been removed.'],
  overrideExists: [
    '這個裝置已有覆寫。請回到對照表編輯新值。',
    'This device now has an override. Return to the comparison to edit it.',
  ],
  inheritedRemoved: ['上層宣告已移除。', 'The inherited declaration has been removed.'],
  stale: [
    '頁面已更新。請按「核對宣告」重新確認。',
    'The page changed. Review the declarations again.',
  ],
  staleComparison: [
    '頁面已更新。請重新開啟比較再編輯宣告。',
    'The page changed. Reopen the comparison before editing this declaration.',
  ],
  unavailable: ['目前無法編輯此元件。', 'This component cannot be edited right now.'],
  previewFailed: ['目前無法顯示預覽。', 'Could not open the preview.'],
  applyFailed: [
    '無法套用宣告，已保留輸入的 CSS。',
    'Could not apply the declarations. Your CSS is still here.',
  ],
} as const

const styles = `
${cssDeclarationDialogStyles}
${styleChangesPreviewStyles}
.sigil-css-paste-dialog[data-previewing] {inline-size:min(52rem,calc(100% - 20px));}
.sigil-css-paste-dialog[data-editing-value] textarea {min-block-size:4rem;}
.sigil-css-paste-dialog .sigil-css-paste-order {margin-block:6px;}
.sigil-css-paste-dialog .sigil-css-paste-order label {
  display:flex;align-items:center;gap:8px;min-block-size:44px;cursor:pointer;font-weight:400;
}
.sigil-css-paste-dialog .sigil-css-paste-order input {
  inline-size:1rem;block-size:1rem;flex:none;margin:0;padding:0;accent-color:var(--st-accent);
}
.sigil-css-paste-dialog .sigil-css-paste-order p,.sigil-css-paste-dialog .sigil-css-paste-order-note {
  color:var(--st-muted);font-size:.875em;margin-block:4px;
}
.sigil-css-paste-dialog ul {padding:0;margin:0;max-block-size:min(44dvh,22rem);overflow:auto;list-style:none;border:1px solid var(--st-line);border-radius:7px;}
.sigil-css-paste-dialog li {padding:8px 10px;overflow-wrap:anywhere;}
.sigil-css-paste-dialog li + li {border-block-start:1px solid var(--st-line);}
.sigil-css-paste-dialog .sigil-css-paste-search {
  display:grid;grid-template-columns:minmax(0,1fr);row-gap:4px;align-items:end;
}
.sigil-css-paste-dialog .sigil-css-paste-search:has(> button:not([hidden])) {
  grid-template-columns:minmax(0,1fr) auto;column-gap:8px;
}
.sigil-css-paste-dialog .sigil-css-paste-search label {grid-column:1/-1;}
.sigil-css-paste-dialog .sigil-css-paste-search input {
  min-block-size:44px;font-family:inherit;appearance:textfield;
}
.sigil-css-paste-dialog .sigil-css-paste-search input::-webkit-search-cancel-button {display:none;}
.sigil-css-paste-dialog .sigil-css-paste-selection {display:flex;align-items:center;flex-wrap:wrap;gap:0 12px;}
.sigil-css-paste-dialog .sigil-css-paste-selection [role=status] {color:var(--st-muted);font-size:.875em;}
.sigil-css-paste-dialog .sigil-css-paste-selection button {margin-inline-start:auto;}
.sigil-css-paste-dialog .sigil-css-paste-selection:not(:has(> button[hidden])) {margin-block-end:6px;}
.sigil-css-paste-dialog .sigil-css-paste-shorthand {
  color:var(--st-muted);font-size:.875em;margin-block-start:6px;
}
.sigil-css-paste-dialog label.sigil-css-paste-choice {
  display:flex;align-items:center;gap:8px;min-block-size:44px;cursor:pointer;
}
.sigil-css-paste-dialog .sigil-css-paste-row-header {
  display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0 8px;
}
.sigil-css-paste-dialog .sigil-css-paste-row-order {display:flex;flex-wrap:wrap;gap:4px;}
.sigil-css-paste-dialog .sigil-css-paste-row-order button {min-inline-size:44px;padding-inline:6px;}
.sigil-css-paste-dialog .sigil-css-paste-choice input {
  inline-size:1rem;block-size:1rem;flex:none;margin:0;padding:0;accent-color:var(--st-accent);
}
.sigil-css-paste-dialog dl {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 8px;margin:4px 0 0;}
.sigil-css-paste-dialog dt {color:var(--st-muted);font-size:.875em;}
.sigil-css-paste-dialog dd {margin:0;}
.sigil-css-paste-dialog .sigil-style-target-preview {block-size:clamp(180px,50dvh,440px);}
.sigil-css-paste-dialog .sigil-style-target-preview:has(.sigil-style-preview-panes[data-comparing]) {
  block-size:clamp(340px,65dvh,520px);
}
@media (max-width:620px) {
  .sigil-css-paste-dialog .sigil-style-target-preview:has(.sigil-style-preview-panes[data-comparing]) {
    block-size:clamp(440px,76dvh,560px);
  }
}
@media (max-width:520px) {
  .sigil-css-paste-dialog .sigil-style-preview-toolbar {gap:4px;}
  .sigil-css-paste-dialog .sigil-style-preview-toolbar button {min-inline-size:44px;}
  .sigil-css-paste-dialog .sigil-style-preview-switch button {padding-inline:6px;}
  .sigil-css-paste-dialog .sigil-style-preview-toolbar > :is(.sigil-style-preview-size,.sigil-style-preview-sync,.sigil-style-differences-trigger) {
    padding-inline:3px;
  }
}
.sigil-css-paste-dialog .sigil-style-preview-location {display:none;}
.sigil-css-paste-dialog .sigil-style-preview-device select {min-block-size:44px;font-family:inherit;}
`

interface PasteReview {
  root: ComponentNode
  declarations: PastedStyleDeclaration[]
  before: Style
  append: boolean
  movedLast: boolean
}

interface PastePlan extends PasteReview {
  selected: PastedStyleDeclaration[]
  update: ComponentUpdate
  expected: Style
  changed: boolean
}

export function openPastedStyleDialog(options: {
  engine: Engine
  nodeId: string
  device: ResponsiveDevice
  trigger: HTMLButtonElement
  signal: AbortSignal
  canvasFrame?: HTMLIFrameElement
  canvasDevice?: ResponsiveDevice
  initialPreviewDevice?: ResponsiveDevice
  previewSize?: { width: number; height?: number }
  comparisonProperty?: string
  i18n?: I18n
  property?: string
  createOverride?: boolean
  expectedRoot?: ComponentNode
  isTargetActive?(): boolean
  fallbackFocus?(): HTMLElement | undefined
  accepts?(property: string, value: string): boolean
  onClose?(applied: boolean): void
}): { close(restoreFocus?: boolean): void } | undefined {
  const { engine, nodeId, device, trigger, signal, canvasFrame, i18n, property } = options
  const creating = options.createOverride === true
  const doc = trigger.ownerDocument
  const mount = trigger.closest('.sigil-app,.sigil-sdk') ?? doc.body
  const rootId = engine.getTree().id
  function target(root = engine.getTree()) {
    if (
      signal.aborted ||
      root.id !== rootId ||
      !(options.isTargetActive?.() ?? engine.getSelection() === nodeId)
    )
      return
    const path = findComponentPath(root, nodeId)
    if (!path.some((node) => node.locked)) return path.at(-1)
  }
  const initial = target()
  if (
    !initial ||
    (options.expectedRoot && options.expectedRoot !== engine.getTree()) ||
    !trigger.isConnected ||
    trigger.closest('[hidden],[inert]') ||
    mount.querySelector('.sigil-css-paste-dialog[open]')
  )
    return
  function inherited(node: ComponentNode) {
    if (!creating || !property) return
    const source = getStyleSource(node, device, property)
    if (!source || source === device) return
    const value = ownDeviceStyle(node, source)?.[property]
    if (value) return { source, value }
  }
  const initialStored = property && ownDeviceStyle(initial, device)?.[property]
  const initialFallback = inherited(initial)
  if (creating ? !property || !!initialStored || !initialFallback : property && !initialStored)
    return

  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  const language = /^en(?:-|$)/i.test(locale) ? 1 : 0
  const t = (key: keyof typeof labels) => uiText(i18n, 'style.paste_' + key, labels[key][language])
  const id = 'sigil-css-paste-' + createId()
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-css-declaration-dialog sigil-css-paste-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  dialog.toggleAttribute('data-editing-value', !!property)
  const style = doc.createElement('style')
  style.textContent = styles
  const title = doc.createElement('h2')
  title.id = id + '-title'
  title.textContent = t(creating ? 'overrideTitle' : property ? 'editTitle' : 'title')
  const context = doc.createElement('p')
  context.id = id + '-scope'
  context.setAttribute('data-css-dialog-scope', '')
  context.textContent = [
    componentDisplayName(initial, { i18n, root: nodeId === rootId }),
    deviceLabel(device, i18n),
    property,
  ]
    .filter(Boolean)
    .join(' · ')
  dialog.setAttribute('aria-labelledby', title.id)
  dialog.setAttribute('aria-describedby', context.id)
  const entry = doc.createElement('label')
  const caption = doc.createElement('span')
  caption.textContent = t(property ? 'value' : 'source')
  const field = doc.createElement('textarea')
  field.spellcheck = false
  if (property) {
    field.rows = 2
    field.value = initialFallback?.value ?? initialStored ?? ''
  } else field.placeholder = 'padding: 12px;\nborder-radius: 8px;'
  const origin = doc.createElement('small')
  origin.id = id + '-origin'
  origin.hidden = true
  const error = doc.createElement('p')
  error.id = id + '-error'
  error.setAttribute('role', 'alert')
  field.setAttribute('aria-describedby', creating ? `${origin.id} ${error.id}` : error.id)
  entry.append(caption, field, origin)
  const order = doc.createElement('div')
  order.className = 'sigil-css-paste-order'
  const orderLabel = doc.createElement('label')
  const moveLast = doc.createElement('input')
  moveLast.type = 'checkbox'
  moveLast.disabled = true
  const orderHint = doc.createElement('p')
  orderHint.id = id + '-order-hint'
  orderHint.hidden = true
  orderLabel.append(moveLast, t('moveLast'))
  order.append(orderHint, orderLabel)
  const orderNote = doc.createElement('p')
  orderNote.className = 'sigil-css-paste-order-note'
  orderNote.textContent = t('moveReview')
  const searchTools = doc.createElement('div')
  searchTools.className = 'sigil-css-paste-search'
  const searchLabel = doc.createElement('label')
  const search = doc.createElement('input')
  search.type = 'search'
  search.id = id + '-search'
  search.autocomplete = 'off'
  search.spellcheck = false
  searchLabel.htmlFor = search.id
  searchLabel.textContent = t('search')
  const clearSearch = doc.createElement('button')
  clearSearch.type = 'button'
  clearSearch.textContent = t('clearSearch')
  searchTools.append(searchLabel, search, clearSearch)
  const selection = doc.createElement('div')
  selection.className = 'sigil-css-paste-selection'
  const selectedStatus = doc.createElement('p')
  selectedStatus.setAttribute('role', 'status')
  const all = doc.createElement('input')
  all.type = 'checkbox'
  const allLabel = doc.createElement('label')
  allLabel.className = 'sigil-css-paste-choice'
  const allCaption = doc.createElement('span')
  allLabel.append(all, allCaption)
  const showSelected = doc.createElement('button')
  showSelected.type = 'button'
  const list = doc.createElement('ul')
  list.id = id + '-declarations'
  list.setAttribute('aria-label', t('review'))
  list.tabIndex = 0
  showSelected.setAttribute('aria-controls', list.id)
  selection.append(allLabel, selectedStatus, showSelected)
  const previewMount = doc.createElement('div')
  previewMount.className = 'sigil-style-target-preview'
  const footer = doc.createElement('footer')
  function button(key: keyof typeof labels, action: () => void) {
    const control = doc.createElement('button')
    control.type = 'button'
    control.textContent = t(key)
    control.addEventListener('click', action)
    footer.append(control)
    return control
  }
  const edit = button(property ? 'editValue' : 'edit', () => showSource())
  const back = button('back', () => stopPreview())
  const previewAction = button('preview', openPreview)
  button('cancel', () => finish())
  const review = button('review', reviewSource)
  const apply = button('apply', applyPlan)
  for (const primary of [review, apply]) primary.setAttribute('data-css-dialog-primary', '')
  dialog.append(
    style,
    title,
    context,
    entry,
    order,
    orderNote,
    searchTools,
    selection,
    list,
    previewMount,
    error,
    footer,
  )

  let plan: PastePlan | undefined
  const omitted = new Map<string, string>()
  const choices = new Map<
    PastedStyleDeclaration,
    {
      checkbox: HTMLInputElement
      row: HTMLElement
      hint: HTMLParagraphElement
      orderControls: HTMLElement
      up: HTMLButtonElement
      down: HTMLButtonElement
    }
  >()
  let selectedOnly = false
  let arranged: { source: string; declarations: PastedStyleDeclaration[] } | undefined
  let orderMessage = ''
  let preview: ReturnType<typeof createStyleChangesPreviewPanel> | undefined
  let previewView: StylePreviewView | undefined
  let applying = false
  let closed = false
  let checkedLayer: Style | undefined

  function setError(message = '', issue?: StylePasteIssue) {
    error.textContent = message
    error.hidden = !message
    if (issue) field.setAttribute('aria-invalid', 'true')
    else field.removeAttribute('aria-invalid')
  }

  function render() {
    dialog.toggleAttribute('data-previewing', !!preview)
    entry.hidden = review.hidden = !!plan
    order.hidden = !!plan || moveLast.disabled
    orderNote.hidden = !plan?.movedLast
    list.hidden = !plan || !!preview
    previewMount.hidden = !preview
    edit.hidden = !plan || !!preview
    apply.hidden = !plan
    apply.disabled = !plan?.changed
    back.hidden = !preview
    previewAction.hidden = !plan || !!preview || !canvasFrame
    previewAction.disabled = !plan?.changed
    selection.hidden = !plan || !choices.size
    searchTools.hidden = selection.hidden || !!preview || selectedOnly
    clearSearch.hidden = !search.value
    allLabel.hidden = !!preview || selectedOnly
    showSelected.hidden = !!preview
    if (plan && choices.size) renderSelection(plan)
  }

  function renderSelection(staged: PastePlan) {
    const count = staged.selected.length
    const total = staged.declarations.length
    const words = preview || selectedOnly ? [] : declarationSearchWords(search.value)
    let visible = 0
    let checked = 0
    if (!preview) {
      const pending =
        device === 'desktop' ? staged.update.style : staged.update.responsiveStyles?.[device]
      const shorthands =
        selectedOnly && pending ? laterShorthandDeclarations(doc, pending) : undefined
      const positions = selectedOnly && new Map(staged.selected.map((item, index) => [item, index]))
      for (const [item, { checkbox, row, hint, orderControls, up, down }] of choices) {
        row.hidden = selectedOnly
          ? !checkbox.checked
          : !!words.length &&
            !matchesDeclarationSearch(words, [
              item.property,
              item.value,
              staged.before[item.property],
            ])
        const shorthand = !row.hidden && shorthands?.get(item.property)
        hint.hidden = !shorthand
        if (shorthand) {
          hint.textContent = t('selectedShorthand')
            .replace('{property}', () => shorthand.property)
            .replace('{value}', () => shorthand.value)
          checkbox.setAttribute('aria-describedby', hint.id)
        } else checkbox.removeAttribute('aria-describedby')
        const position = positions ? positions.get(item) : undefined
        orderControls.hidden = position === undefined || count < 2
        up.disabled = position === undefined || position === 0
        down.disabled = position === undefined || position === count - 1
        if (!row.hidden) {
          visible++
          if (checkbox.checked) checked++
        }
      }
      list.hidden = !visible
      all.disabled = !visible
      all.checked = visible > 0 && checked === visible
      all.indeterminate = checked > 0 && !all.checked
      const caption = t(words.length ? 'selectMatches' : 'selectAll')
      if (allCaption.textContent !== caption) allCaption.textContent = caption
      showSelected.textContent = t(selectedOnly ? 'backToSearch' : 'showSelected')
      showSelected.disabled = !selectedOnly && !count
    }
    const outside = words.length && count - checked
    const status = [
      words.length && !visible ? t('noMatches') : '',
      count
        ? t('selected').replace('{count}', String(count)).replace('{total}', String(total))
        : t('noSelection'),
      outside ? t('outsideSearch').replace('{count}', String(outside)) : '',
      count && !staged.changed ? t('unchanged') : '',
      selectedOnly && !preview ? orderMessage : '',
    ]
      .filter(Boolean)
      .join(' · ')
    if (selectedStatus.textContent !== status) selectedStatus.textContent = status
  }

  function stopPreview(restoreFocus = true) {
    if (preview) previewView = preview.captureView()
    preview?.destroy()
    preview = undefined
    render()
    if (restoreFocus) previewAction.focus({ preventScroll: true })
  }

  function showSource(message = '') {
    plan = undefined
    stopPreview(false)
    if (previewView) previewView.after = true
    setError(message)
    field.focus({ preventScroll: true })
  }

  function reportIssue(issue: StylePasteIssue) {
    showSource()
    const name = 'property' in issue ? issue.property : ''
    setError(
      t(issue.reason).replace('{line}', String(issue.line)).replace('{property}', name),
      issue,
    )
    const lines = field.value.split('\n')
    const from = lines.slice(0, issue.line - 1).reduce((count, line) => count + line.length + 1, 0)
    field.setSelectionRange(from, from + (lines[issue.line - 1]?.length ?? 0))
  }

  function layerPatch(values: Style): ComponentUpdate {
    return device === 'desktop' ? { style: values } : { responsiveStyles: { [device]: values } }
  }

  function makePlan(review: PasteReview): PastePlan {
    const selected = review.declarations.filter((item) => omitted.get(item.property) !== item.value)
    const values = Object.fromEntries(
      selected.map((item) => [property ?? item.property, item.value]),
    )
    const expected = mergeStyle(review.before, values, review.append)
    const update = layerPatch(values)
    if (review.append) update.appendStyleDeclarations = true
    return {
      ...review,
      selected,
      update,
      expected,
      changed: !!selected.length && JSON.stringify(expected) !== JSON.stringify(review.before),
    }
  }

  function updateChoice(item: PastedStyleDeclaration, checked: boolean) {
    if (checked) omitted.delete(item.property)
    else omitted.set(item.property, item.value)
  }

  function moveDeclaration(item: PastedStyleDeclaration, direction: -1 | 1) {
    if (!plan || preview || !selectedOnly) return
    const position = plan.selected.indexOf(item)
    const adjacent = plan.selected[position + direction]
    const choice = choices.get(item)
    const neighbor = adjacent && choices.get(adjacent)
    if (position < 0 || !adjacent || !choice || !neighbor) return
    const declarations = [...plan.declarations]
    declarations[declarations.indexOf(item)] = adjacent
    declarations[plan.declarations.indexOf(adjacent)] = item
    arranged = { source: field.value, declarations }
    plan = makePlan({ ...plan, declarations })
    const earlier = direction < 0 ? neighbor.row : choice.row
    const later = direction < 0 ? choice.row : neighbor.row
    const following = later.nextSibling
    list.insertBefore(later, earlier)
    list.insertBefore(earlier, following)
    orderMessage = t('moved')
      .replace('{position}', String(position + direction + 1))
      .replace('{property}', () => item.property)
    render()
    const preferred = direction < 0 ? choice.up : choice.down
    const other = direction < 0 ? choice.down : choice.up
    ;(preferred.disabled ? other : preferred).focus()
  }

  all.addEventListener('change', () => {
    if (!plan || preview || selectedOnly) return
    for (const [item, { checkbox, row }] of choices) {
      if (row.hidden) continue
      checkbox.checked = all.checked
      updateChoice(item, checkbox.checked)
    }
    plan = makePlan(plan)
    render()
  })

  function filterSearch() {
    render()
    list.scrollTop = 0
  }

  function resetSearch() {
    search.value = ''
    filterSearch()
    search.focus({ preventScroll: true })
  }

  function toggleSelectedOnly() {
    orderMessage = ''
    selectedOnly = !selectedOnly
    filterSearch()
    if (!selectedOnly) search.focus({ preventScroll: true })
  }

  showSelected.addEventListener('click', toggleSelectedOnly)

  search.addEventListener('input', (event: Event) => {
    if (!(event as InputEvent).isComposing) filterSearch()
  })
  search.addEventListener('compositionend', filterSearch)
  search.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !search.value || event.isComposing || event.keyCode === 229)
      return
    event.preventDefault()
    event.stopPropagation()
    resetSearch()
  })
  clearSearch.addEventListener('click', resetSearch)

  function syncOrigin(value: ReturnType<typeof inherited>) {
    origin.hidden = !value
    const message = value
      ? t('inherited')
          .replace('{device}', () => deviceLabel(value.source, i18n))
          .replace('{value}', () => value.value)
      : ''
    if (origin.textContent !== message) origin.textContent = message
  }

  function syncDeclarationOrder(node: ComponentNode | undefined): void {
    if (!property || creating) return
    const layer = node && ownDeviceStyle(node, device)
    if (layer === checkedLayer) return
    checkedLayer = layer
    const declarations = Object.entries(layer ?? {})
    const index = declarations.findIndex(([key]) => key === property)
    const later = index === -1 ? [] : declarations.slice(index + 1)
    moveLast.disabled = later.length === 0
    if (moveLast.disabled) moveLast.checked = false
    order.hidden = !!plan || moveLast.disabled
    const shorthand = layer && laterShorthandDeclarations(doc, layer).get(property)?.property
    orderHint.hidden = !shorthand
    orderHint.textContent = shorthand
      ? t('laterShorthand').replace('{property}', () => shorthand)
      : ''
    if (shorthand) moveLast.setAttribute('aria-describedby', orderHint.id)
    else moveLast.removeAttribute('aria-describedby')
  }

  function blocked(node: ComponentNode | undefined, fallback: ReturnType<typeof inherited>) {
    if (!node) return 'unavailable'
    if (options.expectedRoot && options.expectedRoot !== engine.getTree()) return 'staleComparison'
    if (!property) return
    const stored = ownDeviceStyle(node, device)?.[property]
    if (creating) return stored ? 'overrideExists' : fallback ? undefined : 'inheritedRemoved'
    if (!stored) return 'removed'
  }

  function rejected(declarations: PastedStyleDeclaration[]): StylePasteIssue | undefined {
    for (const item of declarations) {
      try {
        if (options.accepts?.(item.property, item.value) !== false) continue
      } catch {
        // Keep the CSS in the editor when the host rejects a declaration.
      }
      return { reason: 'rejected', line: item.line, property: item.property }
    }
  }

  function reviewSource() {
    const root = engine.getTree()
    const node = target(root)
    if (!node) return setError(t('unavailable'))
    const fallback = inherited(node)
    const unavailable = blocked(node, fallback)
    if (unavailable) return setError(t(unavailable))
    const before = ownDeviceStyle(node, device) ?? {}
    const parsed = parsePastedStyle(
      property ? property + ': ' + field.value : field.value,
      (property, value) => doc.defaultView?.CSS?.supports(property, value) === true,
    )
    if ('reason' in parsed) return reportIssue(parsed)
    const chosen = parsed.declarations[0]!
    const normalized = property?.startsWith('--') ? property : property?.toLowerCase()
    if (property && (parsed.declarations.length !== 1 || chosen.property !== normalized)) {
      showSource()
      setError(
        t('single').replace('{property}', () => property),
        { reason: 'syntax', line: 1 },
      )
      return
    }
    const issue = rejected(parsed.declarations)
    if (issue) return reportIssue(issue)
    if (closed || !dialog.open) return
    if (engine.getTree() !== root || !target(root)) return showSource(t('stale'))
    const declarations =
      arranged?.source === field.value ? arranged.declarations : parsed.declarations
    const movedLast = !moveLast.disabled && moveLast.checked
    const append = !property || creating || movedLast
    const selectable = !property && declarations.length > 1
    if (!selectable) {
      omitted.clear()
      selectedOnly = false
    }
    for (const [name, value] of omitted) {
      if (parsed.values[name] !== value) omitted.delete(name)
    }
    const reviewed = makePlan({ root, declarations, before, append, movedLast })
    if (!reviewed.changed && !selectable)
      return setError(t(property ? 'unchangedValue' : 'unchanged'))
    plan = reviewed
    orderMessage = ''
    choices.clear()
    list.replaceChildren(
      ...declarations.map((item, index) => {
        const { property: name, value } = item
        const key = property ?? name
        const row = doc.createElement('li')
        const heading = doc.createElement('strong')
        const propertyName = doc.createElement('code')
        propertyName.textContent = key
        heading.append(propertyName)
        const comparison = doc.createElement('dl')
        for (const [label, text] of [
          [
            fallback
              ? t('inheritedFrom').replace('{device}', () => deviceLabel(fallback.source, i18n))
              : t('current'),
            fallback?.value ?? before[key] ?? t('unset'),
          ],
          [t(selectable ? 'pasted' : 'pending'), value],
        ] as const) {
          const column = doc.createElement('div')
          const term = doc.createElement('dt')
          const description = doc.createElement('dd')
          const code = doc.createElement('code')
          term.textContent = label
          code.textContent = text
          description.append(code)
          column.append(term, description)
          comparison.append(column)
        }
        if (selectable) {
          const label = doc.createElement('label')
          label.className = 'sigil-css-paste-choice'
          const choice = doc.createElement('input')
          choice.type = 'checkbox'
          choice.checked = omitted.get(name) !== value
          const hint = doc.createElement('p')
          hint.className = 'sigil-css-paste-shorthand'
          hint.id = `${id}-shorthand-${index}`
          hint.hidden = true
          const header = doc.createElement('div')
          header.className = 'sigil-css-paste-row-header'
          const orderControls = doc.createElement('div')
          orderControls.className = 'sigil-css-paste-row-order'
          function moveButton(direction: -1 | 1, key: 'moveUp' | 'moveDown') {
            const control = doc.createElement('button')
            control.type = 'button'
            control.textContent = t(key)
            control.setAttribute('aria-label', `${t(key)} · ${name}`)
            control.addEventListener('click', () => moveDeclaration(item, direction))
            orderControls.append(control)
            return control
          }
          const up = moveButton(-1, 'moveUp')
          const down = moveButton(1, 'moveDown')
          choices.set(item, { checkbox: choice, row, hint, orderControls, up, down })
          choice.addEventListener('change', () => {
            if (!plan || preview || choices.get(item)?.checkbox !== choice) return
            let next: HTMLElement | undefined
            if (selectedOnly && !choice.checked) {
              const position = plan.selected.indexOf(item)
              const neighbor = plan.selected[position + 1] ?? plan.selected[position - 1]
              next = (neighbor && choices.get(neighbor)?.checkbox) ?? showSelected
            }
            updateChoice(item, choice.checked)
            plan = makePlan(plan)
            orderMessage = ''
            render()
            next?.focus()
          })
          label.append(choice, heading)
          header.append(label, orderControls)
          row.append(header, comparison, hint)
        } else row.append(heading, comparison)
        return row
      }),
    )
    setError()
    render()
    ;(list.hidden ? (selectedOnly ? showSelected : search) : list).focus({ preventScroll: true })
  }

  function currentPlan() {
    const staged = plan
    if (!staged?.changed || closed || !dialog.open) return
    const issue = rejected(staged.selected)
    if (closed || plan !== staged) return
    if (issue) reportIssue(issue)
    else if (engine.getTree() !== staged.root || !target()) showSource(t('stale'))
    else return staged
  }

  function openPreview() {
    if (!canvasFrame || preview) return
    const staged = currentPlan()
    if (!staged) return
    const { style, responsiveStyles } =
      property && !creating ? layerPatch(staged.expected) : staged.update
    const canvasDevice = options.canvasDevice ?? device
    const canvasWidth =
      options.previewSize?.width ??
      (canvasFrame.contentWindow?.innerWidth || canvasFrame.clientWidth)
    const viewportWidth =
      canvasWidth > 0 && deviceForViewportWidth(canvasWidth) === canvasDevice
        ? canvasWidth
        : COMPARE_DEVICE_WIDTHS[canvasDevice]
    const comparisonProperties = new Set(staged.selected.map((item) => item.property))
    if (options.comparisonProperty) comparisonProperties.add(options.comparisonProperty)
    previewMount.hidden = false
    dialog.setAttribute('data-previewing', '')
    try {
      preview = createStyleChangesPreviewPanel(previewMount, {
        canvasFrame,
        root: staged.root,
        stylesheets: engine.toJSON().stylesheets,
        device: canvasDevice,
        viewportWidth,
        viewportHeight: options.previewSize?.height,
        initialPreviewDevice: options.initialPreviewDevice ?? device,
        initialView: previewView,
        previewDeviceLabel: (item) => deviceLabel(item, i18n),
        applyingDevices: [device],
        widthControl: { mount: dialog, i18n },
        comparisonProperties: [...comparisonProperties],
        styleLayers: new Map([[nodeId, { style, responsiveStyles }]]),
        targets: [{ id: nodeId, path: context.textContent ?? '' }],
        text: (key) => uiText(i18n, 'style.bulk_' + key, previewCaptions[key][language]),
        onEscape: () => stopPreview(),
      })
      setError()
      render()
      preview.focus()
    } catch {
      previewMount.replaceChildren()
      stopPreview()
      setError(t('previewFailed'))
    }
  }

  function applyPlan() {
    if (applying) return
    const staged = currentPlan()
    if (!staged) return
    applying = true
    try {
      engine.update(nodeId, staged.update)
    } catch {
      // Check the current document before deciding whether the author can retry.
    } finally {
      applying = false
    }
    const latest = target()
    if (closed) return
    if (
      latest &&
      JSON.stringify(ownDeviceStyle(latest, device)) === JSON.stringify(staged.expected)
    )
      finish(true, true)
    else showSource(t('applyFailed'))
  }

  let observedValue = initialStored
  let observedFallback = initialFallback
  syncOrigin(observedFallback)
  syncDeclarationOrder(initial)
  const unsubscribe = engine.subscribe(() => {
    if (applying || closed) return
    const node = target()
    const fallback = node && inherited(node)
    const unavailable = blocked(node, fallback)
    syncDeclarationOrder(node)
    if (plan && (engine.getTree() !== plan.root || !node)) showSource(t(unavailable ?? 'stale'))
    if (!property) return
    const value = node && ownDeviceStyle(node, device)?.[property]
    if (
      value !== observedValue ||
      fallback?.source !== observedFallback?.source ||
      fallback?.value !== observedFallback?.value
    )
      setError(t(unavailable ?? 'stale'))
    observedValue = value
    observedFallback = fallback
    if (creating) {
      syncOrigin(fallback)
      review.disabled = !!unavailable
    }
  })
  const abort = () => finish(false)
  function finish(restoreFocus = true, applied = false) {
    if (closed) return
    closed = true
    preview?.destroy()
    unsubscribe()
    signal.removeEventListener('abort', abort)
    if (dialog.open) dialog.close()
    dialog.remove()
    options.onClose?.(applied)
    if (!restoreFocus || signal.aborted) return
    const focus = trigger.isConnected && !trigger.disabled ? trigger : options.fallbackFocus?.()
    if (focus?.isConnected && !focus.closest('[hidden],[inert]'))
      focus.focus({ preventScroll: true })
  }
  signal.addEventListener('abort', abort, { once: true })
  field.addEventListener('input', () => {
    if (arranged?.source !== field.value) arranged = undefined
    if (!creating || !review.disabled) setError()
  })
  moveLast.addEventListener('change', () => setError())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (preview) stopPreview()
    else if (plan && selectedOnly) toggleSelectedOnly()
    else if (plan) showSource()
    else finish()
  })
  dialog.addEventListener('close', () => finish())
  setError()
  render()
  mount.append(dialog)
  try {
    dialog.showModal()
    field.focus({ preventScroll: true })
    if (property) field.select()
  } catch {
    finish()
    return
  }
  return { close: finish }
}
