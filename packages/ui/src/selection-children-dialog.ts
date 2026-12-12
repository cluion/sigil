import { createId, type ComponentNode, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import {
  componentDisplayName,
  isOpaqueComponent,
  type ComponentDisplayNameOptions,
} from './component-name.js'
import { documentTag, findComponentPath, hasDocumentChildren } from './component-path.js'
import { uiText } from './i18n.js'
import { layerDeviceSummary } from './layer-search.js'
import { destinationMatches, searchableComponent, searchTerms } from './move-destinations.js'
import { templateCardSummary } from './template-card-summary.js'
import type { LayerSearchGroup } from './sibling-transfer.js'

const labels = {
  title: ['瀏覽子元件', 'Browse child components'],
  search: ['搜尋子元件', 'Search child components'],
  includeNested: ['包含下層元件', 'Include nested components'],
  close: ['關閉', 'Close'],
  back: ['返回', 'Back'],
  backToPath: ['返回元件路徑', 'Back to component path'],
  up: ['返回上一層', 'Back one level'],
  browse: ['瀏覽 {name} 的子元件', 'Browse children of {name}'],
  more: ['顯示更多', 'Show more'],
  count: ['{count} 個子元件', '{count} child components'],
  empty: ['找不到符合的子元件。', 'No matching child components.'],
  missing: ['目前無法選取這個子元件。', 'This child component is currently unavailable.'],
  hidden: ['已隱藏', 'Hidden'],
  locked: ['已鎖定', 'Locked'],
  batchGroup: ['可一起選取的同層元件', 'Selectable sibling groups'],
  batchChoose: ['選擇一組子元件', 'Choose a group of children'],
  batchOption: ['{first} 至 {last} · {count} 個', '{first} to {last} · {count} components'],
  batchSelect: ['多選 {count} 個子元件', 'Select {count} children'],
  batchSelectGroup: ['多選這一組', 'Select this group'],
  batchUnavailable: ['這組元件已變更，請重新選擇。', 'This group has changed. Choose again.'],
} as const

export interface ChildLayerBatch {
  scopeId: string
  ids: readonly string[]
  includeNested: boolean
}

export function hasBrowsableChildren(
  node: ComponentNode | undefined,
  options: ComponentDisplayNameOptions,
) {
  return (
    !!node?.children?.length &&
    hasDocumentChildren(documentTag(node)) &&
    !isOpaqueComponent(node, options)
  )
}

export function selectionChildrenText(
  doc: Document,
  i18n: I18n | undefined,
  key: keyof typeof labels,
) {
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  return uiText(i18n, 'path.children_' + key, labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
}

const styles = `
.sigil-children-dialog[open] {
  display:flex; flex-direction:column; inline-size:min(28rem,calc(100% - 24px)); overflow:hidden;
  --children-surface:var(--sigil-color-surface,var(--chrome-surface,#fff));
  --children-line:var(--sigil-color-border-strong,var(--chrome-line,#94a3b8));
  color:var(--sigil-color-text,var(--chrome-text,#172033));
  background:var(--children-surface); border-color:var(--children-line);
}
.sigil-children-dialog header { align-items:start; }
.sigil-children-dialog header div { min-inline-size:0; overflow-wrap:anywhere; }
.sigil-children-dialog :is(header small, p, li small, .sigil-children-position) { color:var(--sigil-color-muted,var(--chrome-muted,#475569)); }
.sigil-children-dialog :is(header, .sigil-path-close) { background:var(--children-surface); border-color:var(--children-line); }
.sigil-children-dialog header button { white-space:normal; }
.sigil-children-dialog input[type=search] { min-block-size:44px; min-inline-size:0; margin:10px 12px 0; padding:6px 10px; font:inherit; font-size:16px; color:inherit; background:var(--children-surface); border:1px solid var(--children-line); border-radius:6px; }
.sigil-children-dialog input:focus-visible { outline:2px solid var(--sigil-color-focus,var(--chrome-accent,#4f46e5)); outline-offset:-2px; }
.sigil-children-dialog input::placeholder { color:var(--sigil-color-muted,var(--chrome-muted,#475569)); }
.sigil-children-scope { display:flex; align-items:center; gap:8px; min-block-size:44px; margin:2px 12px 0; padding-inline:2px; cursor:pointer; }
.sigil-children-scope[hidden] { display:none; }
.sigil-children-scope input { flex:none; inline-size:18px; block-size:18px; margin:0; accent-color:var(--sigil-color-accent,var(--chrome-accent,#4f46e5)); }
.sigil-children-batch:not([hidden]) { display:flex; flex-wrap:wrap; align-items:center; gap:6px; margin:6px 12px 2px; }
.sigil-children-batch > select {
  flex:1 1 12rem; min-inline-size:0; max-inline-size:100%; min-block-size:44px; padding:6px 8px;
  font:inherit; color:inherit; background:var(--children-surface); border:1px solid var(--children-line); border-radius:6px;
}
.sigil-children-batch .sigil-path-close { min-block-size:44px; white-space:normal; }
.sigil-children-dialog p { margin:6px 14px; font-size:.875em; }
.sigil-children-results { min-block-size:0; overflow-y:auto; overscroll-behavior:contain; }
.sigil-children-dialog li { display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:start; gap:4px; }
.sigil-children-dialog li + li { border-color:var(--children-line); }
.sigil-children-dialog li + li > button::before { content:none; }
.sigil-children-dialog li > [data-child-id] { display:grid; grid-template-columns:fit-content(4.5rem) minmax(0,1fr); gap:0 8px; inline-size:100%; }
.sigil-children-dialog li > [data-child-browse] { display:grid; place-items:center; inline-size:44px; padding:0; border:1px solid var(--children-line); border-radius:6px; font-size:1.4rem; line-height:1; }
.sigil-children-dialog li > [data-child-browse]:dir(rtl) span { transform:scaleX(-1); }
.sigil-children-dialog li small { grid-column:2; min-inline-size:0; }
.sigil-children-position { font-variant-numeric:tabular-nums; }
.sigil-children-more { margin:0 8px 8px; }
`

export function openSelectionChildrenDialog(
  mount: HTMLElement,
  options: ComponentDisplayNameOptions & {
    fromPath: boolean
    branch(): ComponentNode | undefined
    pick(id: string, scopeId: string, includeNested: boolean): boolean
    batch?: {
      groups(batch: ChildLayerBatch): readonly LayerSearchGroup[]
      prepare(batch: ChildLayerBatch): boolean
    }
    onClose(picked: boolean, batch?: ChildLayerBatch): void
  },
) {
  const doc = mount.ownerDocument
  const t = (key: keyof typeof labels) => selectionChildrenText(doc, options.i18n, key)
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-path-dialog sigil-children-dialog'
  const id = 'sigil-child-components-' + createId()
  const style = doc.createElement('style')
  style.textContent = styles
  const header = doc.createElement('header')
  const description = doc.createElement('div')
  const title = doc.createElement('h2')
  const context = doc.createElement('small')
  title.id = id + '-title'
  context.id = id + '-container'
  dialog.setAttribute('aria-labelledby', title.id)
  dialog.setAttribute('aria-describedby', context.id)
  description.append(title, context)
  const dismiss = doc.createElement('button')
  dismiss.type = 'button'
  dismiss.className = 'sigil-path-close'
  header.append(description, dismiss)
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  const scope = doc.createElement('label')
  scope.className = 'sigil-children-scope'
  const includeNested = doc.createElement('input')
  includeNested.type = 'checkbox'
  const scopeText = doc.createElement('span')
  scope.append(includeNested, scopeText)
  const batch = doc.createElement('div')
  batch.className = 'sigil-children-batch'
  batch.hidden = true
  const groups = doc.createElement('select')
  const chooseBatch = doc.createElement('button')
  chooseBatch.type = 'button'
  chooseBatch.className = 'sigil-path-close'
  batch.append(groups, chooseBatch)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const results = doc.createElement('div')
  results.className = 'sigil-children-results'
  const list = doc.createElement('ol')
  list.id = id + '-list'
  search.setAttribute('aria-controls', list.id)
  includeNested.setAttribute('aria-controls', list.id)
  const more = doc.createElement('button')
  more.type = 'button'
  more.className = 'sigil-path-close sigil-children-more'
  results.append(list, more)
  dialog.append(style, header, search, scope, batch, status, results)
  const pageSize = 30
  let limit = pageSize
  let closed = false
  let branch: ComponentNode | undefined
  let scopePath: ComponentNode[] = []
  const trail: {
    id: string
    target: string
    query: string
    nested: boolean
    limit: number
    scroll: number
  }[] = []
  let rows: HTMLButtonElement[] = []
  let composing = false
  let imeTimer: ReturnType<typeof setTimeout> | undefined

  function describe(node: ComponentNode, position: string, parentPath: string) {
    const name = componentDisplayName(node, { ...options, root: false })
    return {
      ...searchableComponent(node, name, parentPath ? parentPath + ' › ' + name : name, () => {
        const { title, detail } = templateCardSummary(node, options.richText)
        return [title, detail].filter((text) => text && text !== name)
      }),
      position,
      parentPath,
    }
  }
  let entries: ReturnType<typeof describe>[] = []
  let batchGroups: readonly LayerSearchGroup[] = []

  function collectEntries() {
    entries = []
    function visit(parent: ComponentNode, parentPath = '', parentPosition = '') {
      for (const [index, child] of (parent.children ?? []).entries()) {
        const position = parentPosition + (index + 1) + '.'
        const entry = describe(child, position, parentPath)
        entries.push(entry)
        if (includeNested.checked && hasBrowsableChildren(child, options))
          visit(child, parentPath ? parentPath + ' › ' + entry.name : entry.name, position)
      }
    }
    const parent = scopePath.at(-1)
    if (parent) visit(parent)
  }

  function selectedGroup() {
    if (batchGroups.length === 1) return batchGroups[0]
    return batchGroups.find(({ key }) => key === groups.value)
  }

  function updateBatchButton() {
    const selection = selectedGroup()
    chooseBatch.disabled = !selection
    chooseBatch.textContent = selection
      ? t('batchSelect').replace('{count}', String(selection.members.length))
      : t('batchSelectGroup')
  }

  function renderBatch(items: readonly (typeof entries)[number][]) {
    const scopeId = scopePath.at(-1)?.id
    if (!options.batch || !scopeId) return
    const hadFocus = batch.contains(doc.activeElement)
    const previous = selectedGroup()?.key
    batchGroups = options.batch.groups({
      scopeId,
      ids: items.map(({ node }) => node.id),
      includeNested: includeNested.checked,
    })
    batch.hidden = batchGroups.length === 0
    groups.hidden = batchGroups.length < 2
    if (!groups.hidden) {
      const entryById = new Map(items.map((entry) => [entry.node.id, entry]))
      const prompt = doc.createElement('option')
      prompt.value = ''
      prompt.textContent = t('batchChoose')
      groups.replaceChildren(
        prompt,
        ...batchGroups.map(({ key, members }) => {
          const start = entryById.get(members[0]!.id)!
          const end = entryById.get(members.at(-1)!.id)!
          const label = t('batchOption')
            .replace('{first}', () => `${start.position} ${start.name}`)
            .replace('{last}', () => `${end.position} ${end.name}`)
            .replace('{count}', String(members.length))
          const option = doc.createElement('option')
          option.value = key
          option.textContent = [start.parentPath, label].filter(Boolean).join(' · ')
          return option
        }),
      )
      groups.value = previous && batchGroups.some(({ key }) => key === previous) ? previous : ''
    }
    updateBatchButton()
    if (hadFocus && (batch.hidden || (groups.hidden && doc.activeElement === groups))) {
      ;(batch.hidden ? search : chooseBatch).focus({ preventScroll: true })
    } else if (hadFocus && chooseBatch.disabled && doc.activeElement === chooseBatch) {
      groups.focus({ preventScroll: true })
    }
  }

  function render(restore = true) {
    const focused = list.contains(doc.activeElement)
      ? (doc.activeElement as HTMLButtonElement)
      : null
    const items = destinationMatches(entries, searchTerms(search.value))
    renderBatch(items)
    rows = []
    list.replaceChildren(
      ...items.slice(0, limit).map(({ node, name, position, parentPath, excerpts }) => {
        const item = doc.createElement('li')
        const row = doc.createElement('button')
        row.type = 'button'
        row.dataset.childId = node.id
        const number = doc.createElement('span')
        number.className = 'sigil-children-position'
        number.textContent = position
        const heading = doc.createElement('strong')
        heading.textContent = name
        row.append(number, heading)
        if (parentPath) {
          const context = doc.createElement('small')
          context.textContent = parentPath
          row.append(context)
        }
        const detail = [
          ...excerpts(),
          node.hidden ? t('hidden') : layerDeviceSummary(node, options.i18n),
          node.locked ? t('locked') : '',
        ].filter(Boolean)
        if (detail.length) {
          const text = doc.createElement('small')
          text.textContent = detail.join(' · ')
          row.append(text)
        } else row.title = node.id
        item.append(row)
        if (hasBrowsableChildren(node, options)) {
          const browse = doc.createElement('button')
          browse.type = 'button'
          browse.dataset.childBrowse = node.id
          const label = t('browse').replace('{name}', () =>
            [parentPath, name].filter(Boolean).join(' › '),
          )
          row.id = `${id}-item-${rows.length + 1}`
          browse.setAttribute('aria-label', label)
          browse.setAttribute('aria-describedby', row.id)
          browse.title = label
          const arrow = doc.createElement('span')
          arrow.setAttribute('aria-hidden', 'true')
          arrow.textContent = '›'
          browse.append(arrow)
          item.append(browse)
        }
        rows.push(row)
        return item
      }),
    )
    status.textContent = items.length
      ? t('count').replace('{count}', String(items.length))
      : t('empty')
    more.hidden = items.length <= limit
    if (restore && focused) {
      const target = focused.dataset.childBrowse
      const control = target
        ? browseButton(target)
        : rows.find((row) => row.dataset.childId === focused.dataset.childId)
      ;(control ?? search).focus({ preventScroll: true })
    }
  }

  function browseButton(id: string) {
    return list.querySelector<HTMLButtonElement>(`[data-child-browse="${CSS.escape(id)}"]`)
  }

  function pathTo(id: string) {
    const path = branch ? findComponentPath(branch, id) : []
    return path.length && path.every((node) => hasBrowsableChildren(node, options)) ? path : []
  }

  function renderScope(restore = true) {
    const parent = scopePath.at(-1)!
    const names = scopePath.map((node, i) =>
      componentDisplayName(node, { ...options, root: i === 0 && options.root }),
    )
    context.textContent = context.title = names.join(' › ')
    dismiss.textContent = t(trail.length ? 'up' : options.fromPath ? 'back' : 'close')
    if (!trail.length && options.fromPath) dismiss.setAttribute('aria-label', t('backToPath'))
    else dismiss.removeAttribute('aria-label')
    scope.hidden = !parent.children?.some((child) => hasBrowsableChildren(child, options))
    if (scope.hidden) {
      includeNested.checked = false
      if (doc.activeElement === includeNested) search.focus()
    }
    collectEntries()
    render(restore)
  }

  function refresh(translate = false) {
    if (closed) return
    const current = options.branch()
    if (!current) return close(false)
    if (!translate && current === branch) return
    branch = current
    if (translate) {
      title.textContent = t('title')
      search.placeholder = t('search')
      search.setAttribute('aria-label', t('search'))
      scopeText.textContent = t('includeNested')
      groups.setAttribute('aria-label', t('batchGroup'))
      more.textContent = t('more')
    }
    const active = scopePath.at(-1)
    if (active) {
      const path = pathTo(active.id)
      if (!path.length && trail.length) return goUp()
      scopePath = path.length ? path : [current]
    } else scopePath = [current]
    renderScope()
  }

  function browse(id: string) {
    if (closed || composing || imeTimer !== undefined) return
    const path = pathTo(id)
    const parent = scopePath.at(-1)!
    if (!path.slice(0, -1).some((node) => node.id === parent.id)) return
    trail.push({
      id: parent.id,
      target: id,
      query: search.value,
      nested: includeNested.checked,
      limit,
      scroll: results.scrollTop,
    })
    scopePath = path
    search.value = ''
    includeNested.checked = false
    limit = pageSize
    renderScope(false)
    results.scrollTop = 0
    search.focus()
  }

  function goUp() {
    while (trail.length) {
      const previous = trail.pop()!
      const path = pathTo(previous.id)
      if (!path.length && trail.length) continue
      scopePath = path.length ? path : [branch!]
      search.value = previous.query
      includeNested.checked = previous.nested
      limit = previous.limit
      renderScope(false)
      results.scrollTop = previous.scroll
      ;(browseButton(previous.target) ?? search).focus({ preventScroll: true })
      return
    }
  }

  function close(picked = false, chosenBatch?: ChildLayerBatch) {
    if (closed) return
    closed = true
    clearTimeout(imeTimer)
    if (dialog.open) dialog.close()
    dialog.remove()
    options.onClose(picked, chosenBatch)
  }

  function backOrClose() {
    if (trail.length) goUp()
    else close()
  }

  function choose(row: HTMLButtonElement | undefined) {
    if (!row || closed || composing || imeTimer !== undefined) return
    if (options.pick(row.dataset.childId!, scopePath.at(-1)!.id, includeNested.checked))
      return close(true)
    refresh()
    if (!closed) {
      status.textContent = t('missing')
      search.focus()
    }
  }

  function searchChanged() {
    limit = pageSize
    results.scrollTop = 0
    render()
  }
  groups.addEventListener('change', updateBatchButton)
  chooseBatch.addEventListener('click', () => {
    const group = selectedGroup()
    const scopeId = scopePath.at(-1)?.id
    if (closed || composing || imeTimer !== undefined || !group || !scopeId) return
    const pick = {
      scopeId,
      ids: group.members.map(({ id }) => id),
      includeNested: includeNested.checked,
    }
    if (options.batch?.prepare(pick)) return close(true, pick)
    refresh()
    if (!closed) {
      status.textContent = t('batchUnavailable')
      search.focus()
    }
  })
  includeNested.addEventListener('change', () => {
    collectEntries()
    searchChanged()
  })
  search.addEventListener('input', (event) => {
    if (!composing && !(event as InputEvent).isComposing) searchChanged()
  })
  search.addEventListener('compositionstart', () => {
    composing = true
    clearTimeout(imeTimer)
    imeTimer = undefined
  })
  search.addEventListener('compositionend', () => {
    composing = false
    searchChanged()
    imeTimer = setTimeout(() => {
      imeTimer = undefined
    }, 0)
  })
  dialog.addEventListener('keydown', (event) => {
    if (event.isComposing || event.keyCode === 229 || composing || imeTimer !== undefined) return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      backOrClose()
      return
    }
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (event.target === search && event.key === 'Enter') {
      event.preventDefault()
      if (!event.repeat) choose(rows[0])
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const step = event.key === 'ArrowDown' ? 1 : -1
      const index = rows.indexOf(event.target as HTMLButtonElement)
      if (index < 0 && !(step === 1 && event.target === search)) return
      event.preventDefault()
      const target = index === 0 && step === -1 ? search : rows[index + step]
      target?.focus()
    }
  })
  list.addEventListener('click', (event) => {
    const target = (event.target as Element | null)?.closest<HTMLButtonElement>('button')
    if (target?.dataset.childBrowse) browse(target.dataset.childBrowse)
    else if (target?.dataset.childId) choose(target)
  })
  more.addEventListener('click', () => {
    const first = limit
    limit += pageSize
    render(false)
    rows[first]?.focus()
  })
  dismiss.addEventListener('click', backOrClose)
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (!composing && imeTimer === undefined) backOrClose()
  })
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) close()
  })
  mount.append(dialog)
  try {
    refresh(true)
    if (!closed) {
      dialog.showModal()
      search.focus()
    }
  } catch (error) {
    close()
    throw error
  }
  return { close, refresh }
}
