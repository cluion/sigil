import type { ComponentNode } from '@cluion/sigil-core'

export const layerStyleReferenceStyles = `
.sigil-layer-style-reference {display:grid;gap:8px;min-inline-size:0;}
.sigil-layer-style-reference select {inline-size:100%;}
.sigil-layer-style-reference fieldset:not([hidden]) {
  display:grid;grid-template-columns:minmax(0,1fr);gap:6px;border:0;padding:0;margin:0;min-inline-size:0;}
.sigil-layer-style-reference legend {margin-block-end:4px;font-weight:600;}
.sigil-layer-style-reference-rows:not([hidden]) {display:grid;min-inline-size:0;gap:6px;}
.sigil-layer-style-reference-rows + .sigil-layer-style-reference-rows:not([hidden]) {margin-block-start:6px;}
.sigil-layer-style-reference fieldset label:not([hidden]) {
  display:flex;align-items:center;gap:8px;min-block-size:44px;padding-inline:8px;
  border:1px solid var(--st-line,var(--sigil-color-border,#cbd5e1));border-radius:6px;
  cursor:pointer;overflow-wrap:anywhere;}
.sigil-layer-style-reference fieldset label > :last-child {
  margin-inline-start:auto;color:var(--st-muted,var(--sigil-color-muted,#475569));
  font-variant-numeric:tabular-nums;text-align:end;}
`

export function createLayerStyleReference<Property extends string>(options: {
  doc: Document
  id: string
  members: readonly ComponentNode[]
  sections: readonly {
    properties: readonly Property[]
    title?(): string
    visible?(): boolean
  }[]
  defaults: readonly Property[]
  read(node: ComponentNode): Partial<Record<Property, string>>
  accepts(property: Property, value: string): boolean
  name(node: ComponentNode): string
  fieldName(property: Property): string
  labels(): {
    source: string
    manual: string
    layers: string
    fields: string
    hint: string
    unavailable: string
  }
}) {
  const { doc, id, members, defaults, read, accepts, name, fieldName } = options
  const element = doc.createElement('div')
  element.className = 'sigil-layer-style-reference'
  const label = doc.createElement('label')
  const caption = doc.createElement('span')
  const source = doc.createElement('select')
  const manual = doc.createElement('option')
  manual.value = ''
  const group = doc.createElement('optgroup')
  const sources = members.map((node) => {
    const option = doc.createElement('option')
    option.value = node.id
    group.append(option)
    return { node, option }
  })
  const byId = new Map(sources.map((entry) => [entry.node.id, entry]))
  source.append(manual, group)
  label.append(caption, source)
  const fields = doc.createElement('fieldset')
  const legend = doc.createElement('legend')
  const hint = doc.createElement('p')
  hint.dataset.spacingNote = ''
  hint.id = id + '-reference-hint'
  fields.setAttribute('aria-describedby', hint.id)
  fields.append(legend, hint)
  const requested = new Set(defaults)
  const sections = options.sections.map(({ properties, title, visible }) => {
    const section = title ? doc.createElement('fieldset') : doc.createElement('div')
    section.className = 'sigil-layer-style-reference-rows'
    const sectionTitle = title && doc.createElement('legend')
    if (sectionTitle) section.append(sectionTitle)
    const rows = properties.map((property) => {
      const line = doc.createElement('label')
      const check = doc.createElement('input')
      check.type = 'checkbox'
      const name = doc.createElement('span')
      const value = doc.createElement('span')
      value.id = id + '-reference-' + property
      value.dir = 'auto'
      check.setAttribute('aria-describedby', value.id)
      name.id = value.id + '-name'
      check.setAttribute('aria-labelledby', name.id)
      check.addEventListener('input', () => {
        if (check.checked) requested.add(property)
        else requested.delete(property)
      })
      line.append(check, name, value)
      section.append(line)
      return { property, check, name, value }
    })
    fields.append(section)
    return { section, sectionTitle, title, visible, rows }
  })
  element.append(label, fields)
  let unavailable = ''
  return {
    element,
    translate() {
      const labels = options.labels()
      caption.textContent = labels.source
      manual.textContent = labels.manual
      group.label = labels.layers
      legend.textContent = labels.fields
      hint.textContent = labels.hint
      unavailable = labels.unavailable
      const names = sources.map(({ node }) => name(node))
      const counts = new Map<string, number>()
      for (const label of names) counts.set(label, (counts.get(label) ?? 0) + 1)
      sources.forEach(({ option }, index) => {
        const label = names[index]!
        option.textContent = (counts.get(label) ?? 0) > 1 ? `${label} · ${index + 1}` : label
      })
      for (const { sectionTitle, title, rows } of sections) {
        if (sectionTitle && title) sectionTitle.textContent = title()
        for (const row of rows) row.name.textContent = fieldName(row.property)
      }
    },
    refresh() {
      const current = byId.get(source.value)
      fields.hidden = !current
      if (!current) return
      const declarations = read(current.node)
      const values: Partial<Record<Property, string>> = {}
      for (const { section, visible, rows } of sections) {
        section.hidden = visible?.() === false
        if (section.hidden) continue
        for (const { property, check, value } of rows) {
          const declaration = declarations[property]
          const supported = declaration && accepts(property, declaration) ? declaration : undefined
          check.disabled = !supported
          check.checked = !!supported && requested.has(property)
          value.textContent = supported ?? unavailable
          if (check.checked && supported) values[property] = supported
        }
      }
      return { id: current.node.id, values }
    },
  }
}
