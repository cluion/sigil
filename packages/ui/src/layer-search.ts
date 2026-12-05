import {
  createId,
  findNode,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import {
  normalizeSearchText as normalize,
  highlightSearchText as highlight,
  searchExcerpt as excerpt,
} from './search-excerpt.js'
import { attribute } from './link-destination.js'
import { isOpaqueComponent } from './component-name.js'
import { findComponentPath } from './component-path.js'
import { describeLayerScope, showLayerScopeName } from './layer-scope-name.js'
import type { LayersPanelOptions } from './layers.js'
import {
  createLayerSectionMatcher,
  indexLayerSections,
  layerSectionTitles,
  type LayerSection,
} from './layer-section.js'
import {
  layerKind,
  layerKindLabel,
  layerKinds,
  layerResultKindLabel,
  type LayerKind,
} from './layer-kind.js'

const PAGE_SIZE = 30
type KindFilter = LayerKind | 'all'

export function layerDeviceSummary(node: ComponentNode, i18n?: I18n): string {
  const hiddenOn = node.hiddenOn
  if (!hiddenOn?.length) return ''
  const labels = { desktop: '桌面', tablet: '平板', mobile: '手機' }
  const devices = (['desktop', 'tablet', 'mobile'] as const)
    .filter((device) => hiddenOn.includes(device))
    .map((device) => uiText(i18n, 'device.' + device, labels[device]))
  return uiText(i18n, 'layers.hidden_on', '隱藏於{devices}').replace(
    '{devices}',
    devices.join(uiText(i18n, 'layers.device_separator', '、')),
  )
}

interface LayerSearchOptions {
  tree: HTMLElement
  i18n?: I18n
  labelForNode: (node: ComponentNode, root: boolean) => string
  richText?: Pick<RichTextResolver, 'supports'>
  onActivate: (id: string) => void
  onPreviewLayer?: LayersPanelOptions['onPreviewLayer']
  onShowTree?: () => void
  preserveSearchOnActivate?: () => boolean
  onSearchWithin?: (id: string) => boolean
  batch?: {
    describe(ids: readonly string[]): { name: string; count: number } | undefined
    select(ids: readonly string[], trigger: HTMLButtonElement): void
  }
}

interface LayerMatch {
  id: string
  name: string
  kind: LayerKind
  kindLabel: string
  path: string
  excerpt: string
  href: string
  deviceVisibility: string
  section?: LayerSection
  sectionTerms: string[]
  group?: ResultGroup
}

interface ResultGroup {
  count: number
  firstByHeading: Map<string, LayerSection | null>
}

function recordResultGroup(
  groups: Map<string, ResultGroup>,
  kind: LayerKind,
  name: string,
  section: LayerSection | undefined,
  foldTitle: (title: string) => string,
  onPage: boolean,
): ResultGroup | undefined {
  const key = kind + '/' + normalize(name)
  let group = groups.get(key)
  if (!group) {
    // Track later matches only when they can disambiguate a result already on screen.
    if (!onPage) return
    group = { count: 0, firstByHeading: new Map() }
    groups.set(key, group)
  }
  group.count++
  if (section) {
    const leaf = foldTitle(section.title)
    const first = group.firstByHeading.get(leaf)
    if (first === undefined) group.firstByHeading.set(leaf, section)
    else if (first !== section) group.firstByHeading.set(leaf, null)
  }
  return group
}

function findLayers(
  root: ComponentNode,
  { sections, headingTitles }: ReturnType<typeof indexLayerSections>,
  terms: string[],
  filter: KindFilter,
  limit: number,
  options: LayerSearchOptions,
  within?: ComponentNode[],
) {
  const matches: LayerMatch[] = []
  const matchingIds: string[] = []
  const counts = new Map<LayerKind, number>()
  const groups = new Map<string, ResultGroup>()
  const foldedTitles = new Map<string, string>()
  function foldTitle(title: string): string {
    let folded = foldedTitles.get(title)
    if (folded === undefined) {
      folded = normalize(title)
      foldedTitles.set(title, folded)
    }
    return folded
  }
  const inSection = createLayerSectionMatcher(foldTitle)
  let total = 0
  let count = 0
  function visit(node: ComponentNode, path: string, foldedPath: string): void {
    const name = options.labelForNode(node, node === root)
    const managed = isOpaqueComponent(node, options)
    const kind = layerKind(node, options.richText)
    const kindLabel = layerResultKindLabel(node, kind, options.i18n)
    const text = managed ? '' : (node.content ?? '')
    const headingText = headingTitles.get(node.id) ?? ''
    const alt = attribute(node, 'alt') ?? ''
    const aria = attribute(node, 'aria-label') ?? ''
    const id = attribute(node, 'id')
    const htmlId = id ? '#' + id : ''
    const href = kind === 'link' && !managed ? (attribute(node, 'href') ?? '') : ''
    const deviceVisibility = layerDeviceSummary(node, options.i18n)
    const searchable = terms.length
      ? normalize(
          [
            name,
            kindLabel,
            node.type,
            node.tagName,
            node.shortcode?.name,
            text,
            headingText,
            alt,
            aria,
            htmlId,
            href,
            deviceVisibility,
            node.id,
          ].join(' '),
        )
      : ''
    // At least one word must match the result itself. Paths and section titles can narrow it.
    const matchesNode = !terms.length || terms.some((term) => searchable.includes(term))
    const section = sections.get(node.id)
    const sectionTerms = matchesNode
      ? terms.filter((term) => !searchable.includes(term) && !foldedPath.includes(term))
      : []
    if (matchesNode && sectionTerms.every((term) => inSection(section, term))) {
      total++
      counts.set(kind, (counts.get(kind) ?? 0) + 1)
      const include = filter === 'all' || kind === filter
      if (include) {
        count++
        if (options.batch) matchingIds.push(node.id)
      }
      const group =
        include && sections.size
          ? recordResultGroup(groups, kind, name, section, foldTitle, matches.length < limit)
          : undefined
      if (include && matches.length < limit) {
        const details = [href, headingText, text, alt, aria, htmlId, node.id]
        const best = details.find((value) => terms.some((term) => normalize(value).includes(term)))
        const snippet =
          best ||
          href ||
          headingText ||
          text ||
          alt ||
          aria ||
          htmlId ||
          (!managed &&
            node.children?.find(
              (child) => child.content?.trim() && !isOpaqueComponent(child, options),
            )?.content) ||
          node.id
        matches.push({
          id: node.id,
          name,
          kind,
          kindLabel,
          path,
          excerpt:
            snippet === href || normalize(snippet) === normalize(name)
              ? ''
              : excerpt(snippet, terms),
          href: href === name ? '' : href,
          deviceVisibility,
          section,
          sectionTerms,
          group,
        })
      }
    }
    if (node.children?.length) {
      const nextPath = path ? path + ' › ' + name : name
      const nextFoldedPath = foldedPath + ' ' + normalize(name)
      for (const child of node.children) visit(child, nextPath, nextFoldedPath)
    }
  }
  if (within) {
    const names = within.map((node) => options.labelForNode(node, node === root))
    const path = names.join(' › ')
    const foldedPath = names.map(normalize).join(' ')
    for (const child of within.at(-1)?.children ?? []) visit(child, path, foldedPath)
  } else visit(root, '', '')
  return { matches, count, total, counts, matchingIds }
}

function resultSection(match: LayerMatch): string {
  const { section, sectionTerms, group } = match
  if (!section || (!sectionTerms.length && (!group || group.count < 2))) return ''
  const leaf = normalize(section.title)
  const needsParent =
    group?.firstByHeading.get(leaf) === null || sectionTerms.some((term) => !leaf.includes(term))
  const titles = needsParent ? layerSectionTitles(section) : [section.title]
  const existing = new Set([match.name, ...match.path.split(' › ')].map(normalize))
  return titles.filter((title) => !existing.has(normalize(title))).join(' › ')
}

export function createLayerSearch(engine: Engine, opts: LayerSearchOptions) {
  const doc = opts.tree.ownerDocument
  const el = doc.createElement('div')
  el.className = 'sigil-layer-search'
  el.style.overflowWrap = 'anywhere'
  const controls = doc.createElement('div')
  controls.className = 'sigil-layer-search-controls'
  controls.style.display = 'flex'
  const input = doc.createElement('input')
  input.type = 'search'
  input.className = 'sigil-input sigil-layer-search-input'
  input.style.cssText = 'min-width:0;flex:1'
  const clear = doc.createElement('button')
  clear.type = 'button'
  clear.className = 'sigil-layer-search-clear'
  clear.textContent = '×'
  clear.hidden = true
  controls.append(input, clear)

  const filterLabel = doc.createElement('label')
  filterLabel.className = 'sigil-layer-search-filter'
  const caption = doc.createElement('span')
  caption.id = 'sigil-layer-kind-' + createId()
  caption.className = 'sigil-layer-search-filter-label'
  const filter = doc.createElement('select')
  filter.setAttribute('aria-labelledby', caption.id)
  filter.className = 'sigil-layer-search-kind-filter'
  const kindOptions = new Map<KindFilter, HTMLOptionElement>()
  for (const kind of ['all', ...layerKinds] as const) {
    const option = doc.createElement('option')
    option.value = kind
    filter.append(option)
    kindOptions.set(kind, option)
  }
  filterLabel.append(caption, filter)

  const scopeBar = doc.createElement('div')
  scopeBar.className = 'sigil-layer-search-scope'
  scopeBar.hidden = true
  const scopeName = doc.createElement('span')
  scopeName.className = 'sigil-layer-search-scope-name'
  scopeName.id = 'sigil-layer-scope-' + createId()
  const within = doc.createElement('button')
  within.type = 'button'
  within.className = 'sigil-btn sigil-layer-search-within'
  const entirePage = doc.createElement('button')
  entirePage.type = 'button'
  entirePage.className = 'sigil-btn sigil-layer-search-page'
  scopeBar.append(scopeName, within, entirePage)

  const results = doc.createElement('div')
  results.className = 'sigil-layer-search-results'
  results.id = 'sigil-layer-results-' + createId()
  input.setAttribute('aria-controls', results.id)
  filter.setAttribute('aria-controls', results.id)
  results.hidden = true
  const status = doc.createElement('div')
  status.className = 'sigil-layer-search-status'
  status.setAttribute('role', 'status')
  status.setAttribute('aria-atomic', 'true')
  const batchBar = doc.createElement('div')
  batchBar.className = 'sigil-layer-search-batch'
  batchBar.hidden = true
  const batchScope = doc.createElement('span')
  batchScope.id = 'sigil-layer-search-batch-' + createId()
  const selectMatches = doc.createElement('button')
  selectMatches.type = 'button'
  selectMatches.className = 'sigil-btn'
  selectMatches.setAttribute('aria-describedby', batchScope.id)
  batchBar.append(batchScope, selectMatches)
  const list = doc.createElement('div')
  list.className = 'sigil-layer-search-list'
  const unavailable = doc.createElement('span')
  unavailable.className = 'sigil-layer-location-note'
  unavailable.id = 'sigil-layer-preview-note-' + createId()
  const more = doc.createElement('button')
  more.type = 'button'
  more.className = 'sigil-btn sigil-layer-search-more'
  results.append(status, ...(opts.batch ? [batchBar] : []), list, more)
  el.append(controls, filterLabel, scopeBar, results)

  let composing = false
  let destroyed = false
  let visible = true
  let pendingRefresh = false
  let limit = PAGE_SIZE
  let sectionCache:
    { root: ComponentNode; index: ReturnType<typeof indexLayerSections> } | undefined
  let buttons: HTMLButtonElement[] = []
  let matchingIds: readonly string[] = []
  let selectedKind: KindFilter = 'all'
  let previewId: string | null = null
  let previewUnavailable = false
  let activating = false
  let suspended = false
  let scope:
    | {
        id: string
        name: ReturnType<typeof describeLayerScope>
        root: ComponentNode
        path: ComponentNode[]
      }
    | undefined
  let displayedName: ReturnType<typeof describeLayerScope> | undefined
  let displayedTemplate = ''
  let candidate: { id: string; root: ComponentNode; path: ComponentNode[] } | undefined
  const events = new AbortController()
  const { signal } = events

  function candidatePath(id: string, root = engine.getTree()) {
    if (candidate?.root === root && candidate.id === id) return candidate.path
    const path = id === root.id ? [] : findComponentPath(root, id)
    if (!path.at(-1)?.children?.length) path.pop()
    if (path.length < 2) path.length = 0
    candidate = { id, root, path }
    return path
  }

  function syncScopeControls(root?: ComponentNode) {
    if (destroyed || !visible || suspended) return
    const id = opts.onSearchWithin ? engine.getSelection() : null
    const target = id && candidatePath(id, root).at(-1)
    within.hidden = !target || (target.id === scope?.id && !!scope.path.length)
    entirePage.hidden = scopeName.hidden = !scope
    scopeBar.hidden = !scope && within.hidden
    if (target && !within.hidden) {
      within.title = within.textContent + ' · ' + opts.labelForNode(target, false)
    }
    if (scope) {
      const template = uiText(opts.i18n, 'layers.search_scope', '搜尋範圍：{name}')
      if (displayedName !== scope.name || displayedTemplate !== template) {
        showLayerScopeName(scopeName, scope.name, template)
        displayedName = scope.name
        displayedTemplate = template
      }
      input.setAttribute('aria-describedby', scopeName.id)
    } else input.removeAttribute('aria-describedby')
  }

  function canSearchWithin(id: string) {
    return !destroyed && !!candidatePath(id).length
  }

  function syncScopePath(root: ComponentNode) {
    if (!scope?.path.length || root === scope.root) return
    // Once a container disappears, the same ID in another document cannot silently replace it.
    scope.path = root.id === scope.root.id ? findComponentPath(root, scope.id) : []
    if (scope.path.length) scope.name = describeLayerScope(scope.path, opts.labelForNode)
    scope.root = root
  }

  function searchWithin(id: string) {
    if (destroyed) return false
    const root = engine.getTree()
    const path = candidatePath(id, root)
    const node = path.at(-1)
    if (!node) return false
    preview(null)
    scope = { id: node.id, name: describeLayerScope(path, opts.labelForNode), root, path }
    limit = PAGE_SIZE
    refresh()
    input.focus({ preventScroll: true })
    return true
  }

  function searchPage() {
    preview(null)
    scope = undefined
    limit = PAGE_SIZE
    refresh()
    input.focus({ preventScroll: true })
  }

  function preview(button: HTMLElement | null, action?: 'commit' | 'recheck'): void {
    const id = button?.dataset.layerResult ?? null
    if (id !== previewId || (id && action === 'recheck')) {
      previewId = id
      const shown =
        action === 'commit'
          ? opts.onPreviewLayer?.(id, { keepScroll: true })
          : opts.onPreviewLayer?.(id)
      previewUnavailable = id !== null && shown === false
    }
    const next = previewUnavailable ? button : null
    if (unavailable.parentElement === next) return
    unavailable.parentElement?.removeAttribute('aria-describedby')
    if (next) {
      next.firstElementChild?.after(unavailable)
      next.setAttribute('aria-describedby', unavailable.id)
    } else unavailable.remove()
  }

  function previewFocus(recheck = false): void {
    if (!opts.onPreviewLayer || !visible || destroyed || activating) return
    const target = doc.activeElement as HTMLElement | null
    const result =
      target && list.contains(target) && target.matches(':focus-visible') ? target : null
    preview(result, recheck ? 'recheck' : undefined)
  }

  function resultButton(match: LayerMatch, terms: string[]): HTMLButtonElement {
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = 'sigil-layer-search-result'
    button.style.cssText =
      'display:grid;width:100%;min-width:0;text-align:start;overflow-wrap:anywhere'
    button.dataset.layerResult = match.id
    button.dataset.layerKind = match.kind
    const heading = doc.createElement('span')
    heading.className = 'sigil-layer-search-heading'
    const name = doc.createElement('span')
    name.className = 'sigil-layer-search-name'
    highlight(name, match.name, terms)
    name.title = match.name
    heading.append(name)
    const kindLabel = normalize(match.kindLabel) === normalize(match.name) ? '' : match.kindLabel
    if (kindLabel) {
      const badge = doc.createElement('span')
      badge.className = 'sigil-layer-search-kind'
      highlight(badge, kindLabel, terms)
      heading.append(badge)
    }
    button.append(heading)
    const section = resultSection(match)
    let sectionLabel = ''
    if (section) {
      const line = doc.createElement('span')
      line.className = 'sigil-layer-search-section'
      const caption = doc.createElement('span')
      caption.className = 'sigil-layer-search-section-label'
      caption.textContent = uiText(opts.i18n, 'layers.search_section', '章節')
      line.append(caption, ' ')
      highlight(line, excerpt(section, terms, true), terms)
      line.title = section
      sectionLabel = caption.textContent + ' ' + section
      button.append(line)
    }
    for (const [className, visible, full] of [
      ['path', match.path, match.path],
      ['excerpt', match.deviceVisibility, match.deviceVisibility],
      ['excerpt', match.excerpt, match.excerpt],
      ['excerpt', match.href ? excerpt(match.href, terms, true) : '', match.href],
    ] as const) {
      if (!visible) continue
      const line = doc.createElement('span')
      line.className = 'sigil-layer-search-' + className
      highlight(line, visible, terms)
      line.title = full
      button.append(line)
    }
    button.setAttribute(
      'aria-label',
      [
        match.name,
        kindLabel,
        sectionLabel,
        match.path,
        match.deviceVisibility,
        match.excerpt,
        match.href,
      ]
        .filter(Boolean)
        .join(' · '),
    )
    return button
  }

  function updateOptions(counts?: Map<LayerKind, number>, total = 0): void {
    for (const [kind, option] of kindOptions) {
      const label =
        kind === 'all'
          ? uiText(opts.i18n, 'layers.kind_all', '全部類型')
          : layerKindLabel(kind, opts.i18n)
      const count = kind === 'all' ? total : (counts?.get(kind) ?? 0)
      const text = counts ? label + ' (' + count + ')' : label
      if (option.textContent !== text) option.textContent = text
    }
  }

  function resultCount(count: number): string {
    if (scope && !scope.path.length) {
      return uiText(
        opts.i18n,
        'layers.scope_missing',
        '搜尋的容器已不存在。請選擇其他容器，或搜尋整頁。',
      )
    }
    if (scope && !scope.path.at(-1)?.children?.length)
      return uiText(opts.i18n, 'layers.scope_empty', '此容器還沒有子圖層')
    if (!count) return uiText(opts.i18n, 'layers.search_none', '找不到符合的圖層')
    return uiText(opts.i18n, 'layers.search_count', '找到 {count} 個圖層').replace(
      '{count}',
      String(count),
    )
  }

  function currentMatches(root: ComponentNode, terms: string[]) {
    if (scope && !scope.path.at(-1)?.children?.length) {
      return {
        matches: [],
        count: 0,
        counts: new Map<LayerKind, number>(),
        total: 0,
        matchingIds: [],
      }
    }
    if (sectionCache?.root !== root) {
      sectionCache = { root, index: indexLayerSections(root, opts.richText) }
    }
    return findLayers(root, sectionCache.index, terms, selectedKind, limit, opts, scope?.path)
  }

  function refreshBatchSelection(): void {
    if (destroyed || !visible || suspended || !opts.batch) return
    const choice = matchingIds.length >= 2 ? opts.batch.describe(matchingIds) : undefined
    batchBar.hidden = !choice
    if (!choice) {
      if (doc.activeElement === selectMatches) input.focus({ preventScroll: true })
      return
    }
    const locale =
      (opts.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const english = /^en(?:-|$)/i.test(locale)
    batchScope.textContent = uiText(
      opts.i18n,
      'layers.match_batch_scope',
      english ? 'Based on “{name}”' : '以「{name}」為基準',
    ).replace('{name}', () => choice.name)
    selectMatches.textContent = uiText(
      opts.i18n,
      'layers.match_batch_select',
      english ? 'Select matching siblings ({count})' : '選取同層相符（{count}）',
    ).replace('{count}', String(choice.count))
  }

  function refresh(recheckPreview = false): void {
    if (destroyed || composing) return
    if (!visible || suspended) {
      pendingRefresh = true
      return
    }
    pendingRefresh = false
    const query = normalize(input.value)
    const root = scope || query || selectedKind !== 'all' ? engine.getTree() : undefined
    if (scope && root) syncScopePath(root)
    syncScopeControls(root)
    if (!scope && !input.value && selectedKind === 'all' && results.hidden && clear.hidden) return
    clear.hidden = !input.value && selectedKind === 'all'
    if (!root) {
      sectionCache = undefined
      matchingIds = []
      refreshBatchSelection()
      if (!results.hidden) {
        preview(null)
        updateOptions()
        opts.tree.hidden = false
        results.hidden = true
        list.replaceChildren()
        status.textContent = ''
        buttons = []
        opts.onShowTree?.()
      }
      return
    }
    const focused = buttons.indexOf(doc.activeElement as HTMLButtonElement)
    const focusedId = buttons[focused]?.dataset.layerResult
    const moreFocused = doc.activeElement === more
    const terms = query ? [...new Set(query.split(' '))] : []
    const { matches, count, counts, total, matchingIds: ids } = currentMatches(root, terms)
    matchingIds = ids
    updateOptions(counts, total)
    buttons = matches.map((match) => resultButton(match, terms))
    list.replaceChildren(...buttons)
    opts.tree.hidden = true
    results.hidden = false
    const message = resultCount(count)
    if (status.textContent !== message) status.textContent = message
    refreshBatchSelection()
    more.hidden = count <= matches.length
    if (focused >= 0) {
      const next =
        buttons.find((b) => b.dataset.layerResult === focusedId) ??
        buttons[Math.min(focused, buttons.length - 1)] ??
        input
      next.focus({ preventScroll: true })
      previewFocus(recheckPreview && next.dataset.layerResult === focusedId)
    } else if (moreFocused && more.hidden) (buttons.at(-1) ?? input).focus({ preventScroll: true })
  }

  function reset(): void {
    preview(null)
    input.value = ''
    selectedKind = 'all'
    filter.value = 'all'
    limit = PAGE_SIZE
    refresh()
  }

  function suspendForTree() {
    suspended = true
    preview(null)
    el.hidden = true
    el.style.display = 'none'
    opts.tree.hidden = false
    opts.onShowTree?.()
  }

  function activate(button: HTMLButtonElement): void {
    const id = button.dataset.layerResult
    const root = engine.getTree()
    if (scope) syncScopePath(root)
    const parent = scope ? scope.path.at(-1) : root
    if (!id || !parent || (scope && id === parent.id) || !findNode(parent, id)) {
      refresh()
      return
    }
    preview(null, 'commit')
    activating = true
    try {
      if (scope || opts.preserveSearchOnActivate?.()) button.focus({ preventScroll: true })
      else reset()
      opts.onActivate(id)
    } finally {
      activating = false
    }
  }

  function showMore(): void {
    const next = buttons.length
    limit += PAGE_SIZE
    refresh()
    buttons[next]?.focus()
  }

  function refreshLocale(): void {
    if (destroyed) return
    sectionCache = undefined
    if (scope?.path.length) scope.name = describeLayerScope(scope.path, opts.labelForNode)
    const label = uiText(opts.i18n, 'layers.search', '搜尋圖層')
    unavailable.textContent = uiText(
      opts.i18n,
      'layers.preview_unavailable',
      '此元件目前無法在畫布上顯示。按 Enter 可選取圖層。',
    )
    caption.textContent = uiText(opts.i18n, 'layers.kind_filter', '元件類型')
    updateOptions()
    input.placeholder = label
    input.setAttribute('aria-label', label)
    const clearLabel = uiText(opts.i18n, 'layers.search_clear', '清除搜尋')
    clear.title = clearLabel
    clear.setAttribute('aria-label', clearLabel)
    more.textContent = uiText(opts.i18n, 'layers.search_more', '顯示更多結果')
    within.textContent = uiText(opts.i18n, 'layers.search_within', '搜尋此容器')
    entirePage.textContent = uiText(opts.i18n, 'layers.search_page', '搜尋整頁')
    refresh()
  }

  input.addEventListener(
    'compositionstart',
    () => {
      composing = true
    },
    { signal },
  )
  filter.addEventListener(
    'change',
    () => {
      const kind = filter.value as KindFilter
      if (!kindOptions.has(kind)) return
      selectedKind = kind
      limit = PAGE_SIZE
      refresh()
    },
    { signal },
  )
  input.addEventListener(
    'compositionend',
    () => {
      composing = false
      limit = PAGE_SIZE
      refresh()
    },
    { signal },
  )
  input.addEventListener(
    'input',
    () => {
      limit = PAGE_SIZE
      refresh()
    },
    { signal },
  )
  clear.addEventListener(
    'click',
    () => {
      reset()
      input.focus()
    },
    { signal },
  )
  more.addEventListener('click', showMore, { signal })
  selectMatches.addEventListener(
    'click',
    () => {
      if (!composing && visible && !suspended && !batchBar.hidden)
        opts.batch?.select(matchingIds, selectMatches)
    },
    { signal },
  )
  within.addEventListener(
    'click',
    () => {
      const id = engine.getSelection()
      if (id) opts.onSearchWithin?.(id)
    },
    { signal },
  )
  entirePage.addEventListener('click', searchPage, { signal })
  if (opts.onPreviewLayer) {
    list.addEventListener('focusin', () => previewFocus(), { signal })
    list.addEventListener(
      'focusout',
      (event) => {
        if (event.relatedTarget instanceof Node && list.contains(event.relatedTarget)) return
        // Removing the focused row during refresh can blur it before its replacement receives focus.
        if (!event.relatedTarget) queueMicrotask(previewFocus)
        else preview(null)
      },
      { signal },
    )
  }
  list.addEventListener(
    'click',
    (event) => {
      const button = (event.target as Element | null)?.closest?.<HTMLButtonElement>(
        '[data-layer-result]',
      )
      if (button && list.contains(button)) activate(button)
    },
    { signal },
  )
  el.addEventListener(
    'keydown',
    (event) => {
      if (
        composing ||
        event.isComposing ||
        event.keyCode === 229 ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      )
        return
      if (event.target === filter) {
        if (event.key === 'Escape') event.stopPropagation()
        return
      }
      if (event.key === 'Escape' && (input.value || selectedKind !== 'all' || scope)) {
        event.preventDefault()
        event.stopPropagation()
        if (input.value || selectedKind !== 'all') reset()
        else searchPage()
        input.focus()
        return
      }
      if (event.target === input && event.key === 'Enter') {
        event.preventDefault()
        event.stopPropagation()
        if (buttons[0]) activate(buttons[0])
        return
      }
      if (results.hidden || !buttons.length) return
      if (event.target === more && event.key === 'ArrowUp') {
        event.preventDefault()
        buttons.at(-1)?.focus()
        return
      }
      const index = buttons.indexOf(event.target as HTMLButtonElement)
      if (event.target !== input && index < 0) return
      switch (event.key) {
        case 'ArrowDown':
          if (index === buttons.length - 1 && !more.hidden) more.focus()
          else buttons[Math.min(index + 1, buttons.length - 1)]?.focus()
          break
        case 'ArrowUp': {
          if (event.target === input) return
          const previous = buttons[index - 1] ?? input
          previous.focus()
          break
        }
        case 'Enter':
          activate(buttons[index]!)
          break
        default:
          return
      }
      event.preventDefault()
      event.stopPropagation()
    },
    { signal },
  )
  refreshLocale()
  return {
    el,
    reset,
    refresh,
    refreshTree() {
      if (scope && (!visible || composing || suspended)) syncScopePath(engine.getTree())
      refresh(true)
    },
    refreshLocale,
    canSearchWithin,
    searchWithin,
    syncScopeControls,
    refreshBatchSelection,
    suspendForTree,
    showTreeForRename() {
      if (scope) suspendForTree()
      else reset()
    },
    resumeSearch() {
      if (!suspended) return false
      suspended = false
      el.hidden = false
      el.style.removeProperty('display')
      opts.tree.hidden = !results.hidden
      if (pendingRefresh) refresh()
      else {
        syncScopeControls()
        refreshBatchSelection()
      }
      return true
    },
    setVisible(next: boolean) {
      if (visible === next) return
      visible = next
      if (!visible) {
        sectionCache = undefined
        preview(null)
      } else {
        if (pendingRefresh) refresh()
        else {
          syncScopeControls()
          refreshBatchSelection()
        }
        previewFocus()
      }
    },
    destroy() {
      destroyed = true
      sectionCache = undefined
      preview(null)
      events.abort()
      opts.tree.hidden = false
      el.remove()
    },
  }
}
