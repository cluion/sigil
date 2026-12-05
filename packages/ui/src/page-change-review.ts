import {
  comparePageDocuments,
  createId,
  isPageDirection,
  isPageLanguageTag,
  readPageIcon,
  isPageMetadataText,
  type Engine,
  type I18n,
  type PageChange,
  type PageChangeKind,
  type PageChangeLocation,
  type PageMetadataPatch,
  type ReactiveI18n,
  type RichTextResolver,
  type SigilDoc,
} from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import { subscribeLocale, uiText } from './i18n.js'

export interface PageChangeReviewOptions {
  mount: HTMLElement
  engine: Engine
  getSavedDocument(): SigilDoc | undefined
  getSavedDocumentVersion(): number | undefined
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  trigger?: HTMLElement
  onReveal(id: string): void
  onClose?(): void
}

const copy = {
  title: ['檢查未儲存的修改', 'Review unsaved changes'],
  search: ['搜尋變更', 'Search changes'],
  placeholder: ['圖層、區段或文字', 'Layer, section, or text'],
  filter: ['變更類型', 'Change type'],
  all: ['全部變更', 'All changes'],
  added: ['新增', 'Added'],
  removed: ['移除', 'Removed'],
  moved: ['搬移', 'Moved'],
  edited: ['修改', 'Edited'],
  page: ['頁面資料', 'Page details'],
  saved: ['參照版本', 'Reference version'],
  current: ['目前草稿', 'Current draft'],
  entry: ['{name} · {kinds}', '{name} · {kinds}'],
  tally: ['顯示 {visible} 筆，共 {total} 筆變更。', '{visible} of {total} changes shown.'],
  unchanged: ['目前草稿與參照版本相同。', 'The draft matches the reference version.'],
  empty: ['找不到相符的變更。', 'No matching changes.'],
  noReference: ['目前沒有可比較的儲存版本。', 'A saved reference is unavailable.'],
  stale: [
    '頁面或參照版本已更新，請重新整理清單。',
    'The draft or reference changed. Refresh the list.',
  ],
  refresh: ['重新整理', 'Refresh'],
  more: ['顯示更多變更', 'Show more changes'],
  back: ['返回修改清單', 'Back to changes'],
  reveal: ['在畫布定位', 'Locate on canvas'],
  revealParent: ['定位原本的容器', 'Locate former container'],
  restoreHint: ['勾選要恢復為參照版本的欄位。', 'Choose fields to restore their reference values.'],
  restoreField: ['還原「{field}」', 'Restore “{field}”'],
  restore: ['還原所選欄位', 'Restore selected fields'],
  restoreCount: ['還原所選欄位（{count}）', 'Restore selected fields ({count})'],
  restoredOne: ['已還原 1 個欄位。可用「復原」撤回。', '1 field restored. You can undo this.'],
  restored: [
    '已還原 {count} 個欄位。可用「復原」撤回。',
    '{count} fields restored. You can undo this.',
  ],
  restoreFailed: [
    '無法還原所選欄位，請重新檢查差異。',
    'Could not restore the selected fields. Review the comparison again.',
  ],
  close: ['關閉', 'Close'],
  missing: ['未設定', 'Unset'],
  iconPng: ['自訂 PNG 圖示', 'Custom PNG icon'],
  missingLayer: ['無此元件', 'Component absent'],
  locked: ['已鎖定', 'Locked'],
  unlocked: ['可編輯', 'Editable'],
  visible: ['所有裝置皆顯示', 'Visible on all devices'],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
  ltr: ['由左至右', 'Left to right'],
  rtl: ['由右至左', 'Right to left'],
  position: ['位置', 'Position'],
  slot: ['第 {position} 個圖層', 'Layer {position}'],
} as const

