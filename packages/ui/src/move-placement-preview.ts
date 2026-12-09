import type { I18n } from '@cluion/sigil-core'
import { siblingText } from './move-source-picker.js'

export const movePlacementPreviewStyles = `
.sigil-move-placement-preview { display:grid; gap:4px; min-inline-size:0; padding:10px 12px; border:1px solid var(--move-border,var(--sigil-color-border-strong,#94a3b8)); border-radius:var(--sigil-radius-sm,6px); overflow-wrap:anywhere; }
.sigil-move-placement-preview h3 { margin:0; font-size:inherit; }
.sigil-move-placement-heading { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:4px 8px; }
.sigil-move-placement-preview p { color:var(--move-muted,var(--sigil-color-muted,#475569)); }
.sigil-move-placement-preview ol { list-style:none; margin:3px 0 0; padding:0; }
.sigil-move-placement-preview li { padding:3px 8px; border-inline-start:2px solid var(--move-border,var(--sigil-color-border-strong,#94a3b8)); }
.sigil-move-placement-preview [data-placement=incoming] { display:flex; flex-wrap:wrap; gap:2px 8px; padding-block:5px; border-color:var(--move-accent,var(--sigil-color-accent,#4f46e5)); background:var(--move-tint,var(--sigil-color-accent-soft,#eef2ff)); }
.sigil-move-placement-preview strong { color:var(--move-accent,var(--sigil-color-accent,#4f46e5)); }
`

interface Placement {
  target: string
  previous?: string
  incoming: readonly string[]
  count: number
  next?: string
  mode: 'copy' | 'move'
}

export function createMovePlacementPreview(doc: Document, i18n?: I18n, openLayout?: HTMLElement) {
  const element = doc.createElement('section')
  element.className = 'sigil-move-placement-preview'
  const title = doc.createElement('h3')
  const target = doc.createElement('p')
  const order = doc.createElement('ol')
  order.setAttribute('role', 'list')
  const previous = doc.createElement('li')
  previous.dataset.placement = 'previous'
  const incoming = doc.createElement('li')
  incoming.dataset.placement = 'incoming'
  const action = doc.createElement('strong')
  const members = doc.createElement('span')
  incoming.append(action, members)
  const next = doc.createElement('li')
  next.dataset.placement = 'next'
  order.append(previous, incoming, next)
  if (openLayout) {
    const heading = doc.createElement('div')
    heading.className = 'sigil-move-placement-heading'
    heading.append(title, openLayout)
    element.append(heading)
  } else element.append(title)
  element.append(target, order)
  return {
    element,
    show(placement?: Placement) {
      element.hidden = !placement
      title.textContent = siblingText(doc, i18n, 'placement_preview')
      element.setAttribute('aria-label', title.textContent)
      if (!placement) return
      target.textContent = placement.target
      previous.hidden = !placement.previous
      previous.textContent = placement.previous ?? ''
      next.hidden = !placement.next
      next.textContent = placement.next ?? ''
      action.textContent = siblingText(
        doc,
        i18n,
        placement.mode === 'copy' ? 'incoming_copy' : 'incoming_move',
      ).replace('{count}', String(placement.count))
      members.textContent =
        placement.incoming.join(' · ') + (placement.count > placement.incoming.length ? ' …' : '')
    },
  }
}
