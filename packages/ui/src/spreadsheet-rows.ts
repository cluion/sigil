/** Visit tab-separated rows in normalized text. A returned line number identifies an invalid quoted cell. */
export function visitSpreadsheetRows(text: string, row: (line: number, cells: string[]) => void) {
  const quoted = /"((?:[^"]|"")*)"(\t|\n|$)/y
  const plain = /([^\t\n]*)(\t|\n|$)/y
  let line = 1
  let rowStart = 1
  let cursor = 0
  let cells: string[] = []
  while (true) {
    const reader = text[cursor] === '"' ? quoted : plain
    reader.lastIndex = cursor
    const cell = reader.exec(text)
    if (!cell) return line
    const value = cell[1]!
    cells.push(reader === quoted ? value.replaceAll('""', '"') : value)
    if (reader === quoted) line += value.split('\n').length - 1
    cursor = reader.lastIndex
    if (cell[2] === '\t') continue
    row(rowStart, cells)
    if (cell[2] !== '\n') return
    cells = []
    rowStart = ++line
  }
}
