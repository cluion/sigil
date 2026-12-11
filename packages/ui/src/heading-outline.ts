import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type Patch,
  type ResponsiveDevice,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { pageDevices } from './component-path.js'
import { attribute } from './link-destination.js'
import { resolveLinkFragment } from './link-fragment.js'
import {
  authoredHeadingTitle,
  headingTextPart,
  hiddenHeadingContent,
  visibleSectionDevices,
} from './layer-section.js'
import { deviceLabel } from './style-device.js'

const PAGE_SIZE = 40
const NEARBY_HEADINGS = 5

export interface HeadingOutlineReorderRequest {
  id: string
  device?: ResponsiveDevice
  trigger: HTMLButtonElement
  restoreFocus(): void
}

interface OutlineOptions {
  document?: Document
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  onReviewHeadingLevels?: (trigger: HTMLButtonElement) => void
  onInsertTableOfContents?: (trigger: HTMLButtonElement) => void
  onReorderHeading?: (request: HeadingOutlineReorderRequest) => boolean
  deviceScope?: boolean
  onActivate: (id: string, device?: ResponsiveDevice) => void
}

interface Heading {
  id: string
  level: number
  title: string
  position: number
  branchEnd: number
  container?: string
  context: string
  contextKey: string
  devices: readonly ResponsiveDevice[]
  anchor?: string
  repeated?: boolean
  occurrence?: number
}

