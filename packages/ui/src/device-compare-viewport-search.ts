import { normalizeSearchText } from './search-excerpt.js'

export function parseViewportSearch(query: string) {
  const terms = normalizeSearchText(query)
    .replace(/(?:^| )(\d+)\s*[x×]\s*(\d+)(?:\s*px)?(?= |$)/g, ' $1x$2')
    .replace(/\b(\d+) px\b/g, '$1px')
    .split(' ')
    .filter(Boolean)
  const sizeTerms: string[] = []
  const textTerms: string[] = []
  for (const term of terms) {
    const group = /^\d+(?:px|x\d+)$/.test(term) ? sizeTerms : textTerms
    group.push(term)
  }
  return { sizeTerms, textTerms }
}

export function matchesViewportTerm(
  term: string,
  { width, height }: { width: number; height?: number },
): boolean {
  return term === `${width}px` || (height !== undefined && term === `${width}x${height}`)
}
