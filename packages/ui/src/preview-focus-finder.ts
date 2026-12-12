import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import { normalizeSearchText } from './search-excerpt.js'

const candidates =
  'a[href],area[href],button,input,select,textarea,summary,[tabindex],[contenteditable]'
const pageSize = 16

const labels = {
  title: ['尋找焦點元件', 'Find focus targets'],
  search: ['搜尋名稱、區段或 HTML 標籤', 'Search by name, section or HTML tag'],
  priorityOnly: ['只看焦點優先元件', 'Prioritized targets only'],
  close: ['關閉', 'Close'],
  noMatches: ['找不到符合的焦點元件。', 'No matching focus targets.'],
  noPriorities: ['找不到符合的焦點優先元件。', 'No matching prioritized targets.'],
  single: ['1 筆結果', '1 target'],
  count: ['{total} 筆結果', '{total} targets'],
  range: ['第 {from}–{to} 筆，共 {total} 筆', '{from}–{to} of {total} targets'],
  previous: ['上一頁', 'Previous page'],
  next: ['下一頁', 'Next page'],
  unavailable: [
    '此元件已無法前往，清單已更新。',
    'This target is unavailable. The list was refreshed.',
  ],
} as const

const styles = `
.sigil-preview-focus-finder {
  --finder-border:var(--sigil-color-border,#cbd5e1);
  --finder-focus:var(--sigil-color-focus,#6366f1);
  box-sizing:border-box; inline-size:min(31rem,calc(100% - 24px)); max-block-size:calc(100dvh - 24px);
  padding:14px; border:1px solid var(--finder-border); border-radius:12px;
  background:var(--sigil-color-surface,#fff); color:var(--sigil-color-text,#172033);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif); box-shadow:0 16px 48px #0f172a40;
}
.sigil-preview-focus-finder[open] { display:grid; gap:8px; }
.sigil-preview-focus-finder::backdrop { background:#0f172a70; }
.sigil-preview-focus-finder.sigil-theme-dark {
  color-scheme:dark; --finder-border:var(--sigil-color-border,#475569);
  background:var(--sigil-color-surface,#1e293b); color:var(--sigil-color-text,#f1f5f9);
}
.sigil-preview-focus-finder :is(header,footer) { display:flex; align-items:center; justify-content:space-between; gap:8px; }
.sigil-preview-focus-finder footer { justify-content:flex-end; }
.sigil-preview-focus-finder :is(h2,p) { margin:0; overflow-wrap:anywhere; }
.sigil-preview-focus-finder h2 { font-size:1.15rem; }
.sigil-preview-focus-finder :is(input,button) {
  box-sizing:border-box; min-inline-size:0; min-block-size:44px; padding:6px 10px;
  border:1px solid var(--finder-border); border-radius:6px; color:inherit; background:transparent; font:inherit;
}
.sigil-preview-focus-finder input { inline-size:100%; font-size:max(16px,1em); }
.sigil-preview-focus-finder button:enabled { cursor:pointer; }
.sigil-preview-focus-finder button:disabled { opacity:.55; }
.sigil-preview-focus-filter { display:flex; align-items:center; gap:8px; min-block-size:44px; cursor:pointer; }
.sigil-preview-focus-finder .sigil-preview-focus-filter input { inline-size:18px; block-size:18px; min-block-size:0; margin:0; }
.sigil-preview-focus-finder :is(input,button):focus-visible { outline:2px solid var(--finder-focus); outline-offset:-2px; }
.sigil-preview-focus-finder [role=list] {
  display:grid; gap:4px; padding:0; margin:0; list-style:none;
  max-block-size:min(47dvh,340px); overflow:auto; overscroll-behavior:contain;
}
.sigil-preview-focus-finder li button { display:grid; gap:2px; inline-size:100%; text-align:start; overflow-wrap:anywhere; }
.sigil-preview-focus-finder :is(small,[role=status]) { color:var(--sigil-color-muted,#475569); }
.sigil-preview-focus-finder.sigil-theme-dark :is(small,[role=status]) { color:var(--sigil-color-muted,#cbd5e1); }
.sigil-preview-focus-finder [hidden] { display:none; }
`

