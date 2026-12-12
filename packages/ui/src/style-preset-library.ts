import {
  createId,
  mergeStyle,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type Style,
} from '@cluion/sigil-core'
import { downloadFile, downloadFilename } from './download-file.js'
import { uiText } from './i18n.js'
import { normalizeSearchText } from './search-excerpt.js'
import {
  createStylePresetCollectionReview,
  stylePresetCollectionReviewCss,
} from './style-preset-collection-review.js'
import { createStylePresetDetails, stylePresetDetailsCss } from './style-preset-details.js'
import {
  readStylePresetFile,
  STYLE_PRESET_FILE_LIMIT,
  writeStylePresetCollection,
  writeStylePresetFile,
} from './style-preset-file.js'
import {
  sameStylePresetVersion,
  type StylePreset,
  type StylePresets,
  type StylePresetResult,
} from './style-presets.js'
import { styleTransferGroup, styleTransferGroups } from './style-transfer-values.js'

const words = {
  title: ['樣式預設', 'Style presets'],
  choose: ['已儲存的預設', 'Saved presets'],
  placeholder: ['選擇預設', 'Choose a preset'],
  search: ['搜尋預設', 'Search presets'],
  searchHint: ['名稱、裝置或 CSS 屬性', 'Name, device or CSS property'],
  clearSearch: ['清除搜尋', 'Clear search'],
  searchCount: ['找到 {count} 個預設', '{count} presets found'],
  searchOne: ['找到 1 個預設', '1 preset found'],
  searchEmpty: [
    '找不到符合的預設。請試試其他關鍵字。',
    'No presets found. Try a different search.',
  ],
  details: ['查看 {count} 項樣式', 'View {count} declarations'],
  detail: ['查看 1 項樣式', 'View 1 declaration'],
  add: ['儲存為預設', 'Save as preset'],
  name: ['預設名稱', 'Preset name'],
  save: ['儲存預設', 'Save preset'],
  update: ['更新預設', 'Update preset'],
  updatePrompt: ['更新預設「{name}」', 'Update preset “{name}”'],
  updateMode: ['更新方式', 'Update method'],
  merge: ['合併複製的宣告', 'Merge copied declarations'],
  replace: ['取代全部宣告', 'Replace all declarations'],
  confirmUpdate: ['儲存更新', 'Save update'],
  beforeUpdate: ['目前預設', 'Current preset'],
  afterUpdate: ['更新後', 'After update'],
  updateAdded: ['新增 {count} 項', 'Added: {count}'],
  updateChanged: ['修改 {count} 項', 'Changed: {count}'],
  updateRemoved: ['移除 {count} 項', 'Removed: {count}'],
  updateReordered: ['宣告順序已變更', 'Declaration order changes'],
  updateDevice: ['來源裝置已變更', 'Source device changes'],
  updateNoChanges: ['更新前後相同。', 'The preset is unchanged.'],
  updateStale: [
    '這個預設已更新，請重新核對後再儲存。',
    'This preset changed. Review the latest version before saving.',
  ],
  updated: ['已更新「{name}」。', 'Updated “{name}”.'],
  load: ['載入預設', 'Load preset'],
  preview: ['預覽預設', 'Preview preset'],
  previewSame: ['選取的元件已符合此預設。', 'The selected component already matches this preset.'],
  previewLocked: [
    '解鎖元件或其容器後即可預覽套用。',
    'Unlock the component or its container to preview applying this preset.',
  ],
  import: ['匯入預設', 'Import preset'],
  export: ['匯出預設', 'Export preset'],
  exportCollection: ['匯出全部預設', 'Export all presets'],
  exportMatches: ['匯出搜尋結果', 'Export search results'],
  reviewCollection: ['核對預設組合', 'Review preset collection'],
  importCollection: ['匯入所選預設', 'Import selected presets'],
  reviewImport: ['核對後儲存', 'Save imported preset'],
  imported: ['已匯入預設「{name}」。', 'Imported preset “{name}”.'],
  importedCollection: ['已匯入 {count} 個預設。', 'Presets imported: {count}.'],
  exported: ['已開始下載「{name}」。', 'Download started for “{name}”.'],
  exportedCollection: ['已開始下載 {count} 個預設。', 'Download started for {count} presets.'],
  reading: ['正在讀取預設檔案…', 'Reading preset file…'],
  invalidFile: [
    '無法讀取此預設。請選擇由 Sigil 匯出的樣式預設 JSON。',
    'Choose a valid Sigil style preset JSON file.',
  ],
  unsupportedFile: [
    '此檔案的樣式預設版本不受支援。',
    'This style preset file version is unsupported.',
  ],
  duplicateFile: [
    '檔案內有同名預設。請更正名稱後重新匯入。',
    'The file contains duplicate preset names. Use distinct names and import it again.',
  ],
  largeFile: ['預設檔案上限為 4 MiB。', 'Preset files can be up to 4 MiB.'],
  downloadFailed: ['無法下載預設。請再試一次。', 'Could not download the preset. Try again.'],
  pinnedTitle: ['已釘選', 'Pinned presets'],
  loadPinned: ['載入「{name}」', 'Load “{name}”'],
  pin: ['釘選預設', 'Pin preset'],
  unpin: ['取消釘選', 'Unpin preset'],
  pinned: ['已釘選「{name}」。', 'Pinned “{name}”.'],
  unpinned: ['已取消釘選「{name}」。', 'Unpinned “{name}”.'],
  rename: ['重新命名', 'Rename'],
  newName: ['新名稱', 'New name'],
  saveName: ['儲存名稱', 'Save name'],
  remove: ['刪除', 'Delete'],
  confirm: ['確認刪除', 'Confirm delete'],
  question: ['刪除預設「{name}」？', 'Delete the preset “{name}”?'],
  cancel: ['取消', 'Cancel'],
  empty: ['還沒有已儲存的預設。', 'No saved presets yet.'],
  copy: ['先複製樣式並選取要儲存的類別。', 'Copy styles and select the groups you want to save.'],
  loading: ['正在讀取樣式預設…', 'Loading style presets…'],
  writing: ['正在儲存變更…', 'Saving changes…'],
  local: ['儲存在這個瀏覽器。', 'Stored in this browser.'],
  session: ['預設僅保留在這次編輯。', 'Presets are kept for this editing session.'],
  saved: ['已儲存「{name}」。', 'Saved “{name}”.'],
  renamed: ['已將預設改名為「{name}」。', 'Renamed the preset to “{name}”.'],
  removed: ['已刪除「{name}」。', 'Deleted “{name}”.'],
  conflict: [
    '已有相同名稱的預設，請換個名稱。',
    'A preset already uses this name. Choose another.',
  ],
  collectionConflict: [
    '有同名預設剛被加入。請重新核對要匯入的項目。',
    'Conflicting presets were added. Review the selection before importing again.',
  ],
  invalidName: [
    '請輸入單行名稱，至少包含一個可見字元。',
    'Enter a single-line name with at least one visible character.',
  ],
  invalidStyle: [
    '無法儲存這組樣式，請重新複製並選取類別。',
    'These styles could not be saved. Copy styles and select their groups again.',
  ],
  missing: ['這個預設已被移除。', 'This preset has been removed.'],
  changed: [
    '預設名稱已變更，請確認後再操作。',
    'The preset name has changed. Review it before continuing.',
  ],
  renameChanged: [
    '這個預設已改名為「{name}」。可確認新名稱後儲存。',
    'This preset was renamed to “{name}”. Review the new name before saving.',
  ],
  storage: [
    '無法存取樣式預設，請再試一次或檢查瀏覽器儲存空間。',
    'Could not access presets. Try again or check browser storage.',
  ],
  unavailable: [
    '無法讀取預設，請重新開啟編輯器。',
    'Could not read presets. Reopen the editor to try again.',
  ],
} as const

