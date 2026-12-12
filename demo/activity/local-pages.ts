import type { SigilApp } from '@cluion/sigil-app'
import { readPageMetadataUrl, type LinkPage, type ResponsiveDevice } from '@cluion/sigil-core'
import {
  collectLinkPageSections,
  highlightSearchText,
  normalizeSearchText,
  openCommandPalette,
  searchExcerpt,
  type CommandPaletteItem,
} from '@cluion/sigil-ui'
import {
  ActivityCopyError,
  mountActivityCopy,
} from '../../examples/laravel/resources/js/activity-copy-dialog'
import { PhotoError } from './local-photos'
import { decodeDraft, encodeDraft, readDraftDocument } from './photo-draft'
import { DraftBackupError, prepareBackupDraft } from './draft-backup'
import { DraftBackupNameError, mountDraftBackup } from './draft-backup-dialog'
import { mountDraftComparison } from './draft-comparison'
import {
  createDraftGroupWriter,
  mountDraftBatchActions,
  type ArchiveResult,
} from './draft-grouping'
import { mountDraftSearchReview, type DraftReviewSearch } from './draft-search-review'
import { mountDraftIncomingLinks } from './draft-incoming-links'
import {
  openDraftLinkRepair,
  repairParameter,
  stageDraftLinkRepair,
  takeDraftLinkRepair,
  type DraftLinkRepairPlan,
} from './draft-link-repair'
import { DraftLockError, withDraftWriteLock } from './draft-write-lock'
import {
  createDraftShortcuts,
  draftArchivePrefix,
  draftGroupPrefix,
  draftLabelPrefix,
  draftPinPrefix,
  draftViews,
  normalizeDraftGroup,
  normalizeDraftLabel,
  type DraftSearchResult,
  type DraftSearchReview,
  type DraftSearchState,
  type DraftView,
} from './draft-shortcuts'
import {
  createDraftContentSearch,
  type DraftContentMatch,
  type DraftContentResults,
} from './draft-content-search'

const prefix = 'sigil-demo-activity-page-v1:'
const defaultLabel = '預設草稿'
const linkedFrom = 'linked-from'
const linkedReview = 'linked-review'
const returnToIncomingReview = 'review-incoming'
const draftPageSize = 24
const matchPageSize = 8
const draftContentSearchDelay = 100
const draftListReadError = '無法讀取此瀏覽器的草稿清單。'
const draftOrder = new Intl.Collator('zh-Hant', { numeric: true })
const draftViewNames: Record<DraftView, string> = {
  all: '草稿清單',
  pinned: '已釘選草稿',
  recent: '最近開啟的草稿',
  archived: '已封存草稿',
}

type DraftEntry = {
  id: string
  label: string
  originalLabel: string
  searchKey: string
  href?: string
  stored: boolean
  archived: boolean
  group: string
}

type DraftSwitcherResume = {
  query: string
  scope: 'all' | 'recent'
  resultId: string
  compare: boolean
  content?: boolean
}

function draftMatchResultId(draftId: string, matchId: string) {
  return JSON.stringify([draftId, matchId])
}

function foldDraftName(value: string) {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .normalize('NFD')
    .replace(/(\p{Script=Latin})\p{Mark}+/gu, '$1')
    .normalize('NFC')
}

function validName(name: string) {
  return !!name && name.length <= 80 && !/[\p{Cc}\p{Cs}]/u.test(name) && name !== defaultLabel
}

function draftNameForKey(key: string): string | null | undefined {
  if (key === draftKey(null)) return null
  const name = key.slice(prefix.length)
  return key.startsWith(prefix) && validName(name) ? name : undefined
}

export function currentDraftName(): string | null | undefined {
  const value = new URL(location.href).searchParams.get('draft')
  if (value === null) return null
  const name = value.trim().normalize('NFC')
  return validName(name) ? name : undefined
}

export function draftKey(name: string | null) {
  return name === null ? 'sigil-demo-activity-v1' : prefix + name
}

type OpenLinkedDraft = (
  key: string,
  saved: string,
  request: Parameters<NonNullable<LinkPage['openEditor']>>[0],
) => ReturnType<NonNullable<LinkPage['openEditor']>>

export async function listDraftLinkPages(
  current: string | null,
  signal: AbortSignal,
  openLinkedDraft: OpenLinkedDraft,
) {
  const currentKey = draftKey(current)
  const pages = new Map<string, LinkPage>()
  const keys = Object.keys(localStorage).filter(
    (key) => key !== currentKey && draftNameForKey(key) !== undefined,
  )
  for (const [index, key] of keys.entries()) {
    if (index && index % 4 === 0)
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0))
    if (signal.aborted) return []
    const saved = localStorage.getItem(key)
    if (!saved) continue
    try {
      const { meta, root } = readDraftDocument(saved)
      const url = readPageMetadataUrl(meta?.canonicalUrl)
      if (!url) continue
      const title = meta?.title?.trim() || draftNameForKey(key) || defaultLabel
      const previous = pages.get(url)
      if (previous) {
        // Different saved drafts can represent the same URL with different anchors.
        pages.set(url, {
          title: draftOrder.compare(title, previous.title) < 0 ? title : previous.title,
          url,
        })
      } else {
        const previews = new WeakMap<object, string>()
        pages.set(url, {
          title,
          url,
          sections: collectLinkPageSections(root),
          async loadPreview(signal) {
            if (signal.aborted) return null
            const stored = localStorage.getItem(key)
            if (!stored) return null
            const snapshot = await decodeDraft(stored)
            if (signal.aborted || readPageMetadataUrl(snapshot.meta?.canonicalUrl) !== url)
              return null
            previews.set(snapshot, stored)
            return snapshot
          },
          openEditor(request) {
            const reviewed = previews.get(request.snapshot)
            return reviewed ? openLinkedDraft(key, reviewed, request) : false
          },
        })
      }
    } catch {
      // Unreadable drafts remain available in the draft list.
    }
  }
  return Array.from(pages.values()).sort((a, b) => draftOrder.compare(a.title, b.title))
}

export function draftUrl(name: string | null) {
  const url = new URL(location.href)
  url.hash = ''
  url.searchParams.delete('component')
  url.searchParams.delete('component-device')
  url.searchParams.delete(linkedFrom)
  url.searchParams.delete(linkedReview)
  url.searchParams.delete(returnToIncomingReview)
  url.searchParams.delete(repairParameter)
  if (name === null) url.searchParams.delete('draft')
  else url.searchParams.set('draft', name)
  return url.href
}

function draftLocation(href: string, match?: DraftContentMatch, device?: ResponsiveDevice) {
  const target = new URL(href)
  if (match) {
    target.searchParams.set('component', match.id)
    target.searchParams.set('component-device', device ?? match.device)
  }
  return target.href
}

function linkedDraftSource(currentKey: string) {
  const url = new URL(location.href)
  const incoming = url.searchParams.get(linkedFrom)
  if (incoming !== null) {
    const review = url.searchParams.get(linkedReview) === '1'
    url.searchParams.delete(linkedFrom)
    url.searchParams.delete(linkedReview)
    history.replaceState(
      { ...history.state, sigilLinkedFrom: incoming, sigilLinkedReview: review },
      '',
      url,
    )
  }
  const key: unknown = history.state?.sigilLinkedFrom
  if (typeof key !== 'string' || key === currentKey) return
  const name = draftNameForKey(key)
  if (name !== undefined) return { key, name, review: history.state?.sigilLinkedReview === true }
}

async function createDraft(
  name: string,
  initialDocument: (name: string) => string,
  canLeave?: () => boolean,
) {
  const key = draftKey(name)
  function write() {
    if (canLeave && !canLeave()) return 'changed'
    if (localStorage.getItem(key) !== null) return 'exists'
    localStorage.setItem(key, initialDocument(name))
    return 'created'
  }
  return withDraftWriteLock(key, write)
}

