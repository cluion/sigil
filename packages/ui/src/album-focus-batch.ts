import { normalizeSearchText } from './search-excerpt.js'

export const albumFocusBatchLabels = {
  focus_batch: ['套用焦點到其他照片', 'Apply focus to other photos'],
  batch_source: ['{device} · {photo} · {position}', '{device} · {photo} · {position}'],
  batch_find: ['篩選目的照片', 'Filter destination photos'],
  batch_empty: [
    '目前沒有其他使用裁切且焦點不同的可編輯照片。',
    'No other editable photos use a crop with a different focus.',
  ],
  batch_no_match: ['找不到相符的照片。', 'No matching photos.'],
  batch_no_match_selection: [
    '找不到相符的照片，仍保留 {count} 張勾選。',
    'No matching photos. {count} selected photos kept.',
  ],
  batch_select: ['全選相符照片', 'Select matching photos'],
  batch_clear: ['取消全選', 'Clear selection'],
  batch_show_more: ['顯示更多照片', 'Show more photos'],
  batch_selected: ['已選 {count} 張照片', '{count} photos selected'],
  batch_add: ['加入焦點草稿', 'Add focus edits'],
  batch_back: ['返回焦點設定', 'Back to focus settings'],
  batch_saved: [
    '已將焦點加入 {count} 張照片的草稿。',
    'Added draft focus edits for {count} photos.',
  ],
} as const

export interface AlbumFocusDestination {
  id: string
  name: string
  index: number
  keywords: readonly string[]
  position: string
}

export const albumFocusBatchStyles = `
.sigil-album-focus-batch {grid-column:1/-1;display:grid;gap:6px;min-inline-size:0;}
.sigil-album-focus-fields:has(.sigil-album-focus-batch:not([hidden])) > :not(.sigil-album-focus-batch),
.sigil-album-layout-dialog:has(.sigil-album-focus-batch:not([hidden])) .sigil-album-crop-grip {display:none;}
.sigil-album-focus-batch h3 {font-size:1rem;margin:0;}
.sigil-album-focus-batch > label {display:grid;gap:2px;}
.sigil-album-focus-batch input[type=search] {border:1px solid var(--album-edge);border-radius:6px;padding:5px 8px;background:var(--album-paper);color:var(--album-ink);font:16px/1.4 var(--sigil-font-sans,system-ui,sans-serif);}
.sigil-album-focus-batch ul {display:grid;gap:4px;max-block-size:min(32dvh,16rem);margin:0;padding:2px 4px;list-style:none;overflow:auto;overscroll-behavior:contain;}
.sigil-album-focus-batch li label {display:grid;grid-template-columns:22px minmax(0,1fr);gap:8px;align-items:center;min-height:44px;box-sizing:border-box;padding:4px 6px;border:1px solid var(--album-edge);border-radius:6px;cursor:pointer;overflow-wrap:anywhere;}
.sigil-album-focus-batch li label:has(input:checked) {background:var(--album-fill);border-color:var(--album-accent);}
.sigil-album-focus-batch li input {inline-size:17px;block-size:17px;}
.sigil-album-focus-batch li small {display:block;color:var(--album-muted);font-size:.86rem;}
.sigil-album-focus-batch-actions {display:flex;flex-wrap:wrap;gap:6px;}
.sigil-album-focus-batch-actions:last-child {justify-content:space-between;}
.sigil-album-focus-batch-actions:last-child > button:last-child:enabled {background:var(--album-accent);border-color:transparent;color:var(--album-on-accent);font-weight:650;}
`

type Copy = keyof typeof albumFocusBatchLabels | 'review_transition'

