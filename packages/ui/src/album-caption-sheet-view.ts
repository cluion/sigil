import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import {
  albumCaptionSheetLimit,
  planAlbumCaptionSheet,
  writeAlbumCaptionSheet,
  type AlbumCaptionSheetChange,
  type AlbumCaptionSheetIssue,
  type AlbumCaptionSheetPhoto,
} from './album-caption-sheet.js'
import { downloadSpreadsheetText } from './spreadsheet-tsv.js'
import { uiText } from './i18n.js'

const labels = {
  title: ['試算表編輯圖說', 'Edit captions in a spreadsheet'],
  download: ['下載相符照片 TSV', 'Download matching photos TSV'],
  help: [
    '填寫「新圖說」後貼回整份表格。要清除圖說，將「新圖說」留白，並在「移除圖說」填入「移除」。',
    'Fill in New caption and paste the whole sheet. To clear a caption, leave New caption blank and enter remove in Remove caption.',
  ],
  paste: ['貼上圖說表格', 'Paste the caption worksheet'],
  preview: ['預覽匯入', 'Preview import'],
  summary: [
    '勾選 {count} 筆，共 {total} 筆可加入，略過 {skipped} 筆。',
    'Selected: {count} of {total} changes · Skipped: {skipped}.',
  ],
  page: ['顯示表格列', 'Show worksheet rows'],
  range: ['第 {first} 至 {last} 列', 'Rows {first} to {last}'],
  row: ['第 {line} 列', 'Row {line}'],
  before: ['原圖說', 'Original caption'],
  after: ['新圖說', 'New caption'],
  blank: ['空白', 'Blank'],
  remove: ['移除圖說', 'Remove caption'],
  tooLong: ['表格太長，請分批貼上。', 'The worksheet is too large. Paste it in smaller batches.'],
  quotes: ['請檢查第 {line} 列的引號。', 'Check the quotation marks on row {line}.'],
  header: [
    '請使用下載的表頭與完整欄位。',
    'Keep the column headers and all columns from the downloaded worksheet.',
  ],
  columns: ['欄數與表頭不符。', 'This row has the wrong number of columns.'],
  action: [
    '請填寫新圖說，或只在移除欄填入「移除」。',
    'Enter a new caption, or enter remove and leave the new caption blank.',
  ],
  duplicate: ['試算表重複填寫同一張照片。', 'The photo appears more than once.'],
  unknown: ['目前相簿找不到此照片 ID。', 'This photo ID is absent from the current album.'],
  readOnly: ['這張照片的圖說無法編輯。', 'This caption cannot be edited.'],
  draft: ['已有圖說草稿，保留原草稿。', 'The existing caption draft was kept.'],
  changed: ['目前圖說與原始資料不符。', 'The caption no longer matches the original data.'],
  unchanged: ['與目前圖說相同。', 'This matches the current caption.'],
  downloaded: ['已開始下載圖說表格。', 'Caption worksheet download started.'],
  downloadFailed: [
    '無法下載圖說表格。請再試一次。',
    'Could not download the caption worksheet. Try again.',
  ],
  stale: [
    '照片或圖說已變更。請保留需要的文字，再重新開啟相簿圖說。',
    'A photo or caption changed. Keep any text you need, then reopen the caption editor.',
  ],
  back: ['返回圖說清單', 'Back to captions'],
  stage: ['加入圖說草稿', 'Add to caption draft'],
} as const

const pageSize = 8

