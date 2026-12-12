import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import type { BlockInsertionAnchor, BlockPlacementPosition } from './block-placement.js'
import { createBlockPlacementControl } from './block-placement-control.js'
import { sameInsertionAnchor } from './block-target-session.js'
import { uiText } from './i18n.js'
import { createTransferSearch } from './transfer-search.js'

const labels = {
  search: ['搜尋圖層', 'Search layers'],
  search_hint: ['圖層名稱、標題或文案摘錄', 'Layer name, heading, or excerpt'],
  containers: ['只看可插入的容器', 'Containers only'],
  shortcuts: ['快速選擇插入目標', 'Quick insertion targets'],
  selection: ['使用畫布選取', 'Use selection'],
  page_end: ['選擇頁尾', 'Use page end'],
  recent: ['最近插入位置', 'Recent insertion positions'],
  saved: ['已儲存的插入位置', 'Saved insertion positions'],
  save: ['儲存這個位置', 'Save this position'],
  remove: ['移除', 'Remove'],
  remove_saved: ['移除已儲存的位置「{position}」', 'Remove saved position {position}'],
  saved_unavailable: ['位置已變更或無法使用', 'Position changed or unavailable'],
  matches: ['符合的插入目標', 'Matching insertion targets'],
  empty: ['找不到可用圖層。試試其他搜尋詞。', 'No matching layers. Try a different search.'],
  containers_empty: [
    '找不到符合的容器。可調整搜尋或取消容器篩選。',
    'No matching containers. Change the search or clear the container filter.',
  ],
  missing: [
    '這個目標已無法使用，請選擇其他圖層。',
    'This target is unavailable. Choose another layer.',
  ],
  changed: [
    '「{target}」的插入位置已變更或無法使用。請重新選擇圖層。',
    'The insertion position for “{target}” changed or is unavailable. Select a layer again.',
  ],
  more: ['顯示更多圖層', 'Show more layers'],
  use: ['使用此目標', 'Use this target'],
  within: ['在「{parent}」內', 'Inside {parent}'],
  incoming: ['新增內容', 'New content'],
  start: ['開頭', 'Start'],
  end: ['結尾', 'End'],
} as const

export interface BlockInsertionTarget {
  id: string
  path: string
  label?: string
  excerpt?: string
}

export interface BlockTargetDetails {
  anchor: BlockInsertionAnchor
  positions: readonly BlockPlacementPosition[]
  parent: string
  previous?: string
  next?: string
}

export interface BlockTargetShortcuts {
  selection?: BlockInsertionTarget
  pageEnd?: string
  recent?: readonly (BlockInsertionAnchor & { label: string })[]
  saved?: {
    entries: readonly (BlockInsertionAnchor & { label: string; available: boolean })[]
    toggle(anchor: BlockInsertionAnchor): boolean
  }
}

export type BlockInsertionChoice = string | BlockInsertionAnchor