const fieldLabels: Record<string, readonly [string, string]> = {
  type: ['元件類型', 'Component type'],
  tagName: ['HTML 標籤', 'HTML tag'],
  name: ['圖層名稱', 'Layer name'],
  className: ['CSS 類別', 'CSS classes'],
  content: ['內容', 'Content'],
  shortcode: ['區塊設定', 'Block settings'],
  contentsSource: ['目錄設定', 'Contents settings'],
  locked: ['鎖定', 'Lock'],
  hiddenOn: ['隱藏裝置', 'Hidden on devices'],
  attributes: ['HTML 屬性', 'HTML attribute'],
  style: ['桌面樣式', 'Desktop style'],
  tablet: ['平板樣式', 'Tablet style'],
  mobile: ['手機樣式', 'Mobile style'],
  'style-order': ['桌面樣式順序', 'Desktop style order'],
  'tablet-order': ['平板樣式順序', 'Tablet style order'],
  'mobile-order': ['手機樣式順序', 'Mobile style order'],
  title: ['文件名稱', 'Document title'],
  seoTitle: ['分頁標題', 'Browser tab title'],
  icon: ['分頁圖示', 'Browser tab icon'],
  description: ['頁面摘要', 'Description'],
  language: ['內容語言', 'Content language'],
  direction: ['閱讀方向', 'Reading direction'],
  device: ['預設裝置', 'Default device'],
  stylesheets: ['頁面樣式表', 'Page stylesheet'],
  'stylesheets-order': ['樣式表順序', 'Stylesheet order'],
}

const styles = `
.sigil-page-change-review {
  color-scheme:light; box-sizing:border-box; width:min(43rem,calc(100% - 24px));
  max-height:calc(100dvh - 24px); padding:0; overflow:hidden;
  border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:12px;
  background:var(--sigil-color-surface,#fff); color:var(--sigil-color-text,#172033);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif); box-shadow:0 16px 56px #0f172a35;
}
.sigil-theme-dark .sigil-page-change-review { color-scheme:dark; background:var(--sigil-color-surface,#1e293b); color:var(--sigil-color-text,#f1f5f9); }
.sigil-page-change-review::backdrop { background:#0f172a70; }
.sigil-page-change-review [hidden] { display:none!important; }
.sigil-page-change-panel { display:flex; flex-direction:column; max-height:calc(100dvh - 26px); }
.sigil-page-change-review :is(h2,h3,h4,p,ul,dl,dd) { margin:0; overflow-wrap:anywhere; }
.sigil-page-change-review header { padding:12px 16px; border-block-end:1px solid var(--sigil-color-border,#cbd5e1); }
.sigil-page-change-review h2 { font-size:1.15rem; }
.sigil-page-change-tools, .sigil-page-change-status, .sigil-page-change-review footer { padding:10px 16px; }
.sigil-page-change-status:empty { padding:0; }
.sigil-page-change-tools { display:grid; grid-template-columns:minmax(0,2fr) minmax(0,1fr); gap:8px; }
.sigil-page-change-tools label { display:grid; gap:4px; font-weight:600; min-width:0; }
.sigil-page-change-review :is(input,select,button) {
  min-width:0; min-height:36px; padding:5px 8px; font:inherit; color:inherit;
  border:1px solid var(--sigil-color-border-strong,#64748b); border-radius:6px; background:transparent;
}
.sigil-page-change-review button:focus-visible,.sigil-page-change-review :is(input,select):focus-visible {
  outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:1px;
}
.sigil-page-change-scroll { overflow:auto; overscroll-behavior:contain; padding:2px 16px 12px; }
.sigil-page-change-list { padding:0; list-style:none; display:grid; gap:6px; }
.sigil-page-change-list button { width:100%; text-align:start; cursor:pointer; overflow-wrap:anywhere; }
.sigil-page-change-list button:hover { background:var(--sigil-color-accent-soft,#eef2ff); }
.sigil-page-change-list :is(strong,small) { display:block; }
.sigil-page-change-muted { color:var(--sigil-color-muted,#475569); }
.sigil-page-change-review footer { display:flex; flex-wrap:wrap; gap:6px; justify-content:flex-end; border-block-start:1px solid var(--sigil-color-border,#cbd5e1); }
.sigil-page-change-detail { display:grid; gap:10px; }
.sigil-page-change-detail dl { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
.sigil-page-change-detail dl > div { padding:8px 10px; border-radius:6px; border:1px solid var(--sigil-color-border,#cbd5e1); min-width:0; }
.sigil-page-change-detail dt { font-size:.875em; font-weight:600; }
.sigil-page-change-detail dd { white-space:pre-wrap; margin-block-start:4px; }
.sigil-page-change-field { display:grid; gap:4px; }
.sigil-page-change-field label { display:flex; align-items:center; gap:8px; min-height:36px; cursor:pointer; }
.sigil-page-change-field label:has(input:checked) { color:var(--sigil-color-accent,#4338ca); }
.sigil-page-change-field input[type=checkbox] { width:16px; min-height:16px; margin:0; accent-color:var(--sigil-color-accent,#4338ca); }
.sigil-page-change-review button.sigil-page-change-primary { background:var(--sigil-color-accent,#4338ca); color:var(--sigil-color-on-accent,#fff); border-color:transparent; }
.sigil-page-change-review button:disabled { opacity:.55; }
@media(max-width:520px) {
  .sigil-page-change-tools, .sigil-page-change-detail dl { grid-template-columns:minmax(0,1fr); }
}
@media(pointer:coarse),(max-width:480px) {
  .sigil-page-change-review :is(input,select,button) { min-height:44px; }
  .sigil-page-change-field label { min-height:44px; }
}
`