export function isPreviewFocusCandidate(target: HTMLElement, source: Document) {
  if (
    !target.isConnected ||
    target.ownerDocument !== source ||
    typeof target.focus !== 'function' ||
    target === source.body ||
    target === source.documentElement ||
    target.matches(':disabled,input[type="hidden"],iframe') ||
    target.closest('[inert]')
  )
    return false
  if (target.hasAttribute('tabindex') && target.tabIndex < 0) return false
  if (target.localName === 'summary' && !target.hasAttribute('tabindex')) {
    const details = target.parentElement
    if (!details?.matches('details') || details.querySelector(':scope > summary') !== target)
      return false
  } else if (target.tabIndex < 0 && !target.matches('a[href],area[href]')) {
    if (!target.isContentEditable || target.parentElement?.isContentEditable) return false
  }
  return (
    target.getClientRects().length > 0 &&
    (target.checkVisibility?.({ visibilityProperty: true }) ??
      source.defaultView?.getComputedStyle(target).visibility === 'visible')
  )
}

export const focusText = (value: string | null | undefined) =>
  value?.replace(/\s+/g, ' ').trim() || ''

/** Collect label text without including the contents of embedded form fields. */
export function focusLabelContent(element: Element | null) {
  if (!element) return ''
  const values = 'input,select,textarea,[contenteditable]:not([contenteditable="false"])'
  if (element.matches(values)) return ''
  if (!element.querySelector(values)) return focusText(element.textContent)
  const text: string[] = []
  function collect(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) text.push(node.textContent ?? '')
    else if (node.nodeType === Node.ELEMENT_NODE && !(node as Element).matches(values))
      node.childNodes.forEach(collect)
  }
  collect(element)
  return focusText(text.join(''))
}

function sectionLabel(target: HTMLElement, names: Map<Element, string>) {
  const selector = 'section,article,nav,footer,aside,form,fieldset'
  for (
    let section = target.parentElement?.closest(selector);
    section;
    section = section.parentElement?.closest(selector)
  ) {
    let name = names.get(section)
    if (name === undefined) {
      name =
        focusText(section.getAttribute('aria-label')) ||
        focusLabelContent(section.querySelector(':scope > :is(h1,h2,h3,h4,h5,h6,legend)'))
      names.set(section, name)
    }
    if (name) return name.slice(0, 120)
  }
  return ''
}

