import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import type { TablePaste } from './data-table-dialog-paste.js'
import { uiText } from './i18n.js'

export type SpreadsheetPasteError = Extract<TablePaste, { ok: false }>['error']

const labels = {
  empty: ['貼上從試算表複製的資料。', 'Paste the range copied from your spreadsheet.'],
  body: ['請在標題列後至少提供一列資料。', 'Include at least one data row below the headers.'],
  header: ['第 {column} 欄需要欄標題。', 'Column {column} needs a header.'],
  quotes: ['請檢查第 {line} 行的試算表引號。', 'Check the quotation marks on line {line}.'],
  width: [
    '第 {line} 行有 {actual} 欄，標題列有 {expected} 欄。請檢查分欄。',
    'Line {line} has {actual} columns. The header row has {expected}. Check the separators.',
  ],
  rangeWidth: [
    '第 {line} 行有 {actual} 欄，第一行有 {expected} 欄。請檢查分欄。',
    'Line {line} has {actual} columns. The first line has {expected}. Check the separators.',
  ],
} as const

export function spreadsheetPasteErrorText(
  doc: Document,
  i18n: I18n | undefined,
  { reason, ...values }: SpreadsheetPasteError,
  range = false,
): string {
  const key = reason === 'width' && range ? 'rangeWidth' : reason
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  return Object.entries(values).reduce(
    (label, [name, value]) => label.replaceAll('{' + name + '}', String(value)),
    uiText(i18n, 'dataTable.' + key, labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0]),
  )
}
