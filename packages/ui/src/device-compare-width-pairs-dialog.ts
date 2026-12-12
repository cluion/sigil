import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { copyPlainText } from './clipboard-text.js'
import { subscribeLocale, uiText } from './i18n.js'
import {
  compareSizePairKey,
  createCompareSizePair,
  parseCompareSizePairText,
  RECENT_COMPARE_PAIR_LIMIT,
  type CompareSizePair,
  type CompareSizePairStore,
} from './device-compare-width-pairs.js'
import { normalizeSearchText } from './search-excerpt.js'
import {
  breakpointPair,
  COMPARE_DEVICE_WIDTHS,
  formatViewportSize,
  isViewportDimension,
  MAX_VIEWPORT_WIDTH,
  MIN_VIEWPORT_WIDTH,
} from './viewport-width.js'
import {
  MAX_VIEWPORT_PRESET_NAME_LENGTH,
  normalizeViewportPresetName,
} from './viewport-preset-names.js'

const labels = {
  title: ['比較尺寸組合', 'Comparison size pairs'],
  close: ['關閉', 'Close'],
  first_width: ['第一欄寬度 (px)', 'First width (px)'],
  second_width: ['第二欄寬度 (px)', 'Second width (px)'],
  first_height: ['第一欄高度 (px)', 'First height (px)'],
  second_height: ['第二欄高度 (px)', 'Second height (px)'],
  height_options: ['高度', 'Height'],
  automatic: ['自動', 'Automatic'],
  apply_sizes: ['套用尺寸', 'Apply sizes'],
  breakpoints: ['斷點兩側', 'Breakpoint edges'],
  mobile_edge: ['手機與平板', 'Mobile and tablet'],
  tablet_edge: ['平板與桌面', 'Tablet and desktop'],
  orientations: ['比較直向與橫向', 'Compare portrait and landscape'],
  orientation_canvas: ['畫布尺寸', 'Canvas size'],
  orientation_first: ['第一欄尺寸', 'First preview size'],
  orientation_second: ['第二欄尺寸', 'Second preview size'],
  fill_pair: ['填入 {pair}', 'Fill in {pair}'],
  edit_widths: ['改尺寸', 'Edit sizes'],
  edit_pair_widths: ['修改 {pair} 的尺寸', 'Edit sizes for {pair}'],
  edit_widths_title: ['修改已儲存的尺寸', 'Edit saved sizes'],
  save_widths: ['儲存尺寸', 'Save sizes'],
  cancel_widths: ['取消', 'Cancel'],
  widths_updated: ['已更新尺寸組合。', 'Size pair updated.'],
  widths_session: ['新尺寸只保留到編輯器關閉。', 'The new sizes last until the editor closes.'],
  widths_duplicate: ['已有相同的尺寸組合。', 'A pair with these sizes already exists.'],
  widths_unavailable: [
    '目前無法儲存新尺寸。請再試一次。',
    'The new sizes could not be saved. Try again.',
  ],
  invalid_width: [
    '請輸入 {min} 到 {max} 之間的整數。',
    'Enter a whole number from {min} to {max}.',
  ],
  current: ['目前尺寸', 'Current sizes'],
  share_text: ['尺寸文字', 'Size text'],
  sizes_text: ['尺寸文字', 'Sizes as text'],
  text_hint: [
    '以斜線分隔兩欄，例如 {pair}。',
    'Separate the two panes with a slash, such as {pair}.',
  ],
  copy_text: ['複製文字', 'Copy text'],
  fill_text: ['填入欄位', 'Fill size fields'],
  text_copied: ['已複製兩欄尺寸。', 'Copied both preview sizes.'],
  text_manual: ['請手動複製已選取的尺寸文字。', 'Copy the selected sizes manually.'],
  text_invalid: ['請輸入兩組有效尺寸，例如 {pair}。', 'Enter two valid sizes, such as {pair}.'],
  text_filled: [
    '已填入兩欄尺寸。按「套用尺寸」更新比較。',
    'Both sizes are filled in. Apply sizes to update the comparison.',
  ],
  save: ['儲存目前尺寸', 'Save current pair'],
  saved: ['已儲存目前尺寸', 'Current pair saved'],
  saved_pairs: ['已儲存的尺寸組合', 'Saved size pairs'],
  stored: ['已儲存尺寸組合。', 'Size pair saved.'],
  session: ['這組尺寸已儲存於本次編輯。', 'Size pair saved for this editor session.'],
  removed: ['已移除尺寸組合。', 'Size pair removed.'],
  session_removed: ['這組尺寸已從本次編輯移除。', 'Size pair removed for this editor session.'],
  remove: ['移除', 'Remove'],
  remove_pair: ['移除 {pair}', 'Remove {pair}'],
  apply: ['套用 {pair}', 'Apply {pair}'],
  empty: ['尚未儲存尺寸組合。', 'No saved size pairs.'],
  recent: ['最近使用的比較尺寸', 'Recently used size pairs'],
  filter: ['搜尋尺寸組合', 'Search size pairs'],
  no_match: ['找不到符合的尺寸組合。', 'No matching size pairs.'],
  rename: ['命名', 'Rename'],
  rename_pair: ['命名 {pair}', 'Rename {pair}'],
  name: ['組合名稱', 'Pair name'],
  name_hint: ['留空會顯示兩欄尺寸。', 'Leave blank to show the preview sizes.'],
  invalid_name: ['請輸入 40 字以內的有效名稱。', 'Enter a valid name up to 40 characters.'],
  save_name: ['儲存名稱', 'Save name'],
  cancel_name: ['取消', 'Cancel'],
  name_saved: ['已儲存組合名稱。', 'Pair name saved.'],
  name_session: ['名稱只保留到編輯器關閉。', 'The name lasts until the editor closes.'],
  name_unavailable: ['這組尺寸已被移除。', 'This size pair was removed.'],
  opening_pair: ['下次開啟時使用', 'Start comparisons with'],
  device_defaults: ['桌面與手機 · {pair}', 'Desktop and mobile · {pair}'],
  default_saved: ['已更新下次開啟比較時的尺寸。', 'Starting sizes updated for future comparisons.'],
  default_session: [
    '這項預設只保留到編輯器關閉。',
    'These starting sizes last until the editor closes.',
  ],
} as const

