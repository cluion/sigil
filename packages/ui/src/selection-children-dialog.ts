import { createId, type ComponentNode, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import {
  componentDisplayName,
  isOpaqueComponent,
  type ComponentDisplayNameOptions,
} from './component-name.js'
import { documentTag, hasDocumentChildren } from './component-path.js'
import { uiText } from './i18n.js'
import { layerDeviceSummary } from './layer-search.js'
import { destinationMatches, searchableComponent, searchTerms } from './move-destinations.js'
import { templateCardSummary } from './template-card-summary.js'

const labels = {
  title: ['瀏覽子元件', 'Browse child components'],
  search: ['搜尋子元件', 'Search child components'],
  includeNested: ['包含下層元件', 'Include nested components'],
  close: ['關閉', 'Close'],
  back: ['返回', 'Back'],
  backToPath: ['返回元件路徑', 'Back to component path'],
  more: ['顯示更多', 'Show more'],
  count: ['{count} 個子元件', '{count} child components'],
  empty: ['找不到符合的子元件。', 'No matching child components.'],
  missing: ['目前無法選取這個子元件。', 'This child component is currently unavailable.'],
  hidden: ['已隱藏', 'Hidden'],
  locked: ['已鎖定', 'Locked'],
} as const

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
.sigil-children-scope input { flex:none; inline-size:18px; block-size:18px; margin:0; accent-color:var(--sigil-color-accent,var(--chrome-accent,#4f46e5)); }
.sigil-children-dialog p { margin:6px 14px; font-size:.875em; }
.sigil-children-results { min-block-size:0; overflow-y:auto; overscroll-behavior:contain; }
.sigil-children-dialog li + li { border-color:var(--children-line); }
.sigil-children-dialog li + li > button::before { content:none; }
.sigil-children-dialog li > button { display:grid; grid-template-columns:fit-content(4.5rem) minmax(0,1fr); gap:0 8px; inline-size:100%; }
.sigil-children-dialog li small { grid-column:2; min-inline-size:0; }
.sigil-children-position { font-variant-numeric:tabular-nums; }
.sigil-children-more { margin:0 8px 8px; }
`

export function openSelectionChildrenDialog(
  mount: HTMLElement,
  options: ComponentDisplayNameOptions & {
    fromPath: boolean
    branch(): ComponentNode | undefined
    pick(id: string, includeNested: boolean): boolean
    onClose(picked: boolean): void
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
  dialog.append(style, header, search, scope, status, results)
  const pageSize = 30
  let limit = pageSize
  let closed = false
  let branch: ComponentNode | undefined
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
    if (branch) visit(branch)
  }

  function render(restore = true) {
    const focused = rows.find((row) => row === doc.activeElement)
    const items = destinationMatches(entries, searchTerms(search.value))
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
        rows.push(row)
        return item
      }),
    )
    status.textContent = items.length
      ? t('count').replace('{count}', String(items.length))
      : t('empty')
    more.hidden = items.length <= limit
    if (restore && focused)
      (rows.find((row) => row.dataset.childId === focused.dataset.childId) ?? search).focus()
  }

  function refresh(translate = false) {
    if (closed) return
    const current = options.branch()
    if (!current) return close(false)
    if (!translate && current === branch) return
    branch = current
    if (translate) {
      title.textContent = t('title')
      dismiss.textContent = t(options.fromPath ? 'back' : 'close')
      if (options.fromPath) dismiss.setAttribute('aria-label', t('backToPath'))
      search.placeholder = t('search')
      search.setAttribute('aria-label', t('search'))
      scopeText.textContent = t('includeNested')
      more.textContent = t('more')
    }
    context.textContent = componentDisplayName(current, options)
    scope.hidden = !current.children?.some((child) => hasBrowsableChildren(child, options))
    if (scope.hidden) {
      includeNested.checked = false
      if (doc.activeElement === includeNested) search.focus()
    }
    collectEntries()
    render()
  }

  function close(picked = false) {
    if (closed) return
    closed = true
    clearTimeout(imeTimer)
    if (dialog.open) dialog.close()
    dialog.remove()
    options.onClose(picked)
  }

  function choose(row: HTMLButtonElement | undefined) {
    if (!row || closed || composing || imeTimer !== undefined) return
    if (options.pick(row.dataset.childId!, includeNested.checked)) return close(true)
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
      close()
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
    const row = (event.target as Element | null)?.closest<HTMLButtonElement>(
      'button[data-child-id]',
    )
    if (row) choose(row)
  })
  more.addEventListener('click', () => {
    const first = limit
    limit += pageSize
    render(false)
    rows[first]?.focus()
  })
  dismiss.addEventListener('click', () => close())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (!composing && imeTimer === undefined) close()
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
