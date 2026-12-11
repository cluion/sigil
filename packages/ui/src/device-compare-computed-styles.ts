import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import {
  computedStyleGroup,
  computedStyleGroups,
  type ComputedStyleGroup,
} from './computed-style-properties.js'
import { uiText } from './i18n.js'
import { normalizeSearchText } from './search-excerpt.js'
import { downloadSpreadsheetText, writeTsvRows } from './spreadsheet-tsv.js'

type Side = 'first' | 'second'
type Category = 'all' | ComputedStyleGroup
type Unavailable = 'hidden' | 'collapsed' | 'no_box' | 'unavailable'

interface ComparisonAction {
  accessibleName: string
  activate(trigger: HTMLButtonElement): void
}

interface Column {
  side: Side
  pane: string
  viewport?: string
  values?: readonly string[]
  unavailable?: Unavailable
  editable?: boolean
  action?: ComparisonAction & { label: string }
  propertyAction?(property: string): ComparisonAction | undefined
}

export interface ComparedComputedStyleView {
  readonly query: string
  readonly category: Category
  readonly differencesOnly: boolean
}

const labels = {
  title: ['生效樣式', 'Computed styles'],
  search: ['屬性或數值', 'Property or value'],
  searchLabel: ['搜尋樣式', 'Search styles'],
  category: ['分類', 'Category'],
  all: ['所有分類', 'All categories'],
  layout: ['版面', 'Layout'],
  spacing: ['尺寸與間距', 'Size and spacing'],
  text: ['文字', 'Typography'],
  appearance: ['外觀', 'Appearance'],
  other: ['其他元件設定', 'Other component settings'],
  onlyDifferences: ['只看不同值', 'Differences only'],
  property: ['CSS 屬性', 'CSS property'],
  difference: ['差異', 'Difference'],
  changed: ['不同', 'Different'],
  equal: ['相同', 'Same'],
  notCompared: ['未比較', 'Not compared'],
  delta: ['第二欄減第一欄 {delta} px', 'Second minus first: {delta} px'],
  one: ['1 個屬性', '1 property'],
  count: ['{count} 個屬性', '{count} properties'],
  empty: ['找不到相符的屬性。', 'No properties match.'],
  emptyDifferences: [
    '找不到相符的差異。可關閉「只看不同值」查看其他屬性。',
    'No differences match. Turn off Differences only to see other properties.',
  ],
  unavailable: ['無法量測', 'Unavailable'],
  hidden: ['元件已隱藏', 'Component hidden'],
  collapsed: ['摺疊內容尚未展開', 'Collapsed content'],
  no_box: ['元件沒有外框', 'No component box'],
  noValues: [
    '目前無法讀取這個元件的生效樣式。',
    'Computed styles are unavailable for this component.',
  ],
  edit: ['編輯樣式', 'Edit styles'],
  editSide: ['編輯{pane}的樣式', 'Edit styles in {pane}'],
  editFailed: ['目前無法開啟該欄的樣式設定。', 'This preview’s styles could not be opened.'],
  propertyActions: [
    '選取有底線的值即可預覽沿用。',
    'Select an underlined value to preview its styles.',
  ],
  download: ['下載 TSV', 'Download TSV'],
  downloaded: ['正在下載生效樣式比較。', 'Downloading the computed style comparison.'],
  downloadFailed: [
    '無法下載生效樣式比較。',
    'The computed style comparison could not be downloaded.',
  ],
} as const

