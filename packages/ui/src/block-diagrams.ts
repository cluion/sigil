import type { BlockDef } from './blocks-panel.js'

// Each diagram has a foreground stroke, a secondary stroke and an optional tint.
type Diagram = readonly [string, string?, string?]
const field = 'M7 8h16M6 15h52v15H6z'
const fieldTint = 'M6 15h52v15H6z'
const diagrams: Record<string, Diagram> = {
  section: ['M6 5h52v26H6z', 'M12 11h40v14H12z', 'M12 11h40v14H12z'],
  column: ['M6 5h22v26H6z', 'M36 5h22v26H36z', 'M6 5h22v26H6z'],
  divider: ['M5 18h54', 'M10 7h28M10 29h44'],
  navigation: ['M6 13h10v10H6zM47 18h10', 'M23 18h6m6 0h6M4 29h56', 'M6 13h10v10H6z'],
  heading: ['M10 7v22M24 7v22M10 18h14M35 12h19M35 18h14', 'M35 24h19'],
  text: ['M8 8h48M8 15h37', 'M8 22h46M8 29h29'],
  list: ['M8 8h2M8 18h2M8 28h2', 'M18 8h38M18 18h28M18 28h33'],
  'data-table': ['M6 5h52v26H6zM6 14h52', 'M6 23h52M22 5v26M40 5v26', 'M6 5h52v9H6z'],
  image: [
    'M8 4h48v28H8zM9 29l15-15 12 12 8-8 11 11M38 11a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
    undefined,
    'M8 29l16-15 12 12 8-8 12 11v3H8z',
  ],
  button: [
    'M12 8h40q5 0 5 5v10q0 5-5 5H12q-5 0-5-5V13q0-5 5-5zM23 18h18',
    undefined,
    'M11 8h42v20H11z',
  ],
  link: ['M26 12l4-4a9 9 0 0 1 13 13l-4 4M38 24l-4 4a9 9 0 0 1-13-13l4-4M27 23l10-10'],
  callout: ['M6 6v24M15 13v6m0 5v.2M24 13h23', 'M24 19h29M24 25h19', 'M6 5h53v26H6z'],
  'marketing-hero': ['M26 4h12M9 11h46M11 14h42M25 28h14v4H25z', 'M17 21h30', 'M25 28h14v4H25z'],
  'marketing-pricing': [
    'M24 3h16v30H24zM29 10h6M28 26h8',
    'M5 8h14v23H5zM45 8h14v23H45zM9 14h6M49 14h6M9 25h6M49 25h6M29 16h6M29 20h4',
    'M24 3h16v30H24z',
  ],
  'marketing-faq': ['M7 5h32M7 21h40', 'M7 10h50M7 14h37M7 26h45M7 30h27'],
  'marketing-accordion-faq': [
    'M7 7h28M7 18h36M7 29h23M51 6l3 3 3-3M51 17l3 3 3-3M51 28l3 3 3-3',
    'M6 13h52M6 24h52',
  ],
  'marketing-highlights': [
    'M8 10h6v6H8zM28 10h6v6h-6zM48 10h6v6h-6z',
    'M8 22h9M8 26h6M28 22h9M28 26h6M48 22h9M48 26h6',
    'M4 5h16v26H4zM24 5h16v26H24zM44 5h16v26H44z',
  ],
  'marketing-quotation': [
    'M10 7Q6 10 7 16h4v-4H7m12-5q-4 3-3 9h4v-4h-4M27 10h29M27 16h23',
    'M27 22h29M27 30h13',
  ],
  'marketing-event-agenda': [
    'M7 8h8M7 18h8M7 28h8M24 8h.3M24 18h.3M24 28h.3',
    'M24 4v28M32 8h24M32 18h17M32 28h21',
  ],
  'marketing-contact-info': [
    'M6 10h23v16H6zM6 11l11.5 9L29 11M36 12h18',
    'M36 19h22M36 25h14',
    'M6 10h23v16H6z',
  ],
  'dropdown-field': ['M46 21l4 4 4-4', field + 'M12 23h17', fieldTint],
  'text-field': ['M11 19v7M15 23h18', field, fieldTint],
  'multiline-field': ['M12 17h27M12 22h17M50 26l3-3', 'M7 5h16M6 11h52v20H6z', 'M6 11h52v20H6z'],
  'number-field': ['M44 22h10M49 17v10M10 22h10', 'M6 12h52v20H6zM6 5h16M25 12v20M39 12v20'],
  'date-field': [
    'M17 7h30v24H17zM17 14h30M24 4v6M40 4v6M31 20h2',
    'M24 20h1M39 20h1M24 25h1M31 25h1',
    'M17 7h30v7H17z',
  ],
  'file-field': ['M32 9v14M26 15l6-6 6 6M23 23v4h18v-4', 'M7 5h50v26H7z'],
  'checkbox-field': ['M7 10h16v16H7zM11 18l3 3 5-6', 'M30 15h25M30 22h17', 'M7 10h16v16H7z'],
  'radio-group': ['M13 8a5 5 0 1 0 .1 0M13 13h.1M25 13h25', 'M13 22a5 5 0 1 0 .1 0M25 27h32'],
  'registration-form': [
    'M8 5h20M8 27h18v5H8z',
    'M8 10h22v10H8zM35 10h22v10H35zM35 5h12',
    'M8 27h18v5H8z',
  ],
}

type DiagramSource = Pick<BlockDef, 'id' | 'rootTag' | 'icon' | 'templateSource'>

export function hasBlockDiagram(def: DiagramSource) {
  return !!def.rootTag && !def.templateSource && Object.hasOwn(diagrams, def.id)
}

export function diagramIcon(doc: Document, [front, back, tint]: Diagram) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = doc.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 64 36')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('stroke-linejoin', 'round')
  svg.setAttribute('stroke-linecap', 'round')
  svg.setAttribute('stroke-width', '2.5')
  for (const [index, path] of [tint, back, front].entries()) {
    if (!path) continue
    const part = doc.createElementNS(ns, 'path')
    part.setAttribute('d', path)
    if (index === 0) {
      part.setAttribute('fill', 'currentColor')
      part.setAttribute('stroke', 'none')
      part.setAttribute('opacity', '.16')
    } else if (index === 1) part.setAttribute('opacity', '.7')
    svg.append(part)
  }
  return svg
}

export function createBlockDiagram(doc: Document, def: DiagramSource) {
  const box = doc.createElement('span')
  box.className = 'sigil-block-diagram'
  box.setAttribute('aria-hidden', 'true')
  if (hasBlockDiagram(def)) {
    box.append(diagramIcon(doc, diagrams[def.id]!))
    if (def.id.startsWith('marketing-')) box.dataset.tone = 'feature'
    else if (def.id === 'image' || def.id === 'callout') box.dataset.tone = 'media'
  } else if (def.icon) box.textContent = def.icon
  else box.append(diagramIcon(doc, ['M7 5h50v26H7zM14 12h12', 'M14 19h36M14 25h21']))
  return box
}