const devices = {
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
} as const
const groups = {
  appearance: ['外觀', 'Appearance'],
  typography: ['文字排版', 'Typography'],
  spacing: ['內外距', 'Spacing'],
  layout: ['版面配置', 'Layout'],
  other: ['其他樣式', 'Other styles'],
} as const

const styles = `
.sigil-preset-library {min-inline-size:0;border-top:1px solid var(--sigil-color-border,#cbd5e1);color:inherit;font:inherit;}
.sigil-theme-dark .sigil-preset-library {color-scheme:dark;color:var(--sigil-color-text,#f1f5f9);background:var(--sigil-color-surface,#1e293b);border-color:var(--sigil-color-border,#475569);}
.sigil-theme-dark .sigil-preset-library :is(input,select,button:not(.sigil-preset-toggle,.sigil-preset-load,.sigil-preset-submit)) {background:var(--sigil-color-surface,#1e293b);border-color:var(--sigil-color-border-strong,#64748b);}
.sigil-theme-dark .sigil-preset-library :is(.sigil-preset-load,.sigil-preset-submit) {background:var(--sigil-color-accent-soft,#343d61);color:var(--sigil-color-accent-hover,#c7d2fe);}
.sigil-theme-dark .sigil-preset-meta {color:var(--sigil-color-muted,#bac7d7);}
.sigil-theme-dark .sigil-preset-library :focus-visible {outline-color:var(--sigil-color-focus,#a5b4fc);}
.sigil-preset-library [hidden] {display:none;}
.sigil-preset-library button,.sigil-preset-library input,.sigil-preset-library select {font:inherit;color:inherit;box-sizing:border-box;min-block-size:44px;}
.sigil-preset-library button {border:1px solid var(--sigil-color-border,#cbd5e1);background:var(--sigil-color-surface,transparent);border-radius:5px;padding:5px 9px;cursor:pointer;overflow-wrap:anywhere;}
.sigil-preset-library button:disabled,.sigil-preset-library select:disabled {opacity:.55;cursor:default;}
.sigil-preset-library .sigil-preset-toggle {display:flex;align-items:center;gap:8px;inline-size:100%;text-align:start;background:transparent;border:0;padding:4px;font-weight:600;}
.sigil-preset-toggle::before {content:'';display:block;inline-size:6px;block-size:6px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(-45deg);}
.sigil-preset-toggle[aria-expanded=true]::before {transform:rotate(45deg);}
.sigil-preset-panel,.sigil-preset-fields,.sigil-preset-editor {display:grid;gap:6px;min-inline-size:0;}
.sigil-preset-panel {padding:2px 4px 8px;}
.sigil-preset-library label {display:grid;gap:4px;min-inline-size:0;font-weight:600;}
.sigil-preset-library input,.sigil-preset-library select {inline-size:100%;min-inline-size:0;max-inline-size:100%;border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:5px;background:var(--sigil-color-surface,Canvas);padding:6px 8px;font-weight:400;}
.sigil-preset-search {display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:4px 8px;}
.sigil-preset-search:has(button[hidden]) {grid-template-columns:minmax(0,1fr);}
.sigil-preset-search-status {grid-column:1/-1;}
.sigil-preset-search input::-webkit-search-cancel-button {display:none;}
.sigil-preset-actions {display:flex;flex-wrap:wrap;gap:4px;}
.sigil-preset-update {display:grid;gap:6px;min-inline-size:0;}
.sigil-preset-update-versions {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;align-items:start;max-block-size:min(18rem,40dvh);overflow:auto;overscroll-behavior:contain;}
.sigil-preset-update-versions > details {padding:0 6px;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:6px;}
.sigil-preset-pins {display:grid;gap:4px;min-inline-size:0;}
.sigil-preset-pin-list {display:flex;flex-wrap:wrap;gap:4px;max-block-size:9rem;overflow:auto;overscroll-behavior:contain;}
.sigil-preset-pin-list button {max-inline-size:100%;text-align:start;}
.sigil-preset-library .sigil-preset-load,.sigil-preset-library .sigil-preset-submit {background:var(--sigil-color-accent-soft,#eef2ff);color:var(--sigil-color-accent-hover,#3730a3);font-weight:600;}
.sigil-preset-library p {margin:0;overflow-wrap:anywhere;}
.sigil-preset-meta {color:var(--sigil-color-muted,#475569);font-size:.875em;}
.sigil-preset-library :is(input,select,button):focus-visible {outline:2px solid var(--sigil-color-focus,#4f46e5);outline-offset:-2px;}
@media (pointer:coarse),(max-width:640px) { .sigil-preset-library input,.sigil-preset-library select {font-size:16px;} }
${stylePresetDetailsCss}
${stylePresetCollectionReviewCss}
`

