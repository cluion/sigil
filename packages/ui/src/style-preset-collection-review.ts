import { createId, type I18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { createStylePresetDetails } from './style-preset-details.js'
import { stylePresetNameKey, type StylePresetData } from './style-presets.js'

const labels = {
  all: ['選取所有可匯入的預設', 'Select all available presets'],
  selected: ['已選 {count} 個，全部 {total} 個', '{count} selected out of {total}'],
  skipped: ['略過 {count} 個同名預設', 'Skipping {count} existing presets'],
  conflict: ['已有同名預設', 'A preset already uses this name'],
  more: ['顯示更多預設', 'Show more presets'],
  detail: ['查看 1 項樣式', 'View 1 declaration'],
  details: ['查看 {count} 項樣式', 'View {count} declarations'],
} as const

export const stylePresetCollectionReviewCss = `
.sigil-preset-collection {display:grid;gap:8px;min-inline-size:0;}
.sigil-preset-collection-list {max-block-size:min(24rem,45vh);overflow:auto;overscroll-behavior:contain;}
.sigil-preset-collection-list ul {display:grid;gap:6px;list-style:none;margin:0;padding:2px;}
.sigil-preset-collection-list li {min-inline-size:0;border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:6px;padding:2px 8px;}
.sigil-preset-library .sigil-preset-collection label {display:flex;gap:8px;align-items:center;min-block-size:44px;overflow-wrap:anywhere;}
.sigil-preset-library .sigil-preset-collection input[type=checkbox] {flex:none;inline-size:1.125rem;min-block-size:1.125rem;padding:0;accent-color:var(--sigil-color-focus,#4f46e5);}
.sigil-preset-collection .sigil-preset-collection-conflict {margin-block-start:4px;font-weight:600;}
.sigil-preset-collection-list > button {margin:4px 2px;}
`

export function createStylePresetCollectionReview(
  doc: Document,
  presets: readonly StylePresetData[],
  options: {
    i18n?: I18n
    describe(preset: StylePresetData): string
    onChange(): void
  },
) {
  const pageSize = 20
  const element = doc.createElement('section')
  element.className = 'sigil-preset-collection'
  const id = `sigil-preset-collection-${createId()}`
  const allLabel = doc.createElement('label')
  const all = doc.createElement('input')
  all.type = 'checkbox'
  const allCaption = doc.createElement('span')
  allLabel.append(all, allCaption)
  const summary = doc.createElement('p')
  summary.className = 'sigil-preset-meta'
  summary.setAttribute('aria-live', 'polite')
  const scroll = doc.createElement('div')
  scroll.className = 'sigil-preset-collection-list'
  const list = doc.createElement('ul')
  const more = doc.createElement('button')
  more.type = 'button'
  scroll.append(list, more)
  element.append(allLabel, summary, scroll)

  const entries = presets.map((preset) => ({
    preset,
    key: stylePresetNameKey(preset.name),
    conflict: false,
    included: true,
  }))
  let limit = pageSize
  function addRow(index: number) {
    const entry = entries[index]!
    const item = doc.createElement('li')
    item.tabIndex = -1
    const label = doc.createElement('label')
    const checkbox = doc.createElement('input')
    checkbox.type = 'checkbox'
    const name = doc.createElement('span')
    name.textContent = entry.preset.name
    label.append(checkbox, name)
    const meta = doc.createElement('p')
    meta.className = 'sigil-preset-meta'
    const conflict = doc.createElement('p')
    conflict.className = 'sigil-preset-meta sigil-preset-collection-conflict'
    conflict.id = `${id}-${index}`
    const details = createStylePresetDetails(doc)
    item.append(label, meta, conflict, details.element)
    checkbox.addEventListener('change', () => {
      entry.included = checkbox.checked
      options.onChange()
    })
    list.append(item)
    return { entry, item, checkbox, meta, conflict, details }
  }
  const rows: ReturnType<typeof addRow>[] = []
  all.addEventListener('change', () => {
    for (const entry of entries) entry.included = all.checked && !entry.conflict
    options.onChange()
  })
  more.addEventListener('click', () => {
    const first = rows.length
    limit += pageSize
    options.onChange()
    rows[first]?.item.focus()
  })

  return {
    element,
    selection: () => entries.filter(({ included }) => included).map(({ preset }) => preset),
    refresh(existing: readonly StylePresetData[], busy: boolean, lang: 0 | 1) {
      const t = (key: keyof typeof labels) =>
        uiText(options.i18n, 'style.preset_collection_' + key, labels[key][lang])
      const occupied = new Set(existing.map(({ name }) => stylePresetNameKey(name)))
      let skipped = 0
      let selected = 0
      for (const entry of entries) {
        entry.conflict = occupied.has(entry.key)
        if (entry.conflict) {
          skipped++
          entry.included = false
        }
        if (entry.included) selected++
      }
      const available = entries.length - skipped
      allCaption.textContent = t('all')
      all.checked = available > 0 && selected === available
      all.indeterminate = selected > 0 && selected < available
      all.disabled = busy || !available
      const counts = t('selected')
        .replace('{count}', String(selected))
        .replace('{total}', String(entries.length))
      const message = skipped
        ? `${counts} · ${t('skipped').replace('{count}', String(skipped))}`
        : counts
      if (summary.textContent !== message) summary.textContent = message
      while (rows.length < Math.min(limit, entries.length)) rows.push(addRow(rows.length))
      for (const row of rows) {
        const { preset, key, conflict, included } = row.entry
        row.checkbox.checked = included
        row.checkbox.disabled = busy || conflict
        row.meta.textContent = options.describe(preset)
        row.conflict.hidden = !conflict
        row.conflict.textContent = conflict ? t('conflict') : ''
        if (conflict) row.checkbox.setAttribute('aria-describedby', row.conflict.id)
        else row.checkbox.removeAttribute('aria-describedby')
        const count = Object.keys(preset.values).length
        row.details.update(
          key,
          preset.values,
          t(count === 1 ? 'detail' : 'details').replace('{count}', String(count)),
        )
      }
      more.hidden = rows.length === entries.length
      more.textContent = t('more')
      return selected
    },
  }
}
