import type { SigilApp } from '@cluion/sigil-app'
import { readPageMetadataUrl } from '@cluion/sigil-core'
import {
  createIncomingPageLinkFinder,
  normalizeSearchText,
  type IncomingPageLink,
} from '@cluion/sigil-ui'
import { readDraftDocument } from './photo-draft'
import {
  draftLinkHref,
  draftLinkRepairChoices,
  hasRepairableDestination,
} from './draft-link-repair'

const pageSize = 24
const draftOrder = new Intl.Collator('zh-Hant', { numeric: true })
const statusText = {
  page: '整頁',
  section: '章節可定位',
  missing: '找不到已編輯的錨點',
  ambiguous: '錨點重複',
  hidden: '目的章節在部分或全部來源裝置隱藏',
  text: '文字片段需在預覽核對',
} satisfies Record<IncomingPageLink['status'], string>
const deviceText = { desktop: '桌面', tablet: '平板', mobile: '手機' }

interface Row {
  key: string
  draft: string
  saved: string
  link: IncomingPageLink
}

interface ReviewResume {
  query?: string
  filter?: string
  target?: string
  last?: string
}

function rowKey({ key, link }: Row) {
  return JSON.stringify([key, link.sourceId])
}

export function mountDraftIncomingLinks(options: {
  app: SigilApp
  currentKey: string
  listKeys(): readonly string[]
  labelFor(key: string): string
  openSource(row: Row, signal: AbortSignal, repairAnchor?: string): Promise<boolean | string>
}) {
  const dialog = document.querySelector<HTMLDialogElement>('#draft-incoming-links')!
  const trigger = document.querySelector<HTMLButtonElement>('#check-incoming-links')!
  const close = dialog.querySelector<HTMLButtonElement>('#draft-incoming-close')!
  const refresh = dialog.querySelector<HTMLButtonElement>('#draft-incoming-refresh')!
  const address = dialog.querySelector<HTMLElement>('#draft-incoming-address')!
  const search = dialog.querySelector<HTMLInputElement>('#draft-incoming-search')!
  const filter = dialog.querySelector<HTMLSelectElement>('#draft-incoming-filter')!
  const count = dialog.querySelector<HTMLElement>('#draft-incoming-count')!
  const notice = dialog.querySelector<HTMLElement>('#draft-incoming-notice')!
  const list = dialog.querySelector<HTMLOListElement>('#draft-incoming-results')!
  const more = dialog.querySelector<HTMLButtonElement>('#draft-incoming-more')!
  const picker = document.querySelector<HTMLDialogElement>('#draft-link-repair-choice')!
  const pickerSource = picker.querySelector<HTMLElement>('#draft-link-repair-source')!
  const original = picker.querySelector<HTMLElement>('#draft-link-repair-original')!
  const nextAddress = picker.querySelector<HTMLElement>('#draft-link-repair-preview')!
  const destination = picker.querySelector<HTMLSelectElement>('#draft-link-repair-destination')!
  const pickerStatus = picker.querySelector<HTMLElement>('#draft-link-repair-choice-status')!
  const pickerBack = picker.querySelector<HTMLButtonElement>('#draft-link-repair-back')!
  const pickerContinue = picker.querySelector<HTMLButtonElement>('#draft-link-repair-open-source')!
  const storageKey = 'sigil-demo-incoming-links:' + options.currentKey
  let lifetime: AbortController | undefined
  let returnFocus: HTMLElement | undefined
  let selected: string | undefined
  let rows: Row[] = []
  let limit = pageSize
  let scanning = false
  let readFailed = false
  let opening = false
  let repair: { row: Row; trigger: HTMLButtonElement; abort: AbortController } | undefined

  function saveResume(row: Row) {
    const state: ReviewResume = {
      query: search.value,
      filter: filter.value,
      target: selected,
      last: rowKey(row),
    }
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(state))
    } catch {
      // The return link still works when session storage is unavailable.
    }
  }

  function resume() {
    try {
      const state: ReviewResume | null = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null')
      search.value = typeof state?.query === 'string' ? state.query : ''
      if (typeof state?.target === 'string') selected = state.target
      if (state?.filter === 'issues' || (state?.filter === 'selected' && selected))
        filter.value = state.filter
      if (typeof state?.last === 'string') return state.last
    } catch {
      // A stale review state does not prevent opening the report.
    }
  }

  function render(last?: string) {
    const terms = normalizeSearchText(search.value).split(/\s+/).filter(Boolean)
    const matches = rows.filter(({ draft, link }) => {
      if (filter.value === 'selected' && link.targetId !== selected) return false
      if (filter.value === 'issues' && !['missing', 'ambiguous', 'hidden'].includes(link.status))
        return false
      const text = normalizeSearchText(
        [draft, link.name, link.context, link.href, link.fragment, statusText[link.status]].join(
          ' ',
        ),
      )
      return terms.every((term) => text.includes(term))
    })
    const previousIndex = last ? matches.findIndex((row) => rowKey(row) === last) : -1
    if (previousIndex >= limit) limit = (Math.floor(previousIndex / pageSize) + 1) * pageSize
    let message = '沒有找到使用這個正式網址的連入連結。'
    if (readFailed) message = ''
    else if (!address.textContent) message = '請先在頁面資料設定正式網址，再檢查其他草稿的連結。'
    else if (scanning) message = '正在檢查本機草稿…'
    else if (matches.length)
      message = `顯示 ${Math.min(limit, matches.length)}／${matches.length} 筆連結`
    else if (rows.length) message = '沒有符合的連結，可清除搜尋或切換顯示範圍。'
    count.textContent = message
    more.hidden = matches.length <= limit
    const fragment = document.createDocumentFragment()
    let focus: HTMLButtonElement | undefined
    for (const row of matches.slice(0, limit)) {
      const { link, draft } = row
      const item = document.createElement('li')
      const detail = document.createElement('div')
      const title = document.createElement('strong')
      title.textContent = link.name || '未命名連結'
      const source = document.createElement('p')
      source.textContent = [draft, link.context].filter(Boolean).join(' · ')
      const target = document.createElement('p')
      target.textContent = [link.fragment && '#' + link.fragment, statusText[link.status]]
        .filter(Boolean)
        .join(' · ')
      if (link.unavailableOn.length)
        target.textContent +=
          '（' + link.unavailableOn.map((device) => deviceText[device]).join('、') + '）'
      const href = document.createElement('code')
      href.textContent = link.href
      detail.append(title, source, target, href)
      const open = document.createElement('button')
      open.type = 'button'
      open.textContent = '在草稿定位'
      open.setAttribute('aria-description', `${draft} · ${title.textContent}`)
      open.addEventListener('click', () => void visit(row, open))
      if (last === rowKey(row)) focus = open
      const actions = document.createElement('div')
      actions.className = 'draft-incoming-actions'
      if (hasRepairableDestination(link)) {
        const fix = document.createElement('button')
        fix.type = 'button'
        fix.className = 'draft-incoming-fix'
        fix.textContent = '修復目的地'
        fix.setAttribute('aria-description', `${draft} · ${title.textContent}`)
        fix.addEventListener('click', () => chooseRepair(row, fix))
        actions.append(fix)
      }
      actions.append(open)
      item.append(detail, actions)
      fragment.append(item)
    }
    list.replaceChildren(fragment)
    if (focus && document.activeElement === search) focus.focus()
  }

  async function scan(last?: string) {
    const signal = lifetime?.signal
    if (!signal || signal.aborted || scanning || opening) return
    const doc = options.app.toJSON()
    const url = readPageMetadataUrl(doc.meta?.canonicalUrl)
    const find = createIncomingPageLinkFinder(doc)
    address.textContent = url ?? ''
    rows = []
    limit = pageSize
    readFailed = false
    notice.textContent = ''
    if (!find || !url) {
      render()
      return
    }
    scanning = true
    refresh.disabled = true
    render()
    let unreadable = 0
    let shared = false
    try {
      const found: Row[] = []
      for (const [index, key] of options.listKeys().entries()) {
        if (index && index % 4 === 0)
          await new Promise<void>((resolve) => window.setTimeout(resolve, 0))
        if (signal.aborted) return
        const saved = localStorage.getItem(key)
        if (!saved) continue
        try {
          const source = readDraftDocument(saved)
          if (readPageMetadataUrl(source.meta?.canonicalUrl) === url) shared = true
          const draft = options.labelFor(key)
          for (const link of find(source)) found.push({ draft, key, saved, link })
        } catch {
          unreadable++
        }
      }
      rows = found.sort((a, b) => draftOrder.compare(a.draft, b.draft))
    } catch {
      readFailed = true
      notice.textContent = '無法讀取本機草稿。請確認瀏覽器可存取本機儲存後再試。'
    } finally {
      if (!signal.aborted) {
        scanning = false
        refresh.disabled = false
        render(last)
        notice.textContent = [
          notice.textContent,
          shared && '有其他草稿共用這個正式網址，這些連結可能也指向那份草稿。',
          unreadable && `有 ${unreadable} 份草稿無法讀取。`,
        ]
          .filter(Boolean)
          .join(' ')
      }
    }
  }

  async function visit(row: Row, button: HTMLButtonElement, repairAnchor?: string) {
    const active = lifetime
    const fixing = repairAnchor !== undefined
    const signal = fixing ? repair?.abort.signal : active?.signal
    if (!signal || signal.aborted || opening || scanning) return
    opening = true
    saveResume(row)
    button.setAttribute('aria-disabled', 'true')
    if (fixing) destination.disabled = true
    const feedback = fixing ? pickerStatus : notice
    feedback.textContent = '正在開啟來源草稿…'
    try {
      const outcome = await options.openSource(row, signal, repairAnchor)
      if (!signal.aborted && outcome !== true)
        feedback.textContent = outcome || '無法開啟來源草稿。請重新檢查後再試。'
    } catch {
      if (!signal.aborted) feedback.textContent = '無法開啟來源草稿。請再試一次。'
    } finally {
      if (lifetime === active) opening = false
      if (!signal.aborted) {
        if (fixing) destination.disabled = false
        button.removeAttribute('aria-disabled')
      }
    }
  }

  function chooseRepair(row: Row, trigger: HTMLButtonElement) {
    if (opening || scanning || picker.open) return
    let choices: ReturnType<typeof draftLinkRepairChoices>
    try {
      choices = draftLinkRepairChoices(options.app.toJSON(), readDraftDocument(row.saved), row.link)
    } catch {
      notice.textContent = '無法讀取修復所需的草稿。請重新檢查。'
      return
    }
    if (!choices.length) {
      notice.textContent = '目前沒有可用的修復選項。請確認來源可編輯後再試。'
      return
    }
    pickerSource.textContent = [row.draft, row.link.name].filter(Boolean).join(' · ')
    original.textContent = row.link.href
    const placeholder = new Option('請選擇整頁或章節', '', true, true)
    placeholder.disabled = true
    destination.replaceChildren(
      placeholder,
      ...choices.map(
        ({ anchor, title }) => new Option(anchor ? `${title} · #${anchor}` : title, anchor),
      ),
    )
    nextAddress.textContent = '尚未選擇'
    pickerStatus.textContent = ''
    pickerContinue.disabled = true
    destination.disabled = false
    repair = { row, trigger, abort: new AbortController() }
    picker.showModal()
    destination.focus()
  }
  destination.addEventListener('change', () => {
    if (!repair || destination.selectedIndex < 1) return
    nextAddress.textContent = draftLinkHref(repair.row.link.href, destination.value)
    pickerContinue.disabled = false
  })
  pickerContinue.addEventListener('click', () => {
    if (repair && destination.selectedIndex > 0)
      void visit(repair.row, pickerContinue, destination.value)
  })
  function cancelRepair() {
    repair?.abort.abort()
    picker.close()
  }
  pickerBack.addEventListener('click', cancelRepair)
  picker.addEventListener('cancel', (event) => {
    event.preventDefault()
    cancelRepair()
  })
  picker.addEventListener('close', () => {
    if (picker.open) return
    repair?.abort.abort()
    pickerContinue.removeAttribute('aria-disabled')
    if (dialog.open && repair?.trigger.isConnected) repair.trigger.focus()
    repair = undefined
  })

  function filterResults() {
    limit = pageSize
    render()
  }
  search.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) filterResults()
  })
  search.addEventListener('compositionend', filterResults)
  filter.addEventListener('change', filterResults)
  more.addEventListener('click', () => {
    limit += pageSize
    render()
    list.querySelectorAll('button')[limit - pageSize]?.focus()
  })
  refresh.addEventListener('click', () => void scan())
  close.addEventListener('click', () => dialog.close())
  dialog.addEventListener('close', () => {
    if (dialog.open) return
    lifetime?.abort()
    if (picker.open) cancelRepair()
    lifetime = undefined
    rows = []
    list.replaceChildren()
    if (returnFocus?.getClientRects().length) returnFocus.focus()
    else trigger.closest('details')?.querySelector('summary')?.focus()
  })
  function open(fromReport = false) {
    if (dialog.open) return false
    lifetime?.abort()
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
    lifetime = new AbortController()
    selected = options.app.engine.getSelection() ?? undefined
    scanning = opening = false
    refresh.disabled = false
    search.value = ''
    filter.value = 'all'
    const last = fromReport ? resume() : undefined
    filter.options[2]!.disabled = !selected
    dialog.showModal()
    search.focus()
    void scan(last)
    return true
  }
  trigger.addEventListener('click', () => open())
  return open
}