export function openPreviewFocusFinder(options: {
  source: Document
  mount: HTMLElement
  trigger: HTMLButtonElement
  query: string
  priorityOnly: boolean
  i18n?: I18n
  describe(target: HTMLElement): string
  onClose(query: string, priorityOnly: boolean): void
  onPick(target: HTMLElement): void
}) {
  const { source, mount, trigger, i18n } = options
  const doc = mount.ownerDocument
  const events = new AbortController()
  const { signal } = events
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-preview-focus-finder'
  dialog.classList.toggle('sigil-theme-dark', !!mount.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const title = doc.createElement('h2')
  title.id = 'sigil-focus-finder-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const header = doc.createElement('header')
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  search.value = options.query
  const filterLabel = doc.createElement('label')
  filterLabel.className = 'sigil-preview-focus-filter'
  const filter = doc.createElement('input')
  filter.type = 'checkbox'
  filter.checked = options.priorityOnly
  const filterText = doc.createElement('span')
  filterLabel.append(filter, filterText)
  const list = doc.createElement('ul')
  list.id = title.id + '-results'
  list.setAttribute('role', 'list')
  search.setAttribute('aria-controls', list.id)
  filter.setAttribute('aria-controls', list.id)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const paging = doc.createElement('footer')
  const done = button(() => close())
  const previous = button(() => changePage(-1))
  const next = button(() => changePage(1))
  paging.append(previous, next)
  header.append(title, done)
  dialog.append(style, header, search, filterLabel, status, list, paging)
  let entries = readTargets()
  let offset = 0

  function button(run: () => void) {
    const el = doc.createElement('button')
    el.type = 'button'
    el.addEventListener('click', run, { signal })
    return el
  }

  function readTargets() {
    const names = new Map<Element, string>()
    return Array.from(source.querySelectorAll<HTMLElement>(candidates))
      .filter((target) => isPreviewFocusCandidate(target, source))
      .map((target) => {
        const name = options.describe(target)
        const summary = [
          sectionLabel(target, names),
          `<${target.localName}>`,
          target.tabIndex > 0 ? `tabindex="${target.tabIndex}"` : '',
        ]
          .filter(Boolean)
          .join(' · ')
        return { target, name, summary, searchText: normalizeSearchText(name + ' ' + summary) }
      })
  }

  function t(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'preview_focus.finder_' + key,
      labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }

  function render(unavailable = false) {
    title.textContent = t('title')
    done.textContent = t('close')
    search.placeholder = t('search')
    search.setAttribute('aria-label', t('search'))
    filterText.textContent = t('priorityOnly')
    previous.textContent = t('previous')
    next.textContent = t('next')
    const terms = normalizeSearchText(search.value).split(/\s+/).filter(Boolean)
    const matches = entries.filter(
      ({ target, searchText }) =>
        (!filter.checked || target.tabIndex > 0) &&
        terms.every((term) => searchText.includes(term)),
    )
    if (filter.checked) matches.sort((a, b) => a.target.tabIndex - b.target.tabIndex)
    const total = matches.length
    const end = Math.min(offset + pageSize, total)
    const label =
      total === 0
        ? filter.checked
          ? 'noPriorities'
          : 'noMatches'
        : total === 1
          ? 'single'
          : total <= pageSize
            ? 'count'
            : 'range'
    const message = t(label)
      .replace('{from}', String(offset + 1))
      .replace('{to}', String(end))
      .replace('{total}', String(total))
    status.textContent = unavailable ? t('unavailable') + ' ' + message : message
    list.replaceChildren(
      ...matches.slice(offset, end).map(({ target, name, summary }) => {
        const item = doc.createElement('li')
        const action = button(() => {
          if (
            !isPreviewFocusCandidate(target, source) ||
            (filter.checked && target.tabIndex <= 0)
          ) {
            entries = readTargets()
            offset = 0
            render(true)
            search.focus()
            return
          }
          close()
          options.onPick(target)
        })
        const label = doc.createElement('strong')
        label.textContent = name
        const detail = doc.createElement('small')
        detail.textContent = summary
        action.append(label, detail)
        item.append(action)
        return item
      }),
    )
    list.scrollTop = 0
    paging.hidden = matches.length <= pageSize
    previous.disabled = offset === 0
    next.disabled = end >= matches.length
  }

  function changePage(direction: -1 | 1) {
    offset += direction * pageSize
    render()
    if ((direction < 0 ? previous : next).disabled) list.querySelector('button')?.focus()
  }

  function updateQuery() {
    offset = 0
    render()
  }

  const stopLocale = subscribeLocale(i18n, () => render())
  function close(restoreFocus = true) {
    if (signal.aborted) return
    events.abort()
    stopLocale()
    dialog.close()
    dialog.remove()
    if (restoreFocus && trigger.isConnected) trigger.focus({ preventScroll: true })
    options.onClose(search.value, filter.checked)
  }
  search.addEventListener(
    'input',
    (event) => {
      if (!(event as InputEvent).isComposing) updateQuery()
    },
    { signal },
  )
  search.addEventListener('compositionend', updateQuery, { signal })
  filter.addEventListener('change', updateQuery, { signal })
  search.addEventListener(
    'keydown',
    (event) => {
      if (event.isComposing || event.keyCode === 229) return
      const first = list.querySelector('button')
      if (!first || (event.key !== 'ArrowDown' && event.key !== 'Enter')) return
      event.preventDefault()
      if (event.key === 'Enter') first.click()
      else first.focus()
    },
    { signal },
  )
  list.addEventListener(
    'keydown',
    (event) => {
      if (
        event.isComposing ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')
      )
        return
      const row = (event.target as HTMLElement).closest('li')
      const sibling =
        event.key === 'ArrowUp' ? row?.previousElementSibling : row?.nextElementSibling
      const target = sibling?.querySelector('button') ?? (event.key === 'ArrowUp' ? search : next)
      if (target === next && next.disabled) return
      event.preventDefault()
      target.focus()
    },
    { signal },
  )
  dialog.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return
      event.preventDefault()
      event.stopPropagation()
      close()
    },
    { capture: true, signal },
  )
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault()
      close()
    },
    { signal },
  )
  dialog.addEventListener('close', () => close(), { signal })
  render()
  mount.append(dialog)
  dialog.showModal()
  search.focus({ preventScroll: true })
  return { close: () => close(false) }
}