const css = `
.sigil-compare-width-pairs {
  --pairs-accent:var(--sigil-color-accent,#4f46e5);
  --pairs-on-accent:#fff;--pairs-muted:var(--sigil-color-muted,#475569);--pairs-danger:var(--sigil-color-danger,#b91c1c);
  box-sizing:border-box;width:min(27rem,calc(100% - 24px));max-height:calc(100dvh - 24px);
  overflow:auto;padding:16px;scroll-padding-block-start:64px;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:10px;
  background:var(--sigil-color-surface,#fff);color:var(--sigil-color-text,#0f172a);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);box-shadow:0 16px 50px #0f172a45;
  container:compare-pairs / inline-size;
}
.sigil-compare-width-pairs.sigil-theme-dark {
  --pairs-accent:var(--sigil-color-accent,#a5b4fc);
  --pairs-on-accent:#161b28;--pairs-muted:var(--sigil-color-muted,#cbd5e1);--pairs-danger:var(--sigil-color-danger,#fda4af);
  color-scheme:dark;background:var(--sigil-color-surface,#1e293b);color:var(--sigil-color-text,#f1f5f9);
}
.sigil-compare-width-pairs::backdrop {background:#0f172a70;}
.sigil-compare-width-pairs header,.sigil-compare-width-pairs li {display:flex;align-items:center;gap:8px;}
.sigil-compare-width-pairs header {justify-content:space-between;margin-bottom:12px;
  position:sticky;inset-block-start:-16px;z-index:1;margin-block-start:-16px;padding-block-start:16px;background:inherit;}
.sigil-compare-width-pairs header button {flex:none;white-space:nowrap;}
.sigil-compare-width-pairs h2,.sigil-compare-width-pairs p {margin:0;overflow-wrap:anywhere;}
.sigil-compare-width-pairs h2 {font-size:1.125rem;}
.sigil-compare-width-pairs p {margin-block:8px;}
.sigil-compare-width-pairs p:empty {display:none;}
.sigil-compare-width-pairs [hidden] {display:none;}
.sigil-compare-width-pairs ul {list-style:none;padding:2px;margin:12px 0 0;display:grid;gap:8px;}
.sigil-compare-width-pairs ul:empty {display:none;}
.sigil-pair-orientations {margin-block-start:12px;}
.sigil-pair-orientations h3 {margin:0;font-size:.875rem;}
.sigil-pair-orientations ul {margin-block-start:6px;}
.sigil-pair-recent {margin-block-start:12px;}
.sigil-pair-recent h3 {margin:0;font-size:.875rem;}
.sigil-pair-recent ul {grid-template-columns:repeat(2,minmax(0,1fr));margin-block-start:6px;}
.sigil-pair-recent li:only-child {grid-column:1 / -1;}
.sigil-pair-recent button {text-wrap:balance;}
.sigil-compare-width-pairs :is(button,input,select) {
  box-sizing:border-box;min-height:44px;min-width:44px;padding:5px 10px;max-width:100%;
  border:1px solid var(--sigil-color-border-strong,#64748b);border-radius:6px;
  background:transparent;color:inherit;font:inherit;overflow-wrap:anywhere;
}
.sigil-compare-width-pairs button {cursor:pointer;}
.sigil-compare-width-pairs label {display:block;font-weight:600;overflow-wrap:anywhere;}
.sigil-compare-width-pairs :is(.sigil-pair-search,.sigil-pair-opening) {margin-block-start:10px;}
.sigil-compare-width-pairs :is(input,select) {display:block;width:100%;margin-block-start:4px;font-size:16px;}
.sigil-compare-width-pairs select {text-overflow:ellipsis;}
.sigil-pair-width-form {padding-block-end:12px;border-block-end:1px solid var(--sigil-color-border,#cbd5e1);}
.sigil-pair-width-fields {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}
.sigil-pair-height-fields {margin-block-start:8px;}
.sigil-pair-width-fields label {display:flex;flex-direction:column;justify-content:space-between;}
.sigil-pair-width-actions {display:flex;gap:8px;flex-wrap:wrap;margin-block-start:8px;}
.sigil-pair-width-actions button {min-inline-size:44px;}
.sigil-pair-current-actions {display:flex;align-items:flex-start;flex-wrap:wrap;gap:6px 8px;}
.sigil-pair-transfer {min-inline-size:0;}
.sigil-pair-transfer[open] {flex-basis:100%;}
.sigil-pair-transfer summary {box-sizing:border-box;min-block-size:44px;padding:10px 8px;cursor:pointer;
  border:1px solid var(--sigil-color-border-strong,#64748b);border-radius:6px;}
.sigil-pair-transfer form {padding-block-start:8px;}
.sigil-pair-transfer summary:focus-visible {outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:1px;}
.sigil-pair-breakpoints {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-block-start:8px;}
.sigil-pair-breakpoints button {display:grid;align-content:center;text-align:start;text-wrap:balance;}
.sigil-pair-breakpoints small {color:var(--pairs-muted);}
.sigil-compare-width-pairs [data-pair-action=apply] {display:grid;align-content:center;flex:1;min-width:0;text-align:start;}
.sigil-compare-width-pairs [data-pair-action=apply] small,.sigil-compare-width-pairs .sigil-pair-hint {color:var(--pairs-muted);}
.sigil-compare-width-pairs [data-pair-action=remove] {color:var(--pairs-danger);}
.sigil-compare-width-pairs .sigil-pair-name-actions {display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-block-start:12px;}
.sigil-compare-width-pairs button[type=submit] {border-color:transparent;background:var(--pairs-accent);color:var(--pairs-on-accent);}
.sigil-compare-width-pairs [aria-invalid=true] {border-color:var(--pairs-danger);}
.sigil-compare-width-pairs [role=alert] {color:var(--pairs-danger);}
.sigil-compare-width-pairs button[aria-current="true"] {border-color:var(--sigil-color-focus,#6366f1);}
.sigil-compare-width-pairs button:disabled {opacity:.6;cursor:default;}
.sigil-compare-width-pairs :is(button,input,select):focus-visible {outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:1px;}
@container compare-pairs (max-width:270px) {
  .sigil-pair-width-actions button {flex:1 1 25%;min-width:0;padding-inline:6px;}
  .sigil-pair-width-actions .sigil-pair-breakpoint-toggle {min-inline-size:min-content;overflow-wrap:break-word;}
  .sigil-compare-width-pairs li:has(:is([data-pair-action=rename],[data-pair-action=widths])) {flex-wrap:wrap;justify-content:flex-end;gap:4px 8px;}
  .sigil-compare-width-pairs li:has(:is([data-pair-action=rename],[data-pair-action=widths])) [data-pair-action=apply] {flex-basis:100%;}
}
`

