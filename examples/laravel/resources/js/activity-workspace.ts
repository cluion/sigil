import type { ComponentNode, SigilDoc } from '@cluion/sigil-core'

export function activityRequestId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6]! & 15) | 64
  bytes[8] = (bytes[8]! & 63) | 128
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-')
}

export function suggestedWorkspaceName(title: string, suffix: string) {
  const base = title
    .replace(/[\p{Cc}\p{Cs}]+/gu, ' ')
    .trim()
    .normalize('NFC')
    .slice(0, 80 - suffix.length)
    .replace(/[\uD800-\uDBFF]$/u, '')
    .trimEnd()
  return (base || '活動頁') + suffix
}

export function normalizedWorkspaceName(value: string): string | undefined {
  const name = value.trim().normalize('NFC')
  return name && name.length <= 80 && !/[\p{Cc}\p{Cs}]/u.test(name) ? name : undefined
}

function headingText(node: ComponentNode): string {
  return (node.content ?? '') + (node.children?.map(headingText).join('') ?? '')
}

export function summarizeActivity(doc: SigilDoc, fallbackTitle: string) {
  let activityTitle = ''
  let firstHeading = ''
  let componentCount = 0
  let imageCount = 0
  const headings: string[] = []
  function visit(node: ComponentNode) {
    componentCount++
    if (node.tagName === 'img' || (!node.tagName && node.type === 'image')) imageCount++
    if (node.id === 'activity-title') activityTitle = headingText(node).trim()
    if (!firstHeading && node.tagName === 'h1') firstHeading = headingText(node).trim()
    if (headings.length < 3 && node.tagName === 'h2') {
      const heading = headingText(node).trim()
      if (heading) headings.push(heading)
    }
    node.children?.forEach(visit)
  }
  visit(doc.root)
  const title = activityTitle || firstHeading || doc.meta?.title?.trim() || fallbackTitle
  return { doc, title, headings, componentCount, imageCount }
}
