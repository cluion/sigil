import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { readEventAgendaSpreadsheet } from './event-agenda-export.js'
import { mountAgendaSheet } from './event-agenda-sheet.js'
import { subscribeLocale, uiText } from './i18n.js'
import {
  copySpreadsheetText,
  downloadSpreadsheetText,
  needsSpreadsheetTextPrefix,
  spreadsheetFilename,
  writeTsvRows,
} from './spreadsheet-tsv.js'

const copy = {
  title: ['複製或下載場次', 'Copy or download sessions'],
  time: ['時間', 'Time'],
  name: ['場次名稱', 'Session title'],
  description: ['說明', 'Description'],
  headers: ['包含欄標題', 'Include column headers'],
  ready: ['共 {n} 個場次', '{n} sessions'],
  readyOne: ['共 1 個場次', '1 session'],
  preview: ['預覽前 {n} 筆', 'Preview of the first {n} sessions'],
  previewOne: ['預覽 1 筆場次', 'Preview of 1 session'],
  skipped: [
    '另有 {n} 個自訂或缺少時間、名稱的項目，未列入輸出。',
    'Excluded {n} custom items or items missing a time or title.',
  ],
  skippedOne: [
    '另有 1 個自訂或缺少時間、名稱的項目，未列入輸出。',
    'Excluded 1 custom item or item missing a time or title.',
  ],
  protected: [
    '{n} 格類似公式的文字會加上單引號，方便在試算表中以文字開啟。',
    '{n} formula-like cells receive a leading apostrophe so spreadsheets open them as text.',
  ],
  protectedOne: [
    '1 格類似公式的文字會加上單引號，方便在試算表中以文字開啟。',
    '1 formula-like cell receives a leading apostrophe so spreadsheets open it as text.',
  ],
  empty: ['目前沒有可輸出的場次。', 'There are no sessions to export.'],
  output: ['試算表文字', 'Spreadsheet text'],
  copied: ['已複製，可貼到試算表。', 'Copied. Paste into your spreadsheet.'],
  manual: [
    '瀏覽器未提供直接複製。下方文字已選取，可用系統複製。',
    'Clipboard access is unavailable. Use your system’s Copy command on the selected text.',
  ],
  failed: ['無法下載檔案，可改用複製。', 'Could not download the file. Try copying the data.'],
  copy: ['複製', 'Copy'],
  download: ['下載 TSV', 'Download TSV'],
  close: ['關閉', 'Close'],
} as const

export function eventAgendaExportText(
  doc: Document,
  i18n: I18n | undefined,
  key: keyof typeof copy,
  count = 0,
) {
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  return uiText(
    i18n,
    `event_agenda.export_${key}`,
    copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
  ).replace('{n}', String(count))
}

interface Options {
  trigger: HTMLButtonElement
  engine: Engine
  getSource(): { list: ComponentNode; caption: string } | undefined
  onClose(): void
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
}