function pairName([first, second, heights]: CompareSizePair) {
  return formatViewportSize(first, heights?.[0]) + ' / ' + formatViewportSize(second, heights?.[1])
}

export function openCompareWidthPairsDialog(options: {
  trigger: HTMLElement
  i18n?: I18n
  current: CompareSizePair
  canvasSize?: { width: number; height: number }
  store: CompareSizePairStore
  focusWidth?: boolean
  onClose(pair?: CompareSizePair): void
}) {
  const { trigger, i18n, current, store } = options
  const doc = trigger.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-compare-width-pairs'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = css
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-compare-pairs-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const dismiss = doc.createElement('button')
  dismiss.type = 'button'
  header.append(title, dismiss)
  const widthForm = doc.createElement('form')
  widthForm.className = 'sigil-pair-width-form'
  widthForm.noValidate = true
  const widthDetails = doc.createElement('p')
  widthDetails.hidden = true
  const widthFields = doc.createElement('div')
  widthFields.className = 'sigil-pair-width-fields'
  const heightFields = doc.createElement('div')
  heightFields.className = 'sigil-pair-width-fields sigil-pair-height-fields'
  heightFields.id = title.id + '-heights'
  const widthError = doc.createElement('p')
  widthError.id = title.id + '-width-error'
  widthError.setAttribute('role', 'alert')
  function makeSizeInput(
    key: 'first_width' | 'second_width' | 'first_height' | 'second_height',
    value: number | null | undefined,
    required = true,
  ) {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    const input = doc.createElement('input')
    input.type = 'number'
    input.inputMode = 'numeric'
    input.min = String(MIN_VIEWPORT_WIDTH)
    input.max = String(MAX_VIEWPORT_WIDTH)
    input.step = '1'
    input.value = value == null ? '' : String(value)
    input.required = required
    input.setAttribute('aria-describedby', widthError.id)
    input.addEventListener('input', () => {
      input.removeAttribute('aria-invalid')
      widthProblem = undefined
      renderWidthError()
    })
    label.append(caption, input)
    const fields = required ? widthFields : heightFields
    fields.append(label)
    return { key, caption, input }
  }
  const widthInputs = [
    makeSizeInput('first_width', current[0]),
    makeSizeInput('second_width', current[1]),
  ] as const
  const heightInputs = [
    makeSizeInput('first_height', current[2]?.[0], false),
    makeSizeInput('second_height', current[2]?.[1], false),
  ] as const
  const sizeInputs = [...widthInputs, ...heightInputs] as const
  const applyWidths = doc.createElement('button')
  applyWidths.type = 'submit'
  const heightToggle = doc.createElement('button')
  heightToggle.type = 'button'
  heightToggle.setAttribute('aria-controls', heightFields.id)
  function showHeights(open: boolean) {
    heightFields.hidden = !open
    heightToggle.setAttribute('aria-expanded', String(open))
  }
  showHeights(!!current[2])
  heightToggle.addEventListener('click', () => showHeights(heightFields.hidden))
  const breakpointToggle = doc.createElement('button')
  breakpointToggle.type = 'button'
  breakpointToggle.className = 'sigil-pair-breakpoint-toggle'
  breakpointToggle.id = title.id + '-breakpoint-toggle'
  const breakpointChoices = doc.createElement('div')
  breakpointChoices.id = title.id + '-breakpoints'
  breakpointChoices.className = 'sigil-pair-breakpoints'
  breakpointChoices.setAttribute('role', 'group')
  breakpointChoices.setAttribute('aria-labelledby', breakpointToggle.id)
  breakpointToggle.setAttribute('aria-controls', breakpointChoices.id)
  function showBreakpoints(open: boolean) {
    breakpointChoices.hidden = !open
    breakpointToggle.setAttribute('aria-expanded', String(open))
  }
  showBreakpoints(false)
  breakpointToggle.addEventListener('click', () => showBreakpoints(breakpointChoices.hidden))
  const breakpointActions = (['mobile', 'tablet'] as const).map((edge) => {
    const pair = breakpointPair(edge)
    const button = doc.createElement('button')
    button.type = 'button'
    const caption = doc.createElement('strong')
    const sizes = doc.createElement('small')
    sizes.textContent = pairName(pair)
    button.append(caption, sizes)
    breakpointChoices.append(button)
    button.addEventListener('click', () => {
      if (!editingWidths) {
        finish(createCompareSizePair(...pair, current[2]))
        return
      }
      writeDraft(widthInputs, pair)
      showBreakpoints(false)
      applyWidths.focus({ preventScroll: true })
    })
    return { edge, pair, button, caption }
  })
  const cancelWidths = doc.createElement('button')
  cancelWidths.type = 'button'
  cancelWidths.hidden = true
  const widthActions = doc.createElement('div')
  widthActions.className = 'sigil-pair-width-actions'
  widthActions.append(cancelWidths, applyWidths, heightToggle, breakpointToggle)
  widthForm.append(
    widthDetails,
    widthFields,
    heightFields,
    widthError,
    widthActions,
    breakpointChoices,
  )
  const orientationSection = doc.createElement('section')
  orientationSection.className = 'sigil-pair-orientations'
  const orientationHeading = doc.createElement('h3')
  orientationHeading.id = title.id + '-orientations'
  orientationSection.setAttribute('aria-labelledby', orientationHeading.id)
  const orientationList = doc.createElement('ul')
  orientationList.setAttribute('role', 'list')
  orientationSection.append(orientationHeading, orientationList)
  const { canvasSize } = options
  const orientationSources = [
    ['orientation_canvas', canvasSize?.width, canvasSize?.height],
    ['orientation_first', current[0], current[2]?.[0]],
    ['orientation_second', current[1], current[2]?.[1]],
  ] as const
  const orientationActions: {
    source: (typeof orientationSources)[number][0]
    caption: HTMLElement
    button: HTMLButtonElement
    dimensions: string
  }[] = []
  const orientationKeys = new Set<string>()
  for (const [source, width, height] of orientationSources) {
    if (
      width == null ||
      height == null ||
      width === height ||
      !isViewportDimension(width) ||
      !isViewportDimension(height)
    )
      continue
    const shorter = Math.min(width, height)
    const longer = Math.max(width, height)
    const pair = createCompareSizePair(shorter, longer, [longer, shorter])
    const key = compareSizePairKey(pair)
    if (orientationKeys.has(key)) continue
    orientationKeys.add(key)
    const row = doc.createElement('li')
    const button = doc.createElement('button')
    button.type = 'button'
    button.dataset.pairAction = 'apply'
    if (key === compareSizePairKey(current)) button.setAttribute('aria-current', 'true')
    const caption = doc.createElement('strong')
    const previewSizes = doc.createElement('small')
    const dimensions = pairName(pair)
    previewSizes.textContent = dimensions
    button.append(caption, previewSizes)
    button.addEventListener('click', () => finish(pair))
    row.append(button)
    orientationList.append(row)
    orientationActions.push({ source, caption, button, dimensions })
  }
  orientationSection.hidden = !orientationActions.length
  const sizes = doc.createElement('p')
  sizes.id = title.id + '-current'
  const save = doc.createElement('button')
  save.type = 'button'
  save.setAttribute('aria-describedby', sizes.id)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const transfer = doc.createElement('details')
  transfer.className = 'sigil-pair-transfer'
  const transferSummary = doc.createElement('summary')
  const transferForm = doc.createElement('form')
  const transferLabel = doc.createElement('label')
  const transferCaption = doc.createElement('span')
  const transferInput = doc.createElement('input')
  transferInput.type = 'text'
  transferInput.autocomplete = 'off'
  transferInput.spellcheck = false
  transferInput.value = pairName(current)
  const transferHint = doc.createElement('p')
  transferHint.className = 'sigil-pair-hint'
  transferHint.id = title.id + '-transfer-hint'
  const transferStatus = doc.createElement('p')
  transferStatus.id = title.id + '-transfer-status'
  transferStatus.setAttribute('role', 'status')
  transferInput.setAttribute('aria-describedby', `${transferHint.id} ${transferStatus.id}`)
  const copyTransfer = doc.createElement('button')
  copyTransfer.type = 'button'
  const fillTransfer = doc.createElement('button')
  fillTransfer.type = 'submit'
  const transferActions = doc.createElement('div')
  transferActions.className = 'sigil-pair-width-actions'
  transferActions.append(fillTransfer, copyTransfer)
  transferLabel.append(transferCaption, transferInput)
  transferForm.append(transferLabel, transferHint, transferActions, transferStatus)
  transfer.append(transferSummary, transferForm)
  const defaultLabel = doc.createElement('label')
  defaultLabel.className = 'sigil-pair-opening'
  const defaultCaption = doc.createElement('span')
  const defaultSelect = doc.createElement('select')
  defaultLabel.append(defaultCaption, defaultSelect)
  const searchLabel = doc.createElement('label')
  searchLabel.className = 'sigil-pair-search'
  const searchCaption = doc.createElement('span')
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  searchLabel.append(searchCaption, search)
  const list = doc.createElement('ul')
  list.setAttribute('role', 'list')
  const recentSection = doc.createElement('section')
  recentSection.className = 'sigil-pair-recent'
  const recentHeading = doc.createElement('h3')
  recentHeading.id = title.id + '-recent'
  recentSection.setAttribute('aria-labelledby', recentHeading.id)
  const recentList = doc.createElement('ul')
  recentList.setAttribute('role', 'list')
  recentSection.append(recentHeading, recentList)
  const currentActions = doc.createElement('div')
  currentActions.className = 'sigil-pair-current-actions'
  currentActions.append(save, transfer)
  const overview = doc.createElement('div')
  overview.append(
    orientationSection,
    sizes,
    currentActions,
    status,
    defaultLabel,
    searchLabel,
    list,
    recentSection,
  )
  const renameForm = doc.createElement('form')
  renameForm.hidden = true
  const renameSizes = doc.createElement('p')
  const nameLabel = doc.createElement('label')
  const nameCaption = doc.createElement('span')
  const nameInput = doc.createElement('input')
  nameInput.type = 'text'
  nameInput.autocomplete = 'off'
  nameInput.maxLength = MAX_VIEWPORT_PRESET_NAME_LENGTH
  const hint = doc.createElement('p')
  hint.className = 'sigil-pair-hint'
  hint.id = title.id + '-name-hint'
  const error = doc.createElement('p')
  error.id = title.id + '-name-error'
  error.setAttribute('role', 'alert')
  nameInput.setAttribute('aria-describedby', `${hint.id} ${error.id}`)
  nameLabel.append(nameCaption, nameInput)
  const nameActions = doc.createElement('div')
  nameActions.className = 'sigil-pair-name-actions'
  const cancelName = doc.createElement('button')
  cancelName.type = 'button'
  const saveName = doc.createElement('button')
  saveName.type = 'submit'
  nameActions.append(cancelName, saveName)
  renameForm.append(renameSizes, nameLabel, hint, error, nameActions)
  dialog.append(style, header, widthForm, overview, renameForm)

  function t(key: keyof typeof labels, pair?: string) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'device_compare.width_pairs_' + key,
      labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    ).replace('{pair}', () => pair ?? '')
  }

  let statusKey: keyof typeof labels | undefined
  let editingPair: CompareSizePair | undefined
  let editingWidths: { pair: CompareSizePair; draft: string[]; showHeights: boolean } | undefined
  let widthProblem: 'widths_duplicate' | 'name_unavailable' | 'widths_unavailable' | undefined
  let transferMessage: 'text_copied' | 'text_manual' | 'text_invalid' | undefined
  let copyingTransfer = false
  let composingName = false
  function savedName(pair: CompareSizePair) {
    const name = store.readName?.(pair)
    return typeof name === 'string' ? normalizeViewportPresetName(name) || undefined : undefined
  }

  function renderWidthError() {
    widthError.textContent = widthProblem
      ? t(widthProblem)
      : sizeInputs.some(({ input }) => input.getAttribute('aria-invalid') === 'true')
        ? t('invalid_width')
            .replace('{min}', String(MIN_VIEWPORT_WIDTH))
            .replace('{max}', String(MAX_VIEWPORT_WIDTH))
        : ''
  }

  function writeDraft(
    fields: readonly { input: HTMLInputElement }[],
    values: readonly (number | string | null | undefined)[],
  ) {
    widthProblem = undefined
    for (const [index, { input }] of fields.entries()) {
      const value = values[index]
      input.value = value == null ? '' : String(value)
      input.removeAttribute('aria-invalid')
    }
    renderWidthError()
  }

  const example = pairName(createCompareSizePair(1024, 390, [null, 844]))
  function renderTransferStatus() {
    transferInput.setAttribute('aria-invalid', String(transferMessage === 'text_invalid'))
    transferStatus.textContent = transferMessage ? t(transferMessage, example) : ''
  }

  function readTransfer() {
    const pair = parseCompareSizePairText(transferInput.value)
    transferMessage = pair ? undefined : 'text_invalid'
    renderTransferStatus()
    if (!pair) transferInput.focus()
    return pair
  }

  function applyButton(pair: CompareSizePair, dimensions: string, label?: string) {
    const apply = doc.createElement('button')
    apply.type = 'button'
    apply.dataset.pairAction = 'apply'
    if (label) {
      const name = doc.createElement('strong')
      name.textContent = label
      const widths = doc.createElement('small')
      widths.textContent = dimensions
      apply.append(name, widths)
    } else apply.textContent = dimensions
    apply.setAttribute('aria-label', t('apply', label ? `${label} · ${dimensions}` : dimensions))
    apply.addEventListener('click', () => finish(pair))
    return apply
  }

  function firstRecent() {
    return recentList.querySelector<HTMLButtonElement>('[data-pair-action="apply"]')
  }

  function render(focus?: {
    index?: number
    recentIndex?: number
    pair?: CompareSizePair
    action?: string
  }) {
    title.textContent = t(editingWidths ? 'edit_widths_title' : 'title')
    dismiss.textContent = t('close')
    for (const { key, caption, input } of sizeInputs) {
      caption.textContent = t(key)
      if (!input.required) input.placeholder = t('automatic')
    }
    applyWidths.textContent = t(editingWidths ? 'save_widths' : 'apply_sizes')
    heightToggle.textContent = t('height_options')
    cancelWidths.textContent = t('cancel_widths')
    breakpointToggle.textContent = t('breakpoints')
    for (const { edge, pair, button, caption } of breakpointActions) {
      caption.textContent = t(edge === 'mobile' ? 'mobile_edge' : 'tablet_edge')
      button.setAttribute(
        'aria-label',
        t(editingWidths ? 'fill_pair' : 'apply', `${caption.textContent} · ${pairName(pair)}`),
      )
      if (!editingWidths && pair[0] === current[0] && pair[1] === current[1])
        button.setAttribute('aria-current', 'true')
      else button.removeAttribute('aria-current')
    }
    renderWidthError()
    if (editingWidths) return
    if (editingPair) {
      renameSizes.textContent = t('rename_pair', pairName(editingPair))
      nameCaption.textContent = t('name')
      hint.textContent = t('name_hint')
      cancelName.textContent = t('cancel_name')
      saveName.textContent = t('save_name')
      error.textContent = nameInput.getAttribute('aria-invalid') === 'true' ? t('invalid_name') : ''
      return
    }
    orientationHeading.textContent = t('orientations')
    for (const { source, caption, button, dimensions } of orientationActions) {
      caption.textContent = t(source)
      button.setAttribute('aria-label', t('apply', `${caption.textContent} · ${dimensions}`))
    }
    const pairs = store.list()
    const name = pairName(current)
    const saved = new Set(pairs.map(pairName))
    const stored = saved.has(name)
    const recent = (store.listRecent?.() ?? [])
      .filter((pair) => {
        const dimensions = pairName(pair)
        return dimensions !== name && !saved.has(dimensions)
      })
      .slice(0, RECENT_COMPARE_PAIR_LIMIT)
    const query = normalizeSearchText(search.value)
    const terms = query ? query.split(' ') : []
    sizes.textContent = t('current') + ' · ' + name
    save.disabled = stored
    save.textContent = t(stored ? 'saved' : 'save')
    transferSummary.textContent = t('share_text')
    transferCaption.textContent = t('sizes_text')
    transferHint.textContent = t('text_hint', example)
    copyTransfer.textContent = t('copy_text')
    fillTransfer.textContent = t('fill_text')
    renderTransferStatus()
    defaultLabel.hidden = !store.readDefault || !store.setDefault || !pairs.length
    if (!defaultLabel.hidden) {
      defaultCaption.textContent = t('opening_pair')
      const system = doc.createElement('option')
      system.value = ''
      system.textContent = t(
        'device_defaults',
        pairName([COMPARE_DEVICE_WIDTHS.desktop, COMPARE_DEVICE_WIDTHS.mobile]),
      )
      const choices = pairs.map((pair) => {
        const choice = doc.createElement('option')
        const dimensions = pairName(pair)
        const label = savedName(pair)
        choice.value = dimensions
        choice.textContent = label ? `${label} · ${dimensions}` : dimensions
        return choice
      })
      defaultSelect.replaceChildren(system, ...choices)
      const selected = store.readDefault?.()
      defaultSelect.value = selected ? pairName(selected) : ''
      if (defaultSelect.selectedIndex === -1) defaultSelect.value = ''
    }
    searchLabel.hidden = !pairs.length && !recent.length
    searchCaption.textContent = t('filter')
    list.setAttribute('aria-label', t('saved_pairs'))
    function matches(pair: CompareSizePair, dimensions: string, label?: string) {
      const heights = pair[2]
      const compact =
        heights
          ?.map((height, side) => (height === null ? '' : `${pair[side]}x${height}`))
          .join(' ') ?? ''
      const text = normalizeSearchText(
        `${label ?? ''} ${dimensions} ${pair[0]}x${pair[1]} ${pair[0]}px ${pair[1]}px ${compact}`,
      )
      return terms.every((term) => text.includes(term.replaceAll('×', 'x')))
    }
    const visible = pairs.flatMap((pair) => {
      const dimensions = pairName(pair)
      const label = savedName(pair)
      return matches(pair, dimensions, label) ? [{ pair, dimensions, label }] : []
    })
    const items = visible.map(({ pair, dimensions, label }, index) => {
      const row = doc.createElement('li')
      const description = label ? `${label} · ${dimensions}` : dimensions
      const apply = applyButton(pair, dimensions, label)
      if (dimensions === name) apply.setAttribute('aria-current', 'true')
      row.append(apply)
      if (store.setName) {
        const rename = doc.createElement('button')
        rename.type = 'button'
        rename.dataset.pairAction = 'rename'
        rename.textContent = t('rename')
        rename.setAttribute('aria-label', t('rename_pair', description))
        rename.addEventListener('click', () => beginRename(pair))
        row.append(rename)
      }
      if (store.resize) {
        const widths = doc.createElement('button')
        widths.type = 'button'
        widths.dataset.pairAction = 'widths'
        widths.textContent = t('edit_widths')
        widths.setAttribute('aria-label', t('edit_pair_widths', description))
        widths.addEventListener('click', () => beginWidthEdit(pair, description))
        row.append(widths)
      }
      const remove = doc.createElement('button')
      remove.type = 'button'
      remove.dataset.pairAction = 'remove'
      remove.textContent = t('remove')
      remove.setAttribute('aria-label', t('remove_pair', description))
      remove.addEventListener('click', () => {
        const result = store.setPinned(pair, false)
        statusKey = result?.persisted ? 'removed' : 'session_removed'
        render({ index })
      })
      row.append(remove)
      return row
    })
    list.replaceChildren(...items)
    const recentItems = recent.flatMap((pair) => {
      const dimensions = pairName(pair)
      if (!matches(pair, dimensions)) return []
      const row = doc.createElement('li')
      row.append(applyButton(pair, dimensions))
      return [row]
    })
    recentList.replaceChildren(...recentItems)
    recentSection.hidden = !recentItems.length
    recentHeading.textContent = t('recent')
    status.textContent = statusKey
      ? t(statusKey)
      : searchLabel.hidden
        ? t('empty')
        : !visible.length && !recentItems.length
          ? t('no_match')
          : ''
    if (focus) {
      const target = focus.pair && pairName(focus.pair)
      const index = target
        ? visible.findIndex(({ dimensions }) => dimensions === target)
        : (focus.index ?? 0)
      const row =
        focus.recentIndex === undefined
          ? items[Math.min(index, items.length - 1)]
          : recentItems[focus.recentIndex]
      const next =
        row?.querySelector<HTMLElement>(`[data-pair-action="${focus.action ?? 'apply'}"]`) ??
        (query && !searchLabel.hidden
          ? search
          : (firstRecent() ?? (save.disabled ? dismiss : save)))
      next.focus()
    }
  }

  function beginRename(pair: CompareSizePair) {
    editingPair = pair
    composingName = false
    overview.hidden = true
    widthForm.hidden = true
    showBreakpoints(false)
    renameForm.hidden = false
    nameInput.value = savedName(pair) ?? ''
    nameInput.removeAttribute('aria-invalid')
    render()
    nameInput.focus()
    nameInput.select()
  }

  function endRename() {
    const pair = editingPair
    editingPair = undefined
    renameForm.hidden = true
    overview.hidden = false
    widthForm.hidden = false
    render({ pair, action: 'rename' })
  }

  function beginWidthEdit(pair: CompareSizePair, description: string) {
    editingWidths = {
      pair,
      draft: sizeInputs.map(({ input }) => input.value),
      showHeights: !heightFields.hidden,
    }
    overview.hidden = true
    widthDetails.textContent = description
    widthDetails.hidden = false
    cancelWidths.hidden = false
    showBreakpoints(false)
    showHeights(!!pair[2])
    writeDraft(sizeInputs, [pair[0], pair[1], pair[2]?.[0], pair[2]?.[1]])
    render()
    widthInputs[0].input.focus()
    widthInputs[0].input.select()
  }

  function endWidthEdit(saved?: CompareSizePair) {
    if (!editingWidths) return
    const { pair, draft, showHeights: heightsOpen } = editingWidths
    editingWidths = undefined
    widthDetails.hidden = true
    cancelWidths.hidden = true
    overview.hidden = false
    showBreakpoints(false)
    showHeights(heightsOpen)
    writeDraft(sizeInputs, draft)
    render({ pair: saved ?? pair, action: 'widths' })
  }

  function updateSearch() {
    statusKey = undefined
    render()
  }
  defaultSelect.addEventListener('change', () => {
    const value = defaultSelect.value
    const pair = value ? store.list().find((saved) => pairName(saved) === value) : undefined
    const result = value && !pair ? undefined : store.setDefault?.(pair)
    statusKey = result
      ? result.persisted
        ? 'default_saved'
        : 'default_session'
      : 'name_unavailable'
    render()
    if (defaultLabel.hidden) (save.disabled ? dismiss : save).focus()
  })
  search.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) updateSearch()
  })
  search.addEventListener('compositionend', updateSearch)
  search.addEventListener('keydown', (event) => {
    if (
      event.isComposing ||
      event.keyCode === 229 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return
    const result =
      list.querySelector<HTMLButtonElement>('[data-pair-action="apply"]') ?? firstRecent()
    if (!result) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      result.focus()
    } else if (event.key === 'Enter' && search.value.trim()) {
      event.preventDefault()
      result.click()
    }
  })
  nameInput.addEventListener('input', () => {
    nameInput.removeAttribute('aria-invalid')
    error.textContent = ''
  })
  nameInput.addEventListener('compositionstart', () => (composingName = true))
  nameInput.addEventListener('compositionend', () => (composingName = false))
  renameForm.addEventListener('submit', (event) => {
    event.preventDefault()
    if (!editingPair || !dialog.open || composingName) return
    if (normalizeViewportPresetName(nameInput.value) === undefined) {
      nameInput.setAttribute('aria-invalid', 'true')
      render()
      nameInput.focus()
      return
    }
    const result = store.setName?.(editingPair, nameInput.value)
    statusKey = result ? (result.persisted ? 'name_saved' : 'name_session') : 'name_unavailable'
    endRename()
  })
  cancelName.addEventListener('click', endRename)
  cancelWidths.addEventListener('click', () => endWidthEdit())

  transferInput.addEventListener('input', () => {
    transferMessage = undefined
    renderTransferStatus()
  })
  copyTransfer.addEventListener('click', async () => {
    if (copyingTransfer || !transfer.open || !dialog.open) return
    const pair = readTransfer()
    if (!pair) return
    const text = pairName(pair)
    transferInput.value = text
    copyingTransfer = true
    const copied = await copyPlainText(doc, text)
    copyingTransfer = false
    if (!transfer.open || !dialog.open || transferInput.value !== text) return
    transferMessage = copied ? 'text_copied' : 'text_manual'
    renderTransferStatus()
    if (!copied) {
      transferInput.focus()
      transferInput.select()
    }
  })
  transferForm.addEventListener('submit', (event) => {
    event.preventDefault()
    if (!transfer.open || !dialog.open) return
    const pair = readTransfer()
    if (!pair) return
    writeDraft(sizeInputs, [pair[0], pair[1], pair[2]?.[0], pair[2]?.[1]])
    showHeights(!!pair[2])
    transfer.open = false
    statusKey = 'text_filled'
    render()
    applyWidths.focus()
  })

  widthForm.addEventListener('submit', (event) => {
    event.preventDefault()
    if (editingPair || !dialog.open) return
    let firstInvalid: HTMLInputElement | undefined
    for (const { input } of sizeInputs) {
      const valid =
        (!input.required && !input.value && !input.validity.badInput) ||
        isViewportDimension(input.valueAsNumber)
      if (valid) input.removeAttribute('aria-invalid')
      else {
        input.setAttribute('aria-invalid', 'true')
        firstInvalid ??= input
      }
    }
    widthProblem = undefined
    if (firstInvalid) {
      renderWidthError()
      if (heightFields.contains(firstInvalid)) showHeights(true)
      firstInvalid.focus()
      return
    }
    const sizeDraft = (input: HTMLInputElement) => (input.value ? input.valueAsNumber : null)
    const pair = createCompareSizePair(
      widthInputs[0].input.valueAsNumber,
      widthInputs[1].input.valueAsNumber,
      [sizeDraft(heightInputs[0].input), sizeDraft(heightInputs[1].input)],
    )
    if (!editingWidths) {
      finish(pair)
      return
    }
    const result = store.resize?.(editingWidths.pair, pair)
    if (result?.status === 'updated') {
      statusKey = result.persisted ? 'widths_updated' : 'widths_session'
      endWidthEdit(pair)
    } else {
      widthProblem =
        result?.status === 'duplicate'
          ? 'widths_duplicate'
          : result?.status === 'missing'
            ? 'name_unavailable'
            : 'widths_unavailable'
      renderWidthError()
    }
  })

  save.addEventListener('click', () => {
    const result = store.setPinned(current, true)
    statusKey = result?.persisted ? 'stored' : 'session'
    render({ pair: current })
  })
  dismiss.addEventListener('click', () => finish())
  function escape() {
    if (!breakpointChoices.hidden) {
      showBreakpoints(false)
      breakpointToggle.focus({ preventScroll: true })
    } else if (transfer.open && transfer.contains(doc.activeElement)) {
      transfer.open = false
      transferSummary.focus({ preventScroll: true })
    } else if (editingPair) endRename()
    else if (editingWidths) endWidthEdit()
    else finish()
  }
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    escape()
  })
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return
    event.stopPropagation()
    event.preventDefault()
    escape()
  })
  let closed = false
  const stopLocale = subscribeLocale(i18n, () => {
    const activeRow = doc.activeElement?.closest('li')
    const index = activeRow ? Array.from(list.children).indexOf(activeRow) : -1
    const recentIndex = activeRow ? Array.from(recentList.children).indexOf(activeRow) : -1
    const action = (doc.activeElement as HTMLElement | null)?.dataset.pairAction
    render(index >= 0 ? { index, action } : recentIndex >= 0 ? { recentIndex } : undefined)
  })
  function finish(pair?: CompareSizePair) {
    if (closed) return
    closed = true
    stopLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    options.onClose(pair)
  }
  render()
  doc.body.append(dialog)
  try {
    dialog.showModal()
    const initial = options.focusWidth
      ? widthInputs[0].input
      : save.disabled
        ? (list.querySelector('button') ?? dismiss)
        : save
    initial.focus()
  } catch (error) {
    finish()
    throw error
  }
  return { close: () => finish() }
}
