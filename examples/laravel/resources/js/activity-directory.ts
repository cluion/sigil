import './activity-restore'
import { mountActivityRename } from './activity-rename-dialog'
import { renameActivity, type ActivityNameState } from './http-project-store'
import { isRecord } from './document-validation'

const csrfToken = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')!.content
const dialog = document.querySelector<HTMLDialogElement>('#activity-rename-dialog')!
const status = document.getElementById('directory-rename-status')!
const retry = status.querySelector('a')!
const search = document.querySelector<HTMLInputElement>('#activity-query')!
const query = search.defaultValue
const list = document.querySelector<HTMLUListElement>('.host-page-list')!
// A second open dialog may finish after the last visible result has left this page.
const rowTemplate = list.querySelector('li')
const pageNumber = Number(list.dataset.page)
const summary = document.querySelector('.host-directory-filter p')
const empty = document.querySelector<HTMLElement>('.host-empty')!
const pager = document.querySelector<HTMLElement>('nav[aria-label="活動頁清單分頁"]')!
const next = pager.querySelector<HTMLAnchorElement>('a[rel=next]')!
let refresh: AbortController | undefined
let conflict: { key: string; current: ActivityNameState } | undefined

interface DirectoryEntry {
  key: string
  title: string
  documentTitle: string
  named: boolean
  updatedAt: string
  updatedLabel: string
}

function isEntry(value: unknown): value is DirectoryEntry {
  return (
    isRecord(value) &&
    typeof value.key === 'string' &&
    /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/.test(value.key) &&
    typeof value.title === 'string' &&
    typeof value.documentTitle === 'string' &&
    typeof value.named === 'boolean' &&
    typeof value.updatedAt === 'string' &&
    typeof value.updatedLabel === 'string'
  )
}

function setName(row: HTMLLIElement, title: string, documentTitle: string, named: boolean) {
  row.querySelector('.host-page-identity a span')!.textContent = title
  const subtitle = row.querySelector<HTMLElement>('.host-document-title')!
  subtitle.hidden = title === documentTitle
  subtitle.querySelector('span')!.textContent = subtitle.hidden ? '' : documentTitle
  const button = row.querySelector('button')!
  button.setAttribute('aria-label', '重新命名「' + title + '」')
  button.toggleAttribute('data-inherits-title', !named)
}

function showPage(entries: DirectoryEntry[], hasMore: boolean, renamedKey: string) {
  const focused = document.activeElement
  const restoreFocus = focused instanceof HTMLElement && list.contains(focused)
  const rows = entries.map((entry) => {
    const existing = document.getElementById('rename-' + entry.key)?.closest('li')
    const row = existing ?? (rowTemplate!.cloneNode(true) as HTMLLIElement)
    const button = row.querySelector('button')!
    button.id = 'rename-' + entry.key
    button.dataset.renameKey = entry.key
    button.hidden = false
    const link = row.querySelector('a')!
    link.href = new URL(encodeURIComponent(entry.key), link.href).href
    setName(row, entry.title, entry.documentTitle, entry.named)
    const time = row.querySelector('time')!
    time.dateTime = entry.updatedAt
    time.textContent = entry.updatedLabel
    return row
  })
  list.replaceChildren(...rows)
  list.hidden = !entries.length
  empty.hidden = !!entries.length
  if (summary)
    summary.textContent =
      !entries.length && pageNumber === 1
        ? '找不到符合「' + query + '」的活動頁。'
        : '「' + query + '」的搜尋結果'
  next.hidden = !hasMore
  pager.hidden = pageNumber === 1 && !hasMore
  if (restoreFocus) (focused.isConnected ? focused : search).focus({ preventScroll: true })
  else if (focused === document.body)
    (document.getElementById('rename-' + renamedKey) ?? search).focus({ preventScroll: true })
}

async function updateDirectory(key: string, state: ActivityNameState, notice: string) {
  refresh?.abort()
  const row = document.getElementById('rename-' + key)?.closest('li')
  if (row)
    setName(
      row,
      state.workspaceName ?? state.documentTitle,
      state.documentTitle,
      state.workspaceName !== null,
    )
  const label = status.querySelector('span')!
  label.textContent = notice
  status.hidden = false
  retry.hidden = true
  if (!query) return
  const controller = new AbortController()
  refresh = controller
  const url = new URL(location.href)
  url.searchParams.set('directory', '1')
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
    })
    if (!response.ok) throw new Error('Activity directory unavailable')
    const data: unknown = await response.json()
    if (controller.signal.aborted) return
    if (
      !isRecord(data) ||
      !Array.isArray(data.pages) ||
      !data.pages.every(isEntry) ||
      typeof data.hasMore !== 'boolean'
    )
      throw new Error('Invalid activity directory')
    showPage(data.pages, data.hasMore, key)
  } catch {
    if (controller.signal.aborted) return
    label.textContent = notice + ' 搜尋結果未能更新。'
    retry.href = location.href
    retry.hidden = false
  } finally {
    if (refresh === controller) refresh = undefined
  }
}

const rename = mountActivityRename({
  onSubmit: (key, base, name) => renameActivity({ csrfToken }, key, base, name),
  onConflict(key, current) {
    conflict = { key, current }
  },
  onUpdated(key, result) {
    conflict = undefined
    void updateDirectory(
      key,
      result,
      result.workspaceName ? '已儲存工作區名稱。' : '已沿用頁面標題。',
    )
  },
})

dialog.addEventListener('close', () => {
  if (!dialog.open && conflict) {
    const { key, current } = conflict
    conflict = undefined
    void updateDirectory(key, current, '已顯示最新的工作區名稱。')
  }
})

for (const button of list.querySelectorAll<HTMLButtonElement>('[data-rename-key]'))
  button.hidden = false
list.addEventListener('click', (event) => {
  const button =
    event.target instanceof Element
      ? event.target.closest<HTMLButtonElement>('button[data-rename-key]')
      : null
  if (!button) return
  const row = button.closest('li')!
  const title = row.querySelector('.host-page-identity a span')!.textContent!
  const documentTitle = row.querySelector('.host-document-title span')!.textContent || title
  rename.open(
    button,
    button.dataset.renameKey!,
    button.hasAttribute('data-inherits-title') ? null : title,
    documentTitle,
  )
})
