import { createId, type Engine, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import type { SessionDraft } from './event-agenda-fields.js'
import { parseEventAgendaImport } from './event-agenda-import.js'
import { subscribeLocale, uiText } from './i18n.js'
import { mountAgendaSheet } from './event-agenda-sheet.js'
import { selectTextareaRange } from './select-textarea-range.js'

const copy = {
  title: ['批次貼上場次', 'Paste sessions'],
  source: ['試算表資料', 'Spreadsheet data'],
  hint: [
    '依序貼上時間、場次名稱與選填說明。場次會按原順序加到清單末尾。',
    'Paste time, session title, and optional description in that order. Sessions are added at the end in the same order.',
  ],
  headers: ['第一列是欄標題', 'First row contains column headers'],
  preview: ['預覽（{n} 個場次）', 'Preview ({n} sessions)'],
  previewOne: ['預覽（1 個場次）', 'Preview (1 session)'],
  columns: [
    '第 {n} 行應有 2 或 3 欄，請檢查分欄。',
    'Line {n} needs two or three columns. Check the tabs.',
  ],
  time: ['第 {n} 行缺少時間。', 'Line {n} is missing the time.'],
  titleMissing: ['第 {n} 行缺少場次名稱。', 'Line {n} is missing the session title.'],
  quotes: ['請檢查第 {n} 行的試算表引號。', 'Check the spreadsheet quotation marks on line {n}.'],
  noRows: ['請至少貼上一筆場次資料。', 'Paste at least one session row.'],
  locate: ['前往錯誤行', 'Go to line'],
  previous: ['上一頁', 'Previous'],
  next: ['下一頁', 'Next'],
  page: ['預覽頁碼', 'Preview page'],
  cancel: ['取消', 'Cancel'],
  add: ['加入場次', 'Add sessions'],
  addCount: ['加入 {n} 個場次', 'Add {n} sessions'],
  addOne: ['加入 1 個場次', 'Add 1 session'],
  added: ['已加入 {n} 個場次。', 'Added {n} sessions.'],
  addedOne: ['已加入 1 個場次。', 'Added 1 session.'],
  unavailable: [
    '目前無法加入場次，已保留貼上的資料。',
    'This agenda is unavailable. Your pasted data was kept.',
  ],
  failed: [
    '無法加入場次。請確認清單後再試一次。',
    'Could not add the sessions. Review the agenda and try again.',
  ],
  partial: [
    '清單已變更，部分場次已加入。請核對清單後再貼上其餘場次。',
    'The agenda changed after some sessions were added. Check the list before pasting the remaining sessions.',
  ],
} as const

export function eventAgendaImportText(
  doc: Document,
  i18n: I18n | undefined,
  key: keyof typeof copy,
  n = 0,
) {
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  return uiText(
    i18n,
    `event_agenda.import_${key}`,
    copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
  ).replace('{n}', String(n))
}

interface Options {
  trigger: HTMLButtonElement
  engine: Engine
  i18n?: I18n
  canAppend(): boolean
  append(items: readonly SessionDraft[]): 'added' | 'failed' | 'changed' | 'partial'
  onClose(added: number): void
}

export function openEventAgendaImportDialog(opts: Options) {
  const { trigger, engine, i18n } = opts
  const doc = trigger.ownerDocument
  const selected = engine.getSelection()
  const events = new AbortController()
  const { signal } = events
  const t = (key: keyof typeof copy, n?: number) => eventAgendaImportText(doc, i18n, key, n)
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-agenda-import'
  const title = doc.createElement('h2')
  title.id = 'sigil-agenda-import-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const body = doc.createElement('div')
  body.className = 'sigil-agenda-sheet-body'
  const label = doc.createElement('label')
  const hint = doc.createElement('p')
  const input = doc.createElement('textarea')
  input.id = label.htmlFor = title.id + '-source'
  input.rows = 3
  hint.id = title.id + '-hint'
  const status = doc.createElement('p')
  status.id = title.id + '-status'
  status.className = 'sigil-agenda-import-error'
  status.setAttribute('role', 'status')
  input.setAttribute('aria-describedby', hint.id + ' ' + status.id)
  const headerOption = doc.createElement('label')
  headerOption.className = 'sigil-agenda-sheet-checkbox'
  const headers = doc.createElement('input')
  headers.type = 'checkbox'
  const headerLabel = doc.createElement('span')
  headerOption.append(headers, headerLabel)
  function button(run: () => void) {
    const element = doc.createElement('button')
    element.type = 'button'
    element.addEventListener('click', run, { signal })
    return element
  }
  const locate = button(() => {
    const line = parsed.error?.line
    if (!line) return
    const lines = input.value.split('\n')
    const start = lines.slice(0, line - 1).reduce((size, item) => size + item.length + 1, 0)
    selectTextareaRange(input, start, start + (lines[line - 1]?.length ?? 0))
  })
  const heading = doc.createElement('h3')
  heading.id = title.id + '-preview'
  const preview = doc.createElement('ol')
  preview.setAttribute('aria-labelledby', heading.id)
  const pages = doc.createElement('div')
  pages.className = 'sigil-agenda-import-pages'
  pages.setAttribute('role', 'group')
  const previous = button(() => move(page - 1))
  const next = button(() => move(page + 1))
  const pageLabel = doc.createElement('label')
  const pageInput = doc.createElement('input')
  pageInput.type = 'number'
  pageInput.min = '1'
  pageInput.inputMode = 'numeric'
  const range = doc.createElement('span')
  pageLabel.append(pageInput, range)
  pages.append(previous, pageLabel, next)
  body.append(label, hint, input, headerOption, status, locate, heading, pages, preview)
  const footer = doc.createElement('footer')
  const cancel = button(() => close(true))
  const apply = button(commit)
  apply.className = 'sigil-agenda-import-confirm sigil-agenda-sheet-primary'
  footer.append(cancel, apply)
  dialog.append(title, body, footer)
  mountAgendaSheet(dialog, trigger, signal)

  const pageSize = 6
  let page = 0
  let parsed = parseEventAgendaImport('', false)
  let composing = false
  let submitting = false
  let failed = false
  let partial = false
  function statusText() {
    const available = engine.getSelection() === selected && opts.canAppend()
    const error = parsed.error
    apply.disabled =
      composing || submitting || !available || partial || !!error || !parsed.items.length
    input.setAttribute('aria-invalid', String(!!error))
    status.textContent = partial
      ? t('partial')
      : !available
        ? t('unavailable')
        : failed
          ? t('failed')
          : error
            ? t(error.reason === 'title' ? 'titleMissing' : error.reason, error.line)
            : input.value.trim() && !parsed.items.length
              ? t('noRows')
              : ''
    locate.hidden = !error
  }
  function renderPage() {
    const total = Math.ceil(parsed.items.length / pageSize)
    const start = page * pageSize
    pages.hidden = total <= 1
    previous.disabled = page === 0
    next.disabled = page + 1 >= total
    pageInput.value = String(page + 1)
    pageInput.max = String(total)
    range.textContent = '/ ' + total
    preview.start = start + 1
    preview.replaceChildren(
      ...parsed.items.slice(start, start + pageSize).map((item) => {
        const row = doc.createElement('li')
        const name = doc.createElement('strong')
        name.textContent = `${item.time} · ${item.title}`
        row.append(name)
        if (item.description) {
          const note = doc.createElement('p')
          note.textContent = item.description
          row.append(note)
        }
        return row
      }),
    )
  }
  function move(index: number) {
    const total = Math.ceil(parsed.items.length / pageSize)
    const focused = doc.activeElement
    page = Math.max(0, Math.min(total - 1, index))
    renderPage()
    if (focused === previous && previous.disabled) next.focus()
    if (focused === next && next.disabled) previous.focus()
  }
  function translate() {
    const count = parsed.items.length
    title.textContent = t('title')
    label.textContent = t('source')
    hint.textContent = t('hint')
    headerLabel.textContent = t('headers')
    locate.textContent = t('locate')
    heading.textContent = count === 1 ? t('previewOne') : t('preview', count)
    preview.hidden = heading.hidden = !count
    previous.textContent = t('previous')
    next.textContent = t('next')
    pages.setAttribute('aria-label', t('page'))
    pageInput.setAttribute('aria-label', t('page'))
    cancel.textContent = t('cancel')
    apply.textContent = !count ? t('add') : count === 1 ? t('addOne') : t('addCount', count)
    renderPage()
    statusText()
  }
  function read() {
    parsed = parseEventAgendaImport(input.value, headers.checked)
    page = 0
    failed = false
    translate()
  }
  function commit() {
    if (
      apply.disabled ||
      signal.aborted ||
      submitting ||
      composing ||
      !dialog.open ||
      engine.getSelection() !== selected ||
      !opts.canAppend()
    )
      return
    read()
    if (apply.disabled) return
    submitting = true
    try {
      const result = opts.append(parsed.items)
      if (result === 'added') {
        close(true, parsed.items.length)
        return
      }
      partial = result === 'partial'
      failed = true
    } catch {
      failed = true
    } finally {
      submitting = false
      if (!signal.aborted) statusText()
    }
  }
  function close(restore: boolean, added = 0) {
    if (signal.aborted) return
    events.abort()
    stopEngine()
    stopLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    opts.onClose(added)
    if (
      restore &&
      engine.getSelection() === selected &&
      trigger.isConnected &&
      !trigger.closest('[hidden],[inert]')
    )
      trigger.focus({ preventScroll: true })
  }
  input.addEventListener(
    'input',
    (event) => {
      if (!composing && !(event as InputEvent).isComposing) read()
    },
    { signal },
  )
  input.addEventListener(
    'compositionstart',
    () => {
      composing = true
      statusText()
    },
    { signal },
  )
  input.addEventListener(
    'compositionend',
    () => {
      composing = false
      read()
    },
    { signal },
  )
  headers.addEventListener('change', read, { signal })
  function jump() {
    move(Number.isInteger(pageInput.valueAsNumber) ? pageInput.valueAsNumber - 1 : page)
  }
  pageInput.addEventListener('change', jump, { signal })
  pageInput.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Enter' || event.isComposing) return
      event.preventDefault()
      jump()
    },
    { signal },
  )
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault()
      if (!composing) close(true)
    },
    { signal },
  )
  dialog.addEventListener('close', () => close(true), { signal })
  dialog.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || composing || event.isComposing || event.keyCode === 229) return
      event.preventDefault()
      event.stopPropagation()
      close(true)
    },
    { signal },
  )
  const stopEngine = engine.subscribe((event) => {
    if (event.type === 'selection' && event.id !== selected) close(false)
    else if (event.type === 'tree' || event.type === 'patch') statusText()
  })
  const stopLocale = subscribeLocale(i18n, translate)
  translate()
  dialog.showModal()
  input.focus()
  return () => close(false)
}