function indexHeadings(
  root: ComponentNode,
  richText?: OutlineOptions['richText'],
  device?: ResponsiveDevice,
) {
  const headings: Heading[] = []
  const titleSources = new Set<string>()
  const contextSources = new Set<string>()

  function visit(
    node: ComponentNode,
    parentText?: string[],
    inherited = pageDevices,
    container?: string,
  ): void {
    if (hiddenHeadingContent(node)) return
    const visible = visibleSectionDevices(node, inherited)
    if (!visible.length) return
    const tag = node.tagName?.toLowerCase()
    const level = tag?.match(/^h([1-6])$/)?.[1]
    // A host resolver may switch an existing heading or branch into rich text after an edit.
    if (level || parentText || (richText && node.children?.length)) titleSources.add(node.id)
    if (
      node.shortcode ||
      node.type === 'shortcode' ||
      node.type === 'rich-text' ||
      richText?.supports(node)
    )
      return

    const firstHeading = headings.length
    const entry: Heading | undefined = level
      ? {
          id: node.id,
          level: Number(level),
          title: '',
          position: firstHeading,
          branchEnd: 0,
          container,
          context: '',
          contextKey: '',
          devices: visible,
          anchor: attribute(node, 'id'),
        }
      : undefined
    if (entry) headings.push(entry)
    const namedContainer =
      !entry && node !== root && node.children?.length
        ? node.name?.trim() || attribute(node, 'aria-label')?.trim()
        : undefined
    const text: string[] | undefined = entry ? [] : parentText
    if (text) text.push(headingTextPart(node, tag))
    for (const child of node.children ?? [])
      visit(child, text, visible, namedContainer || container)
    if (entry && text) {
      const content = text.join('')
      parentText?.push(content)
      entry.title = authoredHeadingTitle(node, content)
    } else if (node !== root && headings.length > firstHeading) contextSources.add(node.id)
  }

  visit(root, undefined, device ? [device] : pageDevices)
  const parents: Heading[] = []
  const groups = new Map<string, Heading[]>()
  for (const heading of headings) {
    while (parents.length && parents.at(-1)!.level >= heading.level)
      parents.pop()!.branchEnd = heading.position
    const title = fold(heading.title)
    const trail = parents.map((parent) => parent.title)
    if (heading.container) trail.push(heading.container)
    const seen = new Set([title, ''])
    heading.context = trail
      .filter((part) => {
        const key = fold(part)
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      .join(' › ')
    heading.contextKey = fold(heading.context)
    const group = groups.get(title)
    if (group) group.push(heading)
    else groups.set(title, [heading])
    heading.branchEnd = headings.length
    parents.push(heading)
  }

  for (const group of groups.values()) {
    if (group.length < 2) continue
    const places = new Map<string, Heading[]>()
    for (const heading of group) {
      heading.repeated = true
      const key = `H${heading.level} ${heading.contextKey}`
      const place = places.get(key)
      if (place) place.push(heading)
      else places.set(key, [heading])
    }
    for (const place of places.values()) {
      if (place.length < 2) continue
      place.forEach((heading, position) => {
        heading.occurrence = position + 1
      })
    }
  }
  return { rootId: root.id, headings, titleSources, contextSources }
}

function expandedHeadings(headings: Heading[], collapsed: ReadonlySet<string>): Heading[] {
  if (!collapsed.size) return headings
  const visible: Heading[] = []
  for (let position = 0; position < headings.length;) {
    const heading = headings[position]!
    visible.push(heading)
    position = collapsed.has(heading.id) ? heading.branchEnd : position + 1
  }
  return visible
}

function fold(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()
}

function filterHeadingAnchors(
  headings: Heading[],
  matches: Heading[],
  fragment: string,
  exact: boolean,
): Heading[] {
  if (fragment === '#') return exact ? [] : matches.filter(({ anchor }) => anchor)
  const hasAnchor = (id: string) => headings.some(({ anchor }) => anchor === id)
  const id = resolveLinkFragment(fragment, hasAnchor)
  if (!id) return []
  if (exact || hasAnchor(id)) return matches.filter(({ anchor }) => anchor === id)
  return matches.filter(({ anchor }) => anchor?.includes(id))
}

export function createHeadingOutline(engine: Engine, opts: OutlineOptions) {
  const doc = opts.document ?? document
  const el = doc.createElement('div')
  el.className = 'sigil-heading-outline'
  el.hidden = true
  const controls = doc.createElement('div')
  controls.className = 'sigil-layer-search-controls sigil-heading-outline-controls'
  const input = doc.createElement('input')
  input.type = 'search'
  input.className = 'sigil-input sigil-heading-outline-search'
  const back = doc.createElement('button')
  back.type = 'button'
  back.className = 'sigil-btn sigil-btn--ghost sigil-heading-outline-back'
  back.hidden = true
  const toggleFilters = doc.createElement('button')
  toggleFilters.type = 'button'
  toggleFilters.className = 'sigil-btn sigil-btn--ghost sigil-heading-outline-filter-toggle'
  controls.append(input, toggleFilters, back)
  const filters = doc.createElement('div')
  filters.className = 'sigil-heading-outline-filters'
  filters.id = 'sigil-heading-filters-' + createId()
  toggleFilters.setAttribute('aria-controls', filters.id)
  const deviceField = doc.createElement('label')
  deviceField.className = 'sigil-heading-outline-device sigil-layer-search-filter'
  deviceField.hidden = !opts.deviceScope
  const deviceCaption = doc.createElement('span')
  const deviceSelect = doc.createElement('select')
  const deviceOptions = (['all', ...pageDevices] as const).map((device) => {
    const option = doc.createElement('option')
    option.value = device
    deviceSelect.append(option)
    return { device, option }
  })
  deviceField.append(deviceCaption, deviceSelect)
  const levelField = doc.createElement('label')
  levelField.className = 'sigil-heading-outline-level-filter sigil-layer-search-filter'
  const levelCaption = doc.createElement('span')
  const levelSelect = doc.createElement('select')
  const allLevels = doc.createElement('option')
  allLevels.value = 'all'
  levelSelect.append(allLevels)
  for (const level of [1, 2, 3, 4, 5]) {
    const option = doc.createElement('option')
    option.value = String(level)
    option.textContent = level === 1 ? 'H1' : `H1–H${level}`
    levelSelect.append(option)
  }
  levelField.append(levelCaption, levelSelect)
  filters.append(deviceField, levelField)
  const status = doc.createElement('div')
  status.className = 'sigil-heading-outline-status'
  status.id = 'sigil-heading-status-' + createId()
  status.setAttribute('role', 'status')
  status.setAttribute('aria-atomic', 'true')
  const results = doc.createElement('div')
  results.className = 'sigil-heading-outline-results'
  const list = doc.createElement('ol')
  list.className = 'sigil-heading-outline-list'
  list.setAttribute('role', 'list')
  list.id = 'sigil-heading-list-' + createId()
  input.setAttribute('aria-controls', list.id)
  deviceSelect.setAttribute('aria-controls', list.id)
  levelSelect.setAttribute('aria-controls', list.id)
  const reorder = doc.createElement('button')
  reorder.type = 'button'
  reorder.className = 'sigil-btn sigil-btn--ghost sigil-heading-outline-reorder'
  reorder.hidden = true
  reorder.setAttribute('aria-pressed', 'false')
  reorder.setAttribute('aria-controls', list.id)
  reorder.setAttribute('aria-describedby', status.id)
  const more = doc.createElement('button')
  more.type = 'button'
  more.className = 'sigil-btn sigil-heading-outline-more'
  more.hidden = true
  results.append(list, more)
  function outlineAction(suffix: string, open?: (trigger: HTMLButtonElement) => void) {
    if (!open) return
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = 'sigil-btn sigil-btn--ghost sigil-heading-outline-' + suffix
    button.setAttribute('aria-haspopup', 'dialog')
    button.addEventListener('click', () => {
      if (!button.isConnected || el.hidden || el.closest('[hidden],[inert]')) return
      button.focus({ preventScroll: true })
      open(button)
    })
    return button
  }
  const reviewButton = outlineAction('review', opts.onReviewHeadingLevels)
  const contentsButton = outlineAction('contents', opts.onInsertTableOfContents)
  const actions = doc.createElement('div')
  actions.className = 'sigil-heading-outline-summary'
  const resultHeader = doc.createElement('div')
  resultHeader.className = 'sigil-heading-outline-result-header'
  resultHeader.append(reorder, status)
  el.append(controls, filters, resultHeader, results)
  if (reviewButton || contentsButton) {
    if (reviewButton) actions.append(reviewButton)
    if (contentsButton) actions.append(contentsButton)
    el.append(actions)
  }

  const events = new AbortController()
  const { signal } = events
  const items = new Map<string, ReturnType<typeof makeItem>>()
  const collapsed = new Set<string>()
  let collapseRoot: string | undefined
  let index: ReturnType<typeof indexHeadings> | undefined
  let indexedDevice: ResponsiveDevice | undefined
  let browsingDevice: ResponsiveDevice | undefined
  let limit = PAGE_SIZE
  let composing = false
  let filtersExpanded = true
  let reordering = false
  let unavailableHeading = ''
  let currentButton: HTMLButtonElement | undefined
  let lastControl: HTMLElement = input
  let tabStop: HTMLButtonElement | undefined
  let untitled = ''
  let location:
    | {
        id: string
        selection: string | null
        rootId: string
        device?: ResponsiveDevice
        control: HTMLElement
        resultScroll: number
        panelScroll: number
      }
    | undefined

  function makeItem(id: string) {
    const item = doc.createElement('li')
    item.className = 'sigil-heading-outline-item'
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = 'sigil-heading-outline-result'
    button.dataset.headingId = id
    button.tabIndex = -1
    const badge = doc.createElement('span')
    badge.className = 'sigil-heading-outline-level'
    const title = doc.createElement('span')
    title.className = 'sigil-heading-outline-title'
    const context = doc.createElement('span')
    context.className = 'sigil-heading-outline-context'
    context.hidden = true
    const availability = doc.createElement('span')
    availability.className = 'sigil-heading-outline-availability'
    availability.hidden = true
    const anchor = doc.createElement('bdi')
    anchor.className = 'sigil-heading-outline-anchor'
    anchor.hidden = true
    const label = doc.createElement('span')
    label.className = 'sigil-heading-outline-label'
    label.append(title, context, anchor, availability)
    button.append(badge, label)
    const toggle = doc.createElement('button')
    toggle.type = 'button'
    toggle.className = 'sigil-heading-outline-toggle'
    toggle.dataset.headingBranch = id
    toggle.tabIndex = -1
    toggle.hidden = true
    item.append(button, toggle)
    return { item, button, badge, title, context, anchor, availability, toggle }
  }

  function syncSelection(): void {
    if (el.hidden) return
    const id = engine.getSelection()
    const related = location && location.selection === id ? location.id : undefined
    const next = items.get(related ?? id ?? '')?.button
    if (next !== currentButton) currentButton?.removeAttribute('aria-current')
    const state = related && related !== id ? 'location' : 'true'
    if (next && next.getAttribute('aria-current') !== state)
      next.setAttribute('aria-current', state)
    currentButton = next
  }

  function setTabStop(button?: HTMLButtonElement): void {
    if (tabStop === button) return
    function updateTabStop(row: HTMLButtonElement | undefined, tabIndex: number): void {
      if (!row) return
      row.tabIndex = tabIndex
      const toggle = items.get(row.dataset.headingId!)?.toggle
      if (toggle && !toggle.hidden) toggle.tabIndex = tabIndex
    }
    updateTabStop(tabStop, -1)
    updateTabStop(button, 0)
    tabStop = button
  }

  function countText(count: number, searching: boolean, device?: ResponsiveDevice): string {
    if (count)
      return uiText(opts.i18n, 'layers.outline_count', '共 {count} 個標題').replace(
        '{count}',
        String(count),
      )
    return searching
      ? uiText(opts.i18n, 'layers.outline_no_matches', '找不到符合的標題')
      : device
        ? uiText(opts.i18n, 'layers.outline_device_empty', '此裝置沒有可見標題')
        : uiText(opts.i18n, 'layers.outline_empty', '這個頁面還沒有標題')
  }

  function headingButton(target: EventTarget | null): HTMLButtonElement | undefined {
    const button = target as HTMLButtonElement | null
    if (!button?.dataset || !list.contains(button)) return
    if (button.dataset.headingId) return button
    if (button.dataset.headingBranch) return items.get(button.dataset.headingBranch)?.button
  }

  function readIndex(device?: ResponsiveDevice) {
    if (!index || device !== indexedDevice) {
      index = indexHeadings(engine.getTree(), opts.richText, device)
      indexedDevice = device
    }
    return index
  }

  function render(): void {
    if (el.hidden || composing || signal.aborted) return
    const active = doc.activeElement
    const previousLocation = location
    let device = location ? location.device : browsingDevice
    let source = readIndex(device)
    const near =
      previousLocation && previousLocation.rootId === source.rootId
        ? source.headings.findIndex(({ id }) => id === previousLocation.id)
        : -1
    if (near < 0 && location) {
      location = undefined
      device = browsingDevice
      source = readIndex(device)
    }
    if (collapseRoot !== source.rootId) {
      collapsed.clear()
      collapseRoot = source.rootId
    }
    const query = location ? '' : input.value.trim()
    const fragment = /^(?:https?:\/\/[^#\s]+)?(#\S*)$/i.exec(query)?.[1]
    const terms = fragment ? [] : fold(query).split(/\s+/).filter(Boolean)
    const searching = !!fragment || terms.length > 0
    const browse = !location && !searching
    const maxLevel = !location && levelSelect.value !== 'all' ? Number(levelSelect.value) : 6
    const canFold = browse && maxLevel === 6
    let matches = source.headings
    if (maxLevel < 6) matches = matches.filter(({ level }) => level <= maxLevel)
    if (canFold) matches = expandedHeadings(matches, collapsed)
    else if (fragment)
      matches = filterHeadingAnchors(source.headings, matches, fragment, fragment !== query)
    else if (terms.length)
      matches = matches.filter((heading) => {
        const label = fold(`H${heading.level} ${heading.title || untitled}`)
        return terms.every((term) => label.includes(term) || heading.contextKey.includes(term))
      })
    input.hidden = !!location
    back.hidden = !location
    toggleFilters.hidden = !!location
    toggleFilters.setAttribute('aria-expanded', String(filtersExpanded))
    const toggleLabel = filtersExpanded
      ? uiText(opts.i18n, 'layers.outline_hide_filters', '收起篩選')
      : uiText(opts.i18n, 'layers.outline_show_filters', '顯示篩選')
    if (toggleFilters.textContent !== toggleLabel) toggleFilters.textContent = toggleLabel
    filters.hidden = !!location || !filtersExpanded
    actions.hidden = !!location
    reorder.hidden =
      !!location || !opts.onReorderHeading || (!reordering && !source.headings.length)
    reorder.setAttribute('aria-pressed', String(reordering))
    resultHeader.toggleAttribute('data-reordering', reordering)
    let message = location
      ? uiText(opts.i18n, 'layers.outline_location', '目前章節與附近標題')
      : countText(matches.length, searching, device)
    if (browse && matches.length < source.headings.length)
      message = uiText(opts.i18n, 'layers.outline_visible_count', '顯示 {count}／{total} 個標題')
        .replace('{count}', String(matches.length))
        .replace('{total}', String(source.headings.length))
    if (!location && !filtersExpanded) {
      const summary = [
        device && deviceLabel(device, opts.i18n),
        maxLevel < 6 && levelSelect.selectedOptions[0]?.textContent,
      ].filter(Boolean)
      if (summary.length) message = [...summary, message].join(' · ')
    }
    if (reordering) {
      const instruction = unavailableHeading
        ? uiText(
            opts.i18n,
            'layers.outline_reorder_unavailable',
            '「{title}」目前無法排列。請選擇另一個標題。',
          ).replace('{title}', () => unavailableHeading)
        : uiText(opts.i18n, 'layers.outline_reorder_prompt', '選擇標題，核對與它同層的章節順序。')
      message = [message, instruction].join(' · ')
    }
    if (status.textContent !== message) status.textContent = message

    const focused = headingButton(active)
    const previousIndex = focused ? Array.from(list.children).indexOf(focused.parentElement!) : -1
    const page = location
      ? source.headings.slice(Math.max(0, near - NEARBY_HEADINGS), near + NEARBY_HEADINGS + 1)
      : matches.slice(0, limit)
    const ids = new Set(page.map((heading) => heading.id))
    for (const [id, row] of items) {
      if (ids.has(id)) continue
      row.item.remove()
      items.delete(id)
    }
    page.forEach((heading, position) => {
      const row = items.get(heading.id) ?? makeItem(heading.id)
      items.set(heading.id, row)
      const level = String(heading.level)
      if (row.button.dataset.level !== level) {
        row.button.dataset.level = level
        row.badge.textContent = 'H' + level
      }
      const title = heading.title || untitled
      if (row.title.textContent !== title) row.title.textContent = title
      const caption = `H${level} ${title}`
      const captionKey = terms.length ? fold(caption) : ''
      const matchedCaption = terms.every((term) => captionKey.includes(term))
      let context = heading.repeated || !matchedCaption || fragment ? heading.context : ''
      if (heading.occurrence) {
        const occurrence = uiText(opts.i18n, 'layers.outline_occurrence', '第 {count} 處').replace(
          '{count}',
          String(heading.occurrence),
        )
        context = context ? `${context} · ${occurrence}` : occurrence
      }
      row.context.hidden = !context
      if (row.context.textContent !== context) row.context.textContent = context
      const anchor = fragment && heading.anchor ? '#' + heading.anchor : ''
      row.anchor.hidden = !anchor
      if (row.anchor.textContent !== anchor) row.anchor.textContent = anchor
      const availability =
        opts.deviceScope && !device && heading.devices.length < pageDevices.length
          ? uiText(opts.i18n, 'layers.outline_available_devices', '顯示於{devices}').replace(
              '{devices}',
              () => heading.devices.map((device) => deviceLabel(device, opts.i18n)).join(' / '),
            )
          : ''
      row.availability.hidden = !availability
      if (row.availability.textContent !== availability) row.availability.textContent = availability
      const label = [caption, context, anchor, availability].filter(Boolean).join(' · ')
      if (row.button.getAttribute('aria-label') !== label)
        row.button.setAttribute('aria-label', label)
      if (reordering) row.button.setAttribute('aria-haspopup', 'dialog')
      else row.button.removeAttribute('aria-haspopup')
      const branchSize = heading.branchEnd - heading.position - 1
      row.toggle.hidden = !canFold || branchSize < 1
      row.toggle.tabIndex = !row.toggle.hidden && row.button === tabStop ? 0 : -1
      if (!row.toggle.hidden) {
        const folded = collapsed.has(heading.id)
        row.toggle.setAttribute('aria-expanded', String(!folded))
        const text = folded
          ? uiText(opts.i18n, 'layers.outline_expand', '展開「{title}」的子標題')
          : uiText(opts.i18n, 'layers.outline_collapse', '收合「{title}」的子標題')
        row.toggle.setAttribute(
          'aria-label',
          text.replace('{title}', () => (context ? `${title} · ${context}` : title)),
        )
      }
      if (row.item !== list.children[position])
        list.insertBefore(row.item, list.children[position] ?? null)
    })
    more.hidden = !!location || matches.length <= limit
    syncSelection()
    const first = list.firstElementChild?.querySelector('button')
    setTabStop(tabStop && list.contains(tabStop) ? tabStop : (currentButton ?? first ?? undefined))
    if (focused && (doc.activeElement !== active || (active as HTMLElement).hidden)) {
      const row = list.children[Math.min(previousIndex, page.length - 1)]
      const next = list.contains(focused)
        ? focused
        : (row?.querySelector('button') ?? (location ? back : input))
      next.focus({ preventScroll: true })
    } else if (active === more && more.hidden) (tabStop ?? input).focus({ preventScroll: true })
    if (previousLocation && !location && active === back) input.focus({ preventScroll: true })
  }

  function refresh(patch?: Patch): void {
    // Editing unrelated body text does not change the document outline.
    if (
      patch?.type === 'update' &&
      index &&
      !index.titleSources.has(patch.id) &&
      !(patch.name !== undefined && index.contextSources.has(patch.id)) &&
      Object.keys(patch).every((key) =>
        ['type', 'id', 'content', 'name', 'locked'].includes(key),
      ) &&
      (patch.content !== undefined || patch.name !== undefined || patch.locked !== undefined)
    )
      return
    index = undefined
    render()
  }

  function refreshLocale(): void {
    const label = uiText(opts.i18n, 'layers.outline_search', '搜尋標題或區段')
    if (reviewButton)
      reviewButton.textContent = uiText(opts.i18n, 'heading_review.title', '檢查標題層級')
    if (contentsButton) contentsButton.textContent = uiText(opts.i18n, 'toc.title', '插入頁面目錄')
    input.placeholder = uiText(opts.i18n, 'layers.outline_search_hint', '標題或 #錨點')
    input.setAttribute('aria-label', label)
    input.setAttribute(
      'aria-description',
      uiText(opts.i18n, 'layers.outline_search_link', '也可貼上含錨點的頁面網址。'),
    )
    back.textContent = uiText(opts.i18n, 'layers.outline_back', '返回標題清單')
    reorder.textContent = uiText(opts.i18n, 'layers.outline_reorder', '排列章節')
    more.textContent = uiText(opts.i18n, 'layers.outline_more', '顯示更多標題')
    deviceCaption.textContent = uiText(opts.i18n, 'layers.outline_device', '大綱裝置')
    levelCaption.textContent = uiText(opts.i18n, 'layers.outline_levels', '顯示層級')
    allLevels.textContent = uiText(opts.i18n, 'layers.outline_all_levels', '所有層級')
    for (const { device, option } of deviceOptions) {
      option.textContent =
        device === 'all'
          ? uiText(opts.i18n, 'layers.outline_all_devices', '所有裝置')
          : deviceLabel(device, opts.i18n)
    }
    untitled = uiText(opts.i18n, 'layers.outline_untitled', '未命名標題')
    render()
  }

  function activate(button: HTMLButtonElement): void {
    const id = button.dataset.headingId
    if (!id || !items.has(id)) return
    button.focus({ preventScroll: true })
    const device = location ? location.device : browsingDevice
    if (reordering) {
      const rootId = engine.getTree().id
      const opened = opts.onReorderHeading?.({
        id,
        device,
        trigger: button,
        restoreFocus() {
          if (engine.getTree().id !== rootId || !el.isConnected || el.closest('[hidden],[inert]'))
            return
          ;(items.get(id)?.button ?? (reorder.hidden ? input : reorder)).focus({
            preventScroll: true,
          })
        },
      })
      unavailableHeading = opened ? '' : items.get(id)?.title.textContent || untitled
      render()
      return
    }
    if (device) opts.onActivate(id, device)
    else opts.onActivate(id)
  }

  function focus(): void {
    if (el.hidden) return
    const target =
      el.contains(lastControl) && !lastControl.hidden
        ? lastControl
        : (tabStop ?? (location ? back : input))
    target.focus({ preventScroll: true })
  }

  function reveal(id: string, device?: ResponsiveDevice): boolean {
    if (el.hidden) return false
    let source = readIndex(device)
    if (device && !source.headings.some((heading) => heading.id === id)) {
      device = undefined
      source = readIndex()
    }
    if (!source.headings.some((heading) => heading.id === id)) return false
    reordering = false
    unavailableHeading = ''
    const previous = location?.rootId === source.rootId ? location : undefined
    location = {
      id,
      selection: engine.getSelection(),
      rootId: source.rootId,
      device,
      control: previous?.control ?? lastControl,
      resultScroll: previous?.resultScroll ?? results.scrollTop,
      panelScroll: previous?.panelScroll ?? el.parentElement?.scrollTop ?? 0,
    }
    composing = false
    render()
    const row = items.get(id)?.button
    if (!row) return false
    row.focus({ preventScroll: true })
    row.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    return true
  }

  function returnToList(search = false): void {
    const previous = location
    location = undefined
    render()
    const button = previous?.control
    const heading = button?.dataset.headingId
    const branch = button?.dataset.headingBranch
    const control = heading
      ? items.get(heading)?.button
      : branch
        ? items.get(branch)?.toggle
        : button
    const target = !search && control && el.contains(control) && !control.hidden ? control : input
    if (previous) {
      results.scrollTop = previous.resultScroll
      if (el.parentElement) el.parentElement.scrollTop = previous.panelScroll
    }
    target.focus({ preventScroll: true })
  }

  back.addEventListener('click', () => returnToList(), { signal })
  reorder.addEventListener(
    'click',
    () => {
      if (reorder.hidden || el.closest('[hidden],[inert]')) return
      reordering = !reordering
      unavailableHeading = ''
      render()
      reorder.focus({ preventScroll: true })
    },
    { signal },
  )
  toggleFilters.addEventListener(
    'click',
    () => {
      filtersExpanded = !filtersExpanded
      render()
      toggleFilters.focus({ preventScroll: true })
    },
    { signal },
  )
  function setCollapsed(id: string, folded: boolean): void {
    if (collapsed.has(id) === folded) return
    if (folded) collapsed.add(id)
    else collapsed.delete(id)
    render()
  }
  input.addEventListener(
    'compositionstart',
    () => {
      composing = true
    },
    { signal },
  )
  function query(): void {
    limit = PAGE_SIZE
    unavailableHeading = ''
    render()
  }
  input.addEventListener(
    'compositionend',
    () => {
      composing = false
      query()
    },
    { signal },
  )
  input.addEventListener('input', query, { signal })
  deviceSelect.addEventListener(
    'change',
    () => {
      browsingDevice = pageDevices.find((device) => device === deviceSelect.value)
      results.scrollTop = 0
      query()
    },
    { signal },
  )
  levelSelect.addEventListener(
    'change',
    () => {
      results.scrollTop = 0
      query()
    },
    { signal },
  )
  more.addEventListener(
    'click',
    () => {
      const next = list.children.length
      limit += PAGE_SIZE
      render()
      list.children[next]?.querySelector('button')?.focus()
    },
    { signal },
  )
  el.addEventListener(
    'focusin',
    (event) => {
      const control = event.target as HTMLInputElement | HTMLButtonElement
      lastControl = control
      const button = headingButton(control)
      if (button) setTabStop(button)
    },
    { signal },
  )
  list.addEventListener(
    'click',
    (event) => {
      const target = (event.target as Element).closest<HTMLButtonElement>('button')
      if (target?.dataset.headingBranch && !target.hidden) {
        target.focus({ preventScroll: true })
        setCollapsed(target.dataset.headingBranch, target.getAttribute('aria-expanded') === 'true')
      } else if (target?.dataset.headingId) activate(target)
    },
    { signal },
  )
  el.addEventListener(
    'keydown',
    (event) => {
      if (
        event.isComposing ||
        composing ||
        event.keyCode === 229 ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey
      )
        return
      if (event.target === deviceSelect || event.target === levelSelect) {
        if (event.key === 'Escape') event.stopPropagation()
        return
      }
      const target = event.target as HTMLButtonElement | HTMLInputElement
      const first = list.firstElementChild?.querySelector('button')
      const last = list.lastElementChild?.querySelector('button')
      const button = headingButton(target)
      if (event.key === 'Escape' && reordering) {
        reordering = false
        unavailableHeading = ''
        render()
        ;(reorder.hidden ? input : reorder).focus({ preventScroll: true })
      } else if (event.key === 'Escape' && location) returnToList()
      else if (event.key === 'Escape' && input.value) {
        input.value = ''
        query()
        input.focus()
      } else if (target === input && event.key === 'Enter') {
        if (first) activate(first)
      } else if (
        (target === input || target === back || target === toggleFilters || target === reorder) &&
        event.key === 'ArrowDown'
      )
        first?.focus()
      else if (target === more && event.key === 'ArrowUp') last?.focus()
      else if (button) {
        const item = button.parentElement!
        switch (event.key) {
          case 'ArrowDown': {
            const next =
              item.nextElementSibling?.querySelector('button') ?? (more.hidden ? last : more)
            next?.focus()
            break
          }
          case 'ArrowUp': {
            const previous =
              item.previousElementSibling?.querySelector('button') ?? (location ? back : input)
            previous.focus()
            break
          }
          case 'Home':
            first?.focus()
            break
          case 'End':
            last?.focus()
            break
          case 'ArrowRight':
          case 'ArrowLeft': {
            const id = button.dataset.headingId!
            const toggle = items.get(id)?.toggle
            if (!toggle || toggle.hidden) return
            setCollapsed(id, event.key === 'ArrowLeft')
            break
          }
          case 'Enter':
          case ' ':
            if (target !== button) return
            activate(button)
            break
          default:
            return
        }
      } else return
      event.preventDefault()
      event.stopPropagation()
    },
    { signal },
  )

  refreshLocale()
  return {
    el,
    refresh,
    refreshLocale,
    syncSelection,
    focus,
    focusSearch: () => returnToList(true),
    reveal,
    setVisible(visible: boolean) {
      if (el.hidden === !visible) return
      el.hidden = !visible
      if (visible) render()
      else {
        reordering = false
        unavailableHeading = ''
      }
    },
    destroy() {
      events.abort()
      items.clear()
      index = undefined
      el.remove()
    },
  }
}
