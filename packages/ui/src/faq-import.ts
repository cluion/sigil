import { visitSpreadsheetRows } from './spreadsheet-rows.js'

type ImportError = 'question' | 'answer' | 'columns' | 'quotes'

interface FAQImport {
  items: { question: string; answer: string }[]
  errors: { line: number; reason: ImportError }[]
}

function addRow(result: FAQImport, line: number, cells: string[]) {
  if (!cells.some((value) => value.trim())) return
  if (cells.length > 2) {
    result.errors.push({ line, reason: 'columns' })
    return
  }
  const [question = '', answer = ''] = cells
  if (!question.trim()) result.errors.push({ line, reason: 'question' })
  else if (!answer.trim()) result.errors.push({ line, reason: 'answer' })
  else result.items.push({ question, answer })
}

function readSpreadsheet(text: string, result: FAQImport) {
  const errorLine = visitSpreadsheetRows(text, (line, cells) => addRow(result, line, cells))
  if (errorLine !== undefined) result.errors.push({ line: errorLine, reason: 'quotes' })
}

function readParagraphs(lines: string[], result: FAQImport) {
  let start = 0
  for (let i = 0; i <= lines.length; i++) {
    if (lines[i]?.trim()) continue
    if (i > start) addRow(result, start + 1, [lines[start]!, lines.slice(start + 1, i).join('\n')])
    start = i + 1
  }
}

export function parseFAQImport(source: string): FAQImport {
  const result: FAQImport = { items: [], errors: [] }
  const text = source.replace(/\r\n?/g, '\n')
  const lines = text.split('\n')
  if (lines.some((line) => line.includes('\t') && line.trim())) readSpreadsheet(text, result)
  else readParagraphs(lines, result)
  return result
}
