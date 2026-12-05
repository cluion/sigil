import type { Style } from '@cluion/sigil-core'
import { reusableColorKey } from './page-colors.js'

export const stylePresetDetailsCss = `
.sigil-preset-details {min-inline-size:0;}
.sigil-preset-details > summary {display:list-item;min-block-size:44px;box-sizing:border-box;align-content:center;cursor:pointer;}
.sigil-preset-details > summary:focus-visible {outline:2px solid var(--sigil-color-focus,#4f46e5);outline-offset:-2px;}
.sigil-preset-details dl {margin:0 0 6px;padding:0 8px;border-inline-start:2px solid var(--sigil-color-border,currentColor);font:0.875em/1.45 ui-monospace,monospace;}
.sigil-preset-details dt,.sigil-preset-details dd {margin:0;overflow-wrap:anywhere;}
.sigil-preset-details dt {font-weight:600;}
.sigil-preset-details dd {white-space:pre-wrap;}
.sigil-preset-details dd + dt {margin-block-start:6px;}
.sigil-preset-swatch {display:inline-block;vertical-align:-.125em;inline-size:.9em;block-size:.9em;margin-inline-end:.4em;border:1px solid currentColor;border-radius:2px;}
`

export function createStylePresetDetails(doc: Document) {
  const element = doc.createElement('details')
  element.className = 'sigil-preset-details'
  const summary = doc.createElement('summary')
  const declarations = doc.createElement('dl')
  element.append(summary, declarations)
  let presetId: string | undefined
  let current: Style | undefined
  let rendered: Style | undefined

  function render() {
    if (!element.open || !current || rendered === current) return
    const rows = doc.createDocumentFragment()
    for (const [name, value] of Object.entries(current)) {
      const property = doc.createElement('dt')
      property.textContent = name
      const description = doc.createElement('dd')
      if (name === 'color' || name === 'background' || name.endsWith('-color')) {
        const color = reusableColorKey(value.replace(/\s*!\s*important\s*$/i, ''))
        if (color) {
          const swatch = doc.createElement('span')
          swatch.className = 'sigil-preset-swatch'
          swatch.setAttribute('aria-hidden', 'true')
          swatch.style.backgroundColor = color
          description.append(swatch)
        }
      }
      description.append(doc.createTextNode(value))
      rows.append(property, description)
    }
    declarations.replaceChildren(rows)
    rendered = current
  }

  element.addEventListener('toggle', render)
  return {
    element,
    update(id: string | undefined, values: Style | undefined, label: string) {
      if (summary.textContent !== label) summary.textContent = label
      element.hidden = !id || !values
      if (id !== presetId || !values) {
        declarations.replaceChildren()
        rendered = undefined
        presetId = id
      }
      current = values
      if (element.hidden) element.open = false
      else render()
    },
  }
}