export function mountDraftNavigation(
  app: SigilApp,
  current: string | null,
  initialDocument: (name: string | null) => string,
  onCurrentLabelChange: (label: string) => void,
  finishClipboardWrite: () => Promise<void> | undefined,
) {
  const menu = document.querySelector<HTMLDetailsElement>('.host-options')!
  const summary = menu.querySelector('summary')!
  const switchTrigger = document.querySelector<HTMLButtonElement>('#draft-switcher-trigger')!
  const switchStatus = document.getElementById('draft-switch-status')!
  const switchMount = document.querySelector<HTMLElement>('#sigil-root .sigil-app')!
  const navigation = document.getElementById('local-pages')!
  const returnToDraft = navigation.querySelector<HTMLButtonElement>('#return-to-draft')!
  const linkedReturn = document.getElementById('linked-draft-return')!
  const linkedReturnButton = linkedReturn.querySelector('button')!
  const linkedReturnStatus = linkedReturn.querySelector('p')!
  const search = navigation.querySelector<HTMLInputElement>('#local-draft-query')!
  const searchField = navigation.querySelector<HTMLSelectElement>('#local-draft-search-field')!
  const groupFilterRow = navigation.querySelector<HTMLElement>('#local-draft-group-row')!
  const groupFilter = navigation.querySelector<HTMLSelectElement>('#local-draft-group-filter')!
  const groupDialog = document.querySelector<HTMLDialogElement>('#draft-group-dialog')!
  const groupForm = groupDialog.querySelector('form')!
  const groupDraftName = groupDialog.querySelector<HTMLElement>('#draft-group-draft')!
  const groupInput = groupDialog.querySelector<HTMLInputElement>('#draft-group-name')!
  const groupSuggestions = groupDialog.querySelector<HTMLDataListElement>('#draft-group-options')!
  const groupStatus = groupDialog.querySelector<HTMLElement>('#draft-group-status')!
  const groupSave = groupForm.querySelector<HTMLButtonElement>('button[type=submit]')!
  const groupCancel = groupForm.querySelector<HTMLButtonElement>('#draft-group-cancel')!
  const batchGroup = navigation.querySelector<HTMLButtonElement>('#batch-draft-group')!
  const batchArchive = navigation.querySelector<HTMLButtonElement>('#batch-draft-archive')!
  const labelDialog = document.querySelector<HTMLDialogElement>('#draft-label-dialog')!
  const labelForm = labelDialog.querySelector('form')!
  const originalName = labelDialog.querySelector<HTMLElement>('#draft-label-original')!
  const labelInput = labelDialog.querySelector<HTMLInputElement>('#draft-label-name')!
  const labelStatus = labelDialog.querySelector<HTMLElement>('#draft-label-status')!
  const views = Array.from(navigation.querySelectorAll<HTMLButtonElement>('[data-draft-view]'))
  const clearQuery = navigation.querySelector<HTMLButtonElement>('#clear-local-draft-query')!
  const count = navigation.querySelector<HTMLElement>('#local-draft-count')!
  const place = navigation.querySelector<HTMLButtonElement>('#local-draft-last-result')!
  const startReview = navigation.querySelector<HTMLButtonElement>('#local-draft-start-review')!
  const list = navigation.querySelector<HTMLUListElement>('#local-draft-results')!
  const more = navigation.querySelector<HTMLButtonElement>('#more-local-drafts')!
  const form = navigation.querySelector('form')!
  const nameInput = form.querySelector('input')!
  const create = form.querySelector('button')!
  const status = navigation.querySelector<HTMLElement>('[role=status]')!
  const shortcuts = createDraftShortcuts(window)
  const currentKey = draftKey(current)
  const saveGroups = createDraftGroupWriter({
    ...shortcuts,
    exists: (id) => id === currentKey || localStorage.getItem(id) !== null,
  })
  let currentLabel = ''
  function syncCurrentLabel() {
    let label: string
    try {
      label = shortcuts.readDraftLabel(currentKey)
    } catch {
      // The draft storage error already appears in the editor when the browser denies access.
      return
    }
    if (currentLabel === label) return
    currentLabel = label
    onCurrentLabelChange(label)
  }
  syncCurrentLabel()
  const comparison = mountDraftComparison(
    app.engine,
    () => ({
      label: currentLabel || (current ?? defaultLabel),
      snapshot: app.engine.toJSON(),
      dirty: app.isDirty(),
    }),
    (id, device) => {
      if (busy) return false
      menu.open = false
      return app.revealComponent(id, device)
    },
  )
  const contentSearch = createDraftContentSearch(
    currentKey,
    () => app.engine.getTree(),
    (key) => localStorage.getItem(key),
  )
  shortcuts.rememberVisit(currentKey)
  let busy = false
  let defaultSnapshot: string | undefined
  let inventory: DraftEntry[] | undefined
  let switcher: ReturnType<typeof openCommandPalette> | undefined
  let refreshSwitcherContent: (() => void) | undefined
  let switchTargets = new Map<string, DraftEntry>()
  let switchItems: CommandPaletteItem[] = []
  let groupNames: string[] = []
  let editingGroup: DraftEntry | undefined
  let savingGroup = false
  const pendingArchive = new Set<string>()
  let batchCandidates: DraftEntry[] = []
  let editingLabel: DraftEntry | undefined
  let previousDraftUrl: string | undefined
  let pinned: ReadonlySet<string> = new Set()
  let limit = draftPageSize
  let composing = false
  let imeSettling: number | undefined
  let scannedPhrase = ''
  let contentResults: DraftContentResults | undefined
  let scan: AbortController | undefined
  let scanTimer: number | undefined
  let savedSearch: DraftSearchState | undefined
  let resultPosition: { index: number; draftKey: string; detailIndex?: number } | undefined
  let reviewStart: DraftReviewSearch | undefined
  const visibleMatchCounts = new Map<string, number>()
  const draftLinks = new WeakMap<HTMLAnchorElement, DraftSearchResult>()
  const review = mountDraftSearchReview({
    currentKey,
    search: contentSearch,
    isDraftKey: (key) => draftNameForKey(key) !== undefined,
    open: (state, notice) => void revealReview(state, notice),
    saveProgress: rememberSearch,
    returnToSearch() {
      menu.open = true
      const scope = savedSearch?.review?.switcherScope
      if (scope) {
        shortcuts.setView(scope)
        shortcuts.setGroupFilter(undefined)
        refreshList(true)
      }
      search.focus()
    },
    finish() {
      forgetReview()
      if (menu.open) search.focus()
      else summary.focus()
    },
  })

  function restoreSearch() {
    savedSearch = shortcuts.readNavigation().search
    search.value = savedSearch?.query ?? ''
    searchField.value = savedSearch?.field ?? 'name'
    visibleMatchCounts.clear()
    limit = draftPageSize
    review.sync(savedSearch)
  }
  restoreSearch()

  function searchSnapshot(result?: DraftSearchResult): DraftSearchState | undefined {
    const query = search.value
    if (!query.trim()) return
    const field = searchField.value === 'content' ? 'content' : 'name'
    if (result) return { field, query, result }
    if (savedSearch?.field === field && savedSearch.query === query) return savedSearch
    return { field, query }
  }

  function rememberSearch(next: DraftSearchState | undefined) {
    savedSearch = next
    shortcuts.setSearch(next)
    review.sync(next)
  }

  function forgetReview() {
    if (savedSearch?.review) rememberSearch({ ...savedSearch, review: undefined })
  }

  async function revealReview(state: DraftReviewSearch, notice: HTMLElement) {
    if (busy) return
    const { draftKey, match } = state.result
    const name = draftNameForKey(draftKey)
    notice.textContent = ''
    if (name === undefined) return
    if (draftKey === currentKey) {
      if (app.revealComponent(match.id, match.device)) {
        menu.open = false
        rememberSearch(state)
      } else {
        notice.textContent = '目前無法定位這處文字。請先完成畫布上的編輯，再試一次。'
      }
      return
    }
    const url = new URL(draftUrl(name))
    url.searchParams.set('component', match.id)
    url.searchParams.set('component-device', match.device)
    await open(url.href, { reviewState: state, notice })
  }

  function contentPhrase() {
    return searchField.value === 'content' ? normalizeSearchText(search.value) : ''
  }

  function stopContentSearch() {
    window.clearTimeout(scanTimer)
    scan?.abort()
    scan = undefined
    contentResults = undefined
    scannedPhrase = ''
  }

  function scheduleContentSearch(invalidate = false) {
    const phrase = contentPhrase()
    if (!invalidate && phrase === scannedPhrase) return
    stopContentSearch()
    if (!phrase || !inventory || !menu.open) return
    scannedPhrase = phrase
    const { group, view } = shortcuts.readNavigation()
    const archived = view === 'archived'
    const keys = inventory
      .filter(
        (draft) =>
          (draft.id === currentKey || draft.stored) &&
          draft.archived === archived &&
          (group === undefined || draft.group === group),
      )
      .map((draft) => draft.id)
    const controller = new AbortController()
    scan = controller
    scanTimer = window.setTimeout(async () => {
      const results = await contentSearch.search(keys, phrase, controller.signal)
      if (!results || controller.signal.aborted) return
      contentResults = results
      scan = undefined
      renderResults()
    }, draftContentSearchDelay)
  }

  function draftsForView(view: DraftView, recent: readonly string[]): DraftEntry[] | undefined {
    if (!inventory) return
    const items = inventory.filter((entry) => entry.archived === (view === 'archived'))
    if (view === 'archived') return items
    if (view === 'pinned') return items.filter((entry) => pinned.has(entry.id))
    if (view === 'recent') {
      const entries = new Map(items.map((entry) => [entry.id, entry]))
      return recent.flatMap((key) => {
        const entry = entries.get(key)
        return entry ? [entry] : []
      })
    }
    if (!pinned.size) return items
    return [
      ...items.filter((entry) => pinned.has(entry.id)),
      ...items.filter((entry) => !pinned.has(entry.id)),
    ]
  }

  function updateGroupFilter() {
    const filter = shortcuts.readNavigation().group
    groupNames = [...new Set(inventory?.map(({ group }) => group).filter(Boolean))].sort(
      draftOrder.compare,
    )
    const names = filter && !groupNames.includes(filter) ? [...groupNames, filter] : groupNames
    groupFilter.options.length = 2
    for (const name of names) groupFilter.add(new Option(name, 'group:' + name))
    groupFilter.value = filter === undefined ? '' : filter ? 'group:' + filter : 'ungrouped'
    groupFilterRow.hidden = !groupNames.length && filter === undefined
    if (groupFilterRow.hidden && document.activeElement === groupFilter) search.focus()
  }

  function openGroupDialog(entry: DraftEntry) {
    if (groupDialog.open || busy) return
    editingGroup = entry
    groupDraftName.textContent = entry.label
    groupInput.value = entry.group
    groupInput.removeAttribute('aria-invalid')
    groupStatus.textContent = ''
    groupSuggestions.replaceChildren(...groupNames.map((name) => new Option(name, name)))
    groupDialog.showModal()
    groupInput.focus()
    groupInput.select()
  }

  function openLabelDialog(entry: DraftEntry) {
    if (labelDialog.open || busy) return
    editingLabel = entry
    originalName.textContent = `原始名稱「${entry.originalLabel}」`
    labelInput.value = entry.label
    labelInput.removeAttribute('aria-invalid')
    labelStatus.textContent = ''
    labelDialog.showModal()
    labelInput.focus()
    labelInput.select()
  }

  function draftLink(
    entry: DraftEntry,
    match?: DraftContentMatch,
    individual = false,
    device?: ResponsiveDevice,
  ) {
    const link = document.createElement('a')
    draftLinks.set(link, {
      draftKey: entry.id,
      ...(match && { match: { id: match.id, device: match.device, detail: individual } }),
    })
    link.href = draftLocation(entry.href ?? draftUrl(current), match, device)
    link.dataset.draftFocus = (individual ? 'match:' : 'draft:') + link.href
    return link
  }

  function appendExcerpt(element: HTMLElement, match: DraftContentMatch) {
    const terms = [scannedPhrase]
    highlightSearchText(element, searchExcerpt(match.text, terms), terms)
  }

  function matchRow(entry: DraftEntry, match: DraftContentMatch) {
    const item = document.createElement('li')
    const link = draftLink(entry, match, true)
    const matchContext = [
      match.label !== match.text.trim() ? match.label : undefined,
      match.device === 'tablet' ? '平板版' : match.device === 'mobile' ? '手機版' : undefined,
    ].filter(Boolean)
    if (matchContext.length) {
      const meta = document.createElement('small')
      meta.textContent = matchContext.join(' · ')
      link.append(meta)
    }
    const excerpt = document.createElement('span')
    appendExcerpt(excerpt, match)
    link.append(excerpt)
    item.append(link)
    return item
  }

  function matchDisclosure(entry: DraftEntry, matches: DraftContentMatch[]) {
    const visible = visibleMatchCounts.get(entry.id) ?? 0
    const resultId = `local-draft-matches-${encodeURIComponent(entry.id)}`
    const group = document.createElement('div')
    group.className = 'local-draft-match-group'
    const toggle = document.createElement('button')
    toggle.type = 'button'
    toggle.dataset.draftDisclosure = ''
    toggle.dataset.draftFocus = 'matches:' + entry.id
    toggle.setAttribute('aria-controls', resultId)
    toggle.setAttribute('aria-expanded', String(visible > 0))
    toggle.textContent = `${visible ? '收合' : '查看'} ${matches.length} 個元件`
    toggle.setAttribute('aria-label', `${toggle.textContent}（${entry.label}）`)
    toggle.addEventListener('click', () => {
      if (visible) visibleMatchCounts.delete(entry.id)
      else visibleMatchCounts.set(entry.id, matchPageSize)
      renderResults()
    })
    const results = document.createElement('ul')
    results.id = resultId
    results.className = 'local-draft-match-list'
    results.hidden = !visible
    results.setAttribute('role', 'list')
    results.setAttribute('aria-label', `「${entry.label}」的符合元件`)
    for (const match of matches.slice(0, visible)) results.append(matchRow(entry, match))
    group.append(toggle, results)
    if (visible && visible < matches.length) {
      const showMore = document.createElement('button')
      showMore.type = 'button'
      showMore.dataset.draftMoreMatches = ''
      showMore.dataset.draftFocus = 'more-matches:' + entry.id
      showMore.textContent = `顯示更多元件（${matches.length - visible}）`
      showMore.setAttribute('aria-controls', resultId)
      showMore.setAttribute('aria-label', `${showMore.textContent} · ${entry.label}`)
      showMore.addEventListener('click', () => {
        visibleMatchCounts.set(entry.id, visible + matchPageSize)
        renderResults()
        document.getElementById(resultId)?.children[visible]?.querySelector('a')?.focus()
      })
      group.append(showMore)
    }
    return group
  }

  function compareDraft(
    start: DraftEntry,
    entries: readonly DraftEntry[],
    {
      phrase = '',
      hits,
      initialMatch,
      fromSwitcher,
    }: {
      phrase?: string
      hits?: DraftContentResults['hits']
      initialMatch?: DraftContentMatch
      fromSwitcher?: { trigger: HTMLElement; resume: DraftSwitcherResume }
    },
  ) {
    if (busy) return
    const targets = entries.flatMap((entry) => {
      const { href } = entry
      if (!href) return []
      return [
        {
          id: entry.id,
          label: entry.label,
          initialMatch:
            entry.id === start.id && initialMatch ? initialMatch : hits?.get(entry.id)?.[0],
          read() {
            return (
              localStorage.getItem(entry.id) ??
              (entry.id === draftKey(null) ? (defaultSnapshot ??= initialDocument(null)) : null)
            )
          },
          href: (match?: DraftContentMatch, device?: ResponsiveDevice) =>
            draftLocation(href, match, device),
          open(match?: DraftContentMatch, device?: DraftContentMatch['device']) {
            if (fromSwitcher) {
              openSwitcherDraft(entry, fromSwitcher.resume.query, match, device)
              return
            }
            const destination = draftLink(entry, match, !!match, device)
            void open(destination.href, { result: draftLinks.get(destination) })
          },
        },
      ]
    })
    comparison.open({
      choices: targets,
      selected: start.id,
      phrase,
      ...(fromSwitcher && { returnLabel: '返回快速切換' }),
      restoreFocus(selected, opening, lastMatch) {
        if (fromSwitcher) {
          const { trigger, resume } = fromSwitcher
          const match =
            lastMatch ??
            (selected === start.id ? initialMatch : undefined) ??
            hits?.get(selected)?.[0]
          const resultId = match ? draftMatchResultId(selected, match.id) : selected
          if (!opening && openSwitcher(trigger, { ...resume, resultId })) return
          trigger.focus({ preventScroll: true })
          return
        }
        if (!menu.open) {
          summary.focus({ preventScroll: true })
          return
        }
        const trigger = Array.from(
          list.querySelectorAll<HTMLButtonElement>('[data-draft-compare]'),
        ).find((button) => button.dataset.draftFocus === 'compare:' + start.id)
        ;(trigger ?? search).focus({ preventScroll: true })
      },
    })
  }

  function row(
    entry: DraftEntry,
    matches: DraftContentMatch[] | undefined,
    compareEntry: () => void,
  ) {
    const { id, label, href } = entry
    const first = matches?.[0]
    const matchCount = matches?.length ?? 0
    const item = document.createElement('li')
    item.dataset.draftRow = ''
    const link = href || first ? draftLink(entry, first) : undefined
    const title = link ?? document.createElement('span')
    title.textContent = label
    if (id === currentKey) title.setAttribute('aria-current', 'page')
    if (!link) {
      title.tabIndex = -1
      title.dataset.draftFocus = 'current-draft:' + id
    }
    item.append(title)
    if (href && link) {
      const compare = document.createElement('button')
      compare.type = 'button'
      compare.dataset.draftCompare = ''
      compare.dataset.draftFocus = 'compare:' + id
      compare.textContent = '比對'
      compare.setAttribute('aria-label', `與「${label}」比對`)
      compare.setAttribute('aria-haspopup', 'dialog')
      compare.addEventListener('click', compareEntry)
      item.append(compare)
    }
    const pin = document.createElement('button')
    pin.className = 'local-draft-pin'
    pin.type = 'button'
    pin.dataset.draftPin = id
    pin.setAttribute('aria-pressed', String(pinned.has(id)))
    pin.setAttribute('aria-label', `釘選草稿「${label}」`)
    pin.title = pinned.has(id) ? '取消釘選' : '釘選草稿'
    const groupButton = document.createElement('button')
    groupButton.type = 'button'
    groupButton.dataset.draftGroup = ''
    groupButton.dataset.draftFocus = 'group:' + id
    groupButton.textContent = '分組'
    groupButton.setAttribute('aria-label', `設定「${label}」的草稿群組`)
    groupButton.setAttribute('aria-haspopup', 'dialog')
    groupButton.addEventListener('click', () => openGroupDialog(entry))
    const labelButton = document.createElement('button')
    labelButton.type = 'button'
    labelButton.dataset.draftLabel = ''
    labelButton.dataset.draftFocus = 'label:' + id
    labelButton.textContent = '改名'
    labelButton.setAttribute('aria-label', `重新命名草稿「${label}」`)
    labelButton.setAttribute('aria-haspopup', 'dialog')
    labelButton.addEventListener('click', () => openLabelDialog(entry))
    item.append(groupButton, labelButton, pin)
    if (entry.stored) {
      const archive = document.createElement('button')
      archive.type = 'button'
      archive.dataset.draftArchive = ''
      archive.dataset.draftFocus = 'archive:' + id
      archive.textContent = entry.archived ? '解除封存' : '封存'
      archive.setAttribute('aria-label', `${archive.textContent}草稿「${label}」`)
      if (pendingArchive.has(id)) archive.setAttribute('aria-disabled', 'true')
      archive.addEventListener('click', () => void changeArchive(entry, archive))
      item.append(archive)
    }
    if (entry.group) {
      const group = document.createElement('small')
      group.className = 'local-draft-group-name'
      group.dir = 'auto'
      group.textContent = entry.group
      item.append(group)
    }
    if (first && !(matchCount > 1 && visibleMatchCounts.has(id))) {
      const excerpt = document.createElement('small')
      excerpt.className = 'local-draft-excerpt'
      if (matchCount === 1) excerpt.append('1 個元件 · ')
      appendExcerpt(excerpt, first)
      item.append(excerpt)
    }
    if (matches && matches.length > 1) item.append(matchDisclosure(entry, matches))
    return item
  }

  function locateResult(entries: DraftEntry[] | undefined) {
    const result = searchSnapshot()?.result
    if (!entries || !result) return
    const index = entries.findIndex((entry) => entry.id === result.draftKey)
    if (index < 0) return
    if (!result.match) return { index, draftKey: result.draftKey }
    const { id, device, detail } = result.match
    const hits = contentResults?.hits.get(result.draftKey) ?? []
    const matchIndex = hits.findIndex((hit) => hit.id === id && hit.device === device)
    if (matchIndex < 0) return
    const detailIndex = hits.length > 1 && (detail || matchIndex > 0) ? matchIndex : undefined
    return { index, draftKey: result.draftKey, detailIndex }
  }

  function renderResults(resetScroll = false) {
    const { view, recent, group } = shortcuts.readNavigation()
    const previousDraft = draftsForView('recent', recent)?.find((entry) => entry.href)
    const returnWasFocused = document.activeElement === returnToDraft
    previousDraftUrl = previousDraft?.href
    returnToDraft.hidden = !previousDraft
    if (previousDraft) returnToDraft.textContent = `切回「${previousDraft.label}」`
    else if (returnWasFocused) search.focus()
    const hasArchived = inventory?.some((entry) => entry.archived)
    for (const button of views) {
      button.setAttribute('aria-pressed', String(button.dataset.draftView === view))
      if (button.dataset.draftView === 'archived')
        button.hidden = view !== 'archived' && !hasArchived
    }
    const phrase = contentPhrase()
    const terms =
      searchField.value === 'name'
        ? foldDraftName(search.value).trim().split(/\s+/).filter(Boolean)
        : []
    const matches = draftsForView(view, recent)?.filter(
      (entry) =>
        (group === undefined || entry.group === group) &&
        (phrase
          ? contentResults?.hits.has(entry.id)
          : terms.every((term) => entry.searchKey.includes(term))),
    )
    batchCandidates = matches?.filter(({ stored, id }) => stored || id === currentKey) ?? []
    batchGroup.disabled = busy || !batchCandidates.length || !!(phrase && scan)
    batchArchive.disabled = batchGroup.disabled || !batchCandidates.some(({ stored }) => stored)
    batchArchive.textContent = view === 'archived' ? '批次解除封存' : '批次封存'
    resultPosition = locateResult(matches)
    place.hidden = !resultPosition
    if (place.hidden && document.activeElement === place) search.focus()
    const hits = phrase ? contentResults?.hits : undefined
    reviewStart = undefined
    const firstDraft = matches?.[resultPosition?.index ?? 0]
    const matching = firstDraft && hits?.get(firstDraft.id)
    const offset = resultPosition?.detailIndex ?? 0
    const firstMatch = matching?.[offset]
    if (matches && firstDraft && firstMatch) {
      reviewStart = {
        field: 'content',
        query: search.value,
        result: {
          draftKey: firstDraft.id,
          match: { id: firstMatch.id, device: firstMatch.device, detail: true },
        },
        review: { ...searchSnapshot()?.review, draftKeys: matches.map(({ id }) => id), offset },
      }
    }
    startReview.hidden = !reviewStart
    if (startReview.hidden && document.activeElement === startReview) search.focus()
    const active = document.activeElement as HTMLElement | null
    const focused = active && list.contains(active) ? active : null
    const focusedAction = focused?.dataset.draftFocus
    const focusedPin = focused?.dataset.draftPin
    const scrollTop = list.scrollTop
    const items = document.createDocumentFragment()
    const visible = matches?.slice(0, limit) ?? []
    for (const entry of visible) {
      items.append(
        row(entry, hits?.get(entry.id), () => compareDraft(entry, matches ?? [], { phrase, hits })),
      )
    }
    list.replaceChildren(items)
    list.hidden = !visible.length
    list.scrollTop = resetScroll ? 0 : scrollTop
    list.setAttribute(
      'aria-label',
      phrase
        ? '草稿內容搜尋結果'
        : group !== undefined
          ? '草稿群組結果'
          : terms.length && view === 'all'
            ? '草稿搜尋結果'
            : draftViewNames[view],
    )
    clearQuery.hidden = !search.value
    more.hidden = !matches || matches.length <= limit
    let statusText = ''
    if (phrase && scan) statusText = '正在搜尋草稿內容…'
    else if (matches?.length === 0) {
      if (phrase) statusText = '找不到含有這段文字的草稿。'
      else if (terms.length) statusText = '找不到符合名稱的草稿。'
      else if (group !== undefined) statusText = '這個範圍沒有符合群組的草稿。'
      else if (view === 'pinned') statusText = '尚未釘選草稿。'
      else if (view === 'recent') statusText = '還沒有最近開啟的草稿。'
      else if (view === 'archived') statusText = '目前沒有已封存的草稿。'
    } else if (matches && visible.length < matches.length) {
      statusText = `顯示 ${visible.length}／${matches.length} 份草稿。`
    } else if (matches && (phrase || terms.length || group !== undefined)) {
      statusText = `找到 ${matches.length} 份草稿。`
    }
    const unavailable = phrase ? (contentResults?.unavailable ?? 0) : 0
    const message = unavailable ? `${statusText}有 ${unavailable} 份草稿無法讀取內容。` : statusText
    if (count.textContent !== message) count.textContent = message
    if (focusedPin) {
      const matchingPin = Array.from(
        list.querySelectorAll<HTMLButtonElement>('[data-draft-pin]'),
      ).find((button) => button.dataset.draftPin === focusedPin)
      const activeView = views.find((button) => button.dataset.draftView === view)
      ;(matchingPin ?? activeView)?.focus()
    } else if (focusedAction) {
      const matchingAction = Array.from(
        list.querySelectorAll<HTMLElement>('[data-draft-focus]'),
      ).find((element) => element.dataset.draftFocus === focusedAction)
      ;(matchingAction ?? search).focus()
    }
  }

  function refreshList(contentChanged = false) {
    if (!menu.open) {
      inventory = undefined
      stopContentSearch()
      return
    }
    const previous = inventory
    try {
      const drafts = readDraftInventory()
      inventory = drafts.entries
      pinned = drafts.pins
      if (status.textContent === draftListReadError) status.textContent = ''
    } catch {
      inventory = undefined
      status.textContent = draftListReadError
    }
    const activeGroup = shortcuts.readNavigation().group
    const inventoryChanged =
      previous?.length !== inventory?.length ||
      previous?.some((entry, index) => {
        const next = inventory?.[index]
        return (
          entry.id !== next?.id ||
          entry.stored !== next.stored ||
          entry.archived !== next.archived ||
          (activeGroup !== undefined &&
            (entry.group === activeGroup) !== (next.group === activeGroup))
        )
      })
    scheduleContentSearch(contentChanged || inventoryChanged)
    updateGroupFilter()
    renderResults()
  }

  function readDraftInventory() {
    const keys = Object.keys(localStorage)
    const stored = new Set(keys)
    const names = keys
      .filter((key) => key.startsWith(prefix))
      .map((key) => key.slice(prefix.length))
      .filter(validName)
      .filter((name) => name !== current)
    const entryFor = (name: string | null): DraftEntry => {
      const id = draftKey(name)
      const originalLabel = name ?? defaultLabel
      const label =
        (stored.has(draftLabelPrefix + id) && shortcuts.readDraftLabel(id)) || originalLabel
      return {
        id,
        label,
        originalLabel,
        searchKey: foldDraftName(label === originalLabel ? label : `${label} ${originalLabel}`),
        href: name === current ? undefined : draftUrl(name),
        stored: stored.has(id),
        archived: stored.has(id) && stored.has(draftArchivePrefix + id) && shortcuts.isArchived(id),
        group: stored.has(draftGroupPrefix + id) ? shortcuts.readDraftGroup(id) : '',
      }
    }
    return {
      entries: [
        entryFor(null),
        ...(current === null ? [] : [entryFor(current)]),
        ...names.map(entryFor).sort((a, b) => draftOrder.compare(a.label, b.label)),
      ],
      pins: shortcuts.readPins(keys),
    }
  }

  function refreshSwitcher() {
    try {
      const { entries, pins } = readDraftInventory()
      switchTargets = new Map()
      switchItems = entries.flatMap((entry) => {
        const { id, label, originalLabel, searchKey, group, href } = entry
        if (!href || entry.archived) return []
        switchTargets.set(id, entry)
        const description = [
          group,
          originalLabel !== label && originalLabel,
          pins.has(id) && '已釘選',
        ]
          .filter(Boolean)
          .join(' · ')
        return [{ id, label, description, keywords: [searchKey, foldDraftName(group)] }]
      })
      switchItems.sort((a, b) => Number(pins.has(b.id)) - Number(pins.has(a.id)))
      if (refreshSwitcherContent) refreshSwitcherContent()
      else switcher?.refresh()
      return true
    } catch {
      switcher?.close()
      switchStatus.textContent = draftListReadError
      return false
    }
  }

  function openSwitcherDraft(
    entry: DraftEntry,
    query: string,
    match?: DraftContentMatch,
    device = match?.device,
    review?: DraftSearchReview,
  ) {
    if (!entry.href) return
    let switchSearch: DraftSearchState | undefined
    if (match) {
      switchSearch = {
        field: 'content',
        query,
        result: {
          draftKey: entry.id,
          match: { id: match.id, device: match.device, detail: true },
        },
        ...(review && { review }),
      }
    }
    void open(draftLocation(entry.href, match, device), {
      notice: switchStatus,
      destinationKey: entry.id,
      switchSearch,
    })
  }

  function openSwitcher(trigger?: HTMLElement, resume?: DraftSwitcherResume): boolean {
    if (
      busy ||
      switcher ||
      document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')
    )
      return false
    switchStatus.textContent = ''
    if (!refreshSwitcher()) return false
    const active = document.activeElement
    const restore =
      active instanceof HTMLElement && active !== document.body && !menu.contains(active)
        ? active
        : switchTrigger
    const opener = trigger ?? restore
    menu.open = false
    let searchingContent = resume?.content ?? false
    let searchQuery = resume?.query ?? ''
    let preferredResult = searchingContent ? resume?.resultId : undefined
    let matches: DraftContentResults | undefined
    const textOptions = new Map<
      string,
      { draftId: string; hit: DraftContentMatch; command: CommandPaletteItem }
    >()
    let scanController: AbortController | undefined
    let scanTimeout: number | undefined
    function stopScan() {
      window.clearTimeout(scanTimeout)
      scanController?.abort()
      scanController = undefined
    }
    function scanContent() {
      stopScan()
      matches = undefined
      textOptions.clear()
      const phrase = normalizeSearchText(searchQuery)
      if (!searchingContent || !phrase) return
      const keys = [...switchTargets.values()].flatMap((entry) => (entry.stored ? [entry.id] : []))
      const controller = new AbortController()
      scanController = controller
      scanTimeout = window.setTimeout(async () => {
        const result = await contentSearch.search(keys, phrase, controller.signal)
        if (controller.signal.aborted) return
        matches = result
        for (const item of switchItems) {
          const hits = matches?.hits.get(item.id) ?? []
          for (const [index, hit] of hits.entries()) {
            const id = draftMatchResultId(item.id, hit.id)
            const device = { desktop: '桌面', tablet: '平板', mobile: '手機' }[hit.device]
            const position = hits.length > 1 ? `第 ${index + 1} 處` : ''
            const label = position ? `${item.label} · ${hit.label || position}` : item.label
            const description = [
              item.description,
              hit.label && position,
              device,
              searchExcerpt(hit.text, [phrase]),
            ]
              .filter(Boolean)
              .join(' · ')
            textOptions.set(id, {
              draftId: item.id,
              hit,
              command: { id, label, description },
            })
          }
        }
        scanController = undefined
        switcher?.refresh(preferredResult)
        preferredResult = undefined
      }, draftContentSearchDelay)
    }
    const contentEmpty = () =>
      scanController
        ? '正在搜尋草稿內容…'
        : !searchQuery.trim()
          ? '輸入一段頁面文字，即可搜尋其他草稿。'
          : matches?.unavailable
            ? '沒有符合的草稿。部分草稿目前無法讀取。'
            : '找不到含有這段文字的草稿。'
    const copy = {
      title: '快速切換草稿',
      search: '搜尋草稿名稱或群組',
      results: '可切換的草稿',
      scope: '快速切換範圍',
      all: '使用中的草稿',
      recent: '最近開啟',
      none: '目前沒有其他草稿。',
      none_recent: '尚無其他最近開啟的草稿。',
      empty: '沒有符合的草稿。',
      count: '{count} 份草稿',
      one: '1 份草稿',
      range: '第 {start}–{end} 份，共 {count} 份草稿',
      more: '顯示更多草稿',
      previous: '上一批草稿',
      result_action: '草稿操作',
      primary_action: '切換',
      secondary_action: '比對',
      keys: '↑ ↓ 選擇 · Enter 切換 · {keys} 比對',
      secondary_keys: '↑ ↓ 選擇 · Enter 比對',
      unavailable: '這份草稿目前無法開啟。',
    } as const
    scanContent()
    switcher = openCommandPalette({
      mount: switchMount,
      trigger: opener,
      initialQuery: resume?.query,
      initialScope: resume?.scope,
      initialResultId: resume?.resultId,
      initialSecondary: resume?.compare,
      label(key) {
        if (searchingContent) {
          if (key === 'search') return '搜尋草稿中的頁面文字'
          if (key === 'empty' || key === 'none' || key === 'none_recent') return contentEmpty()
          if (key === 'primary_action') return '切換並定位'
          if (key === 'keys') return '↑ ↓ 選擇 · Enter 切換並定位 · {keys} 比對'
          if (key === 'results') return '相符的文字位置'
          if (key === 'count') return '{count} 處文字'
          if (key === 'one') return '1 處文字'
          if (key === 'range') return '第 {start}–{end} 處，共 {count} 處文字'
          if (key === 'more') return '顯示更多文字位置'
          if (key === 'previous') return '上一批文字位置'
        }
        return copy[key as keyof typeof copy]
      },
      getCommands() {
        return searchingContent
          ? Array.from(textOptions.values(), ({ command }) => command)
          : switchItems
      },
      getRecentCommands() {
        const recent = shortcuts.readNavigation().recent
        return searchingContent
          ? recent.flatMap(
              (id) => matches?.hits.get(id)?.map((hit) => draftMatchResultId(id, hit.id)) ?? [id],
            )
          : recent
      },
      refineSearch: (query) =>
        searchingContent
          ? { text: '', accepts: (item) => textOptions.has(item.id) }
          : { text: foldDraftName(query) },
      onQueryChange(query) {
        searchQuery = query
        preferredResult = undefined
        if (searchingContent) scanContent()
      },
      resultFilter: {
        checked: searchingContent,
        label: () => '搜尋頁面文字',
        onChange(checked) {
          searchingContent = checked
          preferredResult = undefined
          refreshSwitcherContent?.()
        },
      },
      run(id) {
        const text = textOptions.get(id)
        const entry = switchTargets.get(text?.draftId ?? id)
        if (entry) openSwitcherDraft(entry, searchQuery, text?.hit)
      },
      resultAction: {
        label: () => (searchingContent ? '逐筆核對' : undefined),
        run(id, results, { query, scope }) {
          const selected = textOptions.get(id)
          if (!selected) return
          const entry = switchTargets.get(selected.draftId)
          const offset =
            matches?.hits.get(selected.draftId)?.findIndex(({ id }) => id === selected.hit.id) ?? -1
          if (!entry || offset < 0) return
          const draftKeys = new Set<string>()
          for (const result of results) {
            const text = textOptions.get(result.id)
            if (text) draftKeys.add(text.draftId)
          }
          openSwitcherDraft(entry, query, selected.hit, selected.hit.device, {
            draftKeys: [...draftKeys],
            offset,
            switcherScope: scope === 'recent' ? 'recent' : 'all',
          })
        },
      },
      runSecondary(id, results, { query, scope, secondarySelected }) {
        const text = textOptions.get(id)
        const start = switchTargets.get(text?.draftId ?? id)
        if (!start) return
        const draftIds = new Set(results.map(({ id }) => textOptions.get(id)?.draftId ?? id))
        const choices = [...draftIds].flatMap((draftId) => {
          const target = switchTargets.get(draftId)
          return target ? [target] : []
        })
        compareDraft(start, choices, {
          phrase: searchingContent ? normalizeSearchText(query) : '',
          hits: matches?.hits,
          initialMatch: text?.hit,
          fromSwitcher: {
            trigger: opener,
            resume: {
              query,
              scope: scope === 'recent' ? 'recent' : 'all',
              resultId: id,
              compare: secondarySelected,
              content: searchingContent,
            },
          },
        })
      },
      onClose() {
        stopScan()
        refreshSwitcherContent = undefined
        switcher = undefined
      },
    })
    refreshSwitcherContent = () => {
      scanContent()
      switcher?.refresh()
    }
    return true
  }

  function refreshGroups() {
    if (shortcuts.readNavigation().group !== undefined) forgetReview()
    refreshList()
  }

  async function saveArchive(id: string, archived: boolean): Promise<ArchiveResult> {
    try {
      return await withDraftWriteLock(id, () => {
        if (localStorage.getItem(id) === null) return 'missing'
        if (shortcuts.isArchived(id) === archived) return 'unchanged'
        shortcuts.setArchived(id, archived)
        return 'saved'
      })
    } catch {
      return 'failed'
    }
  }

  function refreshArchives(ids: readonly string[]) {
    if (ids.some((id) => savedSearch?.review?.draftKeys.includes(id))) forgetReview()
    refreshList()
    if (switcher) refreshSwitcher()
  }

  async function changeArchive(entry: DraftEntry, trigger: HTMLButtonElement) {
    const { id, label } = entry
    if (busy || pendingArchive.has(id)) return
    const archived = !entry.archived
    pendingArchive.add(id)
    trigger.setAttribute('aria-disabled', 'true')
    const result = await saveArchive(id, archived)
    pendingArchive.delete(id)
    trigger.removeAttribute('aria-disabled')
    if (result === 'missing') status.textContent = '找不到這份草稿，請重新確認清單。'
    else if (result === 'failed') status.textContent = '目前無法更新封存狀態，請再試一次。'
    else status.textContent = archived ? `已封存「${label}」。` : `已解除封存「${label}」。`
    refreshArchives(result === 'saved' || result === 'unchanged' ? [id] : [])
  }

  mountDraftBatchActions({
    groupTrigger: batchGroup,
    archiveTrigger: batchArchive,
    fallback: search,
    entries: () => batchCandidates,
    groups: () => groupNames,
    inArchive: () => shortcuts.readNavigation().view === 'archived',
    normalizeQuery: foldDraftName,
    saveGroups,
    saveArchive,
    changed(message, archivedIds) {
      status.textContent = message
      if (archivedIds) refreshArchives(archivedIds)
      else refreshGroups()
    },
  })

  function updateQuery() {
    if (!search.value.trim() && savedSearch) rememberSearch(undefined)
    else if (
      savedSearch?.review &&
      (searchField.value !== savedSearch.field || search.value !== savedSearch.query)
    )
      forgetReview()
    limit = draftPageSize
    if (contentPhrase() !== scannedPhrase) visibleMatchCounts.clear()
    if (inventory) {
      scheduleContentSearch()
      renderResults(true)
    } else refreshList()
  }

  function clearSearch() {
    search.value = ''
    search.focus()
    updateQuery()
  }

  async function open(
    url: string,
    options?: {
      newName?: string
      result?: DraftSearchResult
      reviewState?: DraftReviewSearch
      switchSearch?: DraftSearchState
      notice?: HTMLElement
      destinationKey?: string
      signal?: AbortSignal
      validateDestination?(): string | undefined
      prepareNavigation?(target: URL): void
    },
  ) {
    if (busy || options?.signal?.aborted) return false
    const {
      newName,
      result: chosen,
      reviewState,
      switchSearch,
      notice = status,
      destinationKey,
      signal,
      validateDestination,
      prepareNavigation,
    } = options ?? {}
    const query = reviewState ?? searchSnapshot(chosen)
    const startingSearch = savedSearch
    const startingNavigation = reviewState ? shortcuts.readNavigation() : undefined
    busy = true
    review.setNavigating(true)
    create.disabled = true
    batchGroup.disabled = true
    batchArchive.disabled = true
    returnToDraft.setAttribute('aria-disabled', 'true')
    nameInput.readOnly = true
    notice.textContent = ''
    try {
      const stale = validateDestination?.()
      if (stale) {
        notice.textContent = stale
        return false
      }
      if (app.isDirty() || app.isSaving()) {
        notice.textContent = '正在儲存目前草稿…'
        try {
          await app.save()
        } catch {
          notice.textContent = '目前草稿未能儲存。請處理存檔訊息後再切換。'
          return false
        }
      }
      const pendingClipboard = finishClipboardWrite()
      if (pendingClipboard) {
        notice.textContent = '正在保留已複製的圖層…'
        await pendingClipboard
      }
      const canLeave = () => !app.isDirty() && !app.isSaving()
      const result =
        newName === undefined ? null : await createDraft(newName, initialDocument, canLeave)
      if (result === 'exists') {
        notice.textContent = '已有同名草稿。請從清單開啟，或輸入其他名稱。'
        nameInput.focus()
        return false
      }
      const searchToVerify = reviewState ?? switchSearch
      if (searchToVerify?.result?.match) {
        const { draftKey, match } = searchToVerify.result
        const hits = await contentSearch.search(
          [draftKey],
          normalizeSearchText(searchToVerify.query),
          new AbortController().signal,
        )
        if (
          !hits?.hits
            .get(draftKey)
            ?.some(({ id, device }) => id === match.id && device === match.device)
        ) {
          notice.textContent = '目的草稿已變更，請核對更新後的搜尋結果。'
          review.refresh()
          if (menu.open) refreshList(true)
          return false
        }
      }
      if (result === 'changed' || !canLeave()) {
        notice.textContent = '編輯內容又有變更，請儲存後再切換草稿。'
        return false
      }
      if (
        destinationKey &&
        destinationKey !== draftKey(null) &&
        localStorage.getItem(destinationKey) === null
      ) {
        notice.textContent = '目的草稿已不存在。請重新選擇要開啟的草稿。'
        return false
      }
      const latest = searchSnapshot()
      if (
        reviewState &&
        (startingSearch !== savedSearch ||
          startingNavigation?.view !== shortcuts.readNavigation().view ||
          startingNavigation?.group !== shortcuts.readNavigation().group ||
          latest?.field !== reviewState.field ||
          latest.query !== reviewState.query)
      ) {
        notice.textContent = '搜尋條件已變更，請從目前的結果重新開始核對。'
        return false
      }
      if (signal?.aborted) return false
      const changed = validateDestination?.()
      if (changed) {
        notice.textContent = changed
        return false
      }
      const sameSearch = query?.field === latest?.field && query?.query === latest?.query
      rememberSearch(switchSearch ?? (sameSearch ? query : latest))
      if (prepareNavigation) {
        const target = new URL(url)
        prepareNavigation(target)
        url = target.href
      }
      location.assign(url)
      return true
    } catch (error) {
      notice.textContent =
        error instanceof DraftLockError
          ? error.message
          : '無法開啟草稿。請確認瀏覽器允許儲存資料，且有足夠空間。'
      return false
    } finally {
      busy = false
      review.setNavigating(false)
      create.disabled = false
      returnToDraft.removeAttribute('aria-disabled')
      nameInput.readOnly = false
      refreshList()
    }
  }

  const source = linkedDraftSource(currentKey)
  if (source) {
    linkedReturn.hidden = false
    linkedReturnButton.textContent = source.review
      ? '返回連入連結檢查'
      : `返回來源草稿「${source.name ?? defaultLabel}」`
    linkedReturnButton.addEventListener('click', () => {
      const url = new URL(draftUrl(source.name))
      if (source.review) url.searchParams.set(returnToIncomingReview, '1')
      void open(url.href, {
        destinationKey: source.key,
        notice: linkedReturnStatus,
      })
    })
  }

  async function openReviewedDraft(
    key: string,
    saved: string,
    request: { componentId: string; device: ResponsiveDevice; signal: AbortSignal },
    fromIncomingReview = false,
    repair?: DraftLinkRepairPlan,
  ) {
    const name = draftNameForKey(key)
    if (name === undefined || key === currentKey || request.signal.aborted) return false
    const url = new URL(draftUrl(name))
    url.searchParams.set(linkedFrom, currentKey)
    if (fromIncomingReview) url.searchParams.set(linkedReview, '1')
    url.searchParams.set('component', request.componentId)
    url.searchParams.set('component-device', request.device)
    const notice = document.createElement('p')
    const opened = await open(url.href, {
      destinationKey: key,
      signal: request.signal,
      notice,
      prepareNavigation: repair ? (url) => stageDraftLinkRepair(url, repair) : undefined,
      validateDestination() {
        if (localStorage.getItem(key) !== saved) {
          return fromIncomingReview
            ? '來源草稿已變更。請重新檢查這份清單。'
            : '連結草稿已變更。請返回連結網址，再開啟預覽核對。'
        }
      },
    })
    return opened || notice.textContent || false
  }

  const openLinkedDraft: OpenLinkedDraft = (key, saved, request) =>
    openReviewedDraft(key, saved, {
      componentId: request.componentId ?? request.snapshot.root.id,
      device: request.device,
      signal: request.signal,
    })

  const openIncomingLinks = mountDraftIncomingLinks({
    app,
    currentKey,
    listKeys: () =>
      Object.keys(localStorage).filter(
        (key) => key !== currentKey && draftNameForKey(key) !== undefined,
      ),
    labelFor: (key) => shortcuts.readDraftLabel(key) || draftNameForKey(key) || defaultLabel,
    openSource: ({ key, saved, link }, signal, repairAnchor) =>
      openReviewedDraft(
        key,
        saved,
        { componentId: link.sourceId, device: link.devices[0] ?? 'desktop', signal },
        true,
        repairAnchor !== undefined
          ? {
              sourceKey: key,
              targetKey: currentKey,
              sourceId: link.sourceId,
              oldHref: link.href,
              anchor: repairAnchor,
            }
          : undefined,
      ),
  })
  const reviewUrl = new URL(location.href)
  if (reviewUrl.searchParams.get(returnToIncomingReview) === '1') {
    reviewUrl.searchParams.delete(returnToIncomingReview)
    history.replaceState(history.state, '', reviewUrl)
    queueMicrotask(() => openIncomingLinks(true))
  }
  const repair = takeDraftLinkRepair(currentKey, source?.review ? source.key : undefined)
  if (repair)
    queueMicrotask(() =>
      openDraftLinkRepair(app, repair, linkedReturnButton, () => {
        linkedReturnStatus.textContent = '已更新連結。可使用復原，或返回檢查並儲存。'
      }),
    )

  returnToDraft.addEventListener('click', () => {
    if (previousDraftUrl) void open(previousDraftUrl)
  })
  startReview.addEventListener('click', () => {
    if (reviewStart) void revealReview(reviewStart, status)
  })
  list.addEventListener('click', (event) => {
    const pin =
      event.target instanceof Element && event.target.closest<HTMLButtonElement>('[data-draft-pin]')
    if (pin && pin.dataset.draftPin) {
      const key = pin.dataset.draftPin
      const pinError = '目前無法儲存釘選，這次變更會保留在此頁。'
      if (!shortcuts.setPinned(key, pin.getAttribute('aria-pressed') !== 'true'))
        status.textContent = pinError
      else if (status.textContent === pinError) status.textContent = ''
      refreshList()
      return
    }
    const link = event.target instanceof Element && event.target.closest('a')
    if (!link || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return
    event.preventDefault()
    const result = draftLinks.get(link)
    if (result?.draftKey === currentKey && result.match) {
      if (!busy && app.revealComponent(result.match.id, result.match.device)) {
        rememberSearch(searchSnapshot(result))
        menu.open = false
      }
      return
    }
    void open(link.href, { result })
  })
  search.addEventListener('compositionstart', () => {
    composing = true
    window.clearTimeout(imeSettling)
    imeSettling = undefined
  })
  search.addEventListener('compositionend', () => {
    composing = false
    updateQuery()
    imeSettling = window.setTimeout(() => {
      imeSettling = undefined
    }, 0)
  })
  search.addEventListener('input', () => {
    if (!composing) updateQuery()
  })
  search.addEventListener('focus', () => {
    if (!inventory) refreshList()
  })
  searchField.addEventListener('change', () => {
    updateQuery()
    search.focus()
  })
  groupFilter.addEventListener('change', () => {
    const value = groupFilter.value
    forgetReview()
    shortcuts.setGroupFilter(
      value === '' ? undefined : value === 'ungrouped' ? '' : value.slice('group:'.length),
    )
    stopContentSearch()
    updateQuery()
  })
  groupForm.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (!editingGroup || savingGroup) return
    const name = normalizeDraftGroup(groupInput.value)
    if (name === undefined) {
      groupStatus.textContent = '群組名稱最多 40 字，且不可包含控制字元。'
      groupInput.setAttribute('aria-invalid', 'true')
      groupInput.focus()
      return
    }
    savingGroup = groupSave.disabled = groupCancel.disabled = true
    groupStatus.textContent = '正在儲存群組…'
    try {
      const [result] = await saveGroups([editingGroup], name)
      if (result?.kind === 'missing') {
        groupStatus.textContent = '找不到這份草稿。請關閉視窗後重新整理清單。'
        return
      }
      if (result?.kind === 'conflict') {
        const group = result.group
        editingGroup = { ...editingGroup, group }
        groupStatus.textContent = `其他分頁已將這份草稿設為${group ? `「${group}」` : '未分組'}。請核對後再儲存。`
        return
      }
      if (result?.kind === 'failed') throw new DraftLockError()
      refreshGroups()
      groupDialog.close()
    } catch {
      groupStatus.textContent = '無法儲存群組。請確認此瀏覽器允許儲存資料。'
    } finally {
      savingGroup = groupSave.disabled = groupCancel.disabled = false
    }
  })
  groupCancel.addEventListener('click', () => groupDialog.close())
  groupDialog.addEventListener('cancel', (event) => {
    if (savingGroup) event.preventDefault()
  })
  groupDialog.addEventListener('close', () => {
    const key = editingGroup && 'group:' + editingGroup.id
    editingGroup = undefined
    const button = Array.from(list.querySelectorAll<HTMLButtonElement>('[data-draft-group]')).find(
      (item) => item.dataset.draftFocus === key,
    )
    ;(button ?? (groupFilterRow.hidden ? search : groupFilter)).focus()
  })
  labelForm.addEventListener('submit', (event) => {
    event.preventDefault()
    if (!editingLabel) return
    const { id, originalLabel } = editingLabel
    const label = normalizeDraftLabel(labelInput.value)
    if (label === undefined) {
      labelStatus.textContent = '工作區名稱最多 80 字，且不可包含控制字元。'
      labelInput.setAttribute('aria-invalid', 'true')
      labelInput.focus()
      return
    }
    try {
      if (id !== currentKey && id !== draftKey(null) && localStorage.getItem(id) === null) {
        labelStatus.textContent = '找不到這份草稿。請關閉視窗後重新整理清單。'
        return
      }
      shortcuts.setDraftLabel(id, label === originalLabel ? '' : label)
    } catch {
      labelStatus.textContent = '無法儲存名稱。請確認此瀏覽器允許儲存資料。'
      return
    }
    if (id === currentKey) syncCurrentLabel()
    refreshList()
    labelDialog.close()
  })
  labelDialog
    .querySelector('#draft-label-cancel')!
    .addEventListener('click', () => labelDialog.close())
  labelDialog.addEventListener('close', () => {
    const focusKey = editingLabel && 'label:' + editingLabel.id
    editingLabel = undefined
    const button = Array.from(list.querySelectorAll<HTMLButtonElement>('[data-draft-label]')).find(
      (item) => item.dataset.draftFocus === focusKey,
    )
    ;(button ?? search).focus()
  })
  for (const button of views) {
    button.addEventListener('click', () => {
      const view = draftViews.find((mode) => mode === button.dataset.draftView)
      if (!view) return
      const previous = shortcuts.readNavigation().view
      if (view !== previous) forgetReview()
      if ((view === 'archived') !== (previous === 'archived')) stopContentSearch()
      shortcuts.setView(view)
      updateQuery()
    })
  }
  clearQuery.addEventListener('click', clearSearch)
  place.addEventListener('click', () => {
    if (!resultPosition) return
    const { index, draftKey, detailIndex } = resultPosition
    limit = Math.max(limit, Math.ceil((index + 1) / draftPageSize) * draftPageSize)
    if (detailIndex !== undefined) {
      const shown = Math.ceil((detailIndex + 1) / matchPageSize) * matchPageSize
      visibleMatchCounts.set(draftKey, Math.max(visibleMatchCounts.get(draftKey) ?? 0, shown))
    }
    renderResults()
    const row = list.children[index]
    const result =
      detailIndex === undefined
        ? row?.querySelector<HTMLElement>(':scope > a, :scope > span')
        : row?.querySelector('.local-draft-match-list')?.children[detailIndex]?.querySelector('a')
    ;(result ?? search).focus()
  })
  more.addEventListener('click', () => {
    const previous = limit
    limit += draftPageSize
    renderResults()
    const next = list.children[previous]?.querySelector<HTMLElement>('a,[data-draft-pin]')
    ;(next ?? search).focus()
  })
  summary.setAttribute('aria-keyshortcuts', 'ArrowDown')
  menu.addEventListener('keydown', (event) => {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.keyCode === 229 ||
      composing ||
      imeSettling !== undefined ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return
    if (event.target === summary) {
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        menu.open = true
        search.focus()
      }
      return
    }
    const inSearch = event.target === search
    const actions = Array.from(
      list.querySelectorAll<HTMLElement>('a,[data-draft-disclosure],[data-draft-more-matches]'),
    )
    const target = event.target as HTMLElement
    const index = actions.indexOf(target)
    if (!inSearch && index === -1) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      const expanded = target
        .closest('[data-draft-row]')
        ?.querySelector<HTMLButtonElement>('[data-draft-disclosure][aria-expanded="true"]')
      if (expanded) {
        expanded.focus()
        expanded.click()
      } else if (search.value) clearSearch()
      else {
        menu.open = false
        summary.focus()
      }
      return
    }
    const firstLink = actions[0]
    if (inSearch && event.key === 'Enter' && search.value.trim() && firstLink) {
      event.preventDefault()
      firstLink.click()
      return
    }
    const next =
      event.key === 'ArrowDown'
        ? actions[index + 1]
        : event.key === 'ArrowUp' && !inSearch
          ? index === 0
            ? search
            : actions[index - 1]
          : undefined
    if (next) {
      event.preventDefault()
      next.focus()
    }
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const name = nameInput.value.trim().normalize('NFC')
    if (!validName(name)) {
      status.textContent = '請輸入 1 至 80 字的草稿名稱，並保留「預設草稿」供原草稿使用。'
      nameInput.focus()
      return
    }
    void open(draftUrl(name), { newName: name })
  })
  menu.addEventListener('toggle', () => {
    if (!menu.open || !inventory) refreshList()
  })
  window.addEventListener('storage', (event) => {
    comparison.notifyStorageChange(event.key)
    const contentChanged =
      event.key === null || event.key === draftKey(null) || event.key.startsWith(prefix)
    if (contentChanged) {
      contentSearch.forget(event.key)
      review.refresh()
    }
    const groupChanged = event.key === null || event.key.startsWith(draftGroupPrefix)
    const labelChanged = event.key === null || event.key.startsWith(draftLabelPrefix)
    const archiveChanged = event.key === null || event.key.startsWith(draftArchivePrefix)
    if (groupChanged && shortcuts.readNavigation().group !== undefined) forgetReview()
    if (
      archiveChanged &&
      (event.key === null ||
        savedSearch?.review?.draftKeys.includes(event.key.slice(draftArchivePrefix.length)))
    )
      forgetReview()
    if (event.key === null || event.key === draftLabelPrefix + currentKey) syncCurrentLabel()
    if (
      contentChanged ||
      groupChanged ||
      labelChanged ||
      archiveChanged ||
      event.key?.startsWith(draftPinPrefix)
    ) {
      refreshList(contentChanged)
      if (switcher) refreshSwitcher()
    }
  })
  app.engine.subscribe((event) => {
    if (event.type !== 'patch' && event.type !== 'tree') return
    review.refresh(100)
    if (menu.open && contentPhrase()) {
      scheduleContentSearch(true)
      renderResults()
    }
  })
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      syncCurrentLabel()
      shortcuts.rememberVisit(currentKey)
      restoreSearch()
      refreshList(true)
    }
  })
  const copyButton = document.querySelector<HTMLButtonElement>('#copy-activity')!
  mountActivityCopy({
    trigger: copyButton,
    recoveryTrigger: document.querySelector<HTMLButtonElement>('#copy-conflict')!,
    sourceName: () =>
      currentLabel || (current ?? document.getElementById('workspace-title')!.textContent ?? ''),
    capture: () => app.captureForSave(),
    async saveCopy(name, doc) {
      if (!validName(name) || name === current)
        throw new ActivityCopyError('請使用與目前草稿及「預設草稿」不同的副本名稱。', 'name')
      try {
        const encoded = await encodeDraft(structuredClone(doc))
        const result = await createDraft(name, () => encoded)
        if (result === 'exists')
          throw new ActivityCopyError('已有同名草稿。請輸入其他副本名稱。', 'name')
      } catch (error) {
        if (error instanceof ActivityCopyError) throw error
        if (error instanceof PhotoError || error instanceof DraftLockError)
          throw new ActivityCopyError(error.message)
        throw new ActivityCopyError('無法儲存副本。請確認內容與圖片可儲存，且此瀏覽器有足夠空間。')
      }
      refreshList()
      return draftUrl(name)
    },
  })
  mountDraftBackup({
    status,
    name: current,
    capture: () => app.captureForSave(),
    async restore(name, backup) {
      if (!validName(name) || name === current)
        throw new DraftBackupNameError('請使用與目前草稿及「預設草稿」不同的名稱。')
      const conflict = '已有同名草稿。請輸入其他名稱再還原。'
      try {
        if (localStorage.getItem(draftKey(name)) !== null) throw new DraftBackupNameError(conflict)
        const encoded = await prepareBackupDraft(backup)
        const result = await createDraft(name, () => encoded)
        if (result === 'exists') throw new DraftBackupNameError(conflict)
      } catch (error) {
        if (error instanceof DraftBackupError) throw error
        if (error instanceof DraftLockError || error instanceof PhotoError)
          throw new DraftBackupError(error.message)
        throw new DraftBackupError(
          '無法建立還原草稿。已加入的照片會留在素材庫，釋出儲存空間後可重試。',
        )
      }
      refreshList()
      return draftUrl(name)
    },
  })
  copyButton.hidden = false
  navigation.hidden = false
  switchTrigger.disabled = false
  switchTrigger.addEventListener('click', () => openSwitcher(switchTrigger))
  refreshList()
  return { openSwitcher, openLinkedDraft, openIncomingLinks }
}