export function createAlbumFocusBatch({
  doc,
  labelId,
  signal,
  t,
  onBack,
  onApply,
}: {
  doc: Document
  labelId: string
  signal: AbortSignal
  t: (key: Copy) => string
  onBack(): void
  onApply(ids: ReadonlySet<string>): void
}) {
  const el = doc.createElement('section')
  el.className = 'sigil-album-focus-batch'
  el.hidden = true
  const title = doc.createElement('h3')
  title.id = labelId
  el.setAttribute('aria-labelledby', title.id)
  const source = doc.createElement('p')
  const filter = doc.createElement('label')
  const filterTitle = doc.createElement('span')
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  filter.append(filterTitle, search)
  const actions = doc.createElement('div')
  actions.className = 'sigil-album-focus-batch-actions'
  const list = doc.createElement('ul')
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const end = doc.createElement('div')
  end.className = 'sigil-album-focus-batch-actions'
  let selected = new Set<string>()
  let entries: AlbumFocusDestination[] = []
  let matches: AlbumFocusDestination[] = []
  let position = ''
  let shown = 12
  let composing = false

  function button(parent: HTMLElement, handler: () => void) {
    const control = doc.createElement('button')
    control.type = 'button'
    control.addEventListener('click', handler, { signal })
    parent.append(control)
    return control
  }
  const select = button(actions, () => {
    for (const item of matches) selected.add(item.id)
    renderRows()
    clear.focus()
  })
  const clear = button(actions, () => {
    selected.clear()
    renderRows()
    const next = select.disabled ? search : select
    next.focus()
  })
  const more = button(el, () => {
    const start = shown
    shown += 12
    appendRows(matches.slice(start, shown))
    more.hidden = matches.length <= shown
    list.children[start]?.querySelector('input')?.focus()
  })
  const back = button(end, onBack)
  const apply = button(end, () => {
    if (selected.size) onApply(selected)
  })
  el.prepend(title, source, filter, actions, list)
  el.append(status, end)

  function appendRows(rows: readonly AlbumFocusDestination[]) {
    for (const item of rows) {
      const row = doc.createElement('li')
      const label = doc.createElement('label')
      const check = doc.createElement('input')
      check.type = 'checkbox'
      check.checked = selected.has(item.id)
      const copy = doc.createElement('span')
      const name = doc.createElement('strong')
      name.textContent = `${item.index + 1}. ${item.name}`
      const transition = doc.createElement('small')
      transition.textContent = t('review_transition').replace(/\{(before|after)\}/g, (_, key) =>
        key === 'before' ? item.position : position,
      )
      copy.append(name, transition)
      label.append(check, copy)
      check.addEventListener('change', () => {
        if (check.checked) selected.add(item.id)
        else selected.delete(item.id)
        updateCount()
      })
      row.append(label)
      list.append(row)
    }
  }
  function updateCount() {
    select.disabled = !matches.some((entry) => !selected.has(entry.id))
    clear.disabled = !selected.size
    apply.disabled = !selected.size
    const message = !entries.length
      ? t('batch_empty')
      : !matches.length
        ? t(selected.size ? 'batch_no_match_selection' : 'batch_no_match').replace(
            '{count}',
            String(selected.size),
          )
        : t('batch_selected').replace('{count}', String(selected.size))
    if (status.textContent !== message) status.textContent = message
  }
  function renderRows() {
    const query = normalizeSearchText(search.value)
    const ordinal = /^#(\d+)$/.exec(query)?.[1]
    matches = !query
      ? entries
      : entries.filter((item) =>
          ordinal !== undefined
            ? item.index + 1 === Number(ordinal)
            : item.keywords.some((text) => text.includes(query)),
        )
    list.replaceChildren()
    appendRows(matches.slice(0, shown))
    list.hidden = !matches.length
    more.hidden = matches.length <= shown
    updateCount()
  }
  function filterRows() {
    shown = 12
    renderRows()
    list.scrollTop = 0
  }
  search.addEventListener(
    'input',
    () => {
      if (!composing) filterRows()
    },
    { signal },
  )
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
      filterRows()
    },
    { signal },
  )

  return {
    el,
    open(rows: AlbumFocusDestination[], label: string, focus: string) {
      entries = rows
      selected = new Set()
      position = focus
      search.value = ''
      el.hidden = false
      source.textContent = label
      filterRows()
      search.focus()
    },
    close() {
      if (el.hidden) return false
      el.hidden = true
      entries = matches = []
      selected.clear()
      list.replaceChildren()
      return true
    },
    translate() {
      title.textContent = t('focus_batch')
      filterTitle.textContent = t('batch_find')
      select.textContent = t('batch_select')
      clear.textContent = t('batch_clear')
      more.textContent = t('batch_show_more')
      back.textContent = t('batch_back')
      apply.textContent = t('batch_add')
      if (!el.hidden) renderRows()
    },
  }
}
