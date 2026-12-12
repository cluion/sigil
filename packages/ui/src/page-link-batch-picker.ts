import {
  createId,
  isLinkDestination,
  type I18n,
  type PageLinkCatalog,
  type ReactiveI18n,
} from '@cluion/sigil-core'
import { formSettingsStyles } from './form-settings-styles.js'
import { subscribeLocale, uiText } from './i18n.js'
import { normalizeLinkPages } from './page-link-catalog.js'
import { activatePreviewButtonOnTap } from './preview-search-navigation.js'
import { normalizeSearchText } from './search-excerpt.js'

const copy = {
  open: ['批次加入連結', 'Add multiple links'],
  search: ['搜尋頁面或章節', 'Search pages or sections'],
  currentPage: ['本頁區段', 'This page'],
  existing: ['已在選單', 'Already in the menu'],
  loading: ['正在載入其他頁面…', 'Loading other pages…'],
  failed: ['無法載入其他頁面。', 'Could not load other pages.'],
  retry: ['重試', 'Retry'],
  empty: ['沒有可供連結的目的地。', 'No destinations are available.'],
  noMatches: ['找不到符合的目的地。', 'No matching destinations.'],
  noSelection: ['尚未選取連結', 'No links selected'],
  one: ['已選取 1 個連結', '1 link selected'],
  selected: ['已選取 {count} 個連結', '{count} links selected'],
  more: ['顯示更多', 'Show more'],
  review: ['核對已選連結', 'Review selected links'],
  back: ['返回選擇', 'Back to destinations'],
  add: ['加入選取的連結', 'Add selected links'],
  cancel: ['取消', 'Cancel'],
} as const

const styles =
  formSettingsStyles +
  `
.sigil-page-link-batch-picker[open] { display:flex; flex-direction:column; gap:8px; overflow:hidden; }
.sigil-page-link-batch-picker :is(h2,p,label[data-search],footer) { flex:none; }
.sigil-page-link-batch-picker [data-results] {
  min-block-size:0; overflow:auto; overscroll-behavior:contain; padding:3px;
}
.sigil-page-link-batch-picker ul { list-style:none; padding:0; margin:0; }
.sigil-page-link-batch-picker li + li {
  border-block-start:1px solid var(--sigil-color-border,var(--chrome-line,#cbd5e1));
}
.sigil-page-link-batch-picker li label:has(input) {
  gap:10px; align-items:flex-start; padding:8px 6px; border-radius:5px; cursor:pointer;
}
.sigil-page-link-batch-picker li label:has(input:disabled) { cursor:default; }
.sigil-page-link-batch-picker li label:has(input:focus-visible) {
  outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:-1px;
}
.sigil-page-link-batch-picker li input { margin:4px 0 0; accent-color:var(--sigil-color-accent,var(--chrome-accent,#4338ca)); }
.sigil-page-link-batch-picker li span { display:grid; gap:2px; min-inline-size:0; overflow-wrap:anywhere; }
.sigil-page-link-batch-picker li :is(small,bdi[data-address]) {
  color:var(--sigil-color-muted,var(--chrome-muted,#475569));
}
.sigil-page-link-batch-picker button { touch-action:manipulation; }
.sigil-page-link-batch-picker button[data-confirm]:enabled {
  background:var(--sigil-color-accent,var(--chrome-accent,#4338ca));
  border-color:transparent; color:var(--sigil-color-on-accent,var(--form-submission-on-accent,#fff));
}
.sigil-page-link-batch-picker [data-results] button { margin-block-start:6px; }
`

export interface PageLinkChoice {
  title: string
  href: string
  sectionId?: string
}

type Candidate = PageLinkChoice & {
  detail: string
  context?: string
  keywords: string
}
type Options = {
  i18n?: I18n
  signal: AbortSignal
  catalog?: PageLinkCatalog
  sections: () => readonly (PageLinkChoice & { anchor: string })[]
  existing: () => ReadonlySet<string>
  onPick: (links: readonly PageLinkChoice[]) => void
}
type Text = (key: keyof typeof copy) => string
const pageSize = 16