const kinds = ['added', 'removed', 'moved', 'edited'] as const
const componentFields = ['content', 'name'] as const
const metadataFields = ['seoTitle', 'description', 'icon', 'language', 'direction'] as const
const pageSize = 30
type Copy = keyof typeof copy

export function openPageChangeReview(options: PageChangeReviewOptions): {
  close(): void
  notifyChange(): void
} {
  const { mount, engine, i18n, richText } = options
  const doc = mount.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-page-change-review'
  const css = doc.createElement('style')
  css.textContent = styles
  const panel = doc.createElement('div')
  panel.className = 'sigil-page-change-panel'
  const heading = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-page-changes-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  heading.append(title)

  function field<T extends HTMLInputElement | HTMLSelectElement>(control: T) {
    const label = doc.createElement('label')
    const name = doc.createElement('span')
    label.append(name, control)
    return { label, name, control }
  }
  const search = field(doc.createElement('input'))
  search.control.type = 'search'
  const filter = field(doc.createElement('select'))
  const filters = ['all', ...kinds] as const
  const choices = filters.map((kind) => {
    const option = doc.createElement('option')
    option.value = kind
    return option
  })
  filter.control.append(...choices)
  const tools = doc.createElement('div')
  tools.className = 'sigil-page-change-tools'
  tools.append(search.label, filter.label)

  const status = doc.createElement('p')
  status.className = 'sigil-page-change-status sigil-page-change-muted'
  status.setAttribute('role', 'status')
  const viewport = doc.createElement('div')
  viewport.className = 'sigil-page-change-scroll'
  const list = doc.createElement('ul')
  list.className = 'sigil-page-change-list'
  list.setAttribute('role', 'list')
  const detail = doc.createElement('div')
  detail.className = 'sigil-page-change-detail'
  const detailTitle = doc.createElement('h3')
  detailTitle.tabIndex = -1
  const detailBody = doc.createElement('div')
  detailBody.className = 'sigil-page-change-detail'
  detail.append(detailTitle, detailBody)
  viewport.append(list, detail)

  function button() {
    const control = doc.createElement('button')
    control.type = 'button'
    return control
  }
  const refresh = button()
  const more = button()
  const back = button()
  const reveal = button()
  const restore = button()
  const cancel = button()
  const actions = doc.createElement('footer')
  actions.append(refresh, back, more, restore, reveal, cancel)
  panel.append(heading, tools, status, viewport, actions)
  dialog.append(css, panel)

  let current = engine.toJSON()
  let savedVersion: number | undefined
  let reference: SigilDoc | undefined
  let changes: readonly PageChange[] = []
  let selected: PageChange | undefined
  let returnTo: HTMLButtonElement | undefined
  let listScroll = 0
  let limit = pageSize
  let stale = false
  let closed = false
  let applying = false
  let feedback = ''
  const checked = new Set<string>()
  let names = new WeakMap<PageChangeLocation, string>()
  let visible: PageChange[] = []
  const nameFor = (location: PageChangeLocation | undefined) => {
    if (!location) return t('page')
    const known = names.get(location)
    if (known !== undefined) return known
    const name = componentDisplayName(location.node, { i18n, richText, root: !location.parent })
    names.set(location, name)
    return name
  }
  function localeIndex() {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return /^en(?:-|$)/i.test(locale) ? 1 : 0
  }
  function t(key: Copy) {
    return uiText(i18n, 'page_changes.' + key, copy[key][localeIndex()])
  }
  function path(location: PageChangeLocation | undefined) {
    const parts: string[] = []
    for (let parent = location?.parent; parent; parent = parent.parent) parts.push(nameFor(parent))
    return parts.reverse().join(' › ')
  }
  function matches(change: PageChange, query: readonly string[]) {
    if (!query.length) return true
    const words = [
      nameFor(change.before),
      nameFor(change.after),
      path(change.before),
      path(change.after),
      ...change.fields.flatMap(({ key, before, after }) => [key, before, after]),
    ]
      .join(' ')
      .normalize('NFKC')
      .toLocaleLowerCase()
    return query.every((word) => words.includes(word))
  }
  function select(change: PageChange, trigger: HTMLButtonElement) {
    checked.clear()
    feedback = ''
    returnTo = trigger
    listScroll = viewport.scrollTop
    selected = change
    updateView()
    viewport.scrollTop = 0
    detailTitle.focus()
  }
  function renderList() {
    const query = search.control.value
      .trim()
      .normalize('NFKC')
      .toLocaleLowerCase()
      .split(/\s+/)
      .filter(Boolean)
    const kind = filter.control.value as 'all' | PageChangeKind
    visible = changes.filter(
      (change) => (kind === 'all' || change.kinds.includes(kind)) && matches(change, query),
    )
    const fragment = doc.createDocumentFragment()
    for (const change of visible.slice(0, limit)) {
      const row = doc.createElement('li')
      const action = button()
      const name = doc.createElement('strong')
      name.textContent = nameFor(change.after ?? change.before)
      const context = doc.createElement('small')
      context.className = 'sigil-page-change-muted'
      const categories = change.kinds.map(t).join(' · ')
      const location = path(change.after ?? change.before)
      context.textContent = location ? categories + ' · ' + location : categories
      action.append(name, context)
      action.setAttribute(
        'aria-label',
        t('entry')
          .replace('{name}', () => name.textContent ?? '')
          .replace('{kinds}', categories),
      )
      action.addEventListener('click', () => select(change, action))
      row.append(action)
      fragment.append(row)
    }
    list.replaceChildren(fragment)
  }
  function updateRestoreButton() {
    restore.disabled = !checked.size || stale
    restore.classList.toggle('sigil-page-change-primary', !restore.disabled)
    reveal.classList.toggle('sigil-page-change-primary', restore.disabled && !stale)
    restore.textContent = checked.size
      ? t('restoreCount').replace('{count}', String(checked.size))
      : t('restore')
  }
  function pair(
    label: string,
    before: string | undefined,
    after: string | undefined,
    field?: string,
  ) {
    const group = doc.createElement('section')
    group.className = 'sigil-page-change-field'
    const caption = doc.createElement('h4')
    if (field) {
      const control = doc.createElement('input')
      control.type = 'checkbox'
      control.checked = checked.has(field)
      control.disabled = stale
      control.setAttribute(
        'aria-label',
        t('restoreField').replace('{field}', () => label),
      )
      control.addEventListener('change', () => {
        if (control.checked) checked.add(field)
        else checked.delete(field)
        updateRestoreButton()
      })
      const toggle = doc.createElement('label')
      toggle.append(control, label)
      caption.append(toggle)
    } else caption.textContent = label
    const values = doc.createElement('dl')
    for (const [version, value] of [
      ['saved', before],
      ['current', after],
    ] as const) {
      const column = doc.createElement('div')
      const term = doc.createElement('dt')
      term.textContent = t(version)
      const definition = doc.createElement('dd')
      definition.dir = 'auto'
      definition.textContent = value ?? t('missing')
      column.append(term, definition)
      values.append(column)
    }
    group.append(caption, values)
    detailBody.append(group)
  }
  function position(location: PageChangeLocation | undefined) {
    if (!location) return
    const parent = path(location)
    const slot = t('slot').replace('{position}', String(location.position + 1))
    return parent ? parent + ' · ' + slot : nameFor(location)
  }
  function displayValue(field: string, value: string | undefined) {
    if (value === undefined) return
    if (field === 'icon') return t('iconPng')
    if (field === 'locked') return t(value === 'true' ? 'locked' : 'unlocked')
    if (field === 'hiddenOn') {
      const devices = (['desktop', 'tablet', 'mobile'] as const).filter((device) =>
        value.includes('"' + device + '"'),
      )
      return devices.length ? devices.map(t).join(' · ') : t('visible')
    }
    if (field === 'direction' && (value === 'ltr' || value === 'rtl')) return t(value)
    if (field === 'device' && (value === 'desktop' || value === 'tablet' || value === 'mobile'))
      return t(value)
    return value
  }
  function canRestore(change: PageChange, field: string): boolean {
    if (change.id === undefined) {
      if (!engine.updatePageMetadata || !reference) return false
      switch (field) {
        case 'seoTitle':
        case 'description': {
          const value = reference.meta?.[field]
          return (
            value === undefined ||
            (isPageMetadataText(field, value) && !!value && value === value.trim())
          )
        }
        case 'language': {
          const value = reference.meta?.language
          return value === undefined || (isPageLanguageTag(value) && value === value.trim())
        }
        case 'icon':
          return reference.meta?.icon === undefined || !!readPageIcon(reference.meta.icon)
        case 'direction':
          return (
            reference.meta?.direction === undefined || isPageDirection(reference.meta.direction)
          )
        default:
          return false
      }
    }
    const { before, after } = change
    if (!before || !after || !engine.restoreComponentFields) return false
    if (!componentFields.some((key) => key === field)) return false
    for (let item: PageChangeLocation | undefined = after; item; item = item.parent)
      if (item.node.locked) return false
    return (
      field !== 'content' ||
      (before.node.type === after.node.type &&
        before.node.tagName === after.node.tagName &&
        !before.node.shortcode &&
        !after.node.shortcode &&
        !before.node.contentsSource &&
        !after.node.contentsSource)
    )
  }
  function renderDetail(change: PageChange) {
    detailBody.replaceChildren()
    detailTitle.textContent = nameFor(change.after ?? change.before)
    if (!restore.hidden && !stale) {
      const hint = doc.createElement('p')
      hint.className = 'sigil-page-change-muted'
      hint.textContent = t('restoreHint')
      detailBody.append(hint)
    }
    if (change.kinds.some((kind) => kind !== 'edited'))
      pair(
        t('position'),
        position(change.before) ?? t('missingLayer'),
        position(change.after) ?? t('missingLayer'),
      )
    if (!change.before || !change.after) {
      const content = change.before?.node.content ?? change.after?.node.content
      if (content)
        pair(
          fieldLabels.content![localeIndex()],
          change.before?.node.content,
          change.after?.node.content,
        )
    }
    for (const field of change.fields) {
      const plain = fieldLabels[field.field]?.[localeIndex()] ?? field.field
      const label = field.key ? plain + ' · ' + field.key : plain
      pair(
        label,
        displayValue(field.field, field.before),
        displayValue(field.field, field.after),
        canRestore(change, field.field) ? field.field : undefined,
      )
    }
  }
  function updateView() {
    tools.hidden = list.hidden = !!selected
    detail.hidden = back.hidden = !selected
    refresh.hidden = !stale
    reveal.hidden = !selected?.revealId || !reference
    reveal.disabled = stale
    const activeChange = selected
    restore.hidden = !activeChange?.fields.some(({ field }) => canRestore(activeChange, field))
    updateRestoreButton()
    more.hidden = !!selected || visible.length <= limit
    if (selected) {
      renderDetail(selected)
      reveal.textContent = t(selected.after ? 'reveal' : 'revealParent')
    }
    const message = stale
      ? t('stale')
      : !reference
        ? t('noReference')
        : !changes.length
          ? t('unchanged')
          : selected
            ? ''
            : !visible.length
              ? t('empty')
              : t('tally')
                  .replace('{visible}', String(Math.min(limit, visible.length)))
                  .replace('{total}', String(changes.length))
    status.textContent = [stale ? '' : feedback, message].filter(Boolean).join(' ')
  }
  function reload() {
    current = engine.toJSON()
    savedVersion = options.getSavedDocumentVersion()
    reference = options.getSavedDocument()
    stale = false
    selected = undefined
    returnTo = undefined
    checked.clear()
    feedback = ''
    limit = pageSize
    names = new WeakMap()
    changes = reference ? comparePageDocuments(reference, current) : []
    renderList()
    updateView()
    viewport.scrollTop = 0
  }
  function notifyChange() {
    if (closed || stale || applying) return
    const latest = engine.toJSON()
    if (
      latest.root === current.root &&
      latest.meta === current.meta &&
      latest.stylesheets === current.stylesheets &&
      options.getSavedDocumentVersion() === savedVersion
    )
      return
    stale = true
    updateView()
  }
  function translate() {
    title.textContent = t('title')
    search.name.textContent = t('search')
    search.control.placeholder = t('placeholder')
    filter.name.textContent = t('filter')
    choices.forEach((choice, index) => {
      choice.textContent = t(filters[index]!)
    })
    refresh.textContent = t('refresh')
    back.textContent = t('back')
    more.textContent = t('more')
    cancel.textContent = t('close')
    names = new WeakMap()
    renderList()
    updateView()
  }
  function goBack() {
    selected = undefined
    checked.clear()
    updateView()
    viewport.scrollTop = listScroll
    if (returnTo?.isConnected) returnTo.focus({ preventScroll: true })
    else search.control.focus()
  }
  function filterChanged() {
    feedback = ''
    limit = pageSize
    renderList()
    updateView()
    viewport.scrollTop = 0
  }
  const unsubscribe = engine.subscribe((event) => {
    if (event.type === 'tree' || event.type === 'patch' || event.type === 'metadata') notifyChange()
  })
  const stopLocale = subscribeLocale(i18n, translate)
  function close(restore = true) {
    if (closed) return
    closed = true
    stopLocale()
    unsubscribe()
    dialog.close()
    dialog.remove()
    const trigger = options.trigger
    if (restore && trigger?.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
    options.onClose?.()
  }

  search.control.addEventListener('input', filterChanged)
  filter.control.addEventListener('change', filterChanged)
  refresh.addEventListener('click', () => {
    reload()
    search.control.focus()
  })
  back.addEventListener('click', goBack)
  more.addEventListener('click', () => {
    const prior = limit
    limit += pageSize
    renderList()
    updateView()
    list.children[prior]?.querySelector('button')?.focus()
  })
  reveal.addEventListener('click', () => {
    notifyChange()
    const id = selected?.revealId
    if (!id || stale) return
    close(false)
    options.onReveal(id)
  })
  restore.addEventListener('click', () => {
    notifyChange()
    const change = selected
    if (!change || !reference || !checked.size || stale || applying) return
    const count = checked.size
    const id = change.id
    let applied = false
    applying = true
    try {
      if (id === undefined) {
        const patch: PageMetadataPatch = {}
        for (const field of metadataFields) {
          if (checked.has(field)) Object.assign(patch, { [field]: reference.meta?.[field] })
        }
        applied = engine.updatePageMetadata?.(current.meta, patch) ?? false
      } else if (change.before) {
        const patch: Partial<Record<(typeof componentFields)[number], string>> = {}
        for (const field of componentFields)
          if (checked.has(field)) patch[field] = change.before.node[field]
        applied = engine.restoreComponentFields?.(current.root, id, patch) ?? false
      }
    } catch {
      applied = false
    } finally {
      applying = false
    }
    if (closed) return
    reload()
    feedback = applied
      ? t(count === 1 ? 'restoredOne' : 'restored').replace('{count}', String(count))
      : t('restoreFailed')
    selected = changes.find((entry) => entry.id === id)
    if (selected)
      returnTo = list.children[visible.indexOf(selected)]?.querySelector('button') ?? undefined
    updateView()
    if (selected) detailTitle.focus()
    else search.control.focus()
  })
  cancel.addEventListener('click', () => close())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (selected) goBack()
    else close()
  })
  reload()
  translate()
  mount.append(dialog)
  dialog.showModal()
  search.control.focus()
  return { close, notifyChange }
}
