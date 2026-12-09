import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import type { BlockInsertionAnchor, BlockPlacementPosition } from './block-placement.js'
import { createBlockPlacementControl } from './block-placement-control.js'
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
}

export type BlockInsertionChoice = string | BlockInsertionAnchor

export const blockTargetPickerStyles = `
.sigil-block-target-picker:not([hidden]) {display:grid;gap:10px;min-block-size:0;overflow:auto;}
.sigil-block-target-picker label {display:grid;gap:4px;min-inline-size:0;}
.sigil-block-target-picker .sigil-block-target-filter {display:flex;align-items:center;gap:8px;min-block-size:44px;}
.sigil-block-target-filter input {margin:0;accent-color:var(--sigil-color-accent,#4f46e5);}
.sigil-block-target-shortcuts:not([hidden]) {display:flex;align-items:center;flex-wrap:wrap;gap:6px;}
.sigil-block-target-shortcuts p {flex-basis:100%;margin:0;color:var(--bp-muted,inherit);overflow-wrap:anywhere;}
.sigil-block-recent-targets {min-inline-size:0;}
.sigil-block-recent-targets > summary {
  box-sizing:border-box;min-block-size:44px;padding:10px;cursor:pointer;
  border:1px solid var(--sigil-color-border-strong,#64748b);border-radius:6px;
}
.sigil-block-recent-targets > ul {display:grid;gap:8px;list-style:none;margin:8px 0 0;padding:0;}
.sigil-block-recent-targets button {
  inline-size:100%;min-block-size:44px;white-space:normal;overflow-wrap:anywhere;text-align:start;
}
.sigil-block-recent-targets :is(summary,button):focus-visible {
  outline:2px solid var(--sigil-color-focus,#4f46e5);outline-offset:-3px;
}
.sigil-block-target-picker input[type=search],.sigil-block-target-picker select[size] {
  box-sizing:border-box;width:100%;min-width:0;min-height:44px;padding:8px;color:inherit;
  background:transparent;border:1px solid var(--sigil-color-border-strong,#64748b);
  border-radius:5px;font:inherit;font-size:16px;
}
.sigil-block-target-picker select[size] {padding:4px;overflow:auto;}
.sigil-block-target-picker :is(select,input):focus-visible {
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
  const targetsLabel = doc.createElement('label')
  const targetsText = doc.createElement('span')
  const select = doc.createElement('select')
  select.id = 'sigil-block-targets-' + createId()
  search.setAttribute('aria-controls', select.id)
  filter.setAttribute('aria-controls', select.id)
  targetsLabel.append(targetsText, select)
  const status = doc.createElement('p')
  status.id = select.id + '-status'
  status.setAttribute('role', 'status')
  select.setAttribute('aria-describedby', status.id)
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
  detail.append(placement.el, order)
  const more = doc.createElement('button')
  const use = doc.createElement('button')
  more.type = use.type = 'button'
  use.hidden = true
  element.append(searchLabel, shortcuts, recent, filterLabel, targetsLabel, status, more, detail)
  const keyboard = createTransferSearch(use)
  const pageSize = 60
  let limit = pageSize
  let quick: BlockTargetShortcuts = {}
  let recentChoices: NonNullable<BlockTargetShortcuts['recent']> = []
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

  function update(searchChanged = false) {
    quick = options.quickTargets?.() ?? {}
    const active = doc.activeElement
    shortcuts.hidden = !quick.selection && !quick.pageEnd
    selectionPath.hidden = useSelection.hidden = !quick.selection
    usePageEnd.hidden = !quick.pageEnd
    selectionPath.textContent = quick.selection?.path ?? ''
    updateRecent(quick.recent ?? [])
    if (
      (active === useSelection && useSelection.hidden) ||
      (active === usePageEnd && usePageEnd.hidden)
    )
      search.focus()
    const previous = select.value
    const targets = options.searchTargets(search.value, filter.checked)
    const visible = targets.slice(0, limit)
    select.size = Math.max(2, Math.min(6, visible.length))
    select.replaceChildren(
      ...visible.map(({ id, path, label }) => {
        const option = doc.createElement('option')
        option.value = id
        option.textContent = label ?? path
        return option
      }),
    )
    select.disabled = !targets.length
    const match = visible.find(({ id }) => id === previous)
    if (!searchChanged && !match && selected) needsReselection = selected
    select.value = needsReselection ? '' : ((match ?? visible[0])?.id ?? '')
    renderPlacement()
    more.hidden = visible.length === targets.length
  }

  function renderPlacement(position?: BlockPlacementPosition, reselected = false) {
    const active = doc.activeElement
    const prior = (needsReselection ?? selected)?.anchor
    const sameAnchor = prior?.id === select.value ? prior : undefined
    const desired = position ?? sameAnchor?.position
    let target = select.value ? options.readTarget(select.value, desired) : undefined
    if (
      !reselected &&
      selected &&
      sameAnchor &&
      (!target ||
        target.anchor.anchorParent !== sameAnchor.anchorParent ||
        target.anchor.position !== desired)
    ) {
      needsReselection = selected
      select.selectedIndex = -1
      target = undefined
    }
    detail.hidden = use.disabled = !target
    if (!target) {
      selected = undefined
      const stale = needsReselection
      setText(
        status,
        stale
          ? t('changed').replace('{target}', () => stale.path)
          : t(select.value ? 'missing' : filter.checked ? 'containers_empty' : 'empty'),
      )
      if (active === placement.select || active === use || (active === select && select.disabled)) {
        ;(stale && !select.disabled ? select : search).focus({ preventScroll: true })
      }
      return
    }
    selected = {
      anchor: target.anchor,
      path: select.selectedOptions[0]?.textContent || target.parent,
    }
    needsReselection = undefined
    placement.refresh(target.positions, target.anchor.position)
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
    update(true)
  }
  keyboard.bind(search, select, use, updateSearch)
  select.addEventListener('change', () => renderPlacement(undefined, true))
  filter.addEventListener('change', updateSearch)
  more.addEventListener('click', () => {
    const firstNew = limit
    limit += pageSize
    update()
    if (!needsReselection && firstNew < select.options.length) select.selectedIndex = firstNew
    renderPlacement()
    select.focus()
  })
  function choose(target?: BlockInsertionChoice) {
    if (element.hidden || !target || keyboard.ignoreKey()) return
    if (options.chooseTarget(target)) return
    if (selected?.anchor === target) needsReselection = selected
    update()
    if (!needsReselection) status.textContent = t('missing')
    ;(needsReselection && !select.disabled ? select : search).focus()
  }
  use.addEventListener('click', () => choose(selected?.anchor))
  useSelection.addEventListener('click', () => choose(quick.selection?.id))
  usePageEnd.addEventListener('click', () => choose(quick.pageEnd))
  recent.addEventListener('keydown', (event) => {
    if (!recent.open || event.key !== 'Escape' || keyboard.ignoreKey() || event.isComposing) return
    event.preventDefault()
    event.stopPropagation()
    recent.open = false
    recentLabel.focus({ preventScroll: true })
  })

  return {
    element,
    search,
    use,
    render(active: boolean) {
      element.hidden = use.hidden = !active
      if (!active) {
        selected = undefined
        needsReselection = undefined
        recent.open = false
        return
      }
      searchText.textContent = t('search')
      search.placeholder = t('search_hint')
      filterText.data = t('containers')
      shortcuts.setAttribute('aria-label', t('shortcuts'))
      useSelection.textContent = t('selection')
      usePageEnd.textContent = t('page_end')
      recentLabel.textContent = t('recent')
      targetsText.textContent = t('matches')
      use.textContent = t('use')
      more.textContent = t('more')
      update()
    },
    destroy: keyboard.dispose,
  }
}
