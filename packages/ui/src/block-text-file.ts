import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import { decodeSpreadsheetFile } from './data-table-dialog-paste.js'
import { bindFileDrop } from './file-drop.js'
import { uiText } from './i18n.js'
import type { SpreadsheetFormat } from './spreadsheet-tsv.js'

type FileFormat = 'text' | 'markdown' | SpreadsheetFormat
type TextFile = { name: string; source: string; format: FileFormat }
type ErrorNotice = 'unsupported' | 'multiple' | 'too_large' | 'encoding' | 'empty' | 'unreadable'
type Notice = { key: 'replace' | 'loaded'; name: string } | { key: 'reading' | ErrorNotice }

const fileLimitKiB = 256
const labels = {
  choose: ['選擇檔案', 'Choose file'],
  formats: ['也可拖入 TXT、Markdown、CSV 或 TSV', 'Or drop a TXT, Markdown, CSV, or TSV file'],
  reading: ['正在讀取檔案…', 'Reading the file…'],
  loaded: ['已載入「{name}」', 'Loaded “{name}”'],
  replace: [
    '已讀取「{name}」。要用它取代目前的文字嗎？',
    'Read “{name}”. Replace the current text with this file?',
  ],
  use_file: ['使用檔案文字', 'Use file text'],
  keep_text: ['保留目前文字', 'Keep current text'],
  unsupported: ['請選擇 TXT、Markdown、CSV 或 TSV。', 'Choose a TXT, Markdown, CSV, or TSV file.'],
  multiple: ['一次可載入一個檔案。', 'Load one file at a time.'],
  too_large: ['檔案上限為 {limit} KiB。', 'Choose a file up to {limit} KiB.'],
  encoding: [
    '無法辨識文字編碼，請另存為 UTF-8。',
    'The file encoding could not be read. Save it as UTF-8.',
  ],
  empty: ['檔案沒有可載入的文字。', 'The file contains no text to load.'],
  unreadable: ['無法讀取檔案，請重新選擇。', 'Could not read the file. Choose it again.'],
} as const

function sourceFormat(name: string): FileFormat | undefined {
  const extension = /\.(txt|md|markdown|csv|tsv)$/i.exec(name)?.[1]?.toLowerCase()
  if (extension === 'csv' || extension === 'tsv') return extension
  if (extension === 'txt') return 'text'
  if (extension) return 'markdown'
}

export function createBlockTextFileInput(options: {
  target: HTMLElement
  i18n?: I18n
  id: string
  available(): boolean
  hasDraft(): boolean
  onImport(file: TextFile): void
}) {
  const { target, i18n } = options
  const doc = target.ownerDocument
  const lifetime = new AbortController()
  const element = doc.createElement('div')
  element.className = 'sigil-block-batch-text-file'
  const choose = doc.createElement('button')
  const input = doc.createElement('input')
  const formats = doc.createElement('span')
  formats.id = options.id + '-formats'
  const status = doc.createElement('p')
  status.id = options.id + '-file-status'
  status.setAttribute('role', 'status')
  const confirmation = doc.createElement('div')
  confirmation.className = 'sigil-block-batch-text-file-actions'
  const apply = doc.createElement('button')
  const keep = doc.createElement('button')
  choose.type = apply.type = keep.type = 'button'
  choose.setAttribute('aria-describedby', `${formats.id} ${status.id}`)
  input.type = 'file'
  input.accept = '.txt,.md,.markdown,.csv,.tsv'
  input.hidden = true
  confirmation.append(keep, apply)
  element.append(choose, formats, input, status, confirmation)

  let revision = 0
  let notice: Notice | undefined
  let pending: TextFile | undefined

  function t(key: keyof typeof labels) {
    const language =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'block_text_file.' + key, labels[key][/^en(?:-|$)/i.test(language) ? 1 : 0])
  }

  function render() {
    element.hidden = !options.available()
    choose.textContent = t('choose')
    formats.textContent = t('formats')
    apply.textContent = t('use_file')
    keep.textContent = t('keep_text')
    confirmation.hidden = !pending
    const current = notice
    const message = current
      ? t(current.key)
          .replace('{limit}', String(fileLimitKiB))
          .replace('{name}', () => ('name' in current ? current.name : ''))
      : ''
    if (status.textContent !== message) status.textContent = message
    status.toggleAttribute(
      'data-error',
      !!current && !['reading', 'loaded', 'replace'].includes(current.key),
    )
  }

  function commit(file: TextFile) {
    pending = undefined
    notice = { key: 'loaded', name: file.name }
    options.onImport(file)
    render()
  }

  async function load(files: File[]) {
    if (!options.available()) return
    const request = ++revision
    pending = undefined
    const [file] = files
    if (!file) return
    const format = sourceFormat(file.name)
    if (files.length > 1) notice = { key: 'multiple' }
    else if (!format) notice = { key: 'unsupported' }
    else if (file.size > fileLimitKiB * 1024) notice = { key: 'too_large' }
    else notice = { key: 'reading' }
    render()
    if (notice.key !== 'reading' || !format) return

    let bytes: ArrayBuffer
    try {
      bytes = await file.arrayBuffer()
    } catch {
      if (revision === request && options.available()) {
        notice = { key: 'unreadable' }
        render()
      }
      return
    }
    if (revision !== request || !options.available()) return

    let source: string
    try {
      source = decodeSpreadsheetFile(new Uint8Array(bytes))
    } catch {
      notice = { key: 'encoding' }
      render()
      return
    }
    if (source.includes('\0')) notice = { key: 'encoding' }
    else if (!source.trim()) notice = { key: 'empty' }
    else if (options.hasDraft()) {
      pending = { name: file.name, source, format }
      notice = { key: 'replace', name: file.name }
    } else {
      commit({ name: file.name, source, format })
      return
    }
    render()
  }

  function reset() {
    revision++
    pending = undefined
    notice = undefined
  }

  choose.addEventListener('click', () => {
    if (options.available()) input.click()
  })
  input.addEventListener('change', () => {
    const files = Array.from(input.files ?? [])
    input.value = ''
    if (files.length) void load(files)
  })
  apply.addEventListener('click', () => {
    if (pending && options.available()) commit(pending)
  })
  keep.addEventListener('click', () => {
    reset()
    render()
    choose.focus({ preventScroll: true })
  })
  bindFileDrop(target, {
    signal: lifetime.signal,
    enabled: options.available,
    onFiles: (files) => void load(files),
  })
  return {
    element,
    render,
    reset,
    destroy() {
      reset()
      lifetime.abort()
    },
  }
}
