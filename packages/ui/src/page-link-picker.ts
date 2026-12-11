import {
  createId,
  type I18n,
  type LinkPage,
  type PageLinkCatalog,
  type ReactiveI18n,
} from '@cluion/sigil-core'
import { formSettingsStyles } from './form-settings-styles.js'
import { subscribeLocale, uiText } from './i18n.js'
import { normalizeLinkPages } from './page-link-catalog.js'
import {
  createPageLinkDestinationPreview,
  pageLinkDestinationStyles,
  type PageLinkDestination,
} from './page-link-destination-preview.js'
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
  preview: ['預覽目的地', 'Preview destination'],
  previewPage: ['預覽整頁', 'Preview page'],
  previewShort: ['預覽', 'Preview'],
  previewResult: ['預覽 {name}', 'Preview {name}'],
  back: ['返回頁面清單', 'Back to pages'],
  cancel: ['取消', 'Cancel'],
} as const

const styles =
  formSettingsStyles +
  pageLinkDestinationStyles +
  `
.sigil-page-link-picker h2 { margin-block:0 10px; }
.sigil-page-link-picker label:has(input) { margin-block-end:8px; }
.sigil-page-link-picker ul { list-style:none; padding:0; margin:8px 0; }
.sigil-page-link-picker li + li { border-block-start:1px solid var(--sigil-color-border,var(--chrome-line,#cbd5e1)); }
.sigil-page-link-picker li button {
  display:grid; gap:2px; inline-size:100%; min-block-size:44px; border:0; text-align:start; overflow-wrap:anywhere;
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
.sigil-page-link-picker [hidden] {display:none!important;}
.sigil-page-link-picker li:has([data-picker-preview]) {
  display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:6px;
}
.sigil-page-link-picker li [data-picker-preview] {
  inline-size:auto;border:1px solid var(--sigil-color-border,var(--chrome-line,#cbd5e1));
}
.sigil-page-link-page-actions {display:flex;gap:6px;align-items:stretch;margin-block-end:8px;}
.sigil-page-link-page-actions [data-picker-whole] {flex:1;margin:0;}
.sigil-page-link-page-actions button {overflow-wrap:anywhere;}
.sigil-page-link-picker[data-preview] {inline-size:min(52rem,calc(100% - 24px));}
`

type Entry = ReturnType<typeof normalizeLinkPages>[number]
type Selection = PageLinkDestination
type SearchResult = {
  title: string
  detail: string
  select(): void
  preview?: { destination: Selection; load: NonNullable<LinkPage['loadPreview']> }
}
type Text = (key: keyof typeof copy) => string
const pageSize = 16

