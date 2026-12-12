import {
  createId,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
  type SigilDoc,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { contentsDialogStyles } from './table-of-contents-dialog-styles.js'
import { subscribeLocale, uiText } from './i18n.js'
import { highlightSearchText, normalizeSearchText, searchExcerpt } from './search-excerpt.js'
import {
  applyTableOfContents,
  inspectTableOfContents,
  prepareTableOfContents,
  type ContentsHeading,
  type ContentsPosition,
} from './table-of-contents.js'

export interface TableOfContentsDialogOptions {
  mount: HTMLElement
  engine: Engine
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  registry?: Pick<TypeRegistry, 'get'>
  trigger?: HTMLElement
  validateDocument?(doc: SigilDoc): string | undefined
  onInserted?(id: string): void
  onClose?(reason: 'done' | 'dismiss'): void
}

const messages = {
  title: ['插入頁面目錄', 'Insert table of contents'],
  close: ['關閉', 'Close'],
  name: ['目錄名稱', 'Contents title'],
  defaultName: ['本頁目錄', 'On this page'],
  location: ['插入位置', 'Insert at'],
  start: ['頁首', 'Top of page'],
  after: ['「{title}」之後', 'After “{title}”'],
  search: ['搜尋標題或區段', 'Search headings or sections'],
  matches: ['全選搜尋結果（{count}）', 'Select all matches ({count})'],
  all: ['全選標題（{count}）', 'Select all headings ({count})'],
  selected: ['已選 {count} 項', '{count} selected'],
  readonly: ['無法建立連結', 'Link unavailable'],
  noResults: ['找不到符合的標題。', 'No matching headings.'],
  empty: [
    '這頁還沒有可加入目錄的標題。',
    'This page has no headings available for a table of contents.',
  ],
  newAnchor: ['新增錨點', 'New anchor'],
  fullLink: ['查看完整連結 · {anchor}', 'View full link · {anchor}'],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
  more: ['顯示更多（{shown}/{count}）', 'Show more ({shown}/{count})'],
  preview: ['預覽目錄', 'Preview contents'],
  back: ['返回編輯', 'Back to edit'],
  insert: ['插入目錄', 'Insert contents'],
  anchors: ['新增 {count} 個錨點', 'New anchors ({count})'],
  links: ['{count} 個章節連結', 'Heading links ({count})'],
  editLabel: ['改連結文字', 'Edit link text'],
  linkLabel: ['目錄連結文字', 'Contents link text'],
  saveLabel: ['套用文字', 'Apply text'],
  cancelLabel: ['取消', 'Cancel'],
  stale: [
    '頁面已變更，請重新核對標題與插入位置。',
    'The page changed. Review the headings and placement again.',
  ],
  refresh: ['重新核對', 'Review again'],
  removed: [
    '已從勾選項目移除「{names}」。',
    'Removed “{names}” from your selection because the headings are no longer available.',
  ],
  capacity: [
    '這份目錄超過頁面容量限制，請減少勾選項目。',
    'This table of contents exceeds the page limit. Select fewer headings.',
  ],
  unavailable: ['目前無法在這頁插入目錄。', 'A table of contents cannot be inserted on this page.'],
  failed: [
    '無法完成這次操作，請重新核對後再試。',
    'This operation could not be completed. Review your choices and try again.',
  ],
} as const

const pageSize = 32

export function openTableOfContentsDialog(opts: TableOfContentsDialogOptions): { close(): void } {
  const { mount, engine, i18n } = opts
  const doc = mount.ownerDocument
  const trigger = opts.trigger ?? (doc.activeElement as HTMLElement | null)
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-toc-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!mount.closest('.sigil-theme-dark'))
  dialog.setAttribute('role', 'dialog')
  dialog.setAttribute('aria-modal', 'true')
  const style = doc.createElement('style')
  style.textContent = contentsDialogStyles
  const header = doc.createElement('header'),
    title = doc.createElement('h2')
  title.id = 'sigil-toc-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const body = doc.createElement('div'),
    edit = doc.createElement('div'),
    review = doc.createElement('div')
  body.className = 'sigil-toc-body'
  edit.className = 'sigil-toc-edit'
  review.className = 'sigil-toc-review'
  const footer = doc.createElement('footer')
  const count = doc.createElement('span'),
    status = doc.createElement('p')
  count.dataset.tocCount = ''
  count.setAttribute('aria-live', 'polite')
  status.setAttribute('role', 'status')
  status.tabIndex = -1
  const name = doc.createElement('input'),
    position = doc.createElement('select'),
    query = doc.createElement('input')
  name.type = 'text'
  name.dataset.tocTitle = ''
  position.dataset.tocPosition = ''
  query.type = 'search'
  query.dataset.tocSearch = ''
  const bulk = doc.createElement('label'),
    all = doc.createElement('input'),
    allLabel = doc.createElement('span')
  bulk.className = 'sigil-toc-row'
  all.type = 'checkbox'
  all.dataset.tocSelectAll = ''
  bulk.append(all, allLabel)
  const list = doc.createElement('ul'),
    previewList = doc.createElement('ol')
  list.className = 'sigil-toc-checklist'
  previewList.className = 'sigil-toc-preview'
  const noResults = doc.createElement('p')
  const previewHeading = doc.createElement('h3'),
    summary = doc.createElement('p')
  previewHeading.tabIndex = -1
  summary.dataset.tocSummary = ''
  const options = doc.createElement('div')
  options.className = 'sigil-toc-options'
  function field(control: HTMLElement) {
    const label = doc.createElement('label'),
      caption = doc.createElement('span')
    label.className = 'sigil-toc-field'
    label.append(caption, control)
    return { label, caption }
  }
  const titleField = field(name),
    posField = field(position),
    searchField = field(query)
  options.append(titleField.label, posField.label)
  edit.append(options, searchField.label, bulk, list, noResults)
  review.append(previewHeading, summary, previewList)
  let root = engine.getTree(),
    snapshot = inspectTableOfContents(root, opts)
  const headings = snapshot.headings.filter((item) => item.available)
  const defaultLevel = headings.reduce(
    (level, item) => (item.level > 1 ? Math.min(item.level, level) : level),
    7,
  )
  const selected = new Set(
    headings
      .filter((item) => item.level === (defaultLevel === 7 ? 1 : defaultLevel))
      .map((item) => item.id),
  )
  let placement: ContentsPosition['id'] | undefined = snapshot.positions[0]?.id
  let plan: Extract<ReturnType<typeof prepareTableOfContents>, { ok: true }> | undefined
  let matches: ContentsHeading[] = []
  const linkLabels = new Map<string, string>()
  let editingId: string | undefined
  let limit = pageSize,
    previewLimit = pageSize
  let closed = false,
    busy = false,
    composing = false,
    scheduled = false,
    stale = false
  let notice = '',
    titleEdited = false
  function t(key: keyof typeof messages, values: Record<string, string | number> = {}) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'toc.' + key, messages[key][/^en(?:-|$)/i.test(locale) ? 1 : 0]).replace(
      /\{(\w+)\}/g,
      (token, k: string) => (Object.hasOwn(values, k) ? String(values[k]) : token),
    )
  }
  function action(
    key:
      'close' | 'preview' | 'insert' | 'back' | 'refresh' | 'more' | 'save-label' | 'cancel-label',
    run: () => void,
  ) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.dataset.tocAction = key
    button.addEventListener('click', () => {
      if (
        !closed &&
        !busy &&
        !button.disabled &&
        !button.hidden &&
        !dialog.closest('[hidden],[inert]') &&
        dialog.isConnected
      )
        run()
    })
    return button
  }
  const close = action('close', () => finish('done'))
  const more = action('more', () => {
    if (plan) {
      const first = previewLimit
      previewLimit += pageSize
      renderPreview()
      previewList.querySelectorAll('li')[first]?.focus()
      return
    }
    const first = limit
    limit += pageSize
    renderRows()
    list.querySelectorAll('input')[first]?.focus()
  })
  const preview = action('preview', showPreview)
  const back = action('back', () => showChoices())
  const refresh = action('refresh', () => showChoices())
  const insert = action('insert', commit)
  const labelEditor = doc.createElement('div'),
    labelActions = doc.createElement('div')
  labelEditor.className = 'sigil-toc-label-editor'
  labelActions.className = 'sigil-toc-label-actions'
  const linkName = doc.createElement('input')
  linkName.type = 'text'
  const labelField = field(linkName)
  const saveLabel = action('save-label', confirmLabel),
    cancelLabel = action('cancel-label', () => finishLabel())
  labelActions.append(saveLabel, cancelLabel)
  labelEditor.append(labelField.label, labelActions)
  header.append(title, close)
  footer.append(count, back, preview, refresh, insert)
  body.append(status, edit, review, more)
  dialog.append(style, header, body, footer)
  mount.append(dialog)
  function positionName(item: ContentsPosition) {
    return item.id === 'start' ? t('start') : t('after', { title: item.label })
  }
  function deviceLabel(item: Pick<ContentsHeading, 'devices'>) {
    return item.devices.length === 3 ? '' : item.devices.map((d) => t(d)).join(' / ')
  }
  function updateStatus() {
    status.textContent = notice
    status.hidden = !notice
  }
  function controls() {
    count.textContent = t('selected', { count: selected.size })
    preview.disabled =
      !selected.size || !name.value.trim() || !placement || !engine.insertLinkedNavigation
    const selectable = matches.filter((item) => item.available)
    const checked = selectable.filter((item) => selected.has(item.id)).length
    all.checked = !!checked && checked === selectable.length
    all.indeterminate = !!checked && checked !== selectable.length
    all.disabled = !selectable.length
    allLabel.textContent = t(query.value.trim() ? 'matches' : 'all', { count: selectable.length })
  }
  function showMore(shown: number, total: number) {
    more.hidden = total <= shown
    more.textContent = t('more', { shown, count: total })
  }
  function renderRows() {
    const terms = normalizeSearchText(query.value).split(' ').filter(Boolean)
    const nodes = doc.createDocumentFragment()
    matches = []
    for (const item of snapshot.headings) {
      const label = 'H' + item.level + ' ' + item.title
      const detail = [item.section, deviceLabel(item), item.available ? '' : t('readonly')]
        .filter(Boolean)
        .join(' · ')
      if (terms.length) {
        const normalized = normalizeSearchText(label + ' ' + detail)
        if (!terms.every((term) => normalized.includes(term))) continue
      }
      matches.push(item)
      if (matches.length > limit) continue
      const li = doc.createElement('li'),
        row = doc.createElement('label'),
        box = doc.createElement('input')
      const copy = doc.createElement('span'),
        strong = doc.createElement('strong')
      row.className = 'sigil-toc-row'
      box.type = 'checkbox'
      box.dataset.tocId = item.id
      box.checked = selected.has(item.id)
      box.disabled = !item.available
      highlightSearchText(strong, searchExcerpt(label, terms), terms)
      copy.append(strong)
      if (detail) {
        const meta = doc.createElement('small')
        highlightSearchText(meta, searchExcerpt(detail, terms), terms)
        copy.append(meta)
      }
      box.addEventListener('change', () => {
        if (!box.isConnected || !item.available || plan || closed) return
        if (box.checked) selected.add(item.id)
        else selected.delete(item.id)
        notice = ''
        updateStatus()
        controls()
      })
      row.append(box, copy)
      li.append(row)
      nodes.append(li)
    }
    list.replaceChildren(nodes)
    bulk.hidden = !matches.length
    noResults.hidden = !!matches.length
    noResults.textContent = t(snapshot.headings.length ? 'noResults' : 'empty')
    showMore(list.children.length, matches.length)
    controls()
  }
  function renderPreview() {
    if (!plan) return
    previewHeading.textContent = name.value.trim()
    summary.textContent =
      positionName(plan.position) +
      ' · ' +
      t('links', { count: plan.entries.length }) +
      ' · ' +
      t('anchors', { count: plan.entries.filter((e) => e.newAnchor).length })
    const items = doc.createDocumentFragment()
    for (const entry of plan.entries.slice(0, previewLimit)) {
      const li = doc.createElement('li'),
        strong = doc.createElement('strong'),
        meta = doc.createElement('small'),
        href = doc.createElement('code')
      li.dataset.tocEntry = entry.id
      li.tabIndex = -1
      li.style.paddingInlineStart = 6 + entry.indent * 12 + 'px'
      strong.textContent = entry.linkText
      href.textContent = entry.fragment
      href.dataset.tocFragment = ''
      const anchor = '#' + entry.anchorName
      const label = [entry.section, deviceLabel(entry), entry.newAnchor ? t('newAnchor') : '']
        .filter(Boolean)
        .join(' · ')
      const line = doc.createElement('div'),
        identity = doc.createElement('div'),
        change = doc.createElement('button')
      line.className = 'sigil-toc-line'
      identity.append(strong)
      for (const variant of entry.linkVariants ?? []) {
        const detail = doc.createElement('small')
        detail.textContent =
          variant.devices.map((device) => t(device)).join(' / ') + ' · ' + variant.linkText
        identity.append(detail)
      }
      if (entry.fragment === anchor) {
        meta.append(href)
        if (label) meta.append(doc.createTextNode(' · ' + label))
        identity.append(meta)
      } else {
        const details = doc.createElement('details'),
          target = doc.createElement('summary')
        target.textContent = anchor
        target.title = target.ariaLabel = t('fullLink', { anchor })
        details.append(target, href)
        meta.textContent = label
        identity.append(meta, details)
      }
      change.type = 'button'
      change.dataset.tocEditLabel = entry.id
      change.textContent = t('editLabel')
      change.setAttribute(
        'aria-label',
        [t('editLabel'), entry.title, entry.section].filter(Boolean).join(' · '),
      )
      change.disabled = stale || !!editingId
      change.hidden = editingId === entry.id
      change.addEventListener('click', () => {
        if (closed || stale || !change.isConnected || editingId) return
        editingId = entry.id
        linkName.value = linkLabels.get(entry.id) ?? ''
        linkName.placeholder = entry.title
        linkName.dataset.tocLinkLabel = entry.id
        renderPreview()
        linkName.focus()
        linkName.select()
      })
      line.append(identity, change)
      li.append(line)
      if (editingId === entry.id) li.append(labelEditor)
      items.append(li)
    }
    previewList.replaceChildren(items)
    showMore(previewList.children.length, plan.entries.length)
    refresh.hidden = !stale
    insert.hidden = stale
    insert.disabled = stale || !!editingId
    linkName.disabled = saveLabel.disabled = stale
    labelField.caption.textContent = t('linkLabel')
    saveLabel.textContent = t('saveLabel')
    cancelLabel.textContent = t('cancelLabel')
  }
  function render() {
    title.textContent = t('title')
    titleField.caption.textContent = t('name')
    posField.caption.textContent = t('location')
    searchField.caption.textContent = t('search')
    for (const button of [close, back, refresh, insert, preview])
      button.textContent = t(button.dataset.tocAction as keyof typeof messages)
    position.replaceChildren(
      ...snapshot.positions.map((item) => {
        const opt = doc.createElement('option')
        opt.value = item.id
        opt.textContent = positionName(item)
        return opt
      }),
    )
    position.value = placement ?? ''
    edit.hidden = !!plan
    review.hidden = !plan
    count.hidden = preview.hidden = !!plan
    back.hidden = insert.hidden = !plan
    refresh.hidden = true
    if (plan) renderPreview()
    else renderRows()
    updateStatus()
  }
  function readSnapshot() {
    const previous = snapshot
    root = engine.getTree()
    snapshot = inspectTableOfContents(root, opts)
    const availableIds = new Set(
      snapshot.headings.filter((item) => item.available).map((item) => item.id),
    )
    const removed = previous.headings.filter(
      (item) => selected.has(item.id) && !availableIds.has(item.id),
    )
    for (const item of removed) {
      selected.delete(item.id)
      linkLabels.delete(item.id)
    }
    if (!snapshot.positions.some((item) => item.id === placement))
      placement = snapshot.positions[0]?.id
    return removed.length
      ? t('removed', {
          names:
            removed
              .slice(0, 3)
              .map((item) => item.title)
              .join('、') + (removed.length > 3 ? '…' : ''),
        })
      : ''
  }
  function showChoices() {
    if (editingId) rememberLabel(linkLabels, editingId)
    editingId = undefined
    plan = undefined
    stale = false
    notice = readSnapshot()
    render()
    body.scrollTop = 0
    ;(preview.disabled ? query : preview).focus()
  }
  function buildPlan(labels: ReadonlyMap<string, string>) {
    if (!placement || !name.value.trim()) return
    busy = true
    let result: ReturnType<typeof prepareTableOfContents>
    try {
      result = prepareTableOfContents(engine, selected, placement, name.value.trim(), {
        ...opts,
        linkLabels: labels,
      })
    } catch {
      notice = t('failed')
      updateStatus()
      status.focus()
      return
    } finally {
      busy = false
    }
    if (closed) return
    if (!result.ok) {
      notice =
        result.message ||
        t(
          result.reason === 'capacity'
            ? 'capacity'
            : result.reason === 'empty'
              ? 'empty'
              : 'unavailable',
        )
      updateStatus()
      status.focus()
      return
    }
    return result
  }
  function showPreview() {
    if (root !== engine.getTree()) {
      notice = readSnapshot()
      render()
      if (notice) return
    }
    const result = buildPlan(linkLabels)
    if (!result) return
    plan = result
    stale = engine.getTree() !== result.root
    previewLimit = pageSize
    notice = stale ? t('stale') : ''
    render()
    body.scrollTop = 0
    previewHeading.focus()
  }
  function rememberLabel(labels: Map<string, string>, id: string) {
    const text = linkName.value.trim()
    if (text) labels.set(id, text)
    else labels.delete(id)
  }
  function finishLabel() {
    const id = editingId
    editingId = undefined
    if (!stale) {
      notice = ''
      updateStatus()
    }
    renderPreview()
    const button = [
      ...previewList.querySelectorAll<HTMLButtonElement>('[data-toc-edit-label]'),
    ].find((el) => el.dataset.tocEditLabel === id)
    ;(stale ? refresh : button)?.focus()
  }
  function confirmLabel() {
    if (!editingId || stale || !plan) return
    if (engine.getTree() !== plan.root) {
      stale = true
      notice = t('stale')
      render()
      refresh.focus()
      return
    }
    const labels = new Map(linkLabels)
    rememberLabel(labels, editingId)
    const updated = buildPlan(labels)
    if (!updated) return
    rememberLabel(linkLabels, editingId)
    plan = updated
    notice = ''
    updateStatus()
    finishLabel()
  }
  function commit() {
    if (!plan || stale || editingId) return
    const reviewed = plan
    busy = true
    let result: ReturnType<typeof applyTableOfContents>
    try {
      result = applyTableOfContents(engine, reviewed, {
        ...opts,
        linkLabels,
        canApply: () =>
          !closed &&
          dialog.isConnected &&
          !dialog.closest('[inert],[hidden]') &&
          plan === reviewed &&
          !stale,
      })
    } catch {
      notice = t('failed')
      updateStatus()
      status.focus()
      return
    } finally {
      busy = false
    }
    if (closed) return
    if (result === 'applied') {
      finish('done')
      opts.onInserted?.(reviewed.nav.id)
      return
    }
    stale = true
    notice = t(result === 'stale' ? 'stale' : 'unavailable')
    render()
    refresh.focus()
  }
  function search() {
    limit = pageSize
    renderRows()
  }
  query.addEventListener('input', () => {
    if (!composing) search()
  })
  dialog.addEventListener('compositionstart', () => {
    composing = true
  })
  dialog.addEventListener('compositionend', (event) => {
    composing = false
    if (event.target === query) search()
  })
  all.addEventListener('change', () => {
    if (plan || closed) return
    for (const item of matches)
      if (item.available) {
        if (all.checked) selected.add(item.id)
        else selected.delete(item.id)
      }
    notice = ''
    renderRows()
    updateStatus()
  })
  position.addEventListener('change', () => {
    placement = snapshot.positions.find((item) => item.id === position.value)?.id
    notice = ''
    updateStatus()
    controls()
  })
  name.addEventListener('input', () => {
    titleEdited = true
    notice = ''
    updateStatus()
    controls()
  })
  function focusRow(id: string) {
    const rows = list.querySelectorAll<HTMLInputElement>('[data-toc-id]')
    return [...rows].find((el) => el.dataset.tocId === id && !el.disabled)
  }
  const unsub = engine.subscribe((event) => {
    if (
      closed ||
      busy ||
      event.type === 'selection' ||
      event.type === 'history' ||
      engine.getTree() === root ||
      scheduled
    )
      return
    scheduled = true
    queueMicrotask(() => {
      scheduled = false
      if (closed || engine.getTree() === root) return
      if (plan) {
        if (stale) return
        stale = true
        notice = t('stale')
        const hadFocus = doc.activeElement === insert || previewList.contains(doc.activeElement)
        render()
        if (hadFocus) refresh.focus()
      } else {
        const focused = (doc.activeElement as HTMLElement | null)?.dataset.tocId
        notice = readSnapshot()
        render()
        if (focused) (focusRow(focused) ?? query).focus({ preventScroll: true })
      }
    })
  })
  const unsubLocale = subscribeLocale(i18n, () => {
    const id = (doc.activeElement as HTMLElement | null)?.dataset.tocId
    if (!titleEdited && !plan) name.value = t('defaultName')
    if (stale) notice = t('stale')
    render()
    if (id) focusRow(id)?.focus({ preventScroll: true })
  })
  function finish(reason: 'done' | 'dismiss') {
    if (closed) return
    closed = true
    unsub()
    unsubLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (trigger?.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
    opts.onClose?.(reason)
  }
  dialog.addEventListener('close', () => finish('done'))
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (!composing) finish('done')
  })
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return
    const r = dialog.getBoundingClientRect()
    if (
      event.clientX < r.left ||
      event.clientY < r.top ||
      event.clientX > r.right ||
      event.clientY > r.bottom
    )
      finish('done')
  })
  dialog.addEventListener('keydown', (event) => {
    if (composing || event.isComposing || event.keyCode === 229 || event.defaultPrevented) return
    if (event.key === 'Enter' && event.target === linkName) {
      event.preventDefault()
      saveLabel.click()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      if (editingId && !stale) finishLabel()
      else finish('done')
    } else if (event.key === 'ArrowDown' && event.target === query) {
      const first = list.querySelector<HTMLInputElement>('input:not([disabled])')
      if (first) {
        event.preventDefault()
        first.focus()
      }
    } else if (event.key === 'Tab') {
      const stops = [
        ...dialog.querySelectorAll<HTMLElement>(':is(button,input,select,summary):not([disabled])'),
      ].filter((el) => !el.closest('[hidden],[inert]'))
      if (event.shiftKey && doc.activeElement === stops[0]) {
        event.preventDefault()
        stops.at(-1)?.focus()
      } else if (!event.shiftKey && doc.activeElement === stops.at(-1)) {
        event.preventDefault()
        stops[0]?.focus()
      }
    }
  })
  name.value = t('defaultName')
  if (!engine.insertLinkedNavigation || !placement) notice = t('unavailable')
  render()
  dialog.showModal()
  title.tabIndex = -1
  title.focus()
  return { close: () => finish('dismiss') }
}