export const comparedComputedStylesCss = `
.sigil-compare-component-size.sigil-compare-component-computed {
  inline-size:min(42rem,calc(100% - 1.5rem),var(--dc-host,100%));
}
.sigil-compare-computed:not([hidden]) {display:grid;gap:8px;min-inline-size:0;}
.sigil-compare-computed p {margin:0;overflow-wrap:anywhere;}
.sigil-compare-computed-filters {display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:end;}
.sigil-compare-computed-filters label {display:grid;gap:4px;min-inline-size:0;}
.sigil-compare-computed-filters :is(input,select) {
  box-sizing:border-box;width:100%;min-inline-size:0;min-block-size:44px;padding:4px 8px;
  border:1px solid var(--dc-line);border-radius:6px;background:var(--dc-bg);color:var(--dc-text);
  font:inherit;
}
.sigil-compare-computed input[type=search] {font-size:16px;}
.sigil-compare-computed-options {display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;}
.sigil-compare-computed-options label {display:flex;min-block-size:44px;align-items:center;gap:6px;}
.sigil-compare-computed-options button {min-block-size:44px;}
.sigil-compare-computed-results {
  min-inline-size:0;max-block-size:min(47dvh,24rem);overflow:auto;overscroll-behavior:contain;
}
.sigil-compare-computed-results table {table-layout:fixed;}
.sigil-compare-computed-results :is(th,td) {
  text-align:start;white-space:normal;overflow-wrap:anywhere;vertical-align:top;
}
.sigil-compare-computed-results thead {position:sticky;inset-block-start:0;}
.sigil-compare-computed-results thead th {background:var(--dc-well);}
.sigil-compare-computed-results thead th:first-child {inline-size:30%;}
.sigil-compare-computed-results th code {font-size:.9em;}
.sigil-compare-computed-results th small {margin-block-start:3px;}
.sigil-compare-computed-results th button {
  display:block;min-block-size:44px;margin-block-start:4px;max-inline-size:100%;white-space:normal;
}
.sigil-compare-computed-results [data-different] th {box-shadow:inset 2px 0 var(--dc-accent);}
.sigil-compare-computed-feedback:not([data-error]) {
  position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;
}
@media(max-width:420px) {
  .sigil-compare-computed-filters {grid-template-columns:repeat(2,minmax(0,1fr));}
  .sigil-compare-computed-filters select {font-size:16px;}
  .sigil-compare-computed-results thead {position:static;}
}
`

const categories = ['all', ...computedStyleGroups] as const
const pxValue = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)px$/u

function pixelDifference(left: string, right: string): string | undefined {
  if (!pxValue.test(left) || !pxValue.test(right)) return
  const delta = Number((Number.parseFloat(right) - Number.parseFloat(left)).toFixed(2))
  if (Number.isFinite(delta) && delta !== 0) return delta > 0 ? '+' + delta : String(delta)
}

