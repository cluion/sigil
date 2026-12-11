import { downloadFile, downloadFilename } from './download-file.js'

export { copyPlainText as copySpreadsheetText } from './clipboard-text.js'

export type SpreadsheetFormat = 'tsv' | 'csv'

export function needsSpreadsheetTextPrefix(value: string) {
  return /^[\s\p{Cc}\p{Cf}]*(?:[=+\-@＝＋－＠]|sep=)/iu.test(value)
}

export function spreadsheetTextValue(value: string) {
  return needsSpreadsheetTextPrefix(value) ? "'" + value : value
}

function formatCell(value: string | number, delimiter: ',' | '\t') {
  if (typeof value === 'number') return String(value)
  const text = spreadsheetTextValue(value)
  // Quote empty cells so trailing blank single-column rows survive import.
  return !text || text.includes(delimiter) || /["\r\n\uFEFF]/.test(text)
    ? '"' + text.replaceAll('"', '""') + '"'
    : text
}

function writeRows(rows: Iterable<readonly (string | number)[]>, delimiter: ',' | '\t') {
  return Array.from(rows, (row) =>
    row.map((value) => formatCell(value, delimiter)).join(delimiter),
  ).join('\r\n')
}

export function writeTsvRows(rows: Iterable<readonly (string | number)[]>) {
  return writeRows(rows, '\t')
}

export function writeCsvRows(rows: Iterable<readonly string[]>) {
  return writeRows(rows, ',')
}

export function spreadsheetFilename(
  caption: string,
  fallback = 'data-table',
  format: SpreadsheetFormat = 'tsv',
) {
  return downloadFilename(caption, fallback, format)
}

export function downloadSpreadsheetText(
  mount: HTMLElement,
  text: string,
  filename: string,
  format: SpreadsheetFormat = 'tsv',
): boolean {
  const type =
    format === 'csv' ? 'text/csv;charset=utf-8' : 'text/tab-separated-values;charset=utf-8'
  try {
    return downloadFile(mount, new Blob(['\uFEFF', text], { type }), filename)
  } catch {
    return false
  }
}
