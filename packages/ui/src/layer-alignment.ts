import {
  updateNode,
  type ComponentNode,
  type ResponsiveDevice,
  type Style,
} from '@cluion/sigil-core'
import { keepsInlinePriority } from './canvas-padding-draft.js'

export type AlignmentProperty = 'align-self' | 'justify-self'
export type AlignmentChoices = Partial<Record<AlignmentProperty, string>>

export function alignmentContainer(doc: Document, id: string) {
  const view = doc.defaultView
  if (!view) return
  const element = doc.querySelector<HTMLElement>('[data-sigil-id="' + view.CSS.escape(id) + '"]')
  if (!element || !element.getClientRects().length) return
  const display = view.getComputedStyle(element).display
  if (display === 'flex' || display === 'inline-flex') return { kind: 'flex' as const, element }
  if (display === 'grid' || display === 'inline-grid') return { kind: 'grid' as const, element }
}

function layerBox(view: Window, element: Element): boolean {
  const style = view.getComputedStyle(element)
  return (
    style.display !== 'contents' &&
    style.display !== 'none' &&
    style.position !== 'absolute' &&
    style.position !== 'fixed' &&
    !!element.getClientRects().length
  )
}

export function planLayerAlignment(
  container: NonNullable<ReturnType<typeof alignmentContainer>>,
  members: readonly ComponentNode[],
  device: ResponsiveDevice,
  choices: AlignmentChoices,
) {
  const changes = new Map<string, Style>()
  const guarded = new Map<string, 'no-box' | 'protected'>()
  const requested = Object.entries(choices)
  if (!requested.length) return { changes, guarded }
  const frame = container.element.ownerDocument
  const view = frame.defaultView
  if (!view) return { changes, guarded }
  const elements = new Map(
    Array.from(container.element.children).map((node) => [
      node.getAttribute('data-sigil-id'),
      node,
    ]),
  )
  const probes: { id: string; element: HTMLElement; original: string | null; patch: Style }[] = []
  for (const node of members) {
    const element = elements.get(node.id) as HTMLElement | undefined
    if (element?.namespaceURI !== 'http://www.w3.org/1999/xhtml' || !layerBox(view, element)) {
      guarded.set(node.id, 'no-box')
      continue
    }
    const computed = view.getComputedStyle(element)
    const patch = Object.fromEntries(
      requested.filter(([property, value]) => computed.getPropertyValue(property).trim() !== value),
    )
    if (!Object.keys(patch).length) continue
    const edit = device === 'desktop' ? { style: patch } : { responsiveStyles: { [device]: patch } }
    const next = updateNode(node, node.id, { ...edit, appendStyleDeclarations: true })
    if (!keepsInlinePriority(element, next, device)) {
      guarded.set(node.id, 'protected')
      continue
    }
    probes.push({ id: node.id, element, original: element.getAttribute('style'), patch })
  }
  try {
    // Test the same normal inline declarations the renderer will use.
    for (const { element, patch } of probes) {
      element.style.setProperty('transition', 'none', 'important')
      for (const [property, value] of Object.entries(patch)) {
        element.style.removeProperty(property)
        element.style.setProperty(property, value)
      }
    }
    for (const { id, element, patch } of probes) {
      const computed = view.getComputedStyle(element)
      const permitted = Object.entries(patch).every(
        ([property, value]) => computed.getPropertyValue(property).trim() === value,
      )
      if (permitted) changes.set(id, patch)
      else guarded.set(id, 'protected')
    }
  } finally {
    for (const { element, original } of probes) {
      if (original === null) element.removeAttribute('style')
      else element.setAttribute('style', original)
    }
  }
  return { changes, guarded }
}
