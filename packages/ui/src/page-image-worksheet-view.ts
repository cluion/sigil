import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import type { PageImageAlt } from './page-image-alt.js'
import {
  imageWorksheetLimit,
  matchImageWorksheet,
  readImageWorksheet,
  writeImageWorksheet,
  type ImageWorksheetDraft,
} from './page-image-worksheet.js'
import { downloadSpreadsheetText } from './spreadsheet-tsv.js'

const copy = {
  title: ['試算表編輯圖片描述', 'Edit image descriptions in a spreadsheet'],
  download: ['下載相符圖片 TSV', 'Download matching images TSV'],
  help: [
    '填寫「新描述」後，貼回整份表格，或只貼上「圖片 ID」和「新描述」兩欄。空白描述會略過。',
    'Fill in New description, then paste the whole sheet or just the Image ID and New description columns. Blank descriptions are skipped.',
  ],
  paste: ['貼上圖片描述表格', 'Paste image description rows'],
  summary: ['可加入 {n} 筆描述，略過 {skipped} 筆。', '{n} descriptions ready, {skipped} skipped.'],
  stage: ['加入草稿並核對', 'Add drafts and review'],
  back: ['返回逐張檢查', 'Back to image review'],
  tooLong: ['表格太長，請拆成多批。', 'The sheet is too large. Split it into smaller batches.'],
  quotes: [
    '第 {line} 列引號不完整。請修正後再貼上。',
    'Check the quotation marks on row {line}, then paste again.',
  ],
  row: ['第 {line} 列', 'Row {line}'],
  columns: ['欄位格式不符。', 'The columns do not match the worksheet format.'],
  id: ['缺少圖片 ID，或 ID 格式不符。', 'The image ID is missing or invalid.'],
  original: ['原始描述資料無法讀取。', 'The original description data could not be read.'],
  unknown: ['找不到能唯一辨認的圖片 ID。', 'No image uniquely matches this ID.'],
  duplicate: ['表格重複填寫同一張圖片。', 'This image appears more than once.'],
  locked: ['圖片或上層已鎖定。', 'The image or a parent is locked.'],
  draft: ['已有草稿，已保留原草稿。', 'The existing draft was kept.'],
  changed: [
    '目前描述已變更，請先核對。',
    'The current description has changed. Review the image first.',
  ],
  unchanged: ['與目前描述相同。', 'This matches the current description.'],
  more: ['顯示更多略過項目（{n}）', 'Show more skipped rows ({n})'],
  skipped: ['略過的列', 'Skipped rows'],
  unavailable: ['暫時無法取得圖片資料。', 'Image details are temporarily unavailable.'],
  downloaded: ['已開始下載圖片清單。', 'Image worksheet download started.'],
  downloadFailed: [
    '無法下載圖片清單，請再試一次。',
    'Could not download the image worksheet. Try again.',
  ],
  updated: [
    '圖片或草稿已變更。請核對目前結果，再加入草稿。',
    'Images or drafts changed. Review the updated results before adding drafts.',
  ],
} as const

const styles = `
.sigil-alt-worksheet {display:grid;gap:8px;min-inline-size:0;}
.sigil-alt-worksheet h3 {margin:0;font-size:1.05rem;}
.sigil-alt-worksheet :is(p,li) {overflow-wrap:anywhere;}
.sigil-alt-worksheet-head,.sigil-alt-worksheet-actions {display:flex;flex-wrap:wrap;align-items:center;gap:6px;}
.sigil-alt-worksheet-head {justify-content:space-between;}
.sigil-alt-worksheet-actions {justify-content:flex-end;}
.sigil-alt-worksheet :is(.sigil-alt-note,ul) {color:var(--alt-muted);}
.sigil-alt-worksheet ul {max-block-size:9rem;overflow:auto;overscroll-behavior:contain;margin:0;padding-inline-start:1.3rem;}
.sigil-alt-worksheet textarea {font-family:ui-monospace,monospace;white-space:pre;overflow:auto;tab-size:4;}
.sigil-alt-worksheet-more {justify-self:start;}
`

