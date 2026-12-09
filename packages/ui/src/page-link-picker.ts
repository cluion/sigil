import { createId, type I18n, type PageLinkCatalog, type ReactiveI18n } from '@cluion/sigil-core'
import { formSettingsStyles } from './form-settings-styles.js'
import { subscribeLocale, uiText } from './i18n.js'
import { normalizeLinkPages } from './page-link-catalog.js'
import { activatePreviewButtonOnTap } from './preview-search-navigation.js'
import { normalizeSearchText } from './search-excerpt.js'

const copy = {
  open: ['選擇其他頁面', 'Choose another page'],
  pageSearch: ['搜尋頁面或章節', 'Search pages or sections'],
  sectionSearch: ['搜尋此頁章節', 'Search this page'],
  loading: ['正在載入頁面…', 'Loading pages…'],
  failed: ['無法載入頁面。', 'Could not load pages.'],
  retry: ['重試', 'Retry'],
  empty: ['沒有可供連結的頁面。', 'No pages are available.'],
  noMatches: ['找不到符合的結果。', 'No matching results.'],
  match: ['找到 1 筆結果', '1 result'],
  matches: ['找到 {count} 筆結果', '{count} results'],
  more: ['顯示更多', 'Show more'],
  whole: ['連到整頁', 'Link to the page'],
  back: ['返回頁面清單', 'Back to pages'],
  cancel: ['取消', 'Cancel'],
} as const

const styles =
  formSettingsStyles +
  `
.sigil-page-link-picker h2 { margin-block:0 10px; }
.sigil-page-link-picker label:has(input) { margin-block-end:8px; }
.sigil-page-link-picker ul { list-style:none; padding:0; margin:8px 0; }
.sigil-page-link-picker li + li { border-block-start:1px solid var(--sigil-color-border,var(--chrome-line,#cbd5e1)); }
.sigil-page-link-picker li button {
  display:grid; gap:2px; inline-size:100%; border:0; text-align:start; overflow-wrap:anywhere;
}
.sigil-page-link-picker button { cursor:pointer; touch-action:manipulation; }
.sigil-page-link-picker li button:is(:hover,:focus-visible) {
  background:var(--sigil-color-accent-soft,var(--chrome-tint,#64748b1a));
}
.sigil-page-link-picker :is([data-picker-url],[role=status]) {
  color:var(--sigil-color-muted,var(--chrome-muted,#475569));
}
.sigil-page-link-picker [data-picker-url] { font-size:.9em; }
.sigil-page-link-picker [data-picker-whole] { inline-size:100%; margin-block-end:8px; }
`

type Entry = ReturnType<typeof normalizeLinkPages>[number]
type Text = (key: keyof typeof copy) => string
const pageSize = 16