export function createAlbumCaptionSheetView({
  doc,
  i18n,
  scope,
  photos,
  drafts,
  onExit,
  onStage,
}: {
  doc: Document
  i18n?: I18n
  scope(): readonly AlbumCaptionSheetPhoto[]
  photos(): ReadonlyMap<string, AlbumCaptionSheetPhoto>
  drafts: ReadonlyMap<string, string>
  onExit(): void
  onStage(changes: readonly AlbumCaptionSheetChange[]): boolean
}) {
  const el = doc.createElement('section')
  el.className = 'sigil-caption-sheet'
  el.hidden = true
  const title = doc.createElement('h3')
  title.id = 'sigil-caption-sheet-' + createId()
  title.tabIndex = -1
  el.setAttribute('aria-labelledby', title.id)
  const download = button('download', downloadSheet)
  const help = doc.createElement('p')
  help.id = title.id + '-help'
  const label = doc.createElement('label')
  const caption = doc.createElement('span')
  const input = doc.createElement('textarea')
  input.rows = 4
  input.spellcheck = false
  input.setAttribute('aria-describedby', help.id)
  label.append(caption, input)
  const preview = button('preview', analyze)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const feedback = doc.createElement('p')
  feedback.setAttribute('aria-live', 'polite')
  const pageLabel = doc.createElement('label')
  const pageCaption = doc.createElement('span')
  const pageSelect = doc.createElement('select')
  pageLabel.append(pageCaption, pageSelect)
  const list = doc.createElement('ul')
  list.setAttribute('role', 'list')
  const actions = doc.createElement('div')
  actions.className = 'sigil-caption-sheet-actions'
  const back = button('back', onExit)
  const stage = button('stage', () => {
    if (el.hidden || stage.disabled) return
    const selected = changes.filter(({ id }) => !excluded.has(id))
    if (!onStage(selected)) {
      notice = 'stale'
      stage.disabled = true
      showNotice()
    }
  })
  actions.append(back, stage)
  el.append(title, download, help, label, preview, status, pageLabel, list, feedback, actions)

  let plan: ReturnType<typeof planAlbumCaptionSheet> | undefined
  let changes: readonly AlbumCaptionSheetChange[] = []
  let rows: (AlbumCaptionSheetChange | AlbumCaptionSheetIssue)[] = []
  const excluded = new Set<string>()
  let notice: 'downloaded' | 'downloadFailed' | 'tooLong' | 'stale' | undefined
  let composing = false

  function button(action: string, run: () => void) {
    const result = doc.createElement('button')
    result.type = 'button'
    result.dataset.captionSheetAction = action
    result.addEventListener('click', run)
    return result
  }
  function language(): 0 | 1 {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return /^en(?:-|$)/i.test(locale) ? 1 : 0
  }
  function t(key: keyof typeof labels, values: Record<string, number> = {}) {
    return uiText(i18n, 'album_caption_sheet.' + key, labels[key][language()]).replace(
      /\{(\w+)\}/g,
      (token, name: string) => (Object.hasOwn(values, name) ? String(values[name]) : token),
    )
  }
  function downloadSheet() {
    if (el.hidden || download.disabled) return
    const text = writeAlbumCaptionSheet(scope(), language())
    notice =
      text.length > albumCaptionSheetLimit
        ? 'tooLong'
        : downloadSpreadsheetText(el, text, 'sigil-album-captions.tsv')
          ? 'downloaded'
          : 'downloadFailed'
    showNotice()
  }
  function showNotice() {
    feedback.textContent = notice ? t(notice) : ''
    feedback.hidden = !notice
  }
  function analyze() {
    if (el.hidden || composing) return
    excluded.clear()
    notice = undefined
    plan = planAlbumCaptionSheet(input.value, photos(), drafts)
    pageSelect.value = '0'
    render()
  }
  function refreshStatus() {
    const selected = changes.length - excluded.size
    const message = plan?.error
      ? t(plan.error, { line: plan.line ?? 0 })
      : plan
        ? t('summary', { count: selected, total: changes.length, skipped: plan.issues.length })
        : ''
    if (status.textContent !== message) status.textContent = message
    stage.disabled = composing || selected <= 0 || notice === 'stale'
    preview.disabled = composing || !input.value.trim()
  }
  function drawRows() {
    const offset = Number(pageSelect.value) * pageSize
    list.replaceChildren(
      ...rows.slice(offset, offset + pageSize).map((entry) => {
        const item = doc.createElement('li')
        const line = t('row', { line: entry.line })
        if ('reason' in entry) {
          item.textContent = [line, entry.id, t(entry.reason)].filter(Boolean).join(' · ')
          return item
        }
        const label = doc.createElement('label')
        const check = doc.createElement('input')
        check.type = 'checkbox'
        check.checked = !excluded.has(entry.id)
        const name = doc.createElement('strong')
        name.textContent = `${line} · ${entry.name}`
        label.append(check, name)
        check.addEventListener('change', () => {
          if (check.checked) excluded.delete(entry.id)
          else excluded.add(entry.id)
          refreshStatus()
        })
        const before = doc.createElement('p')
        const after = doc.createElement('p')
        before.id = `${title.id}-before-${entry.line}`
        after.id = `${title.id}-after-${entry.line}`
        check.setAttribute('aria-describedby', `${before.id} ${after.id}`)
        before.textContent = `${t('before')} · ${entry.before || t('blank')}`
        after.textContent = entry.text ? `${t('after')} · ${entry.text}` : t('remove')
        item.append(label, before, after)
        return item
      }),
    )
    list.hidden = !rows.length
  }
  function render() {
    if (el.hidden) return
    title.textContent = t('title')
    download.textContent = t('download')
    download.disabled = !scope().some(({ state }) => state)
    help.textContent = t('help')
    caption.textContent = t('paste')
    preview.textContent = t('preview')
    pageCaption.textContent = t('page')
    back.textContent = t('back')
    stage.textContent = t('stage')
    changes = plan?.changes ?? []
    rows = [...changes, ...(plan?.issues ?? [])].sort((a, b) => a.line - b.line)
    if (excluded.size) {
      const eligible = new Set(changes.map(({ id }) => id))
      for (const id of excluded) if (!eligible.has(id)) excluded.delete(id)
    }
    const requestedPage = Math.min(
      Number(pageSelect.value),
      Math.max(0, Math.ceil(rows.length / pageSize) - 1),
    )
    pageSelect.replaceChildren()
    for (let offset = 0; offset < rows.length; offset += pageSize) {
      const option = doc.createElement('option')
      option.value = String(offset / pageSize)
      const first = rows[offset]!.line
      const last = rows[Math.min(offset + pageSize, rows.length) - 1]!.line
      option.textContent = first === last ? t('row', { line: first }) : t('range', { first, last })
      pageSelect.append(option)
    }
    pageSelect.value = String(requestedPage)
    pageLabel.hidden = rows.length <= pageSize
    drawRows()
    refreshStatus()
    showNotice()
  }
  input.addEventListener('input', () => {
    if (composing) return
    plan = undefined
    notice = undefined
    excluded.clear()
    render()
  })
  input.addEventListener('compositionstart', () => {
    composing = true
    refreshStatus()
  })
  input.addEventListener('compositionend', () => {
    composing = false
    plan = undefined
    notice = undefined
    excluded.clear()
    render()
  })
  pageSelect.addEventListener('change', drawRows)
  return {
    el,
    composing: () => composing,
    open() {
      el.hidden = false
      if (plan) plan = planAlbumCaptionSheet(input.value, photos(), drafts)
      render()
      title.focus()
    },
    close(clear = false) {
      el.hidden = true
      if (clear) {
        input.value = ''
        plan = undefined
        excluded.clear()
      }
      notice = undefined
    },
    refresh: render,
  }
}
