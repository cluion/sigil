const suffix = '.html'
const maximumStemBytes = 255 - suffix.length
const forbidden = /[<>:"/\\|?*\p{Cc}\p{Surrogate}\u202a-\u202e\u2066-\u2069]/u
const repeatedForbidden = new RegExp(forbidden.source + '+', 'gu')
const reserved = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\s*\.|$)/i
const utf8 = new TextEncoder()

function stem(value: string): string {
  return value
    .normalize('NFC')
    .trim()
    .replace(/(?:\.html?)+$/i, '')
    .trim()
}

export function defaultExportStem(...titles: (string | undefined)[]): string {
  for (const title of titles) {
    if (!title) continue
    let cleaned = stem(title)
      .replace(repeatedForbidden, '-')
      .replace(/^[ .]+|[ .]+$/g, '')
    if (!cleaned || /^-+$/.test(cleaned)) continue
    if (reserved.test(cleaned)) cleaned = 'Sigil - ' + cleaned
    let fit = ''
    let bytes = 0
    for (const character of cleaned) {
      bytes += utf8.encode(character).length
      if (bytes > maximumStemBytes) break
      fit += character
    }
    return fit.replace(/[ .]+$/g, '')
  }
  return 'sigil-page'
}

export function resolveExportFilename(value: string, fallback: string) {
  const base = value.trim() ? stem(value) : fallback
  if (!base || forbidden.test(base) || reserved.test(base) || /^[.]|[.]$/.test(base))
    return { issue: 'app.export_filename_invalid' as const }
  if (utf8.encode(base).length > maximumStemBytes)
    return { issue: 'app.export_filename_long' as const }
  return { filename: base + suffix }
}