export function createPageLinkBatchAction(doc: Document, options: Options) {
  const trigger = doc.createElement('button')
  trigger.type = 'button'
  trigger.className = 'sigil-btn sigil-btn--ghost'
  trigger.setAttribute('aria-haspopup', 'dialog')
  activatePreviewButtonOnTap(trigger)
  const t: Text = (key) => {
    const locale =
      (options.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      options.i18n,
      'page_link_batch_picker.' + key,
      copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }
  let picker: ReturnType<typeof openPicker> | undefined
  function refresh() {
    trigger.textContent = t('open')
    picker?.refresh()
  }
  refresh()
  const unsubscribe = subscribeLocale(options.i18n, refresh)
  options.signal.addEventListener(
    'abort',
    () => {
      picker?.close()
      unsubscribe()
    },
    { once: true },
  )
  trigger.addEventListener(
    'click',
    () => {
      if (picker || !trigger.isConnected || trigger.disabled) return
      const mount = trigger.closest<HTMLElement>('.sigil-app,.sigil-sdk') ?? doc.body
      picker = openPicker(mount, options, t, (choices, restoreFocus) => {
        picker = undefined
        if (options.signal.aborted || !trigger.isConnected) return
        if (restoreFocus && !trigger.disabled) trigger.focus({ preventScroll: true })
        if (choices?.length && !trigger.disabled) options.onPick(choices)
      })
    },
    { signal: options.signal },
  )
  return trigger
}

function openPicker(
  mount: HTMLElement,
  options: Options,
  t: Text,
  done: (choices?: readonly PageLinkChoice[], restoreFocus?: boolean) => void,
) {
  const doc = mount.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-form-settings-dialog sigil-page-link-batch-picker'
  const sheet = doc.createElement('style')
  sheet.textContent = styles
  const title = doc.createElement('h2')
  title.id = 'sigil-pages-batch-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const label = doc.createElement('label')
  label.dataset.search = ''
  const caption = doc.createTextNode('')
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  label.append(caption, search)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const results = doc.createElement('div')
  results.dataset.results = ''
  const message = doc.createElement('p')
  message.setAttribute('role', 'status')
  const list = doc.createElement('ul')
  list.id = title.id + '-results'
  list.setAttribute('role', 'list')
  search.setAttribute('aria-controls', list.id)
  results.append(message, list)
  const footer = doc.createElement('footer')
  function button(parent: HTMLElement, action: () => void) {
    const control = doc.createElement('button')
    control.type = 'button'
    activatePreviewButtonOnTap(control)
    control.addEventListener('click', action)
    parent.append(control)
    return control
  }
  const retry = button(results, () => {
    void load()
    search.focus()
  })
  const more = button(results, () => {
    const before = limit
    limit += pageSize
    refresh()
    const next = Array.from(list.querySelectorAll('input'))
      .slice(before)
      .find((input) => !input.disabled)
    ;(next ?? (!more.hidden ? more : review)).focus()
  })
  const review = button(footer, () => {
    reviewing = !reviewing
    refresh()
    results.scrollTop = 0
    if (reviewing) focusResult()
    else search.focus()
  })
  const cancel = button(footer, () => close(true))
  const add = button(footer, () => {
    const existing = options.existing()
    const choices = Array.from(selected.values()).filter(({ href }) => !existing.has(href))
    if (choices.length) close(true, choices)
    else {
      selected.clear()
      refresh()
      ;(reviewing ? review : search).focus()
    }
  })
  add.dataset.confirm = ''
  dialog.append(sheet, title, label, status, results, footer)
  const controller = new AbortController()
  const local = options.sections()
  const selected = new Map<string, Candidate>()
  let remote: Candidate[] = []
  let loading = !!options.catalog
  let failed = false
  let reviewing = false
  let closed = false
  let limit = pageSize

  function close(restoreFocus = false, choices?: readonly PageLinkChoice[]) {
    if (closed) return
    closed = true
    controller.abort()
    dialog.close()
    dialog.remove()
    done(choices, restoreFocus)
  }

  async function load() {
    const catalog = options.catalog
    if (!catalog) return
    loading = true
    failed = false
    refresh()
    try {
      const result = await catalog.list(controller.signal)
      if (closed) return
      if (!Array.isArray(result)) throw new TypeError('Invalid page link catalog')
      remote = normalizeLinkPages(result).flatMap((page) => [
        { title: page.title, href: page.url, detail: page.url, keywords: page.keywords },
        ...page.sections.map((section) => ({
          title: section.title,
          href: page.url + section.fragment,
          detail: '#' + section.anchor,
          context: page.title,
          keywords: page.keywords + ' ' + section.keywords,
        })),
      ])
    } catch {
      if (!closed) failed = true
    } finally {
      if (!closed) {
        loading = false
        refresh()
      }
    }
  }

  function focusResult() {
    ;(list.querySelector<HTMLInputElement>('input:not(:disabled)') ?? review).focus()
  }

  function renderCount() {
    const count = selected.size
    const next =
      count === 0
        ? t('noSelection')
        : count === 1
          ? t('one')
          : t('selected').replace('{count}', String(count))
    if (status.textContent !== next) status.textContent = next
    review.disabled = !reviewing && !count
    add.disabled = !count
  }

  function refresh() {
    const active = doc.activeElement as HTMLElement | null
    const focusedHref = active && list.contains(active) ? active.dataset.destination : undefined
    title.textContent = t(reviewing ? 'review' : 'open')
    label.hidden = reviewing
    caption.data = t('search')
    review.textContent = t(reviewing ? 'back' : 'review')
    retry.hidden = reviewing || !failed
    retry.textContent = t('retry')
    more.textContent = t('more')
    cancel.textContent = t('cancel')
    add.textContent = t('add')

    const currentPage = t('currentPage')
    const candidates: Candidate[] = local.map(({ anchor, ...item }) => ({
      ...item,
      detail: '#' + anchor,
      context: currentPage,
      keywords: normalizeSearchText(currentPage + ' ' + item.title + ' ' + anchor),
    }))
    const all = [...new Map([...candidates, ...remote].map((item) => [item.href, item])).values()]
    const terms = normalizeSearchText(search.value).trim().split(/\s+/u).filter(Boolean)
    const matching = reviewing
      ? Array.from(selected.values())
      : all.filter(({ keywords }) => terms.every((term) => keywords.includes(term)))
    const feedback = reviewing
      ? ''
      : loading
        ? t('loading')
        : failed
          ? t('failed')
          : !all.length
            ? t('empty')
            : !matching.length
              ? t('noMatches')
              : ''
    if (message.textContent !== feedback) message.textContent = feedback
    more.hidden = reviewing || matching.length <= limit
    const visible = reviewing ? matching : matching.slice(0, limit)
    const existing = options.existing()

    const rows = doc.createDocumentFragment()
    let refocus: HTMLInputElement | undefined
    for (const [index, item] of visible.entries()) {
      const row = doc.createElement('li')
      const field = doc.createElement('label')
      const checkbox = doc.createElement('input')
      checkbox.type = 'checkbox'
      checkbox.dataset.destination = item.href
      checkbox.checked = selected.has(item.href)
      checkbox.disabled = existing.has(item.href)
      if (!checkbox.disabled && focusedHref === item.href) refocus = checkbox
      const text = doc.createElement('span')
      const name = doc.createElement('strong')
      name.textContent = item.title
      name.id = title.id + '-name-' + index
      const context = doc.createElement('small')
      context.textContent = item.context ?? ''
      context.hidden = !item.context
      context.id = name.id + '-context'
      const address = doc.createElement('bdi')
      address.dataset.address = ''
      address.textContent = item.detail
      address.id = name.id + '-address'
      checkbox.setAttribute('aria-labelledby', item.context ? name.id + ' ' + context.id : name.id)
      checkbox.setAttribute('aria-describedby', address.id)
      text.append(name, context, address)
      if (checkbox.disabled) {
        const already = doc.createElement('small')
        already.textContent = t('existing')
        already.id = name.id + '-existing'
        text.append(already)
        checkbox.setAttribute('aria-describedby', address.id + ' ' + already.id)
      }
      checkbox.addEventListener('change', () => {
        if (checkbox.checked && isLinkDestination(item.href)) selected.set(item.href, item)
        else selected.delete(item.href)
        if (reviewing) {
          refresh()
          const choices = list.querySelectorAll<HTMLInputElement>('input:not(:disabled)')
          ;(choices[Math.min(index, choices.length - 1)] ?? review).focus()
        } else renderCount()
      })
      field.append(checkbox, text)
      row.append(field)
      rows.append(row)
    }
    list.replaceChildren(rows)
    refocus?.focus({ preventScroll: true })
    renderCount()
  }

  search.addEventListener('input', () => {
    limit = pageSize
    results.scrollTop = 0
    refresh()
  })
  search.addEventListener('keydown', (event) => {
    if (event.isComposing || (event.key !== 'ArrowDown' && event.key !== 'Enter')) return
    if (!list.querySelector('input:not(:disabled)')) return
    event.preventDefault()
    focusResult()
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