export function createPageLinkAction(
  doc: Document,
  catalog: PageLinkCatalog,
  i18n: I18n | undefined,
  signal: AbortSignal,
  onPick: (href: string) => void,
) {
  const button = doc.createElement('button')
  button.type = 'button'
  button.className = 'sigil-btn sigil-btn--ghost'
  button.setAttribute('aria-haspopup', 'dialog')
  activatePreviewButtonOnTap(button)
  const t: Text = (key) => {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'page_link_picker.' + key, copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  let picker: ReturnType<typeof openPageLinkPicker> | undefined
  function refresh() {
    button.textContent = t('open')
    picker?.refresh()
  }
  refresh()
  const unsubscribe = subscribeLocale(i18n, refresh)
  signal.addEventListener(
    'abort',
    () => {
      picker?.close()
      unsubscribe()
    },
    { once: true },
  )
  button.addEventListener(
    'click',
    () => {
      if (picker || !button.isConnected || button.disabled || button.hidden) return
      const mount = button.closest<HTMLElement>('.sigil-app,.sigil-sdk') ?? doc.body
      picker = openPageLinkPicker(mount, catalog, t, (href, returnFocus) => {
        picker = undefined
        if (signal.aborted || !button.isConnected) return
        if (href && !button.disabled && !button.hidden) onPick(href)
        else if (returnFocus) button.focus({ preventScroll: true })
      })
    },
    { signal },
  )
  return button
}

function openPageLinkPicker(
  mount: HTMLElement,
  catalog: PageLinkCatalog,
  t: Text,
  done: (href?: string, returnFocus?: boolean) => void,
) {
  const doc = mount.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-form-settings-dialog sigil-page-link-picker'
  const sheet = doc.createElement('style')
  sheet.textContent = styles
  const title = doc.createElement('h2')
  title.id = 'sigil-page-link-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const label = doc.createElement('label')
  const caption = doc.createTextNode('')
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  label.append(caption, search)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const list = doc.createElement('ul')
  list.setAttribute('role', 'list')
  const footer = doc.createElement('footer')
  function button(parent: HTMLElement, action: () => void) {
    const control = doc.createElement('button')
    control.type = 'button'
    activatePreviewButtonOnTap(control)
    control.addEventListener('click', action)
    parent.append(control)
    return control
  }
  const whole = button(dialog, () => close(true, page?.url))
  whole.dataset.pickerWhole = ''
  const retry = button(footer, () => {
    search.focus()
    void load()
  })
  const more = button(footer, () => {
    const previous = limit
    limit += pageSize
    refresh()
    list.querySelectorAll('button')[previous]?.focus()
  })
  const back = button(footer, () => {
    page = undefined
    search.value = pageQuery
    limit = pageLimit
    refresh()
    dialog.scrollTop = pageScroll
    search.focus({ preventScroll: true })
  })
  const cancel = button(footer, () => close(true))
  dialog.prepend(sheet, title)
  dialog.append(label, status, list, footer)
  const controller = new AbortController()
  let loading = true
  let failed = false
  let closed = false
  let pages: Entry[] = []
  let page: Entry | undefined
  let pageQuery = ''
  let pageLimit = pageSize
  let pageScroll = 0
  let limit = pageSize

  function close(returnFocus = false, href?: string) {
    if (closed) return
    closed = true
    controller.abort()
    dialog.close()
    dialog.remove()
    done(href, returnFocus)
  }

  async function load() {
    loading = true
    failed = false
    refresh()
    try {
      const result = await catalog.list(controller.signal)
      if (closed) return
      if (!Array.isArray(result)) throw new TypeError('Invalid page link catalog')
      pages = normalizeLinkPages(result)
    } catch {
      if (!closed) failed = true
    } finally {
      if (!closed) {
        loading = false
        refresh()
      }
    }
  }

  function choosePage(next: Entry) {
    if (!next.sections.length) return close(true, next.url)
    page = next
    pageQuery = search.value
    pageLimit = limit
    pageScroll = dialog.scrollTop
    search.value = (pageQuery.match(/\S+/gu) ?? [])
      .filter((term) => !next.keywords.includes(normalizeSearchText(term)))
      .join(' ')
    limit = pageSize
    refresh()
    dialog.scrollTop = 0
    whole.focus()
  }

  function refresh() {
    title.textContent = page?.title ?? t('open')
    caption.data = t(page ? 'sectionSearch' : 'pageSearch')
    whole.hidden = !page
    whole.textContent = t('whole')
    back.hidden = !page
    back.textContent = t('back')
    retry.hidden = !failed
    retry.textContent = t('retry')
    cancel.textContent = t('cancel')
    const terms = normalizeSearchText(search.value).trim().split(/\s+/u).filter(Boolean)
    const matchingPages = page
      ? []
      : pages.filter((entry) => {
          const remaining = terms.filter((term) => !entry.keywords.includes(term))
          return (
            !remaining.length ||
            entry.sections.some(({ keywords }) =>
              remaining.every((term) => keywords.includes(term)),
            )
          )
        })
    const matchingSections =
      page?.sections.filter(({ keywords }) => terms.every((term) => keywords.includes(term))) ?? []
    const count = matchingPages.length + matchingSections.length
    status.textContent = loading
      ? t('loading')
      : failed
        ? t('failed')
        : !pages.length
          ? t('empty')
          : count === 1
            ? t('match')
            : count
              ? t('matches').replace('{count}', String(count))
              : t('noMatches')
    more.hidden = count <= limit
    more.textContent = t('more')

    const rows = doc.createDocumentFragment()
    function row(name: string, url: string, select: () => void) {
      const entry = doc.createElement('li')
      const choose = button(entry, select)
      const title = doc.createElement('strong')
      title.textContent = name
      const detail = doc.createElement('bdi')
      detail.dataset.pickerUrl = ''
      detail.textContent = url
      choose.append(title, detail)
      rows.append(entry)
    }
    for (const entry of matchingPages.slice(0, limit))
      row(entry.title, entry.url, () => choosePage(entry))
    if (page) {
      const url = page.url
      for (const section of matchingSections.slice(0, limit))
        row(section.title, '#' + section.anchor, () => close(true, url + section.fragment))
    }
    list.replaceChildren(rows)
  }

  search.addEventListener('input', () => {
    limit = pageSize
    refresh()
  })
  search.addEventListener('keydown', (event) => {
    if (event.isComposing || (event.key !== 'ArrowDown' && event.key !== 'Enter')) return
    const first = list.querySelector('button')
    if (!first) return
    event.preventDefault()
    first.focus()
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    close(true)
  })
  mount.append(dialog)
  refresh()
  dialog.showModal()
  search.focus()
  void load()
  return { close, refresh }
}
