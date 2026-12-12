import {
  getEffectiveStyle,
  getStyleSource,
  type ComponentNode,
  type I18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { boxSides, type BoxSide } from './box-spacing.js'
import type { LayoutAction } from './canvas-layout-edit.js'
import { copyPlainText } from './clipboard-text.js'
import { deviceLabel } from './style-device.js'
import {
  computedStyleGroup,
  computedStyleGroups,
  computedStyleProperties,
  type ComputedStyleGroup,
} from './computed-style-properties.js'

const captions = {
  search: ['搜尋 CSS 屬性或數值', 'Search CSS properties or values'],
  category: ['分類', 'Category'],
  all: ['所有屬性', 'All properties'],
  layout: ['版面', 'Layout'],
  spacing: ['尺寸與間距', 'Size and spacing'],
  text: ['文字', 'Typography'],
  appearance: ['外觀', 'Appearance'],
  other: ['其他元件設定', 'Other component settings'],
  rendered: ['畫布實際值', 'Canvas value'],
  authored: ['元件設定（{device}）', 'Component setting ({device})'],
  missing: ['目前無法取得這個元件的樣式。', 'Styles are unavailable for this component.'],
  empty: [
    '找不到相符的樣式。試試 CSS 屬性名稱或切換分類。',
    'No matches. Try a CSS property name or switch categories.',
  ],
  count: ['{count} 個屬性', '{count} properties'],
  one: ['1 個屬性', '1 property'],
  edit: ['調整', 'Edit'],
  editProperty: ['調整 {property}', 'Edit {property}'],
  editFailed: ['目前無法開啟這個屬性的調整工具。', 'The editor for this property is unavailable.'],
  copy: ['複製', 'Copy'],
  copyValue: ['複製 {property} 的畫布值', 'Copy canvas value for {property}'],
  copied: ['已複製 {property}。', 'Copied {property}.'],
  copyFailed: [
    '無法存取剪貼簿。可直接選取數值複製。',
    'Clipboard unavailable. Select the value to copy it.',
  ],
} as const

export const canvasComputedStylesCss = `
.sigil-box-model .sigil-box-model-views {display:flex;flex-wrap:wrap;gap:6px;}
.sigil-box-model-views [aria-pressed=true] {
  background:var(--sigil-color-accent-soft,#818cf833);
  border-color:var(--sigil-color-focus,#6366f1);font-weight:600;
}
.sigil-computed-styles:not([hidden]) {display:grid;gap:8px;min-inline-size:0;}
.sigil-computed-style-controls {display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:end;}
.sigil-computed-style-controls label {display:grid;gap:4px;min-inline-size:0;}
.sigil-computed-style-controls :is(input,select) {
  box-sizing:border-box;min-block-size:44px;min-inline-size:0;inline-size:100%;padding:6px 8px;
  background:var(--sigil-color-surface,#fff);color:inherit;border:1px solid var(--sigil-color-border-strong,#94a3b8);
  border-radius:6px;font:inherit;
}
.sigil-box-model.sigil-theme-dark .sigil-computed-style-controls :is(input,select) {
  background:var(--sigil-color-surface,#1e293b);
}
.sigil-computed-style-controls :is(input,select):focus-visible {
  outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:1px;
}
.sigil-computed-style-list:not([hidden]) {
  display:grid;gap:6px;list-style:none;margin:0;padding:2px 4px 4px 2px;
  max-block-size:min(48dvh,24rem);overflow:auto;overscroll-behavior:contain;
}
.sigil-computed-style-list li {
  display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:start;
  border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:6px;padding:8px;
}
.sigil-computed-style-list :is(code,small) {overflow-wrap:anywhere;}
.sigil-computed-style-actions {display:flex;gap:6px;align-items:start;}
.sigil-computed-style-actions button[data-command=edit] {font-weight:600;}
.sigil-computed-style-list p {display:flex;flex-wrap:wrap;gap:0 6px;}
.sigil-computed-style-list p code {min-inline-size:0;}
.sigil-computed-style-property {font-size:13px;font-weight:600;}
.sigil-computed-style-feedback:empty {display:none;}
@media(max-width:420px) {
  .sigil-computed-style-controls {grid-template-columns:minmax(0,1fr);}
  .sigil-computed-style-controls input {font-size:16px;}
}
`

interface PropertyEdit {
  action: LayoutAction
  side?: BoxSide
}

const propertyEdits = new Map<string, PropertyEdit>([
  ['min-height', { action: 'adjust-min-height' }],
  ['max-width', { action: 'adjust-max-width' }],
  ['overflow', { action: 'adjust-overflow' }],
  ['grid-auto-flow', { action: 'adjust-grid-flow' }],
  ['font-size', { action: 'adjust-font-size' }],
  ['font-family', { action: 'adjust-typeface' }],
  ['font-weight', { action: 'adjust-typeface' }],
  ['line-height', { action: 'adjust-text-spacing' }],
  ['letter-spacing', { action: 'adjust-text-spacing' }],
  ['text-align', { action: 'adjust-text-alignment' }],
  ['color', { action: 'adjust-text-color' }],
  ['background-color', { action: 'adjust-background-color' }],
  ['border-radius', { action: 'adjust-radius' }],
  ['box-shadow', { action: 'adjust-shadow' }],
  ['opacity', { action: 'adjust-opacity' }],
  ['padding', { action: 'adjust-padding' }],
  ['margin', { action: 'adjust-margin' }],
])
for (const side of boxSides) {
  propertyEdits.set('padding-' + side, { action: 'adjust-padding', side })
  propertyEdits.set('margin-' + side, { action: 'adjust-margin', side })
  propertyEdits.set('border-' + side + '-width', { action: 'adjust-border', side })
}

interface Entry {
  property: string
  group: ComputedStyleGroup
  value: string
  authored?: string
  source?: string
  edit?: PropertyEdit
}

export function createCanvasComputedStyles(
  doc: Document,
  i18n: I18n | undefined,
  translate: (key: string, zh: string, en: string) => string,
  options: {
    canEdit(action: LayoutAction): boolean
    edit(property: string, target: PropertyEdit): void
  },
) {
  const t = (key: keyof typeof captions) => {
    const [zh, en] = captions[key]
    return translate('computed_' + key, zh, en)
  }
  const element = doc.createElement('div')
  element.className = 'sigil-computed-styles'
  element.hidden = true
  const controls = doc.createElement('div')
  controls.className = 'sigil-computed-style-controls'
  const searchLabel = doc.createElement('label')
  const searchName = doc.createElement('span')
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  searchLabel.append(searchName, search)
  const groupLabel = doc.createElement('label')
  const groupName = doc.createElement('span')
  const select = doc.createElement('select')
  const choices = (['all', ...computedStyleGroups] as const).map((group) => {
    const option = doc.createElement('option')
    option.value = group
    select.append(option)
    return { group, option }
  })
  groupLabel.append(groupName, select)
  controls.append(searchLabel, groupLabel)
  const count = doc.createElement('p')
  count.setAttribute('role', 'status')
  const results = doc.createElement('ul')
  results.className = 'sigil-computed-style-list'
  const feedback = doc.createElement('p')
  feedback.className = 'sigil-computed-style-feedback'
  feedback.setAttribute('role', 'status')
  element.append(controls, count, results, feedback)

  let entries: Entry[] | undefined
  let lastRender = ''
  let copyAttempt = 0

  function row(entry: Entry) {
    const { property, value, authored, source, edit } = entry
    const item = doc.createElement('li')
    const detail = doc.createElement('div')
    const name = doc.createElement('code')
    name.className = 'sigil-computed-style-property'
    name.textContent = property
    detail.append(name, valueLine(t('rendered'), value || '—'))
    if (authored !== undefined && source)
      detail.append(valueLine(t('authored').replace('{device}', source), authored))
    item.append(detail)
    const actions = doc.createElement('div')
    actions.className = 'sigil-computed-style-actions'
    if (edit) {
      const editButton = doc.createElement('button')
      editButton.type = 'button'
      editButton.textContent = t('edit')
      editButton.dataset.property = property
      editButton.dataset.command = 'edit'
      editButton.setAttribute(
        'aria-label',
        t('editProperty').replace('{property}', () => property),
      )
      editButton.addEventListener('click', () => {
        copyAttempt++
        feedback.textContent = ''
        options.edit(property, edit)
      })
      actions.append(editButton)
    }
    if (value) {
      const copy = doc.createElement('button')
      copy.type = 'button'
      copy.textContent = t('copy')
      copy.dataset.property = property
      copy.dataset.command = 'copy'
      copy.setAttribute(
        'aria-label',
        t('copyValue').replace('{property}', () => property),
      )
      copy.addEventListener('click', async () => {
        const attempt = ++copyAttempt
        const copied = await copyPlainText(doc, `${property}: ${value};`)
        if (attempt !== copyAttempt || element.hidden || !element.isConnected) return
        feedback.textContent = copied
          ? t('copied').replace('{property}', () => property)
          : t('copyFailed')
      })
      actions.append(copy)
    }
    if (actions.childElementCount) item.append(actions)
    return item
  }

  function valueLine(label: string, value: string) {
    const line = doc.createElement('p')
    const name = doc.createElement('small')
    name.textContent = label
    const code = doc.createElement('code')
    code.textContent = value
    line.append(name, code)
    return line
  }

  function render() {
    const terms = search.value.normalize('NFKC').toLowerCase().trim().split(/\s+/u).filter(Boolean)
    const matching = entries?.filter(({ group, property, value, authored }) => {
      if (select.value !== 'all' && select.value !== group) return false
      const haystack = [property, property.replaceAll('-', ' '), value, authored]
        .join(' ')
        .normalize('NFKC')
        .toLowerCase()
      return terms.every((term) => haystack.includes(term))
    })
    searchName.textContent = t('search')
    groupName.textContent = t('category')
    for (const { group, option } of choices) {
      option.textContent = t(group)
      option.hidden = option.disabled =
        group === 'other' && !entries?.some((entry) => entry.group === group)
    }
    results.setAttribute('aria-label', t('rendered'))
    const resultCount = matching?.length
    let message = t('missing')
    if (resultCount === 0) message = t('empty')
    else if (resultCount === 1) message = t('one')
    else if (resultCount !== undefined) message = t('count').replace('{count}', String(resultCount))
    if (count.textContent !== message) count.textContent = message
    const signature = JSON.stringify([
      t('rendered'),
      t('authored'),
      t('copyValue'),
      t('editProperty'),
      matching,
    ])
    if (signature === lastRender) return
    lastRender = signature
    const focused = doc.activeElement
    const property = results.contains(focused) ? focused?.getAttribute('data-property') : undefined
    const command = focused?.getAttribute('data-command')
    const scrollTop = results.scrollTop
    results.replaceChildren(...(matching?.map(row) ?? []))
    results.hidden = !matching?.length
    results.scrollTop = scrollTop
    if (property) {
      ;(propertyButton(property, command) ?? search).focus({ preventScroll: true })
    }
  }

  function propertyButton(property: string, command?: string | null) {
    return [...results.querySelectorAll('button')].find(
      (button) => button.dataset.property === property && button.dataset.command === command,
    )
  }

  function changeFilter() {
    copyAttempt++
    feedback.textContent = ''
    results.scrollTop = 0
    render()
  }
  search.addEventListener('input', changeFilter)
  select.addEventListener('change', changeFilter)

  return {
    element,
    focusEdit(property: string, unavailable = false) {
      const button = propertyButton(property, 'edit')
      ;(button ?? search).focus({ preventScroll: true })
      button?.scrollIntoView({ block: 'nearest' })
      if (unavailable) feedback.textContent = t('editFailed')
    },
    update(
      computed: CSSStyleDeclaration | undefined,
      node: ComponentNode,
      device: ResponsiveDevice,
    ) {
      const authored = getEffectiveStyle(node, device)
      const available = new Map<LayoutAction, boolean>()
      entries =
        computed &&
        computedStyleProperties(Object.keys(authored)).map((property) => {
          const source = getStyleSource(node, device, property)
          const edit = propertyEdits.get(property)
          if (edit && !available.has(edit.action))
            available.set(edit.action, options.canEdit(edit.action))
          return {
            property,
            group: computedStyleGroup(property),
            value: computed.getPropertyValue(property).trim(),
            authored: source ? authored[property] : undefined,
            source: source ? deviceLabel(source, i18n) : undefined,
            edit: edit && available.get(edit.action) ? edit : undefined,
          }
        })
      if (select.value === 'other' && !entries?.some((entry) => entry.group === 'other'))
        select.value = 'all'
      render()
    },
  }
}