export const blockTargetPickerStyles = `
.sigil-block-target-picker:not([hidden]) {display:grid;gap:10px;min-block-size:0;overflow:auto;}
.sigil-block-target-picker label {display:grid;gap:4px;min-inline-size:0;}
.sigil-block-target-picker .sigil-block-target-filter {display:flex;align-items:center;gap:8px;min-block-size:44px;}
.sigil-block-target-filter input {margin:0;accent-color:var(--sigil-color-accent,#4f46e5);}
.sigil-block-target-shortcuts:not([hidden]) {display:flex;align-items:center;flex-wrap:wrap;gap:6px;}
.sigil-block-target-shortcuts p {flex-basis:100%;margin:0;color:var(--bp-muted,inherit);overflow-wrap:anywhere;}
:is(.sigil-block-recent-targets,.sigil-block-saved-targets) {min-inline-size:0;}
:is(.sigil-block-recent-targets,.sigil-block-saved-targets) > summary {
  box-sizing:border-box;min-block-size:44px;padding:10px;cursor:pointer;
  border:1px solid var(--sigil-color-border-strong,#64748b);border-radius:6px;
}
:is(.sigil-block-recent-targets,.sigil-block-saved-targets) > ul {display:grid;gap:8px;list-style:none;margin:8px 0 0;padding:0;}
.sigil-block-recent-targets button {
  inline-size:100%;min-block-size:44px;white-space:normal;overflow-wrap:anywhere;text-align:start;
}
:is(.sigil-block-recent-targets,.sigil-block-saved-targets) :is(summary,button):focus-visible {
  outline:2px solid var(--sigil-color-focus,#4f46e5);outline-offset:-3px;
}
.sigil-block-saved-targets li {display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;align-items:start;}
.sigil-block-saved-targets li > :first-child {justify-self:stretch;min-width:0;text-align:start;overflow-wrap:anywhere;white-space:normal;}
.sigil-block-saved-targets button,.sigil-block-target-details button[aria-pressed] {min-block-size:44px;}
.sigil-block-saved-targets li small {display:block;color:var(--bp-muted,inherit);}
.sigil-block-target-details button[aria-pressed=true] {border-color:var(--sigil-color-accent,#4f46e5);font-weight:700;}
.sigil-block-target-picker input[type=search] {
  box-sizing:border-box;width:100%;min-width:0;min-height:44px;padding:8px;color:inherit;
  background:transparent;border:1px solid var(--sigil-color-border-strong,#64748b);
  border-radius:5px;font:inherit;font-size:16px;
}
.sigil-block-target-picker input[type=search]::placeholder {color:var(--bp-muted,#475569);opacity:1;}
.sigil-block-target-results {display:grid;gap:4px;min-inline-size:0;}
.sigil-block-target-results[hidden] {display:none;}
.sigil-block-target-list {
  box-sizing:border-box;min-inline-size:0;max-block-size:min(15rem,35dvh);overflow:auto;
  overscroll-behavior:contain;border:1px solid var(--sigil-color-border-strong,#64748b);border-radius:6px;
}
.sigil-block-target-list [role=option] {
  box-sizing:border-box;display:grid;align-content:center;gap:2px;min-block-size:44px;
  padding:6px 9px;border-inline-start:3px solid transparent;overflow-wrap:anywhere;cursor:pointer;
}
.sigil-block-target-list [role=option] + [role=option] {border-block-start:1px solid var(--sigil-color-border,#64748b);}
.sigil-block-target-list [role=option][aria-selected=true] {
  background:var(--sigil-color-accent-soft,#4f46e527);
  border-inline-start-color:var(--sigil-color-accent,#818cf8);
}
.sigil-block-target-list small {color:var(--bp-muted,inherit);font-size:.875em;}
.sigil-block-target-picker :is(select,input,.sigil-block-target-list):focus-visible {
  outline:2px solid var(--sigil-color-focus,#4f46e5);outline-offset:-3px;
}
.sigil-block-target-picker [role=status] {color:var(--bp-muted,inherit);margin:0;}
.sigil-block-target-picker [role=status]:empty {display:none;}
.sigil-block-target-details:not([hidden]) {
  display:grid;gap:8px;padding:10px;min-inline-size:0;border:1px solid var(--sigil-color-border-strong,#64748b);border-radius:6px;
}
.sigil-block-target-details p {margin:0;overflow-wrap:anywhere;color:var(--bp-muted,inherit);}
.sigil-block-target-details strong {color:var(--sigil-color-text,inherit);}
.sigil-block-target-picker button {justify-self:start;}
`

