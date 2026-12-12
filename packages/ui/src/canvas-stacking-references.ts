import { createId, findParent, type ComponentNode, type I18n } from '@cluion/sigil-core'
import type { AppearancePreviewFeedback } from './canvas-appearance-controls.js'
import { componentDisplayName } from './component-name.js'
import { uiText } from './i18n.js'

type Point = { x: number; y: number }
type VisibleBounds = { left: number; top: number; right: number; bottom: number }
type Reference = { element: Element; node: ComponentNode }

export const minStackingValue = -2147483648
export const maxStackingValue = 2147483647

export function hasStackingOrder(element: Element): boolean {
  const view = element.ownerDocument.defaultView
  if (!view) return false
  const style = view.getComputedStyle(element)
  if (style.position !== 'static') return true
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const display = view.getComputedStyle(parent).display
    if (display === 'contents') continue
    return /^(?:(?:block|inline)[ -])?(?:flex|grid)$/.test(display)
  }
  return false
}

export function findCanvasStackingReferences(
  root: ComponentNode,
  target: HTMLElement,
  bounds: VisibleBounds,
  origin?: Point,
): readonly Reference[] {
  const id = target.dataset.sigilId
  const owner = id && findParent(root, id)
  const parent = target.parentElement
  if (!owner || !parent || (owner.children?.length ?? 0) < 2) return []
  const nodes = new Map(owner.children?.map((node) => [node.id, node]))
  const doc = target.ownerDocument
  const points = origin ? [origin] : []
  for (const vertical of [0.5, 0.15, 0.85]) {
    for (const horizontal of [0.5, 0.15, 0.85]) {
      points.push({
        x: bounds.left + (bounds.right - bounds.left) * horizontal,
        y: bounds.top + (bounds.bottom - bounds.top) * vertical,
      })
    }
  }
  const inFront = new Set<Element>()
  const behind = new Set<Element>()
  for (const point of points) {
    const hits = new Set<Element>()
    for (const element of doc.elementsFromPoint?.(point.x, point.y) ?? []) {
      if (element === parent || !parent.contains(element)) continue
      let branch: Element = element
      while (branch.parentElement && branch.parentElement !== parent) branch = branch.parentElement
      hits.add(branch)
    }
    if (!hits.has(target)) continue
    let above = true
    for (const hit of hits) {
      if (hit === target) above = false
      else (above ? inFront : behind).add(hit)
    }
  }
  return Array.from(new Set([...inFront, ...behind])).flatMap((element) => {
    const id = element.getAttribute('data-sigil-id')
    const node = id ? nodes.get(id) : undefined
    return node &&
      !element.matches('[hidden],[inert],[data-sigil-hidden="1"]') &&
      element.checkVisibility?.({ opacityProperty: true }) !== false &&
      hasStackingOrder(element)
      ? [{ element, node }]
      : []
  })
}

const copy = {
  label: ['重疊參照元件', 'Overlapping reference'],
  front: ['試放前方', 'Try in front'],
  behind: ['試放後方', 'Try behind'],
} as const

export function createStackingReferenceControls(
  doc: Document,
  target: HTMLElement,
  references: readonly Reference[],
  i18n: I18n | undefined,
  choose: (value: string) => void,
): AppearancePreviewFeedback {
  const element = doc.createElement('div')
  element.className = 'sigil-appearance-stacking-references'
  const field = doc.createElement('label')
  field.className = 'sigil-appearance-scope'
  const caption = doc.createElement('span')
  const control = doc.createElement('span')
  control.className = 'sigil-appearance-scope-input'
  const select = doc.createElement('select')
  const choices = references.map((_, index) => {
    const option = doc.createElement('option')
    option.value = String(index)
    return option
  })
  select.append(...choices)
  control.append(select)
  field.append(caption, control)
  const summary = doc.createElement('span')
  summary.id = 'sigil-stacking-reference-' + createId()
  summary.className = 'sigil-appearance-stacking-reference-name'
  summary.hidden = references.length > 1
  const actions = doc.createElement('div')
  actions.className = 'sigil-appearance-actions'
  const front = doc.createElement('button')
  const behind = doc.createElement('button')
  for (const button of [front, behind]) {
    button.type = 'button'
    button.setAttribute('aria-describedby', summary.id)
    actions.append(button)
  }
  if (references.length > 1) element.append(field)
  element.append(summary, actions)

  function readReference(reference: Reference | undefined): string | undefined {
    const peer = reference?.element
    if (!peer?.isConnected || peer.parentElement !== target.parentElement) return
    const value = peer.ownerDocument.defaultView?.getComputedStyle(peer).zIndex
    if (value === 'auto' || (value && /^-?\d+$/.test(value))) return value
  }

  function comparisonValue(offset: 1 | -1) {
    const current = readReference(references[select.selectedIndex])
    if (current === undefined) return
    const value = (current === 'auto' ? 0 : Number(current)) + offset
    if (value >= minStackingValue && value <= maxStackingValue) return String(value)
  }

  let editable = false
  let language: 0 | 1 | undefined
  function refreshChoice() {
    const choice = choices[select.selectedIndex]?.textContent ?? ''
    if (summary.textContent !== choice) summary.textContent = choice
    front.disabled = !editable || comparisonValue(1) === undefined
    behind.disabled = !editable || comparisonValue(-1) === undefined
  }

  select.addEventListener('change', refreshChoice)
  for (const [button, direction] of [
    [front, 1],
    [behind, -1],
  ] as const) {
    button.addEventListener('click', () => {
      const value = comparisonValue(direction)
      if (editable && value !== undefined) choose(value)
    })
  }
  return {
    element,
    refresh(state) {
      editable = state.editable
      if (language !== state.language) {
        language = state.language
        const text = (key: keyof typeof copy) =>
          uiText(i18n, 'canvas.stacking_reference_' + key, copy[key][state.language])
        caption.textContent = text('label')
        front.textContent = text('front')
        behind.textContent = text('behind')
        const names = references.map(({ node }) => componentDisplayName(node, { i18n }))
        const counts = new Map<string, number>()
        for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1)
        for (const [index, choice] of choices.entries()) {
          const reference = references[index]!
          const name = names[index]!
          const label = counts.get(name) === 1 ? name : `${name} (${reference.node.id})`
          const value = readReference(reference)
          choice.textContent = value === undefined ? label : `${label} · z-index ${value}`
        }
      }
      refreshChoice()
    },
    destroy: () => element.remove(),
  }
}