export function createPageLinkAction(
  doc: Document,
  catalog: PageLinkCatalog,
  i18n: I18n | undefined,
  signal: AbortSignal,
  onPick: (href: string, label: string) => void,
  opener?: HTMLElement,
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
      const mount = (opener ?? button).closest<HTMLElement>('.sigil-app,.sigil-sdk') ?? doc.body
      picker = openPageLinkPicker(mount, catalog, t, i18n, (selection, returnFocus) => {
        picker = undefined
        if (signal.aborted || !button.isConnected) return
        if (selection && !button.disabled && !button.hidden) onPick(selection.href, selection.label)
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
  i18n: I18n | undefined,
  done: (selection?: Selection, returnFocus?: boolean) => void,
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
  const body = doc.createElement('div')
  const pageActions = doc.createElement('div')
  pageActions.className = 'sigil-page-link-page-actions'
  function button(parent: HTMLElement, action: () => void) {
    const control = doc.createElement('button')
    control.type = 'button'
    activatePreviewButtonOnTap(control)
    control.addEventListener('click', action)
    parent.append(control)
    return control
  }
  const whole = button(pageActions, () => {
    if (page) close(true, { href: page.url, label: page.title })
  })
  whole.dataset.pickerWhole = ''
  const previewWhole = button(pageActions, () => {
    if (page?.loadPreview)
      showPreview({ href: page.url, label: page.title }, page.loadPreview, previewWhole)
  })
  const retry = button(footer, () => {
    search.focus()
    void load()
  })
  const more = button(footer, () => {
    const previous = limit
    limit += pageSize
    refresh()
    list.querySelectorAll<HTMLButtonElement>('[data-picker-choice]')[previous]?.focus()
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
  body.append(pageActions, label, status, list, footer)
  dialog.append(sheet, title, body)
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
  let preview: ReturnType<typeof createPageLinkDestinationPreview> | undefined
  let returnFromPreview: (() => void) | undefined

  function close(returnFocus = false, selection?: Selection) {
    if (closed) return
    closed = true
    controller.abort()
    preview?.destroy()
    dialog.close()
    dialog.remove()
    done(selection, returnFocus)
  }

  function showPreview(
    destination: Selection,
    load: NonNullable<LinkPage['loadPreview']>,
    trigger: HTMLButtonElement,
  ) {
    if (preview || closed) return
    const previousScroll = dialog.scrollTop
    const index = Array.from(list.querySelectorAll('[data-picker-preview]')).indexOf(trigger)
    returnFromPreview = () => {
      preview?.destroy()
      preview = undefined
      returnFromPreview = undefined
      dialog.removeAttribute('data-preview')
      body.hidden = false
      refresh()
      const restored =
        trigger === previewWhole
          ? previewWhole
          : list.querySelectorAll<HTMLButtonElement>('[data-picker-preview]')[index]
      dialog.scrollTop = previousScroll
      ;(restored ?? search).focus({ preventScroll: true })
    }
    body.hidden = true
    dialog.dataset.preview = ''
    title.textContent = t('preview')
    dialog.scrollTop = 0
    preview = createPageLinkDestinationPreview(dialog, destination, load, {
      i18n,
      back: returnFromPreview,
      choose: () => close(true, destination),
    })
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
    if (!next.sections.length) return close(true, { href: next.url, label: next.title })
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
    if (preview) {
      title.textContent = t('preview')
      preview.refresh()
      return
    }
    title.textContent = page?.title ?? t('open')
    caption.data = t(page ? 'sectionSearch' : 'pageSearch')
    whole.hidden = !page
    whole.textContent = t('whole')
    pageActions.hidden = !page
    previewWhole.hidden = !page?.loadPreview
    previewWhole.textContent = t('previewPage')
    back.hidden = !page
    back.textContent = t('back')
    retry.hidden = !failed
    retry.textContent = t('retry')
    cancel.textContent = t('cancel')
    const terms = normalizeSearchText(search.value).trim().split(/\s+/u).filter(Boolean)
    const results: SearchResult[] = []
    for (const entry of page ? [page] : pages) {
      const remaining = page ? terms : terms.filter((term) => !entry.keywords.includes(term))
      if (!page && !remaining.length) {
        const destination = { href: entry.url, label: entry.title }
        results.push({
          title: entry.title,
          detail: entry.url,
          select: () => choosePage(entry),
          preview: entry.loadPreview && { destination, load: entry.loadPreview },
        })
      }
      if (!page && !terms.length) continue
      for (const section of entry.sections) {
        if (
          remaining.every((term) => section.keywords.includes(term)) &&
          (page || terms.some((term) => section.keywords.includes(term)))
        ) {
          const anchor = '#' + section.anchor
          const destination = {
            href: entry.url + section.fragment,
            label: entry.title + ' › ' + section.title,
            anchor: section.anchor,
            fragment: section.fragment,
          }
          results.push({
            title: section.title,
            detail: page ? anchor : entry.title + ' · ' + entry.url + anchor,
            select: () => close(true, destination),
            preview: entry.loadPreview && { destination, load: entry.loadPreview },
          })
        }
      }
    }
    const count = results.length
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
    for (const result of results.slice(0, limit)) {
      const entry = doc.createElement('li')
      const choose = button(entry, result.select)
      choose.dataset.pickerChoice = ''
      const title = doc.createElement('strong')
      title.textContent = result.title
      const detail = doc.createElement('bdi')
      detail.dataset.pickerUrl = ''
      detail.textContent = result.detail
      choose.append(title, detail)
      const candidate = result.preview
      if (candidate) {
        const previewButton = button(entry, () =>
          showPreview(candidate.destination, candidate.load, previewButton),
        )
        previewButton.dataset.pickerPreview = ''
        previewButton.textContent = t('previewShort')
        previewButton.setAttribute(
          'aria-label',
          t('previewResult').replace('{name}', () => candidate.destination.label),
        )
      }
      rows.append(entry)
    }
    list.replaceChildren(rows)
  }

  search.addEventListener('input', () => {
    limit = pageSize
    refresh()
  })
  search.addEventListener('keydown', (event) => {
    if (event.isComposing || !['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) return
    const next = list.querySelector<HTMLButtonElement>(
      event.key === 'ArrowUp' ? 'li:last-child [data-picker-choice]' : '[data-picker-choice]',
    )
    if (!next) return
    event.preventDefault()
    next.focus()
  })
  list.addEventListener('keydown', (event) => {
    if (event.isComposing || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    const buttons = Array.from(list.querySelectorAll<HTMLButtonElement>('[data-picker-choice]'))
    const index = buttons.findIndex((button) => button === event.target)
    if (index === -1) return
    event.preventDefault()
    switch (event.key) {
      case 'ArrowUp':
        ;(buttons[index - 1] ?? search).focus()
        break
      case 'ArrowDown':
        ;(buttons[index + 1] ?? (more.hidden ? undefined : more))?.focus()
        break
      case 'Home':
        buttons[0]?.focus()
        break
      case 'End':
        buttons.at(-1)?.focus()
        break
    }
  })
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return
    event.preventDefault()
    event.stopPropagation()
    if (returnFromPreview) returnFromPreview()
    else close(true)
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (returnFromPreview) returnFromPreview()
    else close(true)
  })
  mount.append(dialog)
  refresh()
  dialog.showModal()
  search.focus()
  void load()
  return { close, refresh }
}