export function createBlockTargetPicker(options: {
  document: Document
  i18n?: I18n
  searchTargets(query: string, containersOnly: boolean): readonly BlockInsertionTarget[]
  readTarget(id: string, position?: BlockPlacementPosition): BlockTargetDetails | undefined
  quickTargets?(): BlockTargetShortcuts
  chooseTarget(target: BlockInsertionChoice): boolean
}) {
  const { document: doc, i18n } = options
  const element = doc.createElement('div')
  element.className = 'sigil-block-target-picker'
  element.hidden = true
  const searchLabel = doc.createElement('label')
  const searchText = doc.createElement('span')
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  searchLabel.append(searchText, search)
  const filterLabel = doc.createElement('label')
  filterLabel.className = 'sigil-block-target-filter'
  const filter = doc.createElement('input')
  filter.type = 'checkbox'
  const filterText = doc.createTextNode('')
  filterLabel.append(filter, filterText)
  const shortcuts = doc.createElement('div')
  shortcuts.className = 'sigil-block-target-shortcuts'
  shortcuts.setAttribute('role', 'group')
  const useSelection = doc.createElement('button')
  const usePageEnd = doc.createElement('button')
  useSelection.type = usePageEnd.type = 'button'
  const selectionPath = doc.createElement('p')
  selectionPath.id = 'sigil-block-target-selection-' + createId()
  useSelection.setAttribute('aria-describedby', selectionPath.id)
  shortcuts.append(useSelection, usePageEnd, selectionPath)
  const recent = doc.createElement('details')
  recent.className = 'sigil-block-recent-targets'
  recent.hidden = true
  const recentLabel = doc.createElement('summary')
  const recentList = doc.createElement('ul')
  recent.append(recentLabel, recentList)
  const saved = doc.createElement('details')
  saved.className = 'sigil-block-saved-targets'
  saved.hidden = true
  const savedLabel = doc.createElement('summary')
  const savedList = doc.createElement('ul')
  saved.append(savedLabel, savedList)
  const results = doc.createElement('div')
  results.className = 'sigil-block-target-results'
  const targetsText = doc.createElement('span')
  const list = doc.createElement('div')
  list.className = 'sigil-block-target-list'
  list.id = 'sigil-block-targets-' + createId()
  list.setAttribute('role', 'listbox')
  list.tabIndex = 0
  targetsText.id = list.id + '-label'
  list.setAttribute('aria-labelledby', targetsText.id)
  search.setAttribute('aria-controls', list.id)
  filter.setAttribute('aria-controls', list.id)
  results.append(targetsText, list)
  const status = doc.createElement('p')
  status.id = list.id + '-status'
  status.setAttribute('role', 'status')
  list.setAttribute('aria-describedby', status.id)
  const detail = doc.createElement('div')
  detail.className = 'sigil-block-target-details'
  const placement = createBlockPlacementControl({
    document: doc,
    i18n,
    relativeToTarget: true,
    onChange: renderPlacement,
  })
  const order = doc.createElement('div')
  order.setAttribute('aria-live', 'polite')
  order.setAttribute('aria-atomic', 'true')
  const parent = doc.createElement('p')
  const sequence = doc.createElement('p')
  const previous = doc.createTextNode('')
  const incoming = doc.createElement('strong')
  const next = doc.createTextNode('')
  sequence.append(previous, incoming, next)
  order.append(parent, sequence)
  const save = doc.createElement('button')
  save.type = 'button'
  save.hidden = true
  detail.append(placement.el, order, save)
  const more = doc.createElement('button')
  const use = doc.createElement('button')
  more.type = use.type = 'button'
  use.hidden = true
  element.append(searchLabel, shortcuts, saved, recent, filterLabel, results, status, more, detail)
  const keyboard = createTransferSearch(use)
  const pageSize = 60
  let limit = pageSize
  let quick: BlockTargetShortcuts = {}
  let recentChoices: NonNullable<BlockTargetShortcuts['recent']> = []
  let savedListKey = ''
  let visibleTargets: readonly BlockInsertionTarget[] = []
  let selectedId: string | undefined
  type Selection = { anchor: BlockInsertionAnchor; path: string }
  let selected: Selection | undefined
  let needsReselection: Selection | undefined

  function t(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'blocks.target_' + key, labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }

  function setText(node: HTMLElement | Text, value: string) {
    if (node.textContent !== value) node.textContent = value
  }

  function updateRecent(choices: NonNullable<BlockTargetShortcuts['recent']>) {
    const hadFocus = recent.contains(doc.activeElement)
    recent.hidden = !choices.length
    if (recent.hidden) recent.open = false
    if (
      choices.length === recentChoices.length &&
      choices.every(({ id, anchorParent, position, label }, index) => {
        const previous = recentChoices[index]
        return (
          previous?.id === id &&
          previous.anchorParent === anchorParent &&
          previous.position === position &&
          previous.label === label
        )
      })
    )
      return
    recentChoices = choices
    recentList.replaceChildren(
      ...choices.map((target) => {
        const item = doc.createElement('li')
        const button = doc.createElement('button')
        button.type = 'button'
        button.textContent = target.label
        button.addEventListener('click', () => choose(target))
        item.append(button)
        return item
      }),
    )
    if (hadFocus) (recent.hidden ? search : recentLabel).focus({ preventScroll: true })
  }

  function updateSaved() {
    const entries = quick.saved?.entries ?? []
    const unavailable = t('saved_unavailable')
    const removeLabel = t('remove_saved')
    const key = JSON.stringify([entries, unavailable, removeLabel, t('remove')])
    saved.hidden = !entries.length
    if (saved.hidden) saved.open = false
    if (key === savedListKey) return
    savedListKey = key
    const hadFocus = savedList.contains(doc.activeElement)
    savedList.replaceChildren(
      ...entries.map((target) => {
        const item = doc.createElement('li')
        if (target.available) {
          const useSaved = doc.createElement('button')
          useSaved.type = 'button'
          useSaved.textContent = target.label
          useSaved.addEventListener('click', () => choose(target))
          item.append(useSaved)
        } else {
          const label = doc.createElement('span')
          const notice = doc.createElement('small')
          notice.textContent = unavailable
          label.append(target.label, notice)
          item.append(label)
        }
        const remove = doc.createElement('button')
        remove.type = 'button'
        remove.textContent = t('remove')
        remove.setAttribute(
          'aria-label',
          removeLabel.replace('{position}', () => target.label),
        )
        remove.addEventListener('click', () => {
          if (toggleSaved(target)) (saved.hidden ? search : savedLabel).focus()
        })
        item.append(remove)
        return item
      }),
    )
    if (hadFocus) (saved.hidden ? search : savedLabel).focus({ preventScroll: true })
  }

  function update(searchChanged = false) {
    quick = options.quickTargets?.() ?? {}
    const active = doc.activeElement
    shortcuts.hidden = !quick.selection && !quick.pageEnd
    selectionPath.hidden = useSelection.hidden = !quick.selection
    usePageEnd.hidden = !quick.pageEnd
    selectionPath.textContent = quick.selection?.path ?? ''
    updateRecent(quick.recent ?? [])
    updateSaved()
    if (
      (active === useSelection && useSelection.hidden) ||
      (active === usePageEnd && usePageEnd.hidden)
    )
      search.focus()
    const targets = options.searchTargets(search.value, filter.checked)
    visibleTargets = targets.slice(0, limit)
    results.hidden = !visibleTargets.length
    list.replaceChildren(...visibleTargets.map(renderOption))
    const match = visibleTargets.find(({ id }) => id === selectedId)
    if (!searchChanged && !match && selected) needsReselection = selected
    selectedId = needsReselection ? undefined : (match ?? visibleTargets[0])?.id
    renderPlacement()
    more.hidden = visibleTargets.length === targets.length
  }

  function renderOption({ id, path, label, excerpt }: BlockInsertionTarget, index: number) {
    const option = doc.createElement('div')
    option.id = list.id + '-' + index
    option.dataset.targetId = id
    option.setAttribute('role', 'option')
    const title = doc.createElement('span')
    title.textContent = excerpt ?? label ?? path
    option.append(title)
    if (title.textContent !== path) {
      const context = doc.createElement('small')
      context.textContent = path
      option.append(context)
    }
    option.addEventListener('click', () => {
      selectedId = id
      renderPlacement(undefined, true)
      list.focus({ preventScroll: true })
    })
    return option
  }

  function updateListSelection() {
    let active: HTMLElement | undefined
    for (const option of list.children as HTMLCollectionOf<HTMLElement>) {
      const selected = option.dataset.targetId === selectedId
      option.setAttribute('aria-selected', String(selected))
      if (selected) active = option
    }
    if (active) {
      list.setAttribute('aria-activedescendant', active.id)
      const top = list.getBoundingClientRect().top + list.clientTop
      const bottom = top + list.clientHeight
      const rect = active.getBoundingClientRect()
      if (rect.top < top || rect.top >= bottom) list.scrollTop += rect.top - top
      else if (rect.height <= list.clientHeight && rect.bottom > bottom)
        list.scrollTop += rect.bottom - bottom
    } else list.removeAttribute('aria-activedescendant')
  }

  function renderPlacement(position?: BlockPlacementPosition, reselected = false) {
    const active = doc.activeElement
    const prior = (needsReselection ?? selected)?.anchor
    const sameAnchor = prior?.id === selectedId ? prior : undefined
    const desired = position ?? sameAnchor?.position
    let target = selectedId ? options.readTarget(selectedId, desired) : undefined
    if (
      !reselected &&
      selected &&
      sameAnchor &&
      (!target ||
        target.anchor.anchorParent !== sameAnchor.anchorParent ||
        target.anchor.position !== desired)
    ) {
      needsReselection = selected
      selectedId = undefined
      target = undefined
    }
    updateListSelection()
    detail.hidden = use.disabled = !target
    if (!target) {
      selected = undefined
      const stale = needsReselection
      setText(
        status,
        stale
          ? t('changed').replace('{target}', () => stale.path)
          : t(selectedId ? 'missing' : filter.checked ? 'containers_empty' : 'empty'),
      )
      if (
        active === placement.select ||
        active === save ||
        active === use ||
        (active === list && results.hidden)
      ) {
        ;(stale && !results.hidden ? list : search).focus({ preventScroll: true })
      }
      return
    }
    selected = {
      anchor: target.anchor,
      path: visibleTargets.find(({ id }) => id === selectedId)?.path ?? target.parent,
    }
    needsReselection = undefined
    placement.refresh(target.positions, target.anchor.position)
    save.hidden = !quick.saved
    save.setAttribute(
      'aria-pressed',
      String(!!quick.saved?.entries.some((entry) => sameInsertionAnchor(entry, target.anchor))),
    )
    setText(
      parent,
      t('within').replace('{parent}', () => target.parent),
    )
    setText(previous, (target.previous ?? t('start')) + ' → ')
    setText(incoming, t('incoming'))
    setText(next, ' → ' + (target.next ?? t('end')))
    status.textContent = ''
  }

  function updateSearch() {
    limit = pageSize
    list.scrollTop = 0
    update(true)
  }
  keyboard.bind(
    search,
    {
      get value() {
        return selectedId ?? ''
      },
      get disabled() {
        return results.hidden
      },
      focus: () => list.focus(),
    },
    use,
    updateSearch,
  )
  list.addEventListener('keydown', (event) => {
    if (
      keyboard.ignoreKey(event) ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return
    const index = visibleTargets.findIndex(({ id }) => id === selectedId)
    let next: number
    switch (event.key) {
      case 'ArrowDown':
        next = Math.min(visibleTargets.length - 1, index + 1)
        break
      case 'ArrowUp':
        next = index < 0 ? visibleTargets.length - 1 : Math.max(0, index - 1)
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = visibleTargets.length - 1
        break
      case 'Enter':
      case ' ':
        next = Math.max(0, index)
        break
      default:
        return
    }
    event.preventDefault()
    const target = visibleTargets[next]
    if (!target) return
    if (selectedId !== target.id) {
      selectedId = target.id
      renderPlacement(undefined, true)
    }
    if (event.key === 'Enter' && !event.repeat && !use.disabled) use.focus()
  })
  filter.addEventListener('change', updateSearch)
  more.addEventListener('click', () => {
    const firstNew = limit
    limit += pageSize
    update()
    if (!needsReselection && visibleTargets[firstNew]) selectedId = visibleTargets[firstNew].id
    renderPlacement()
    list.focus()
  })
  function choose(target?: BlockInsertionChoice) {
    if (element.hidden || !target || keyboard.ignoreKey()) return
    if (options.chooseTarget(target)) return
    if (selected?.anchor === target) needsReselection = selected
    update()
    if (!needsReselection) status.textContent = t('missing')
    ;(needsReselection && !results.hidden ? list : search).focus()
  }
  function toggleSaved(anchor: BlockInsertionAnchor) {
    if (element.hidden || !quick.saved?.toggle(anchor)) return false
    update()
    return true
  }
  save.addEventListener('click', () => {
    if (selected) toggleSaved(selected.anchor)
  })
  use.addEventListener('click', () => choose(selected?.anchor))
  useSelection.addEventListener('click', () => choose(quick.selection?.id))
  usePageEnd.addEventListener('click', () => choose(quick.pageEnd))
  for (const [disclosure, summary] of [
    [recent, recentLabel],
    [saved, savedLabel],
  ] as const) {
    disclosure.addEventListener('keydown', (event) => {
      if (!disclosure.open || event.key !== 'Escape' || keyboard.ignoreKey() || event.isComposing)
        return
      event.preventDefault()
      event.stopPropagation()
      disclosure.open = false
      summary.focus({ preventScroll: true })
    })
  }

  return {
    element,
    search,
    use,
    render(active: boolean) {
      element.hidden = use.hidden = !active
      if (!active) {
        selected = undefined
        selectedId = undefined
        needsReselection = undefined
        recent.open = false
        saved.open = false
        return
      }
      searchText.textContent = t('search')
      search.placeholder = t('search_hint')
      filterText.data = t('containers')
      shortcuts.setAttribute('aria-label', t('shortcuts'))
      useSelection.textContent = t('selection')
      usePageEnd.textContent = t('page_end')
      recentLabel.textContent = t('recent')
      savedLabel.textContent = t('saved')
      save.textContent = t('save')
      targetsText.textContent = t('matches')
      use.textContent = t('use')
      more.textContent = t('more')
      update()
    },
    destroy: keyboard.dispose,
  }
}
