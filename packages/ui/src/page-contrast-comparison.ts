import { renderContrastSearchText } from './contrast-result-search.js'
import type { ContrastRow, ContrastViewport } from './page-color-contrast-panel.js'

type Caption = 'fail' | 'manual' | 'pass' | 'comparisonMissing' | 'comparisonAmbiguous'

export function renderPageContrastComparison(
  mount: HTMLElement,
  context: HTMLElement,
  options: {
    row: ContrastRow
    matches: readonly ContrastRow[]
    viewports: readonly ContrastViewport[]
    rechecked?: ContrastRow
    terms: readonly string[]
    contextId: string
    viewportLabel(viewport: ContrastViewport): string
    status(row: ContrastRow): 'fail' | 'manual' | 'pass'
    text(key: Caption): string
    metrics(row: ContrastRow): HTMLElement
    actions(row: ContrastRow, description: string): HTMLElement
  },
) {
  const { row, matches, viewports, contextId } = options
  const doc = mount.ownerDocument
  const excerpt = doc.createElement('strong')
  excerpt.id = contextId
  renderContrastSearchText(excerpt, row.excerpt, options.terms, true)
  const path = doc.createElement('span')
  path.className = 'sigil-pc-contrast-path'
  path.textContent = row.path
  context.replaceChildren(excerpt, path)
  const list = doc.createElement('ul')
  list.className = 'sigil-pc-contrast-comparison-list'
  list.setAttribute('aria-labelledby', contextId)
  const sourceCount = matches.filter(
    (candidate) => candidate.viewport?.device === row.viewport?.device,
  ).length
  for (const viewport of viewports) {
    const candidates = matches.filter((candidate) => candidate.viewport?.device === viewport.device)
    const match =
      viewport.device === row.viewport?.device
        ? row
        : sourceCount === 1 && candidates.length === 1
          ? candidates[0]
          : undefined
    const item = doc.createElement('li')
    item.className = 'sigil-pc-contrast-comparison-result'
    item.dataset.comparisonDevice = viewport.device
    const status = match
      ? options.status(match)
      : candidates.length
        ? 'comparisonAmbiguous'
        : 'comparisonMissing'
    item.dataset.contrastStatus = status
    item.toggleAttribute('data-contrast-rechecked', !!match && options.rechecked === match)
    const headings = doc.createElement('div')
    headings.className = 'sigil-pc-contrast-comparison-heading'
    const heading = doc.createElement('h4')
    heading.id = `${contextId}-${viewport.device}`
    heading.textContent = options.viewportLabel(viewport)
    const detail = doc.createElement('span')
    detail.textContent = options.text(status)
    headings.append(heading, detail)
    item.append(headings)
    if (match)
      item.append(options.metrics(match), options.actions(match, `${heading.id} ${contextId}`))
    list.append(item)
  }
  mount.replaceChildren(list)
}