type Word = keyof typeof words
type Notice = { key: Word; name?: string; count?: number; session?: boolean }
type Draft = { device: ResponsiveDevice; values: Style }
type PresetRevision = { kind: 'update'; original: StylePreset; draft: Draft; replace: boolean }
type Editor =
  | { kind: 'add' | 'import'; draft: Draft }
  | { kind: 'collection'; review: ReturnType<typeof createStylePresetCollectionReview> }
  | { kind: 'rename' | 'remove'; id: string; original: string }
  | PresetRevision

function revisedPreset({ original, draft, replace }: PresetRevision): StylePreset {
  return {
    ...original,
    ...(replace ? draft : { values: mergeStyle(original.values, draft.values, true) }),
  }
}

export type PresetPreviewStatus = 'ready' | 'same' | 'locked'
export interface PresetPreviewSelection {
  preset: StylePreset
  candidates: readonly StylePreset[]
}

interface Options {
  i18n?: I18n
  getDraft(): Draft | undefined
  onUse(preset: StylePreset): void
  preview?: {
    status(preset: StylePreset): PresetPreviewStatus | undefined
    open(selection: PresetPreviewSelection, trigger: HTMLButtonElement): void
  }
  onLoadStateChange?(): void
}

function elements(doc: Document) {
  const root = doc.createElement('section')
  root.className = 'sigil-preset-library'
  const style = doc.createElement('style')
  style.textContent = styles
  function button(part?: string) {
    const el = doc.createElement('button')
    el.type = 'button'
    if (part) el.className = 'sigil-preset-' + part
    return el
  }
  const toggle = button('toggle')
  const panel = doc.createElement('div')
  panel.className = 'sigil-preset-panel'
  panel.id = 'sigil-presets-' + createId()
  toggle.setAttribute('aria-controls', panel.id)
  toggle.id = panel.id + '-title'
  root.setAttribute('aria-labelledby', toggle.id)
  const fields = doc.createElement('div')
  fields.className = 'sigil-preset-fields'
  const search = doc.createElement('div')
  search.className = 'sigil-preset-search'
  const searchLabel = doc.createElement('label')
  const searchCaption = doc.createElement('span')
  const query = doc.createElement('input')
  query.type = 'search'
  query.autocomplete = 'off'
  const clearSearch = button()
  const searchStatus = doc.createElement('p')
  searchStatus.className = 'sigil-preset-search-status sigil-preset-meta'
  searchStatus.id = panel.id + '-search-status'
  searchStatus.setAttribute('aria-live', 'polite')
  query.setAttribute('aria-describedby', searchStatus.id)
  searchLabel.append(searchCaption, query)
  search.append(searchLabel, clearSearch, searchStatus)
  const pins = doc.createElement('div')
  pins.className = 'sigil-preset-pins'
  pins.setAttribute('role', 'group')
  const pinTitle = doc.createElement('p')
  pinTitle.id = panel.id + '-pinned'
  pinTitle.className = 'sigil-preset-meta'
  pins.setAttribute('aria-labelledby', pinTitle.id)
  const pinList = doc.createElement('div')
  pinList.className = 'sigil-preset-pin-list'
  pins.append(pinTitle, pinList)
  const label = doc.createElement('label')
  const caption = doc.createElement('span')
  const select = doc.createElement('select')
  const summary = doc.createElement('p')
  summary.className = 'sigil-preset-meta'
  summary.id = panel.id + '-scope'
  select.setAttribute('aria-describedby', summary.id)
  label.append(caption, select)
  const actions = doc.createElement('div')
  actions.className = 'sigil-preset-actions'
  const load = button('load'),
    preview = button(),
    pin = button(),
    exportPreset = button(),
    rename = button(),
    update = button(),
    remove = button()
  preview.setAttribute('aria-haspopup', 'dialog')
  const previewStatus = doc.createElement('p')
  previewStatus.className = 'sigil-preset-meta'
  previewStatus.id = panel.id + '-preview-status'
  previewStatus.setAttribute('aria-live', 'polite')
  preview.setAttribute('aria-describedby', previewStatus.id)
  actions.append(load, preview, update, pin, exportPreset, rename, remove)
  const details = createStylePresetDetails(doc)
  fields.append(label, summary, details.element, actions, previewStatus)
  const hint = doc.createElement('p')
  hint.className = 'sigil-preset-meta'
  const empty = doc.createElement('p')
  empty.className = 'sigil-preset-meta'
  const add = button()
  const importPreset = button()
  const exportCollection = button()
  const create = doc.createElement('div')
  create.className = 'sigil-preset-actions'
  create.append(add, importPreset, exportCollection)
  const file = doc.createElement('input')
  file.type = 'file'
  file.accept = 'application/json,.json'
  file.hidden = true
  const form = doc.createElement('div')
  form.className = 'sigil-preset-editor'
  const entry = doc.createElement('label')
  const entryLabel = doc.createElement('span')
  const input = doc.createElement('input')
  input.type = 'text'
  input.autocomplete = 'off'
  entry.append(entryLabel, input)
  const prompt = doc.createElement('p')
  prompt.id = panel.id + '-prompt'
  prompt.tabIndex = -1
  const buttons = doc.createElement('div')
  buttons.className = 'sigil-preset-actions'
  const confirm = button('submit'),
    cancel = button()
  buttons.append(confirm, cancel)
  const importDetails = createStylePresetDetails(doc)
  const collectionSlot = doc.createElement('div')
  collectionSlot.hidden = true
  const updatePreview = doc.createElement('div')
  updatePreview.className = 'sigil-preset-update'
  const updateLabel = doc.createElement('label')
  const updateCaption = doc.createElement('span')
  const updateMode = doc.createElement('select')
  updateMode.setAttribute('aria-describedby', prompt.id)
  const merge = doc.createElement('option')
  merge.value = 'merge'
  const replace = doc.createElement('option')
  replace.value = 'replace'
  updateMode.append(merge, replace)
  updateLabel.append(updateCaption, updateMode)
  const difference = doc.createElement('p')
  difference.className = 'sigil-preset-meta'
  difference.setAttribute('role', 'status')
  const versions = doc.createElement('div')
  versions.className = 'sigil-preset-update-versions'
  const beforeUpdate = createStylePresetDetails(doc)
  const afterUpdate = createStylePresetDetails(doc)
  versions.append(beforeUpdate.element, afterUpdate.element)
  updatePreview.append(updateLabel, difference, versions)
  form.append(prompt, entry, collectionSlot, buttons)
  const message = doc.createElement('p')
  message.setAttribute('role', 'status')
  message.tabIndex = -1
  message.id = panel.id + '-status'
  const storage = doc.createElement('p')
  storage.className = 'sigil-preset-meta'
  panel.append(pins, search, fields, empty, hint, create, file, form, message, storage)
  root.append(style, toggle, panel)
  return {
    root,
    toggle,
    panel,
    pins,
    pinTitle,
    pinList,
    search,
    searchCaption,
    query,
    clearSearch,
    searchStatus,
    fields,
    caption,
    select,
    summary,
    details,
    empty,
    load,
    preview,
    previewStatus,
    pin,
    exportPreset,
    rename,
    update,
    remove,
    hint,
    add,
    importPreset,
    exportCollection,
    collectionSlot,
    updatePreview,
    updateCaption,
    updateMode,
    merge,
    replace,
    difference,
    beforeUpdate,
    afterUpdate,
    importDetails,
    file,
    form,
    entry,
    entryLabel,
    input,
    prompt,
    buttons,
    confirm,
    cancel,
    message,
    storage,
  }
}