export function openEventAgendaExportDialog(opts: Options) {
  const { trigger, engine, i18n, richText } = opts
  const doc = trigger.ownerDocument
  const selected = engine.getSelection()
  const events = new AbortController()
  const { signal } = events
  const t = (key: keyof typeof copy, n?: number) => eventAgendaExportText(doc, i18n, key, n)
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-agenda-export'
  const title = doc.createElement('h2')
  title.id = 'sigil-agenda-export-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const body = doc.createElement('div')
  body.className = 'sigil-agenda-sheet-body'
  const headerOption = doc.createElement('label')
  headerOption.className = 'sigil-agenda-sheet-checkbox'
  const headers = doc.createElement('input')
  headers.type = 'checkbox'
  headers.checked = true
  const headerLabel = doc.createElement('span')
  headerOption.append(headers, headerLabel)
  const summary = doc.createElement('p')
  summary.setAttribute('role', 'status')
  const skipped = doc.createElement('p')
  const protectedCells = doc.createElement('p')
  const heading = doc.createElement('h3')
  heading.id = title.id + '-preview'
  const preview = doc.createElement('ol')
  preview.setAttribute('aria-labelledby', heading.id)
  const status = doc.createElement('p')
  status.id = title.id + '-status'
  status.setAttribute('role', 'status')
  const manual = doc.createElement('label')
  const outputLabel = doc.createElement('span')
  const output = doc.createElement('textarea')
  output.readOnly = true
  output.rows = 4
  output.setAttribute('aria-describedby', status.id)
  manual.append(outputLabel, output)
  body.append(headerOption, summary, skipped, protectedCells, heading, preview, status, manual)

  function button(run: () => void) {
    const element = doc.createElement('button')
    element.type = 'button'
    element.addEventListener('click', run, { signal })
    return element
  }
  const footer = doc.createElement('footer')
  const dismiss = button(() => close(true))
  const download = button(save)
  const copyButton = button(() => void copyRows())
  copyButton.className = 'sigil-agenda-sheet-primary'
  footer.append(dismiss, download, copyButton)
  dialog.append(title, body, footer)
  mountAgendaSheet(dialog, trigger, signal)

  let sourceList: ComponentNode | undefined
  let rows: ReturnType<typeof readEventAgendaSpreadsheet>['rows'] = []
  let skippedCount = 0
  let caption = ''
  let tsv = ''
  let notice: 'copied' | 'manual' | 'failed' | undefined
  let copying = false
  let version = 0
  const limit = 3

  function statusText() {
    status.textContent = notice ? t(notice) : ''
    manual.hidden = notice !== 'manual'
    output.value = notice === 'manual' ? tsv : ''
    copyButton.disabled = !rows.length || copying
    download.disabled = !rows.length
  }
  function render() {
    title.textContent = t('title')
    headerLabel.textContent = t('headers')
    outputLabel.textContent = t('output')
    copyButton.textContent = t('copy')
    download.textContent = t('download')
    dismiss.textContent = t('close')

    const data = headers.checked ? [[t('time'), t('name'), t('description')], ...rows] : rows
    const protectedCount = data.reduce(
      (count, row) => count + row.filter(needsSpreadsheetTextPrefix).length,
      0,
    )
    const next = rows.length ? writeTsvRows(data) : ''
    if (next !== tsv) {
      tsv = next
      version++
      notice = undefined
    }
    const count = rows.length
    summary.textContent = !count ? t('empty') : count === 1 ? t('readyOne') : t('ready', count)
    skipped.hidden = !skippedCount
    skipped.textContent = skippedCount
      ? t(skippedCount === 1 ? 'skippedOne' : 'skipped', skippedCount)
      : ''
    protectedCells.hidden = !protectedCount || !count
    protectedCells.textContent =
      protectedCount && count
        ? t(protectedCount === 1 ? 'protectedOne' : 'protected', protectedCount)
        : ''
    headerOption.hidden = preview.hidden = heading.hidden = !count
    const sample = rows.slice(0, limit)
    heading.textContent = t(sample.length === 1 ? 'previewOne' : 'preview', sample.length)
    preview.replaceChildren(
      ...sample.map(([time, name, description]) => {
        const row = doc.createElement('li')
        const label = doc.createElement('strong')
        label.textContent = `${time} · ${name}`
        row.append(label)
        if (description) {
          const note = doc.createElement('p')
          note.textContent = description
          row.append(note)
        }
        return row
      }),
    )
    statusText()
  }
  function read() {
    const source = engine.getSelection() === selected ? opts.getSource() : undefined
    caption = source?.caption ?? ''
    if (source?.list === sourceList) return false
    sourceList = source?.list
    const data = sourceList && readEventAgendaSpreadsheet(sourceList, richText)
    rows = data?.rows ?? []
    skippedCount = data?.skipped ?? 0
    render()
    return true
  }
  async function copyRows() {
    if (signal.aborted || !dialog.open || copying) return
    read()
    if (!tsv) return
    const revision = version
    copying = true
    notice = undefined
    statusText()
    const copied = await copySpreadsheetText(doc, tsv)
    if (signal.aborted) return
    copying = false
    if (version === revision) notice = copied ? 'copied' : 'manual'
    statusText()
    if (notice === 'manual') {
      output.focus()
      output.select()
    }
  }
  function save() {
    if (signal.aborted || !dialog.open) return
    read()
    if (!tsv) return
    if (!downloadSpreadsheetText(dialog, tsv, spreadsheetFilename(caption, 'event-agenda'))) {
      notice = 'failed'
      statusText()
    }
  }
  function close(restore: boolean) {
    if (signal.aborted) return
    events.abort()
    stopEngine()
    stopLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    opts.onClose()
    if (
      restore &&
      engine.getSelection() === selected &&
      trigger.isConnected &&
      !trigger.closest('[hidden],[inert]')
    )
      trigger.focus({ preventScroll: true })
  }
  headers.addEventListener('change', render, { signal })
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault()
      close(true)
    },
    { signal },
  )
  dialog.addEventListener('close', () => close(true), { signal })
  dialog.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return
      event.preventDefault()
      event.stopPropagation()
      close(true)
    },
    { signal },
  )
  const stopEngine = engine.subscribe((event) => {
    if (event.type === 'selection' && event.id !== selected) close(false)
    else if (event.type === 'tree' || event.type === 'patch') read()
  })
  const stopLocale = subscribeLocale(i18n, render)
  if (!read()) render()
  dialog.showModal()
  ;(copyButton.disabled ? dismiss : copyButton).focus()
  return () => close(false)
}