export function createPageImageWorksheetView(options: {
  doc: Document
  i18n?: I18n
  matches(): readonly PageImageAlt[]
  images: ReadonlyMap<string, PageImageAlt>
  drafts: ReadonlyMap<string, ImageWorksheetDraft>
  unavailable(): boolean
  onBack(): void
  onStage(changes: readonly ImageWorksheetDraft[]): boolean
}) {
  const { doc, i18n } = options
  const events = new AbortController()
  const { signal } = events
  const el = doc.createElement('section')
  el.className = 'sigil-alt-worksheet'
  el.hidden = true
  const style = doc.createElement('style')
  style.textContent = styles
  const head = doc.createElement('div')
  head.className = 'sigil-alt-worksheet-head'
  const title = doc.createElement('h3')
  title.id = 'sigil-alt-worksheet-' + createId()
  title.tabIndex = -1
  el.setAttribute('aria-labelledby', title.id)
  const download = button(downloadWorksheet)
  head.append(title, download)
  const label = doc.createElement('label')
  label.className = 'sigil-alt-field'
  const fieldCaption = doc.createElement('span')
  const input = doc.createElement('textarea')
  input.rows = 5
  input.spellcheck = false
  const help = doc.createElement('p')
  help.className = 'sigil-alt-note'
  help.id = title.id + '-help'
  input.setAttribute('aria-describedby', help.id)
  label.append(fieldCaption, input)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const issues = doc.createElement('ul')
  issues.tabIndex = 0
  const more = button(() => {
    const first = issueLimit
    issueLimit += issuePageSize
    render()
    issues.children[first]?.scrollIntoView({ block: 'nearest' })
    if (more.hidden) issues.focus({ preventScroll: true })
  })
  more.className = 'sigil-alt-worksheet-more'
  const notice = doc.createElement('p')
  notice.className = 'sigil-alt-note'
  notice.setAttribute('role', 'status')
  const actions = doc.createElement('div')
  actions.className = 'sigil-alt-worksheet-actions'
  const back = button(options.onBack)
  const stage = button(() => {
    if (stage.disabled || !changes.length) return
    if (!options.onStage(changes)) {
      noticeKey = 'updated'
      render()
    }
  })
  stage.className = 'sigil-alt-primary'
  actions.append(back, stage)
  el.append(style, head, help, label, status, issues, more, notice, actions)

  let parsed = readImageWorksheet('')
  let changes: readonly ImageWorksheetDraft[] = []
  let noticeKey: 'downloaded' | 'downloadFailed' | 'tooLong' | 'updated' | undefined
  let composing = false
  const issuePageSize = 8
  let issueLimit = issuePageSize

  function button(action: () => void) {
    const result = doc.createElement('button')
    result.type = 'button'
    result.addEventListener('click', action, { signal })
    return result
  }
  function language(): 0 | 1 {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return /^en(?:-|$)/i.test(locale) ? 1 : 0
  }
  function t(key: keyof typeof copy) {
    return uiText(i18n, 'page_image_alt.worksheet_' + key, copy[key][language()])
  }
  function setStatus(element: HTMLElement, text: string) {
    if (element.textContent !== text) element.textContent = text
  }
  function downloadWorksheet() {
    if (download.disabled || options.unavailable()) return
    const matches = options.matches()
    if (!matches.length) return
    const text = writeImageWorksheet(matches, language())
    const started =
      text.length <= imageWorksheetLimit &&
      downloadSpreadsheetText(el, text, 'sigil-image-descriptions.tsv')
    noticeKey = started
      ? 'downloaded'
      : text.length > imageWorksheetLimit
        ? 'tooLong'
        : 'downloadFailed'
    render()
  }
  function render() {
    if (el.hidden) return
    title.textContent = t('title')
    download.textContent = t('download')
    fieldCaption.textContent = t('paste')
    help.textContent = t('help')
    back.textContent = t('back')
    stage.textContent = t('stage')
    const unavailable = options.unavailable()
    download.disabled = unavailable || !options.matches().length
    const result =
      parsed.error === undefined
        ? matchImageWorksheet(parsed, options.images, options.drafts)
        : undefined
    changes = result?.changes ?? []
    stage.disabled = composing || unavailable || !changes.length
    const problems = result?.problems ?? []
    const message = unavailable
      ? t('unavailable')
      : parsed.error
        ? t(parsed.error).replace('{line}', String(parsed.line ?? 0))
        : input.value.trim()
          ? t('summary')
              .replace('{n}', String(changes.length))
              .replace('{skipped}', String(problems.length))
          : ''
    setStatus(status, message)
    const visible = problems.slice(0, issueLimit).map(({ line, id, reason }) => {
      const item = doc.createElement('li')
      item.textContent = [t('row').replace('{line}', String(line)), id, t(reason)]
        .filter(Boolean)
        .join(' · ')
      return item
    })
    issues.setAttribute('aria-label', t('skipped'))
    issues.replaceChildren(...visible)
    issues.hidden = !visible.length
    more.hidden = problems.length <= visible.length
    more.textContent = t('more').replace('{n}', String(problems.length - visible.length))
    setStatus(notice, noticeKey ? t(noticeKey) : '')
  }
  function read() {
    if (composing) return
    parsed = readImageWorksheet(input.value)
    issueLimit = issuePageSize
    noticeKey = undefined
    render()
  }
  input.addEventListener('input', read, { signal })
  input.addEventListener(
    'compositionstart',
    () => {
      composing = true
      stage.disabled = true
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
  el.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229 || composing) return
      event.preventDefault()
      event.stopPropagation()
      options.onBack()
    },
    { signal },
  )
  return {
    el,
    open() {
      el.hidden = false
      render()
      title.focus()
    },
    close(clear = false) {
      el.hidden = true
      if (clear) {
        input.value = ''
        parsed = readImageWorksheet('')
        changes = []
        issueLimit = issuePageSize
      }
      noticeKey = undefined
    },
    refresh: render,
    hasInput: () => !!input.value.trim(),
    destroy() {
      events.abort()
      el.remove()
    },
  }
}