/** Keep unfinished names and the selected preset across synchronous inspector rebuilds. */
export function createStylePresetLibrary(options: Options) {
  let store: StylePresets | undefined
  let ui: ReturnType<typeof elements> | undefined
  let mounted = false
  let expanded = false
  let selectedId = ''
  let needsChoice = false
  let terms: string[] = []
  let edit: Editor | undefined
  let notice: Notice | undefined
  let pending: 'write' | 'load' | 'read' | undefined
  let focusAfterMount: HTMLElement | undefined
  let disconnect: (() => void) | undefined
  let scope = 0
  let context = 0

  function language(): 0 | 1 {
    const locale =
      (options.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
      ui?.root.ownerDocument.documentElement.lang
    return locale && /^en(?:-|$)/i.test(locale) ? 1 : 0
  }
  function t(key: Word, name = '') {
    return uiText(options.i18n, 'style.preset_' + key, words[key][language()]).replaceAll(
      '{name}',
      () => name,
    )
  }
  function describe({ device, values }: Draft) {
    const lang = language()
    const groupSet = new Set(Object.keys(values).map(styleTransferGroup))
    return [
      uiText(options.i18n, 'device.' + device, devices[device][lang]),
      ...styleTransferGroups
        .filter((group) => groupSet.has(group))
        .map((group) => uiText(options.i18n, 'style.transfer_group.' + group, groups[group][lang])),
    ].join(' · ')
  }
  function describeUpdate(before: StylePreset, after: StylePreset) {
    const first = Object.keys(before.values)
    const last = Object.keys(after.values)
    const sharedBefore = first.filter((key) => Object.hasOwn(after.values, key))
    const sharedAfter = last.filter((key) => Object.hasOwn(before.values, key))
    const counts: readonly [Word, number][] = [
      ['updateAdded', last.length - sharedAfter.length],
      [
        'updateChanged',
        sharedAfter.filter((key) => before.values[key] !== after.values[key]).length,
      ],
      ['updateRemoved', first.length - sharedBefore.length],
    ]
    const parts = counts
      .filter(([, count]) => count > 0)
      .map(([key, count]) => t(key).replace('{count}', String(count)))
    if (sharedBefore.some((key, index) => key !== sharedAfter[index]))
      parts.push(t('updateReordered'))
    if (before.device !== after.device) parts.push(t('updateDevice'))
    return parts.join(' · ') || t('updateNoChanges')
  }
  function matchesPreset(preset: StylePreset) {
    const text = normalizeSearchText(
      [preset.name, preset.device, describe(preset), ...Object.keys(preset.values)].join(' '),
    )
    return terms.every((term) => text.includes(term))
  }
  function clearQuery(u: ReturnType<typeof elements>) {
    terms = []
    u.query.value = ''
  }
  function focusChoice(u: ReturnType<typeof elements>, fallback = u.toggle) {
    if (!u.fields.hidden) u.select.focus()
    else (u.search.hidden ? fallback : u.query).focus()
  }
  function canFocus() {
    return mounted && !!ui?.root.isConnected && !ui.root.closest('[hidden],[inert]')
  }
  function leaveContext() {
    context++
    if (pending === 'read') pending = undefined
    if (pending === 'load') {
      pending = undefined
      options.onLoadStateChange?.()
    }
  }
  function refreshPins(
    u: ReturnType<typeof elements>,
    presets: readonly StylePreset[],
    ready: boolean,
  ) {
    const pins = presets.filter((preset) => preset.pinned)
    const doc = u.root.ownerDocument
    const active = doc.activeElement as HTMLElement | null
    const focusedPin = u.pinList.contains(active)
    const existing = new Map(
      Array.from(u.pinList.querySelectorAll('button'), (button) => [button.value, button]),
    )
    pins.forEach((preset, index) => {
      const button = existing.get(preset.id) ?? doc.createElement('button')
      existing.delete(preset.id)
      button.type = 'button'
      button.value = preset.id
      button.setAttribute('aria-label', t('loadPinned', preset.name))
      if (button.textContent !== preset.name) button.textContent = preset.name
      button.disabled = !!pending || !ready
      const next = u.pinList.children[index]
      if (next !== button) u.pinList.insertBefore(button, next ?? null)
    })
    for (const button of existing.values()) button.remove()
    u.pinTitle.textContent = t('pinnedTitle')
    u.pins.hidden = !pins.length || !!edit
    if (focusedPin && doc.activeElement !== active && !pending && canFocus()) {
      if (active && u.pinList.contains(active) && !u.pins.hidden)
        active.focus({ preventScroll: true })
      else u.toggle.focus({ preventScroll: true })
    }
  }
  function refresh() {
    if (!ui || !mounted || !store) return
    const u = ui
    u.toggle.textContent = t('title')
    u.toggle.setAttribute('aria-expanded', String(expanded))
    u.panel.hidden = !expanded
    if (!expanded) return
    const presets = store.list()
    const selected = presets.find((preset) => preset.id === selectedId)
    let returnFromEdit = false
    if (selectedId && !selected) {
      needsChoice = true
      if (!pending && !edit) notice = { key: 'missing' }
      if (!pending && !edit) returnFromEdit = u.fields.contains(u.root.ownerDocument.activeElement)
    }
    const current = selected ?? (!needsChoice && presets.length === 1 ? presets[0] : undefined)
    selectedId = current?.id ?? ''
    if (
      edit &&
      'id' in edit &&
      !pending &&
      (edit.id !== current?.id || edit.original !== current.name)
    ) {
      if (edit.kind === 'rename' && edit.id === current?.id) {
        edit.original = current.name
        notice = { key: 'renameChanged', name: current.name }
      } else {
        notice = { key: edit.id === current?.id ? 'changed' : 'missing' }
        returnFromEdit = u.form.contains(u.root.ownerDocument.activeElement)
        edit = undefined
      }
    }
    if (
      edit?.kind === 'update' &&
      !pending &&
      (!current || !sameStylePresetVersion(edit.original, current))
    ) {
      notice = { key: current?.id === edit.original.id ? 'updateStale' : 'missing' }
      returnFromEdit = u.form.contains(u.root.ownerDocument.activeElement)
      edit = undefined
    }
    const matches = terms.length ? presets.filter(matchesPreset) : presets
    const shown = current && matches.includes(current) ? current : undefined
    // Updating only changed options preserves native selection and ongoing keyboard interaction.
    let i = 0
    function optionFor(id: string, name: string) {
      const option =
        u.select.options[i++] ?? u.select.appendChild(u.root.ownerDocument.createElement('option'))
      if (option.value !== id) option.value = id
      if (option.textContent !== name) option.textContent = name
      option.disabled = !id
    }
    if (!shown && matches.length) optionFor('', t('placeholder'))
    for (const preset of matches) optionFor(preset.id, preset.name)
    while (u.select.options.length > i) u.select.remove(u.select.options.length - 1)
    u.select.value = shown?.id ?? ''
    const draft = edit?.kind === 'add' ? edit.draft : options.getDraft()
    const available = !!draft && !!Object.keys(draft.values).length
    const mode = store.mode()
    const ready = mode !== 'loading' && mode !== 'unavailable'
    refreshPins(u, terms.length ? [] : presets, ready)
    u.panel.setAttribute('aria-busy', String(mode === 'loading' || !!pending))
    u.search.hidden =
      !!edit ||
      (presets.length < 2 && !u.query.value && u.root.ownerDocument.activeElement !== u.query)
    u.searchCaption.textContent = t('search')
    u.query.placeholder = t('searchHint')
    u.query.readOnly = !!pending
    u.clearSearch.hidden = !u.query.value
    u.clearSearch.disabled = !!pending
    u.clearSearch.textContent = t('clearSearch')
    const matchStatus = terms.length
      ? t(
          !matches.length ? 'searchEmpty' : matches.length === 1 ? 'searchOne' : 'searchCount',
        ).replace('{count}', String(matches.length))
      : ''
    if (u.searchStatus.textContent !== matchStatus) u.searchStatus.textContent = matchStatus
    u.caption.textContent = t('choose')
    u.fields.hidden = !matches.length || !!edit
    u.select.disabled = !!pending
    u.summary.textContent = shown ? describe(shown) : ''
    u.summary.hidden = !shown
    function describeDetails(details: typeof u.details, id?: string, values?: Style) {
      const count = values ? Object.keys(values).length : 0
      details.update(
        id,
        values,
        count === 1 ? t('detail') : t('details').replaceAll('{count}', String(count)),
      )
    }
    describeDetails(u.details, shown?.id, shown?.values)
    const update = edit?.kind === 'update' ? edit : undefined
    const proposed = update && revisedPreset(update)
    const canUpdate = !!update && !!proposed && !sameStylePresetVersion(update.original, proposed)
    if (update && proposed) {
      if (!u.updatePreview.parentElement) u.buttons.before(u.updatePreview)
      u.updateCaption.textContent = t('updateMode')
      u.merge.textContent = t('merge')
      u.replace.textContent = t('replace')
      u.updateMode.value = update.replace ? 'replace' : 'merge'
      u.updateMode.disabled = !!pending
      const change = describeUpdate(update.original, proposed)
      if (u.difference.textContent !== change) u.difference.textContent = change
      for (const [detail, preset, title] of [
        [u.beforeUpdate, update.original, 'beforeUpdate'],
        [u.afterUpdate, proposed, 'afterUpdate'],
      ] as const) {
        const device = uiText(
          options.i18n,
          'device.' + preset.device,
          devices[preset.device][language()],
        )
        detail.update(preset.id, preset.values, t(title) + ' · ' + device)
      }
    } else u.updatePreview.remove()
    if (edit?.kind === 'import') {
      if (!u.importDetails.element.parentElement) {
        u.form.insertBefore(u.importDetails.element, u.buttons)
        u.importDetails.element.open = true
      }
      describeDetails(u.importDetails, 'import', edit.draft.values)
    } else {
      describeDetails(u.importDetails)
      u.importDetails.element.remove()
    }
    const review = edit?.kind === 'collection' ? edit.review : undefined
    if (review && u.collectionSlot.firstChild !== review.element) {
      review.element.setAttribute('aria-labelledby', u.prompt.id)
      u.collectionSlot.replaceChildren(review.element)
    } else if (!review && u.collectionSlot.firstChild) u.collectionSlot.replaceChildren()
    u.collectionSlot.hidden = !review
    const reviewedCount = review?.refresh(presets, !!pending || !ready, language()) ?? 0
    u.load.textContent = t('load')
    u.preview.textContent = t('preview')
    u.preview.hidden = !options.preview
    u.pin.textContent = t(shown?.pinned ? 'unpin' : 'pin')
    u.rename.textContent = t('rename')
    u.update.textContent = t('update')
    u.remove.textContent = t('remove')
    u.add.textContent = t('add')
    u.importPreset.textContent = t('import')
    u.exportPreset.textContent = t('export')
    u.exportCollection.textContent = t(terms.length ? 'exportMatches' : 'exportCollection')
    u.exportCollection.hidden = !!edit || !matches.length || presets.length < 2
    u.exportCollection.disabled = !!pending || !ready
    u.add.hidden = !!edit
    u.importPreset.hidden = !!edit
    u.add.disabled = !!pending || !available || !ready
    u.importPreset.disabled = !!pending || !ready
    u.update.disabled = !!pending || !ready || !shown || !available
    u.load.disabled =
      u.pin.disabled =
      u.remove.disabled =
      u.rename.disabled =
      u.exportPreset.disabled =
        !!pending || !ready || !shown
    const availability = !u.load.disabled && shown ? options.preview?.status(shown) : undefined
    u.preview.disabled = availability !== 'ready'
    const previewHint =
      availability === 'same'
        ? t('previewSame')
        : availability === 'locked'
          ? t('previewLocked')
          : ''
    u.previewStatus.hidden = !previewHint
    if (u.previewStatus.textContent !== previewHint) u.previewStatus.textContent = previewHint
    u.empty.hidden = !!edit || !!terms.length || !!presets.length || !ready
    u.empty.textContent = t('empty')
    u.hint.hidden = !!edit || (mode !== 'loading' && (available || !ready))
    u.hint.textContent = mode === 'loading' ? t('loading') : t('copy')
    u.form.hidden = !edit
    u.entry.hidden = edit?.kind === 'remove' || !!review || !!update
    u.entryLabel.textContent = t(edit?.kind === 'rename' ? 'newName' : 'name')
    u.prompt.textContent =
      edit?.kind === 'remove'
        ? t('question', edit.original)
        : update
          ? t('updatePrompt', update.original.name)
          : review
            ? t('reviewCollection')
            : edit && 'draft' in edit
              ? describe(edit.draft)
              : ''
    u.prompt.hidden = !u.prompt.textContent
    if (edit?.kind === 'remove') u.cancel.setAttribute('aria-describedby', u.prompt.id)
    else u.cancel.removeAttribute('aria-describedby')
    u.confirm.textContent = t(
      edit?.kind === 'remove'
        ? 'confirm'
        : edit?.kind === 'rename'
          ? 'saveName'
          : edit?.kind === 'import'
            ? 'reviewImport'
            : update
              ? 'confirmUpdate'
              : review
                ? 'importCollection'
                : 'save',
    )
    u.cancel.textContent = t('cancel')
    u.input.readOnly = !!pending
    u.confirm.disabled =
      !!pending ||
      (edit?.kind === 'add' && !available) ||
      (!!update && (!ready || !canUpdate)) ||
      (!!review && (!ready || !reviewedCount))
    u.cancel.disabled = !!pending
    const fieldError = !!edit && (notice?.key === 'invalidName' || notice?.key === 'conflict')
    u.input.setAttribute('aria-invalid', String(fieldError))
    if (fieldError) u.input.setAttribute('aria-describedby', u.message.id)
    else u.input.removeAttribute('aria-describedby')
    let status = pending === 'write' ? t('writing') : ''
    if (!pending && notice)
      status = t(notice.key, notice.name).replace('{count}', String(notice.count ?? 0))
    if (pending === 'load') status = t('loading')
    if (pending === 'read') status = t('reading')
    if (notice?.session && !pending) status += ' ' + t('session')
    if (u.message.textContent !== status) u.message.textContent = status
    u.message.hidden = !status
    u.storage.textContent =
      mode === 'session' ? t('session') : mode === 'unavailable' ? t('unavailable') : t('local')
    u.storage.hidden = mode === 'loading' || (!!notice?.session && !pending)
    if (returnFromEdit && canFocus()) focusChoice(u)
  }
  function begin(kind: 'add' | 'rename' | 'remove' | 'update') {
    if (!ui || !store || !expanded || pending || !canFocus()) return
    const preset = store.list().find((item) => item.id === selectedId)
    if (kind !== 'add' && !preset) return
    if (kind === 'add' || kind === 'update') {
      const draft = options.getDraft()
      if (!draft || !Object.keys(draft.values).length) return
      const copy = { device: draft.device, values: { ...draft.values } }
      edit =
        kind === 'update'
          ? { kind, original: preset!, draft: copy, replace: false }
          : { kind, draft: copy }
    } else edit = { kind, id: preset!.id, original: preset!.name }
    ui.input.value = kind === 'rename' ? preset!.name : ''
    notice = undefined
    refresh()
    if (kind === 'remove') ui.cancel.focus()
    else if (kind === 'update') {
      ui.beforeUpdate.element.open = ui.afterUpdate.element.open = true
      ui.updateMode.focus()
    } else {
      ui.input.focus()
      ui.input.select()
    }
  }
  async function beginImport(file: File) {
    if (!ui || !store || !expanded || edit || pending || !canFocus()) return
    if (file.size > STYLE_PRESET_FILE_LIMIT) {
      notice = { key: 'largeFile' }
      refresh()
      return
    }
    const generation = scope
    const binding = context
    pending = 'read'
    notice = undefined
    refresh()
    let result: ReturnType<typeof readStylePresetFile>
    try {
      result = readStylePresetFile(await file.text())
    } catch {
      result = { ok: false, reason: 'invalidFile' }
    }
    if (generation !== scope || binding !== context || !ui) return
    pending = undefined
    if (!expanded || !canFocus()) return
    const doc = ui.root.ownerDocument
    const focusReview = doc.activeElement === doc.body || ui.root.contains(doc.activeElement)
    if (result.ok && 'preset' in result) {
      edit = { kind: 'import', draft: result.preset }
      ui.input.value = result.preset.name
    } else if (result.ok) {
      const review = createStylePresetCollectionReview(doc, result.presets, {
        i18n: options.i18n,
        describe,
        onChange: refresh,
      })
      edit = { kind: 'collection', review }
    } else notice = { key: result.reason }
    refresh()
    if (focusReview) (result.ok ? ui.prompt : ui.importPreset).focus({ preventScroll: true })
  }
  function downloadPresets(content: string, filename: string, success: Notice) {
    if (!ui) return
    try {
      const blob = new Blob([content], { type: 'application/json;charset=utf-8' })
      if (blob.size > STYLE_PRESET_FILE_LIMIT) notice = { key: 'largeFile' }
      else notice = downloadFile(ui.root, blob, filename) ? success : { key: 'downloadFailed' }
    } catch {
      notice = { key: 'downloadFailed' }
    }
    refresh()
  }
  function exportPreset() {
    if (!ui || !store || !expanded || edit || pending || !canFocus()) return
    const preset = store.list().find(({ id }) => id === selectedId)
    if (!preset) return
    downloadPresets(
      writeStylePresetFile(preset),
      downloadFilename(preset.name, 'style-preset', 'json'),
      {
        key: 'exported',
        name: preset.name,
      },
    )
  }
  function exportCollection() {
    if (!ui || !store || !expanded || edit || pending || !canFocus()) return
    const presets = store.list()
    const matches = terms.length ? presets.filter(matchesPreset) : presets
    if (!matches.length) return
    downloadPresets(writeStylePresetCollection(matches), 'sigil-style-presets.json', {
      key: 'exportedCollection',
      count: matches.length,
    })
  }
  function cancel() {
    if (!ui || pending) return
    const target =
      edit?.kind === 'remove'
        ? ui.remove
        : edit?.kind === 'rename'
          ? ui.rename
          : edit?.kind === 'update'
            ? ui.update
            : edit?.kind === 'import' || edit?.kind === 'collection'
              ? ui.importPreset
              : ui.add
    edit = undefined
    notice = undefined
    refresh()
    if (canFocus()) (target.disabled ? ui.toggle : target).focus()
  }
  async function submit() {
    if (!ui || !store || !expanded || !edit || pending || !canFocus()) return
    const action = edit
    if (action.kind === 'update' && ui.confirm.disabled) return
    const collection = action.kind === 'collection'
    const batch = collection ? action.review.selection() : []
    if (collection && !batch.length) return
    const generation = scope
    const binding = context
    const name = ui.input.value
    const ownsFocus = ui.root.contains(ui.root.ownerDocument.activeElement)
    pending = 'write'
    refresh()
    if (ownsFocus && ui.root.ownerDocument.activeElement !== ui.input)
      ui.message.focus({ preventScroll: true })
    let result: StylePresetResult
    try {
      if (collection) result = await store.addMany(batch)
      else if (action.kind === 'update') {
        const proposed = revisedPreset(action)
        result = await store.replace(action.original, proposed.device, proposed.values)
      } else if ('draft' in action)
        result = await store.add(name, action.draft.device, action.draft.values)
      else if (action.kind === 'rename')
        result = await store.rename(action.id, name, action.original)
      else result = await store.remove(action.id, action.original)
    } catch {
      result = { ok: false, reason: 'storage' }
    }
    if (generation !== scope || !ui) return
    pending = undefined
    if (result.ok) {
      selectedId = action.kind === 'remove' ? '' : result.id
      needsChoice = action.kind === 'remove'
      const saved = terms.length && store.list().find((preset) => preset.id === selectedId)
      if (saved && !matchesPreset(saved)) clearQuery(ui)
      notice = collection
        ? { key: 'importedCollection', count: batch.length, session: !result.persistent }
        : {
            key:
              action.kind === 'import'
                ? 'imported'
                : action.kind === 'add'
                  ? 'saved'
                  : action.kind === 'remove'
                    ? 'removed'
                    : action.kind === 'update'
                      ? 'updated'
                      : 'renamed',
            name:
              action.kind === 'remove'
                ? action.original
                : action.kind === 'update'
                  ? action.original.name
                  : name.trim(),
            session: !result.persistent,
          }
      edit = undefined
      ui.input.value = ''
    } else {
      const errors = {
        'invalid-name': 'invalidName',
        'invalid-style': 'invalidStyle',
        'name-conflict': 'conflict',
        changed: 'changed',
        missing: 'missing',
        storage: 'storage',
      } as const
      notice = {
        key:
          collection && result.reason === 'name-conflict'
            ? 'collectionConflict'
            : action.kind === 'update' && result.reason === 'changed'
              ? 'updateStale'
              : errors[result.reason],
      }
      if (
        result.reason === 'missing' ||
        (result.reason === 'changed' && (action.kind === 'remove' || action.kind === 'update'))
      )
        edit = undefined
    }
    const returnFocus =
      context === binding &&
      canFocus() &&
      expanded &&
      ui.root.contains(ui.root.ownerDocument.activeElement)
    refresh()
    if (!returnFocus) return
    if (edit?.kind === 'collection') (ui.confirm.disabled ? ui.prompt : ui.confirm).focus()
    else if (
      edit &&
      !result.ok &&
      (result.reason === 'invalid-name' || result.reason === 'name-conflict')
    )
      ui.input.focus()
    else if (edit) ui.confirm.focus()
    else focusChoice(ui, ui.add.disabled ? ui.toggle : ui.add)
  }
  async function setPinned() {
    if (!ui || !store || !expanded || edit || pending || !canFocus()) return
    const preset = store.list().find((item) => item.id === selectedId)
    if (!preset) return
    const generation = scope
    const binding = context
    const pinned = !preset.pinned
    const ownsFocus = ui.root.ownerDocument.activeElement === ui.pin
    pending = 'write'
    refresh()
    if (ownsFocus) ui.message.focus({ preventScroll: true })
    let result: StylePresetResult
    try {
      result = await store.setPinned(preset.id, pinned)
    } catch {
      result = { ok: false, reason: 'storage' }
    }
    if (generation !== scope || !ui) return
    pending = undefined
    notice = result.ok
      ? {
          key: pinned ? 'pinned' : 'unpinned',
          name: store.list().find((item) => item.id === preset.id)?.name ?? preset.name,
          session: !result.persistent,
        }
      : { key: result.reason === 'missing' ? 'missing' : 'storage' }
    const restore =
      context === binding && canFocus() && ui.root.ownerDocument.activeElement === ui.message
    refresh()
    if (restore) {
      if (!ui.pin.disabled) ui.pin.focus({ preventScroll: true })
      else focusChoice(ui)
    }
  }
  async function load(id = selectedId): Promise<boolean> {
    if (!ui || !store || !expanded || edit || pending || !id || !canFocus()) return false
    const generation = scope,
      binding = context
    const ownedFocus = ui.root.contains(ui.root.ownerDocument.activeElement)
    pending = 'load'
    notice = undefined
    options.onLoadStateChange?.()
    refresh()
    if (ownedFocus) ui.message.focus({ preventScroll: true })
    let preset: StylePreset | undefined
    try {
      preset = await store.get(id)
    } catch {
      if (generation === scope && binding === context) notice = { key: 'storage' }
    }
    if (generation !== scope || binding !== context) return false
    pending = undefined
    const active = ui.root.ownerDocument.activeElement
    if (
      !expanded ||
      !canFocus() ||
      (active !== ui.root.ownerDocument.body && !ui.root.contains(active))
    ) {
      options.onLoadStateChange?.()
      refresh()
      return false
    }
    if (preset) {
      selectedId = preset.id
      needsChoice = false
      if (terms.length && !matchesPreset(preset)) clearQuery(ui)
      expanded = false
      notice = undefined
      refresh()
      ui.toggle.focus({ preventScroll: true })
      options.onUse(preset)
    } else {
      notice ??= { key: store.mode() === 'unavailable' ? 'unavailable' : 'missing' }
      refresh()
      if (ui.root.contains(ui.root.ownerDocument.activeElement)) ui.toggle.focus()
    }
    options.onLoadStateChange?.()
    return !!preset
  }
  function connect(u: ReturnType<typeof elements>) {
    const listeners = new AbortController()
    disconnect = () => listeners.abort()
    const { signal } = listeners
    function resetSearch() {
      clearQuery(u)
      refresh()
      if (!u.search.hidden) u.query.focus()
      else focusChoice(u)
    }
    let composing = false
    function searchPresets() {
      if (composing || pending) return
      terms = normalizeSearchText(u.query.value).split(' ').filter(Boolean)
      refresh()
    }
    u.toggle.addEventListener(
      'click',
      () => {
        if (!canFocus()) return
        expanded = !expanded
        leaveContext()
        refresh()
      },
      { signal },
    )
    u.select.addEventListener(
      'change',
      () => {
        selectedId = u.select.value
        needsChoice = !selectedId
        notice = undefined
        refresh()
      },
      { signal },
    )
    u.query.addEventListener('input', searchPresets, { signal })
    u.query.addEventListener('compositionstart', () => (composing = true), { signal })
    u.query.addEventListener(
      'compositionend',
      () => {
        composing = false
        searchPresets()
      },
      { signal },
    )
    u.clearSearch.addEventListener('click', resetSearch, { signal })
    u.add.addEventListener('click', () => begin('add'), { signal })
    u.importPreset.addEventListener('click', () => u.file.click(), { signal })
    u.file.addEventListener(
      'change',
      () => {
        const file = u.file.files?.[0]
        u.file.value = ''
        if (file) void beginImport(file)
      },
      { signal },
    )
    u.exportPreset.addEventListener('click', exportPreset, { signal })
    u.exportCollection.addEventListener('click', exportCollection, { signal })
    u.rename.addEventListener('click', () => begin('rename'), { signal })
    u.update.addEventListener('click', () => begin('update'), { signal })
    u.remove.addEventListener('click', () => begin('remove'), { signal })
    u.pin.addEventListener('click', () => void setPinned(), { signal })
    u.cancel.addEventListener('click', cancel, { signal })
    u.confirm.addEventListener('click', () => void submit(), { signal })
    u.updateMode.addEventListener(
      'change',
      () => {
        if (edit?.kind !== 'update' || pending) return
        edit.replace = u.updateMode.value === 'replace'
        notice = undefined
        refresh()
      },
      { signal },
    )
    u.load.addEventListener('click', () => void load(), { signal })
    u.preview.addEventListener(
      'click',
      () => {
        if (!canFocus() || !expanded || edit || pending || u.preview.disabled) return
        const preview = options.preview
        if (!store || !preview) return
        const candidates = store
          .list()
          .filter((preset) => matchesPreset(preset) && preview.status(preset) === 'ready')
        const preset = candidates.find((preset) => preset.id === u.select.value)
        if (preset) preview.open({ preset, candidates }, u.preview)
      },
      { signal },
    )
    u.pinList.addEventListener(
      'click',
      (event) => {
        const button = (event.target as Element).closest('button')
        if (button) void load(button.value)
      },
      { signal },
    )
    u.input.addEventListener(
      'input',
      () => {
        if (notice) {
          notice = undefined
          refresh()
        }
      },
      { signal },
    )
    u.root.addEventListener(
      'keydown',
      (event) => {
        if (event.defaultPrevented || composing || event.isComposing || event.keyCode === 229)
          return
        if (event.target === u.query && event.key === 'ArrowDown' && !u.fields.hidden && !pending) {
          event.preventDefault()
          event.stopPropagation()
          u.select.focus()
        } else if (event.key === 'Enter' && event.target === u.input) {
          event.preventDefault()
          event.stopPropagation()
          void submit()
        } else if (event.key === 'Escape' && expanded) {
          event.preventDefault()
          event.stopPropagation()
          if (edit && !pending) cancel()
          else if (event.target === u.query && u.query.value && !pending) resetSearch()
          else {
            expanded = false
            leaveContext()
            refresh()
            u.toggle.focus()
          }
        }
      },
      { signal },
    )
  }
  function detach() {
    if (!mounted || !ui) return
    const active = ui.root.ownerDocument.activeElement as HTMLElement | null
    focusAfterMount = active && ui.root.contains(active) ? active : undefined
    mounted = false
    leaveContext()
    ui.root.remove()
    queueMicrotask(() => {
      if (!mounted) focusAfterMount = undefined
    })
  }
  return {
    selectPreviewedPreset(id: string) {
      const preset = store?.list().find((preset) => preset.id === id)
      if (!preset || !matchesPreset(preset)) return
      selectedId = id
      needsChoice = false
      refresh()
    },
    previewFocusTarget() {
      if (!ui || !canFocus()) return
      if (!expanded || ui.fields.hidden) return ui.toggle
      if (!ui.preview.disabled) return ui.preview
      return ui.load.disabled ? ui.select : ui.load
    },
    get loading() {
      return pending === 'load'
    },
    loadFromCommand(id: string): Promise<boolean> {
      if (!ui || edit || pending || !canFocus()) return Promise.resolve(false)
      expanded = true
      refresh()
      ui.toggle.focus({ preventScroll: true })
      return load(id)
    },
    mount(container: HTMLElement, next: StylePresets) {
      if (mounted) detach()
      if (store !== next || ui?.root.ownerDocument !== container.ownerDocument) {
        disconnect?.()
        scope++
        store = next
        selectedId = ''
        needsChoice = false
        terms = []
        expanded = false
        edit = undefined
        pending = undefined
        notice = undefined
        focusAfterMount = undefined
        ui = elements(container.ownerDocument)
        connect(ui)
      }
      mounted = true
      container.append(ui!.root)
      refresh()
      const target = focusAfterMount
      focusAfterMount = undefined
      if (
        target &&
        canFocus() &&
        !target.closest('[hidden]') &&
        container.ownerDocument.activeElement === container.ownerDocument.body
      )
        target.focus({ preventScroll: true })
    },
    refresh,
    detach,
    destroy() {
      detach()
      disconnect?.()
      scope++
      store = undefined
      ui = undefined
      focusAfterMount = undefined
    },
  }
}