export function createComparedComputedStyles(
  dialog: HTMLDialogElement,
  i18n: I18n | undefined,
  initial: ComparedComputedStyleView | undefined,
  edit?: (
    side: Side,
    view: ComparedComputedStyleView,
    property: string | undefined,
    trigger: HTMLButtonElement,
  ) => boolean,
) {
  const doc = dialog.ownerDocument
  function t(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const [zh, en] = labels[key]
    return uiText(i18n, 'device_compare.computed_' + key, /^en(?:-|$)/i.test(locale) ? en : zh)
  }
  const element = doc.createElement('div')
  element.className = 'sigil-compare-computed'
  element.hidden = true
  const filters = doc.createElement('div')
  filters.className = 'sigil-compare-computed-filters'
  const searchLabel = doc.createElement('label')
  const searchName = doc.createElement('span')
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  search.value = typeof initial?.query === 'string' ? initial.query : ''
  searchLabel.append(searchName, search)
  const categoryLabel = doc.createElement('label')
  const categoryName = doc.createElement('span')
  const category = doc.createElement('select')
  const options = categories.map((name) => {
    const option = doc.createElement('option')
    option.value = name
    category.append(option)
    return { name, option }
  })
  category.value = categories.find((name) => name === initial?.category) ?? 'all'
  categoryLabel.append(categoryName, category)
  filters.append(searchLabel, categoryLabel)
  const controls = doc.createElement('div')
  controls.className = 'sigil-compare-computed-options'
  const differentLabel = doc.createElement('label')
  const differences = doc.createElement('input')
  differences.type = 'checkbox'
  let differencesOnly = initial?.differencesOnly !== false
  const differentName = doc.createElement('span')
  differentLabel.append(differences, differentName)
  const download = doc.createElement('button')
  download.type = 'button'
  controls.append(differentLabel, download)
  const count = doc.createElement('p')
  count.setAttribute('role', 'status')
  const propertyActions = doc.createElement('small')
  propertyActions.hidden = true
  const feedback = doc.createElement('p')
  feedback.className = 'sigil-compare-computed-feedback'
  feedback.setAttribute('role', 'status')
  const results = doc.createElement('div')
  results.className = 'sigil-compare-computed-results'
  const table = doc.createElement('table')
  table.className = 'sigil-compare-computed-table'
  const headings = table.createTHead().insertRow()
  const body = table.createTBody()
  results.append(table)
  element.append(filters, controls, count, propertyActions, feedback, results)
  let properties: readonly string[] = []
  let columns: readonly Column[] = []
  let exportTsv: string[][] = []
  let singleProperty: string | undefined

  function snapshot(): ComparedComputedStyleView {
    return {
      query: search.value,
      category: categories.find((name) => name === category.value) ?? 'all',
      differencesOnly,
    }
  }
  function heading(text: string) {
    const cell = doc.createElement('th')
    cell.scope = 'col'
    cell.textContent = text
    headings.append(cell)
    return cell
  }
  const columnLabel = ({ pane, viewport }: Column) => (viewport ? `${pane} · ${viewport}` : pane)
  function announce(key: 'editFailed' | 'downloaded' | 'downloadFailed') {
    feedback.toggleAttribute('data-error', key !== 'downloaded')
    feedback.textContent = t(key)
  }
  function render() {
    const { query, category: group } = snapshot()
    const terms = normalizeSearchText(query).split(' ').filter(Boolean)
    const measurable = columns.filter(({ values }) => values !== undefined).length
    const comparable = measurable === 2
    const filtered = properties.flatMap((property, index) => {
      if (group !== 'all' && group !== computedStyleGroup(property)) return []
      const values = columns.map(({ values }) => values?.[index] ?? '')
      if (!values.some(Boolean)) return []
      const changed = comparable && values[0] !== values[1]
      if (comparable && differencesOnly && !changed) return []
      const text = normalizeSearchText(
        [property, property.replaceAll('-', ' '), ...values].join(' '),
      )
      if (!terms.every((term) => text.includes(term))) return []
      const delta = changed ? pixelDifference(values[0] ?? '', values[1] ?? '') : undefined
      return [{ property, values, changed, delta }]
    })
    singleProperty = filtered.length === 1 ? filtered[0]?.property : undefined
    searchName.textContent = t('searchLabel')
    search.placeholder = t('search')
    categoryName.textContent = t('category')
    for (const { name, option } of options) option.textContent = t(name)
    differentName.textContent = t('onlyDifferences')
    differences.checked = comparable && differencesOnly
    differences.disabled = !comparable
    download.textContent = t('download')
    download.disabled = !filtered.length
    table.setAttribute('aria-label', t('title'))
    const message = !measurable
      ? t('noValues')
      : filtered.length === 0
        ? t(comparable && differencesOnly ? 'emptyDifferences' : 'empty')
        : filtered.length === 1
          ? t('one')
          : t('count').replace('{count}', String(filtered.length))
    if (count.textContent !== message) count.textContent = message
    const active = element.contains(doc.activeElement) ? (doc.activeElement as HTMLElement) : null
    const editSide = active?.dataset.editComputedSide
    const actionSide = active?.dataset.compareColumnAction
    const valueSide = active?.dataset.compareValueSide
    const activeProperty = active?.dataset.compareProperty
    headings.replaceChildren()
    heading(t('property'))
    let restoreFocus: HTMLButtonElement | undefined
    for (const column of columns) {
      const cell = heading(column.pane)
      if (column.viewport) {
        const viewport = doc.createElement('small')
        viewport.textContent = column.viewport
        cell.append(viewport)
      }
      if (column.unavailable) {
        const note = doc.createElement('small')
        note.textContent = t(column.unavailable)
        cell.append(note)
      } else if (column.editable && edit) {
        const button = doc.createElement('button')
        button.type = 'button'
        button.dataset.editComputedSide = column.side
        button.textContent = t('edit')
        button.setAttribute(
          'aria-label',
          t('editSide').replace('{pane}', () => columnLabel(column)),
        )
        button.addEventListener('click', () => {
          if (
            !edit(
              column.side,
              snapshot(),
              filtered.length === 1 ? filtered[0]?.property : undefined,
              button,
            )
          )
            announce('editFailed')
        })
        cell.append(button)
        if (column.side === editSide) restoreFocus = button
      }
      if (column.action) {
        const action = column.action
        const button = doc.createElement('button')
        button.type = 'button'
        button.dataset.compareColumnAction = column.side
        button.textContent = action.label
        button.setAttribute('aria-label', action.accessibleName)
        button.setAttribute('aria-haspopup', 'dialog')
        button.addEventListener('click', () => action.activate(button))
        cell.append(button)
        if (column.side === actionSide) restoreFocus = button
      }
    }
    const rows = doc.createDocumentFragment()
    let hasPropertyActions = false
    exportTsv = [[t('property'), ...columns.map(columnLabel), t('difference')]]
    for (const { property, values, changed, delta } of filtered) {
      const row = doc.createElement('tr')
      row.toggleAttribute('data-different', changed)
      const propertyCell = doc.createElement('th')
      propertyCell.scope = 'row'
      const name = doc.createElement('code')
      name.textContent = property
      propertyCell.append(name)
      const difference = delta
        ? t('delta').replace('{delta}', delta)
        : t(comparable ? (changed ? 'changed' : 'equal') : 'notCompared')
      if (changed) {
        const badge = doc.createElement('small')
        badge.textContent = difference
        propertyCell.append(badge)
      }
      row.append(propertyCell)
      for (const [index, value] of values.entries()) {
        const column = columns[index]!
        const cell = row.insertCell()
        const code = doc.createElement('code')
        code.textContent = value || '—'
        const action = changed && value ? column.propertyAction?.(property) : undefined
        if (action) {
          const button = doc.createElement('button')
          button.type = 'button'
          button.dataset.compareValueSide = column.side
          button.dataset.compareProperty = property
          button.setAttribute('aria-label', `${value} · ${action.accessibleName}`)
          button.setAttribute('aria-haspopup', 'dialog')
          button.title = action.accessibleName
          button.append(code)
          button.addEventListener('click', () => action.activate(button))
          cell.append(button)
          hasPropertyActions = true
          if (column.side === valueSide && property === activeProperty) restoreFocus = button
        } else cell.append(code)
      }
      rows.append(row)
      exportTsv.push([property, ...values, difference])
    }
    body.replaceChildren(rows)
    propertyActions.hidden = !hasPropertyActions
    if (hasPropertyActions) propertyActions.textContent = t('propertyActions')
    results.hidden = columns.length === 0
    if (editSide || actionSide || valueSide) (restoreFocus ?? search).focus({ preventScroll: true })
  }

  function changeFilter() {
    feedback.removeAttribute('data-error')
    feedback.textContent = ''
    results.scrollTop = 0
    render()
  }
  search.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) changeFilter()
  })
  search.addEventListener('compositionend', changeFilter)
  category.addEventListener('change', changeFilter)
  differences.addEventListener('change', () => {
    differencesOnly = differences.checked
    changeFilter()
  })
  download.addEventListener('click', () => {
    const saved = downloadSpreadsheetText(
      dialog,
      writeTsvRows(exportTsv),
      'sigil-computed-styles.tsv',
    )
    announce(saved ? 'downloaded' : 'downloadFailed')
  })

  return {
    element,
    singleProperty: () => singleProperty,
    showProperty(property: string) {
      search.value = property
      category.value = computedStyleGroup(property)
      differencesOnly = false
      changeFilter()
    },
    update(nextProperties: readonly string[], nextColumns: readonly Column[]) {
      properties = nextProperties
      columns = nextColumns
      render()
    },
    focusSearch() {
      search.focus({ preventScroll: true })
    },
  }
}
