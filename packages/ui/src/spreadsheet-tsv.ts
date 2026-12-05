export function needsSpreadsheetTextPrefix(value: string) {
  return /^[\s\p{Cc}\p{Cf}]*(?:[=+\-@＝＋－＠]|sep=)/iu.test(value)
}

export function spreadsheetTextValue(value: string) {
  return needsSpreadsheetTextPrefix(value) ? "'" + value : value
}

function formatCell(value: string) {
  const text = spreadsheetTextValue(value)
  // Quote empty cells so trailing blank single-column rows survive import.
  return !text || /["\t\r\n\uFEFF]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text
}

export function writeTsvRows(rows: Iterable<readonly string[]>) {
  return Array.from(rows, (row) => row.map(formatCell).join('\t')).join('\r\n')
}

export function spreadsheetFilename(caption: string, fallback = 'data-table') {
  const name = Array.from(
    caption.replace(/[<>:"/\\|?*\p{Cc}\p{Cf}]+/gu, '-').replace(/^[.\s]+|[.\s]+$/g, ''),
  )
    .slice(0, 60)
    .join('')
  return `sigil-${name || fallback}.tsv`
}

export async function copySpreadsheetText(doc: Document, text: string): Promise<boolean> {
  try {
    const clipboard = doc.defaultView?.navigator.clipboard
    if (!clipboard?.writeText) return false
    await clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

export function downloadSpreadsheetText(
  mount: HTMLElement,
  text: string,
  filename: string,
): boolean {
  const doc = mount.ownerDocument
  const url = doc.defaultView?.URL
  const link = doc.createElement('a')
  let href: string | undefined
  try {
    href = url?.createObjectURL(
      new Blob(['\uFEFF', text], { type: 'text/tab-separated-values;charset=utf-8' }),
    )
    if (!href) return false
    link.href = href
    link.download = filename
    link.rel = 'noopener'
    mount.append(link)
    link.click()
    return true
  } catch {
    return false
  } finally {
    link.remove()
    if (href) url?.revokeObjectURL(href)
  }
}
