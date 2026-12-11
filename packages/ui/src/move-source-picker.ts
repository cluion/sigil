import type { ComponentNode, I18n, ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'

const captions = {
  placement_preview: ['放置預覽', 'Placement preview'],
  incoming_move: ['移入 {count} 項', 'Move ({count})'],
  incoming_copy: ['加入副本（{count}）', 'Insert copies ({count})'],
  copy_count: ['副本份數', 'Number of copies'],
  copy_count_invalid: ['請輸入 1 到 {max} 的整數。', 'Enter a whole number from 1 to {max}.'],
  copy_count_summary: [
    '每份 {count} 個，共新增 {total} 個元件。每份使用相同文案。',
    '{count} per copy · {total} new components. Same text in every copy.',
  ],
  copy_count_one_per_copy: [
    '共新增 {total} 個元件。每份使用相同文案。',
    '{total} new components. Same text in every copy.',
  ],
  copy_count_confirm: ['建立 {count} 份副本', 'Create {count} copies'],
  repeat_failed: [
    '無法加入這批副本。請核對來源與目的地後再試一次。',
    'Could not place these copies. Check the source and destination, then try again.',
  ],
  search_before: ['搜尋插入參照元件', 'Search insertion anchors'],
  anchor_removed: [
    '「{name}」已從這個目的地移出。請重新選擇參照元件。',
    '“{name}” was removed from this destination. Choose an insertion anchor again.',
  ],
  no_before_matches: [
    '找不到相符的參照元件，請更換關鍵字。',
    'No matching anchors. Try another search.',
  ],
  reload_frames: [
    '這次移動會讓部分內嵌頁面重新載入，請先儲存其中的輸入內容。',
    'This move reloads some embedded pages. Save any entries in those pages before moving.',
  ],
  siblings: ['一起選取同層元件', 'Select siblings'],
  search_siblings: ['搜尋同層元件', 'Search siblings'],
  search_hint: ['名稱、ID 或內容摘錄', 'Name, ID, or excerpt'],
  more_siblings: ['顯示更多同層元件', 'Show more siblings'],
  selected: ['已選 {count} 個元件', '{count} components selected'],
  no_siblings: ['找不到符合的同層元件。', 'No matching siblings.'],
  keep_current: ['只保留目前元件', 'Keep only the current component'],
  select_matches: ['選取所有相符項目（{count}）', 'Select all matches ({count})'],
  clear_matches: ['取消相符勾選（{count}）', 'Deselect matches ({count})'],
  review_selected: ['只看已選（{count}）', 'Review selected ({count})'],
  back_to_siblings: ['返回同層清單', 'Back to siblings'],
  selected_list: ['已選元件', 'Selected components'],
  unavailable: ['已失效', 'Unavailable'],
  unavailable_excerpt: [
    '已失效 · 原選取內容：{excerpt}',
    'Unavailable · Previously selected: {excerpt}',
  ],
  prune_selection: ['移除失效項目（{count}）', 'Remove unavailable ({count})'],
  accept_parent: ['採用目前來源位置', 'Use current source location'],
  parent_changed: [
    '所選元件的來源位置已變更，請確認目前位置。',
    'The source location changed. Review the current location.',
  ],
  changed_sources: [
    '部分已選元件已無法使用，請重新選取或移除失效項目。',
    'Some selected components are no longer available. Review your selection or remove unavailable items.',
  ],
  locked_span: ['這個位置會跨越鎖定項目。', 'This position crosses a locked component.'],
  copy_target_unavailable: [
    '這個位置無法放入這批副本。請改選目的地。',
    'These copies do not fit here. Choose another destination.',
  ],
} as const

export function siblingText(doc: Document, i18n: I18n | undefined, key: keyof typeof captions) {
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  return uiText(i18n, 'move.' + key, captions[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
}

export function createMoveSourcePicker(
  doc: Document,
  prefix: string,
  ownerId: string,
  i18n: I18n | undefined,
  context: (node: ComponentNode, label: string) => readonly string[],
  toggle: (ids: readonly string[], checked: boolean) => void,
  reset: () => void,
) {
  const text = (key: keyof typeof captions) => siblingText(doc, i18n, key)
  const counted = (key: keyof typeof captions, count: number) =>
    text(key).replace('{count}', String(count))
  const element = doc.createElement('div')
  element.className = 'sigil-move-siblings'
  const expand = doc.createElement('button')
  expand.type = 'button'
  expand.setAttribute('aria-expanded', 'false')
  const body = doc.createElement('div')
  body.className = 'sigil-move-sibling-body'
  body.id = prefix + '-siblings'
  body.hidden = true
  expand.setAttribute('aria-controls', body.id)
  const label = doc.createElement('label')
  const caption = doc.createElement('span')
  const search = doc.createElement('input')
  search.type = 'search'
  search.className = 'sigil-input'
  label.append(caption, search)
  function button(className: string) {
    const el = doc.createElement('button')
    el.type = 'button'
    el.className = className
    return el
  }
  const shortcuts = doc.createElement('div')
  shortcuts.className = 'sigil-move-sibling-shortcuts'
  const selectMatches = button('sigil-move-select-matches')
  const clearMatches = button('sigil-move-clear-matches')
  const reviewCount = doc.createElement('span')
  reviewCount.className = 'sigil-move-review-count'
  reviewCount.id = prefix + '-review-count'
  const review = button('sigil-move-review-selected')
  shortcuts.append(selectMatches, clearMatches, reviewCount, review)
  const list = doc.createElement('div')
  list.className = 'sigil-move-sibling-list'
  list.id = prefix + '-source-list'
  review.setAttribute('aria-controls', list.id)
  list.setAttribute('role', 'group')
  const empty = doc.createElement('p')
  const more = button('sigil-move-more-siblings')
  const clear = button('sigil-move-reset-siblings')
  const actions = doc.createElement('div')
  actions.className = 'sigil-move-sibling-actions'
  actions.append(more, clear)
  body.append(label, shortcuts, list, empty, actions)
  element.append(expand, body)

  let choices: readonly ComponentNode[] = []
  let labels: ReadonlyMap<string, string> = new Map()
  let selected: ReadonlySet<string> = new Set()
  // Record only what the picker offered when the user chose a component.
  const snapshots = new Map<string, { name: string; detail?: string }>()
  const offeredDetails = new Map<string, string>()
  let reviewOnly = false
  let limit = 40
  let savedLimit = 40
  let savedScroll = 0
  let query = ''
  let composing = false
  let matches: string[] = []

  function renderRows(focused = doc.activeElement) {
    if (body.hidden || element.hidden) return
    const terms = query ? query.split(/\s+/) : []
    const prior =
      focused?.localName === 'input' && list.contains(focused)
        ? (focused as HTMLInputElement).value
        : null
    const priorIndex =
      prior !== null
        ? Array.from(list.querySelectorAll('input')).indexOf(focused as HTMLInputElement)
        : -1
    const rows = doc.createDocumentFragment()
    matches = []
    offeredDetails.clear()
    function addRow(id: string, name: string, detail?: string) {
      matches.push(id)
      if (matches.length > limit) return
      const row = doc.createElement('label')
      const check = doc.createElement('input')
      check.type = 'checkbox'
      check.value = id
      check.checked = selected.has(id)
      check.disabled = id === ownerId
      const title = doc.createElement('span')
      title.id = prefix + '-source-' + matches.length
      title.textContent = name
      check.setAttribute('aria-labelledby', title.id)
      row.append(check, title)
      if (detail) {
        const note = doc.createElement('small')
        note.className = 'sigil-move-sibling-detail'
        note.id = title.id + '-detail'
        note.textContent = detail
        check.setAttribute('aria-describedby', note.id)
        row.append(note)
      }
      rows.append(row)
    }
    for (const child of choices) {
      if (reviewOnly && !selected.has(child.id)) continue
      if ((reviewOnly || !terms.length) && matches.length >= limit) {
        matches.push(child.id)
        continue
      }
      const name = labels.get(child.id) ?? child.id
      const details = context(child, name)
      if (!reviewOnly && terms.length) {
        const value = [name, child.id, child.type, child.tagName, child.attributes?.id, ...details]
          .join(' ')
          .normalize('NFKC')
          .toLowerCase()
        if (!terms.every((term) => value.includes(term))) continue
      }
      const matchingDetail =
        !reviewOnly && terms.length
          ? details.find((line) => {
              const folded = line.normalize('NFKC').toLowerCase()
              return terms.some((term) => folded.includes(term))
            })
          : undefined
      const detail = matchingDetail ?? details[0]
      if (detail && !selected.has(child.id)) offeredDetails.set(child.id, detail)
      addRow(child.id, name, detail)
    }
    if (reviewOnly && selected.size > matches.length) {
      const available = new Set(matches)
      for (const id of selected) {
        if (available.has(id)) continue
        const snapshot = snapshots.get(id)
        const excerpt = snapshot?.detail
        const description = excerpt
          ? text('unavailable_excerpt').replace('{excerpt}', () => excerpt)
          : text('unavailable')
        addRow(id, snapshot?.name ?? id, description)
      }
    }
    const filtered = !reviewOnly && terms.length > 0
    const checked = filtered ? matches.filter((id) => selected.has(id)) : []
    const removableCount = checked.length - Number(checked.includes(ownerId))
    selectMatches.hidden = !filtered || checked.length === matches.length
    clearMatches.hidden = !filtered || !removableCount
    selectMatches.disabled = clearMatches.disabled = composing
    selectMatches.textContent = counted('select_matches', matches.length)
    clearMatches.textContent = counted('clear_matches', removableCount)
    review.hidden = !reviewOnly && selected.size < 2
    reviewCount.hidden = !reviewOnly
    reviewCount.textContent = counted('selected', selected.size)
    if (reviewOnly) review.setAttribute('aria-describedby', reviewCount.id)
    else review.removeAttribute('aria-describedby')
    review.textContent = reviewOnly
      ? text('back_to_siblings')
      : counted('review_selected', selected.size)
    shortcuts.hidden = selectMatches.hidden && clearMatches.hidden && review.hidden
    label.hidden = reviewOnly
    list.setAttribute('aria-label', text(reviewOnly ? 'selected_list' : 'siblings'))
    list.replaceChildren(rows)
    list.hidden = matches.length === 0
    empty.hidden = matches.length !== 0
    more.hidden = matches.length <= limit
    actions.hidden = more.hidden && clear.hidden
    if (prior !== null) {
      const displayed = Array.from(list.querySelectorAll('input'))
      const same = displayed.find((item) => item.value === prior && !item.disabled)
      // After unchecking in review, stay at the next editable row in document order.
      const neighbor =
        reviewOnly && !same
          ? (displayed.slice(priorIndex).find((item) => !item.disabled) ??
            displayed
              .slice(0, priorIndex)
              .reverse()
              .find((item) => !item.disabled))
          : undefined
      const nextFocus = same ?? neighbor ?? (reviewOnly ? review : search)
      nextFocus.focus({ preventScroll: true })
    } else if (
      (focused === selectMatches && selectMatches.hidden) ||
      (focused === clearMatches && clearMatches.hidden)
    ) {
      const nextFocus = [selectMatches, clearMatches, review].find((el) => !el.hidden) ?? search
      nextFocus.focus({ preventScroll: true })
    } else if (
      (focused === review && review.hidden) ||
      (focused === more && more.hidden) ||
      (focused === clear && clear.hidden)
    ) {
      const nextFocus = review.hidden ? search : review
      nextFocus.focus({ preventScroll: true })
    }
  }

  function toggleSources(ids: readonly string[], checked: boolean) {
    if (checked) {
      for (const id of ids) {
        if (!selected.has(id))
          snapshots.set(id, { name: labels.get(id) ?? id, detail: offeredDetails.get(id) })
      }
    }
    toggle(ids, checked)
  }
  list.addEventListener('change', (event) => {
    const input = event.target as HTMLInputElement | null
    if (input?.localName === 'input' && !input.disabled) toggleSources([input.value], input.checked)
  })
  selectMatches.addEventListener('click', () => {
    if (!composing && !selectMatches.hidden) toggleSources(matches, true)
  })
  clearMatches.addEventListener('click', () => {
    if (!composing && !clearMatches.hidden) toggle(matches, false)
  })
  review.addEventListener('click', () => {
    if (composing) return
    if (!reviewOnly) {
      savedScroll = list.scrollTop
      savedLimit = limit
    }
    reviewOnly = !reviewOnly
    limit = reviewOnly ? 40 : savedLimit
    renderRows()
    list.scrollTop = reviewOnly ? 0 : savedScroll
    if (review.hidden) search.focus({ preventScroll: true })
  })
  expand.addEventListener('click', () => {
    body.hidden = !body.hidden
    expand.setAttribute('aria-expanded', String(!body.hidden))
    renderRows()
  })
  function searchRows() {
    if (composing) return
    query = search.value.normalize('NFKC').trim().toLowerCase()
    limit = 40
    renderRows()
    list.scrollTop = 0
  }
  search.addEventListener('input', searchRows)
  search.addEventListener('compositionstart', () => {
    composing = true
    selectMatches.disabled = clearMatches.disabled = true
  })
  search.addEventListener('compositionend', () => {
    composing = false
    searchRows()
  })
  more.addEventListener('click', () => {
    const firstNew = list.childElementCount
    limit += 40
    renderRows()
    const next = Array.from(list.querySelectorAll('input'))
      .slice(firstNew)
      .find((check) => !check.disabled)
    const nextFocus = next ?? (reviewOnly ? review : search)
    nextFocus.focus()
  })
  clear.addEventListener('click', () => {
    if (reviewOnly) {
      reviewOnly = false
      limit = savedLimit
    }
    reset()
    if (!element.hidden) expand.focus()
  })

  return {
    element,
    isComposing: () => composing,
    focusReview() {
      if (body.hidden) expand.click()
      if (!reviewOnly && selected.size > 1) review.click()
      const target = reviewOnly ? review : search
      target.focus()
    },
    update(
      nodes: readonly ComponentNode[],
      names: ReadonlyMap<string, string>,
      ids: ReadonlySet<string>,
      available: boolean,
    ) {
      const focused = doc.activeElement
      choices = nodes
      labels = names
      selected = ids
      for (const id of snapshots.keys()) if (!ids.has(id)) snapshots.delete(id)
      element.hidden = !available || (nodes.length < 2 && ids.size < 2)
      expand.textContent = text('siblings')
      caption.textContent = text('search_siblings')
      search.placeholder = text('search_hint')
      more.textContent = text('more_siblings')
      clear.textContent = text('keep_current')
      clear.hidden = ids.size < 2
      empty.textContent = text('no_siblings')
      renderRows(focused)
    },
  }
}
