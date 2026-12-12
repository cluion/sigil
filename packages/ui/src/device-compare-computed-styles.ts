import {
  getEffectiveStyle,
  getStyleSource,
  type ComponentNode,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import {
  computedStyleGroup,
  computedStyleGroups,
  type ComputedStyleGroup,
} from './computed-style-properties.js'
import { uiText } from './i18n.js'
import { normalizeSearchText } from './search-excerpt.js'
import { downloadSpreadsheetText, writeTsvRows } from './spreadsheet-tsv.js'
import { deviceLabel } from './style-device.js'

type Side = 'first' | 'second'
type Category = 'all' | ComputedStyleGroup
type Unavailable = 'hidden' | 'collapsed' | 'no_box' | 'unavailable'
const declarationViews = ['hideDeclarations', 'showDeclarations', 'declarationDifferences'] as const
type DeclarationView = (typeof declarationViews)[number]

interface ComparisonAction {
  accessibleName: string
  opensDialog?: boolean
  activate(trigger: HTMLButtonElement): void
}

export interface ComparedStyleDeclaration {
  device: ResponsiveDevice
  value: string
}

export type EditComparedDeclaration = (
  property: string,
  declaration: ComparedStyleDeclaration,
  trigger: HTMLButtonElement,
  fallbackFocus: () => HTMLElement,
) => boolean

interface Column {
  side: Side
  pane: string
  device: ResponsiveDevice
  viewport?: string
  values?: readonly string[]
  declarations?: readonly (ComparedStyleDeclaration | undefined)[]
  unavailable?: Unavailable
  editable?: boolean
  action?: ComparisonAction & { label: string }
  propertyAction?(property: string): ComparisonAction | undefined
  editDeclaration?: EditComparedDeclaration
}

export interface ComparedComputedStyleView {
  readonly query: string
  readonly category: Category
  readonly differencesOnly: boolean
  readonly declarations?: DeclarationView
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
  otherProperties: ['其他 CSS 屬性', 'Other CSS properties'],
  onlyDifferences: ['只看不同值', 'Differences only'],
  declarations: ['元件宣告', 'Component declarations'],
  hideDeclarations: ['隱藏宣告', 'Hide declarations'],
  showDeclarations: ['顯示宣告', 'Show declarations'],
  declarationDifferences: ['只看宣告差異', 'Declaration differences'],
  componentLayer: ['{device}元件宣告', '{device} declaration'],
  inheritedLayer: ['沿用{device}宣告', 'Declaration from {device}'],
  declaredValue: ['宣告值', 'Declared value'],
  declarationLayer: ['宣告裝置', 'Declaration device'],
  sameDeclaration: ['相同元件宣告', 'Same component declaration'],
  emptyDeclarationDifferences: [
    '找不到相符的宣告差異。可調整搜尋或篩選。',
    'No declaration differences match. Change the search or filters.',
  ],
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
  editDeclaration: [
    '編輯{device}宣告 {property} · {pane}',
    'Edit {device} declaration for {property} · {pane}',
  ],
  declarationEditFailed: [
    '目前無法編輯這筆宣告。請重新開啟比較。',
    'This declaration could not be edited. Reopen the comparison.',
  ],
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
.sigil-compare-computed-filters :is(input,select),.sigil-compare-computed-summary select {
  box-sizing:border-box;width:100%;min-inline-size:0;min-block-size:44px;padding:4px 8px;
  border:1px solid var(--dc-line);border-radius:6px;background:var(--dc-bg);color:var(--dc-text);
  font:inherit;
}
.sigil-compare-computed input[type=search] {font-size:16px;}
.sigil-compare-computed-options {display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;justify-content:space-between;}
.sigil-compare-computed-options label {display:flex;min-block-size:44px;align-items:center;gap:6px;}
.sigil-compare-computed-options button {min-block-size:44px;}
.sigil-compare-computed-summary {display:flex;align-items:center;justify-content:space-between;gap:8px;}
.sigil-compare-computed-summary select {width:auto;max-inline-size:100%;}
.sigil-compare-computed-summary p {font-size:.875rem;text-align:end;}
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
.sigil-compare-computed-declaration {display:grid;gap:2px;margin-block-start:5px;color:var(--dc-muted);}
.sigil-compare-computed-results td button[data-edit-declaration-side] {
  display:block;min-block-size:44px;min-inline-size:0;max-inline-size:100%;margin-block-start:4px;
  padding:4px 6px;text-align:start;white-space:normal;overflow-wrap:anywhere;background:var(--dc-well);
}
.sigil-compare-computed-results td button[data-edit-declaration-side]:hover {border-color:var(--dc-accent);}
.sigil-compare-computed-results td button[data-edit-declaration-side] small {margin:0;}
.sigil-compare-computed-results th .sigil-compare-same-declaration {color:var(--dc-muted);}
.sigil-compare-computed-results [data-different] th {box-shadow:inset 2px 0 var(--dc-accent);}
.sigil-compare-computed-feedback:not([data-error]) {
  position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;
}
@media(max-width:420px) {
  .sigil-compare-computed-filters {grid-template-columns:repeat(2,minmax(0,1fr));}
  .sigil-compare-computed select {font-size:16px;}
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

function sameDeclaration(left?: ComparedStyleDeclaration, right?: ComparedStyleDeclaration) {
  return left?.device === right?.device && left?.value === right?.value
}

export function readComparedStyleDeclarations(
  node: ComponentNode,
  device: ResponsiveDevice,
  properties: readonly string[],
): readonly (ComparedStyleDeclaration | undefined)[] {
  const authored = getEffectiveStyle(node, device)
  return properties.map((property) => {
    const source = getStyleSource(node, device, property)
    const value = authored[property]
    return source && value !== undefined ? { device: source, value } : undefined
  })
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
  {
    declarationControls = true,
    propertyActionsHint,
  }: {
    declarationControls?: boolean
    propertyActionsHint?: () => string
  } = {},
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
  const declarations = doc.createElement('select')
  const declarationOptions = declarationViews.map((name) => {
    const option = doc.createElement('option')
    option.value = name
    declarations.append(option)
    return { name, option }
  })
  declarations.value =
    declarationViews.find((name) => name === initial?.declarations) ?? 'hideDeclarations'
  const summary = doc.createElement('div')
  summary.className = 'sigil-compare-computed-summary'
  declarations.hidden = !declarationControls
  const download = doc.createElement('button')
  download.type = 'button'
  const count = doc.createElement('p')
  count.setAttribute('role', 'status')
  controls.append(differentLabel, download)
  summary.append(declarations, count)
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
  element.append(filters, controls, summary, propertyActions, feedback, results)
  let properties: readonly string[] = []
  let columns: readonly Column[] = []
  let exportTsv: string[][] = []
  let singleProperty: string | undefined

  function snapshot(): ComparedComputedStyleView {
    return {
      query: search.value,
      category: categories.find((name) => name === category.value) ?? 'all',
      differencesOnly,
      declarations: declarationViews.find((name) => name === declarations.value),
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
  function announce(key: 'editFailed' | 'declarationEditFailed' | 'downloaded' | 'downloadFailed') {
    feedback.toggleAttribute('data-error', key !== 'downloaded')
    feedback.textContent = t(key)
  }
  function render() {
    const { query, category: group } = snapshot()
    const showDeclarations = declarationControls && declarations.value !== 'hideDeclarations'
    const terms = normalizeSearchText(query).split(' ').filter(Boolean)
    const measurable = columns.filter(({ values }) => values !== undefined).length
    const comparable = measurable === 2
    const filterDeclarations = comparable && declarations.value === 'declarationDifferences'
    const filtered = properties.flatMap((property, index) => {
      if (group !== 'all' && group !== computedStyleGroup(property)) return []
      const values = columns.map(({ values }) => values?.[index] ?? '')
      if (!values.some(Boolean)) return []
      const changed = comparable && values[0] !== values[1]
      if (comparable && differencesOnly && !changed) return []
      const declared = showDeclarations ? columns.map((column) => column.declarations?.[index]) : []
      const declarationsMatch = sameDeclaration(declared[0], declared[1])
      if (filterDeclarations && declarationsMatch) return []
      const authoredTerms = declared.flatMap((item) =>
        item ? [item.value, item.device, deviceLabel(item.device, i18n)] : [],
      )
      const text = normalizeSearchText(
        [property, property.replaceAll('-', ' '), ...values, ...authoredTerms].join(' '),
      )
      if (!terms.every((term) => text.includes(term))) return []
      const delta = changed ? pixelDifference(values[0] ?? '', values[1] ?? '') : undefined
      return [
        {
          property,
          values,
          declared,
          changed,
          delta,
          declaresSame: !!declared[0] && declarationsMatch,
        },
      ]
    })
    singleProperty = filtered.length === 1 ? filtered[0]?.property : undefined
    searchName.textContent = t('searchLabel')
    search.placeholder = t('search')
    categoryName.textContent = t('category')
    for (const { name, option } of options)
      option.textContent = t(!declarationControls && name === 'other' ? 'otherProperties' : name)
    differentName.textContent = t('onlyDifferences')
    differences.checked = comparable && differencesOnly
    differences.disabled = !comparable
    declarations.setAttribute('aria-label', t('declarations'))
    for (const { name, option } of declarationOptions) {
      option.textContent = t(name)
      option.disabled = !comparable && name === 'declarationDifferences'
    }
    download.textContent = t('download')
    download.disabled = !filtered.length
    table.setAttribute('aria-label', t('title'))
    const message = !measurable
      ? t('noValues')
      : filtered.length === 0
        ? t(
            filterDeclarations
              ? 'emptyDeclarationDifferences'
              : comparable && differencesOnly
                ? 'emptyDifferences'
                : 'empty',
          )
        : filtered.length === 1
          ? t('one')
          : t('count').replace('{count}', String(filtered.length))
    if (count.textContent !== message) count.textContent = message
    const active = element.contains(doc.activeElement) ? (doc.activeElement as HTMLElement) : null
    const editSide = active?.dataset.editComputedSide
    const actionSide = active?.dataset.compareColumnAction
    const valueSide = active?.dataset.compareValueSide
    const declarationSide = active?.dataset.editDeclarationSide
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
    if (showDeclarations) {
      for (const column of columns)
        exportTsv[0]!.push(
          `${columnLabel(column)} · ${t('declaredValue')}`,
          `${columnLabel(column)} · ${t('declarationLayer')}`,
        )
    }
    for (const { property, values, declared, changed, delta, declaresSame } of filtered) {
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
        if (declaresSame) {
          const note = doc.createElement('small')
          note.className = 'sigil-compare-same-declaration'
          note.textContent = t('sameDeclaration')
          propertyCell.append(note)
        }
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
          if (action.opensDialog !== false) button.setAttribute('aria-haspopup', 'dialog')
          button.title = action.accessibleName
          button.append(code)
          button.addEventListener('click', () => action.activate(button))
          cell.append(button)
          hasPropertyActions = true
          if (column.side === valueSide && property === activeProperty) restoreFocus = button
        } else cell.append(code)
        const authored = declared[index]
        if (authored) {
          const detail = doc.createElement('small')
          detail.className = 'sigil-compare-computed-declaration'
          const layer = doc.createElement('span')
          layer.textContent = t(
            authored.device === column.device ? 'componentLayer' : 'inheritedLayer',
          ).replace('{device}', () => deviceLabel(authored.device, i18n))
          const raw = doc.createElement('code')
          raw.textContent = authored.value
          detail.append(layer, raw)
          const editDeclaration = column.editDeclaration
          if (editDeclaration) {
            const button = doc.createElement('button')
            button.type = 'button'
            button.dataset.editDeclarationSide = column.side
            button.dataset.compareProperty = property
            button.setAttribute('aria-haspopup', 'dialog')
            button.setAttribute(
              'aria-label',
              t('editDeclaration')
                .replace('{device}', () => deviceLabel(authored.device, i18n))
                .replace('{property}', () => property)
                .replace('{pane}', () => columnLabel(column)),
            )
            button.append(detail)
            button.addEventListener('click', () => {
              const fallbackFocus = () =>
                [
                  ...body.querySelectorAll<HTMLButtonElement>('button[data-edit-declaration-side]'),
                ].find(
                  (item) =>
                    item.dataset.editDeclarationSide === column.side &&
                    item.dataset.compareProperty === property,
                ) ?? search
              if (!editDeclaration(property, authored, button, fallbackFocus))
                announce('declarationEditFailed')
            })
            cell.append(button)
            if (column.side === declarationSide && property === activeProperty)
              restoreFocus = button
          } else cell.append(detail)
        }
      }
      rows.append(row)
      exportTsv.push([
        property,
        ...values,
        difference,
        ...declared.flatMap((item) =>
          item ? [item.value, deviceLabel(item.device, i18n)] : ['', ''],
        ),
      ])
    }
    body.replaceChildren(rows)
    propertyActions.hidden = !hasPropertyActions
    if (hasPropertyActions)
      propertyActions.textContent = propertyActionsHint?.() ?? t('propertyActions')
    results.hidden = columns.length === 0
    if (editSide || actionSide || valueSide || declarationSide)
      (restoreFocus ?? search).focus({ preventScroll: true })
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
  declarations.addEventListener('change', changeFilter)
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
