import {
  mobileImageFallback,
  type ComponentNode,
  type I18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { isOpaqueComponent } from './component-name.js'
import { acceptsFlowComponents } from './flow-container.js'
import { uiText } from './i18n.js'
import { summaryVisibility, type SummaryVisibility } from './template-card-summary.js'

function explicitName(node: ComponentNode) {
  return node.name?.trim() || node.attributes?.['aria-label']?.trim() || node.attributes?.id
}

function label(node: ComponentNode, i18n?: I18n): string {
  const name = explicitName(node)
  if (name) return name
  if (node.shortcode) return node.shortcode.name
  const image = mobileImageFallback(node)
  if (image) return label(image, i18n)
  if ((node.type === 'text' || node.type === 'button') && node.content?.trim())
    return node.content.trim().slice(0, 64)
  if (node.type === 'section') return uiText(i18n, 'move.section', '區段')
  if (node.type === 'column') return uiText(i18n, 'move.column', '欄')
  return node.attributes?.alt?.trim() || node.tagName || node.type
}

/** A layer name may come from its text or image alt. Only show visible copy in a placement. */
export function placementLabel(
  node: ComponentNode,
  name: string,
  inherited: SummaryVisibility,
  richText?: Pick<RichTextResolver, 'supports'>,
): string {
  if (explicitName(node) || node.shortcode) return name
  const image = mobileImageFallback(node)
  if (!image && node.type !== 'text' && node.type !== 'button' && !node.attributes?.alt) return name
  const visibility = summaryVisibility(node, inherited)
  if (!visibility.devices.length || isOpaqueComponent(node, { richText })) return node.id
  if (image) return placementLabel(image, name, visibility, richText)
  return visibility.textDevices.length ? name : node.id
}

interface Searchable {
  node: ComponentNode
  name: string
  search: string
  excerpts(): readonly string[]
}

export interface Destination extends Searchable {
  path: string
  visibility: SummaryVisibility
  repeatedChildren: boolean
}

function fold(value: string) {
  return value.normalize('NFKC').toLowerCase()
}

export function searchTerms(value: string) {
  const query = fold(value).trim()
  return query ? query.split(/\s+/u) : []
}

export function searchableComponent(
  node: ComponentNode,
  name: string,
  searchPath: string,
  read: () => readonly string[],
): Searchable {
  let excerpts: readonly string[] | undefined
  return {
    node,
    name,
    search: fold(
      [
        searchPath,
        node.id,
        node.type,
        node.tagName,
        node.attributes?.id,
        node.className,
        node.attributes?.class,
      ].join(' '),
    ),
    excerpts: () => (excerpts ??= read()),
  }
}

/** Keep exact names and paths ahead of results found only in page copy. */
export function destinationMatches<T extends Searchable>(
  items: readonly T[],
  terms: readonly string[],
): readonly T[] {
  if (!terms.length) return items
  const phrase = terms.join(' ')
  const exact: T[] = []
  const direct: T[] = []
  const phraseMatches: T[] = []
  const content: T[] = []
  for (const item of items) {
    if (terms.every((term) => item.search.includes(term))) {
      const precise = [item.name, item.node.id, item.node.attributes?.id].some(
        (value) => value && fold(value) === phrase,
      )
      if (precise) exact.push(item)
      else direct.push(item)
    } else {
      const extra = item.excerpts().map(fold)
      if (extra.some((line) => line.includes(phrase))) phraseMatches.push(item)
      else if (
        terms.every(
          (term) => item.search.includes(term) || extra.some((line) => line.includes(term)),
        )
      )
        content.push(item)
    }
  }
  return exact.concat(direct, phraseMatches, content)
}

export function matchingDestinationExcerpt(
  excerpts: readonly string[],
  terms: readonly string[],
): string | undefined {
  return terms.length
    ? (excerpts.find((line) => fold(line).includes(terms.join(' '))) ??
        excerpts.find((line) => terms.some((term) => fold(line).includes(term))))
    : undefined
}

export function placementName(
  name: string,
  excerpts: readonly string[],
  terms: readonly string[] = [],
  option = false,
): string {
  const matching = matchingDestinationExcerpt(excerpts, terms)
  if (option && matching) return matching + ' — ' + name
  const excerpt = matching ?? excerpts[0]
  return excerpt ? name + ' — ' + excerpt : name
}

export function describeDestinations(
  root: ComponentNode,
  excluded: ReadonlySet<string>,
  context: (
    node: ComponentNode,
    label: string,
    excluded: ReadonlySet<string>,
    inherited?: SummaryVisibility,
  ) => readonly string[],
  richText?: Pick<RichTextResolver, 'supports'>,
  i18n?: I18n,
) {
  const targets: Destination[] = []
  const labels = new Map<string, string>()
  function visit(
    node: ComponentNode,
    name: string,
    path: string,
    inherited?: SummaryVisibility,
  ): void {
    const visibility = summaryVisibility(node, inherited)
    const target = {
      ...searchableComponent(node, name, path, () => context(node, name, excluded, inherited)),
      path,
      visibility,
      repeatedChildren: false,
    }
    targets.push(target)
    const occurrences = new Map<string, number>()
    for (const child of node.children ?? []) {
      const base = label(child, i18n)
      const count = (occurrences.get(base) ?? 0) + 1
      occurrences.set(base, count)
      if (count > 1) target.repeatedChildren = true
      const childName = count === 1 ? base : base + ' · ' + count
      labels.set(child.id, childName)
      if (!excluded.has(child.id) && acceptsFlowComponents(child, richText)) {
        const targetName = placementLabel(child, childName, visibility, richText)
        visit(child, targetName, path + ' › ' + targetName, visibility)
      }
    }
  }
  const name =
    root.name?.trim() ||
    root.attributes?.['aria-label']?.trim() ||
    uiText(i18n, 'move.page', '頁面')
  visit(root, name, name)
  return { targets, labels }
}
