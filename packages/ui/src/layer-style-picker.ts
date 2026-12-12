import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import type { LayerStyleProperty } from './layer-style-catalog.js'
import { normalizeSearchText, searchExcerpt } from './search-excerpt.js'

const pageSize = 24
const captions = {
  title: ['依 CSS 篩選圖層', 'Filter layers by CSS'],
  properties: ['返回屬性', 'Back to properties'],
  searchProperties: ['搜尋 CSS 屬性', 'Search CSS properties'],
  searchValues: ['搜尋 CSS 值', 'Search CSS values'],
  propertyCount: ['{count} 個屬性', '{count} properties'],
  oneProperty: ['1 個屬性', '1 property'],
  valueCount: ['{count} 個值', '{count} values'],
  oneValue: ['1 個值', '1 value'],
  layers: ['{count} 個圖層', '{count} layers'],
  oneLayer: ['1 個圖層', '1 layer'],
  anyValue: ['不限宣告值', 'Any value'],
  empty: ['此範圍沒有 CSS 宣告。', 'No CSS declarations in this scope.'],
  noMatches: ['沒有符合搜尋的項目。', 'No matches.'],
  more: ['顯示更多', 'Show more'],
  cancel: ['取消', 'Cancel'],
} as const

function choiceEntry([label, count]: readonly [string, number]) {
  return { label, count, searchable: normalizeSearchText(label) }
}

const styles = `
.sigil-layer-style-picker[open] {
  box-sizing:border-box;inline-size:min(28rem,calc(100% - 24px));
  block-size:min(var(--picker-height,31rem),calc(100dvh - 24px));display:flex;flex-direction:column;
  gap:8px;padding:12px;overflow:hidden;
  border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:12px;
  background:var(--picker-surface);color:var(--picker-text);
  font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);box-shadow:0 16px 56px #0f172a35;
  --picker-surface:var(--sigil-color-surface,#fff);--picker-text:var(--sigil-color-text,#0f172a);
  --picker-muted:var(--sigil-color-muted,#475569);--picker-tint:var(--sigil-color-accent-soft,#eef2ff);
}
.sigil-layer-style-picker[data-few-choices] {--picker-height:22rem;}
.sigil-layer-style-picker.sigil-theme-dark {
  color-scheme:dark;--picker-surface:var(--sigil-color-surface,#1e293b);--picker-text:var(--sigil-color-text,#f1f5f9);
  --picker-muted:var(--sigil-color-muted,#cbd5e1);--picker-tint:var(--sigil-color-accent-soft,#334155);
}
.sigil-layer-style-picker::backdrop {background:#0f172a70;}
.sigil-layer-style-picker [hidden] {display:none;}
.sigil-layer-style-picker :is(h2,p,ul) {margin:0;overflow-wrap:anywhere;}
.sigil-layer-style-picker h2 {font-size:1.125rem;}
.sigil-layer-style-picker :is(header,.sigil-layer-style-picker-property) {
  display:flex;align-items:center;justify-content:space-between;gap:8px;
}
.sigil-layer-style-picker code {min-inline-size:0;overflow-wrap:anywhere;}
.sigil-layer-style-picker :is(button,input) {
  box-sizing:border-box;min-block-size:44px;padding:5px 10px;max-inline-size:100%;
  border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:6px;
  background:var(--picker-surface);color:inherit;font:inherit;overflow-wrap:anywhere;
}
.sigil-layer-style-picker input {inline-size:100%;font-size:16px;}
.sigil-layer-style-picker input::placeholder {color:var(--picker-muted);opacity:1;}
.sigil-layer-style-picker button {cursor:pointer;}
.sigil-layer-style-picker :is(button,input):focus-visible {
  outline:2px solid var(--sigil-color-focus,Highlight);outline-offset:-2px;
}
.sigil-layer-style-picker-results {min-block-size:0;overflow:auto;overscroll-behavior:contain;}
.sigil-layer-style-picker ul {padding:0;list-style:none;}
.sigil-layer-style-picker li + li {border-block-start:1px solid var(--sigil-color-border,#64748b);}
.sigil-layer-style-picker li > button,.sigil-layer-style-picker-any:not([hidden]) {
  display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:baseline;gap:8px;
  inline-size:100%;text-align:start;
}
.sigil-layer-style-picker li > button {border-color:transparent;}
.sigil-layer-style-picker button:hover {background:var(--picker-tint);}
.sigil-layer-style-picker :is([role=status],button small) {color:var(--picker-muted);}
.sigil-layer-style-picker-more {inline-size:100%;margin-block-start:4px;}
`

export function openLayerStylePicker({
  trigger,
  properties,
  i18n,
  apply,
  onClose,
}: {
  trigger: HTMLButtonElement
  properties: readonly LayerStyleProperty[]
  i18n?: I18n
  apply(property: string, value?: string): void
  onClose(): void
}): () => void {
  const doc = trigger.ownerDocument
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  const english = /^en(?:-|$)/i.test(locale)
  const text = (key: keyof typeof captions) =>
    uiText(i18n, 'layers.style_picker_' + key, captions[key][english ? 1 : 0])
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-layer-style-picker'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const head = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-layer-style-picker-' + createId()
  title.textContent = text('title')
  dialog.setAttribute('aria-labelledby', title.id)
  function button(label: string) {
    const el = doc.createElement('button')
    el.type = 'button'
    el.textContent = label
    return el
  }
  const cancel = button(text('cancel'))
  head.append(title, cancel)
  const propertyBar = doc.createElement('div')
  propertyBar.className = 'sigil-layer-style-picker-property'
  const propertyName = doc.createElement('code')
  const back = button(text('properties'))
  propertyBar.append(propertyName, back)
  const query = doc.createElement('input')
  query.type = 'search'
  query.autocomplete = 'off'
  query.spellcheck = false
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  status.setAttribute('aria-atomic', 'true')
  const viewport = doc.createElement('div')
  viewport.className = 'sigil-layer-style-picker-results'
  const list = doc.createElement('ul')
  const more = button(text('more'))
  more.className = 'sigil-layer-style-picker-more'
  viewport.append(list, more)
  const any = button('')
  any.className = 'sigil-layer-style-picker-any'
  dialog.append(head, propertyBar, query, status, any, viewport)
  const sheet = doc.createElement('style')
  sheet.textContent = styles

  const propertyEntries = properties.map(({ name, count }) => choiceEntry([name, count]))
  let entries = propertyEntries
  let property: LayerStyleProperty | undefined
  let priorQuery = ''
  let priorLimit = pageSize
  let limit = pageSize
  let choices: HTMLButtonElement[] = []
  let composing = false
  let closed = false

  function layerCount(count: number) {
    return count === 1 ? text('oneLayer') : text('layers').replace('{count}', String(count))
  }

  function render() {
    const terms = normalizeSearchText(query.value).split(' ').filter(Boolean)
    const matched = entries.filter(({ searchable }) =>
      terms.every((term) => searchable.includes(term)),
    )
    choices = []
    const rows = matched.slice(0, limit).map(({ label, count }) => {
      const row = doc.createElement('li')
      const choice = button('')
      choice.value = label
      choice.title = label
      const code = doc.createElement('code')
      code.textContent = searchExcerpt(label, [], true)
      const usage = doc.createElement('small')
      usage.textContent = layerCount(count)
      choice.append(code, usage)
      choice.addEventListener('click', () => choose(label))
      choices.push(choice)
      row.append(choice)
      return row
    })
    list.replaceChildren(...rows)
    more.hidden = matched.length <= limit
    const caption =
      matched.length === 1
        ? property
          ? 'oneValue'
          : 'oneProperty'
        : property
          ? 'valueCount'
          : 'propertyCount'
    status.textContent = matched.length
      ? text(caption).replace('{count}', String(matched.length))
      : text(entries.length ? 'noMatches' : 'empty')
  }

  function showStage() {
    dialog.toggleAttribute('data-few-choices', entries.length <= 3)
    propertyBar.hidden = any.hidden = !property
    query.placeholder = text(property ? 'searchValues' : 'searchProperties')
    query.setAttribute('aria-label', query.placeholder)
    if (property) {
      propertyName.textContent = property.name
      const usage = doc.createElement('small')
      usage.textContent = layerCount(property.count)
      any.replaceChildren(text('anyValue'), usage)
    }
    render()
    viewport.scrollTop = 0
    query.focus()
  }

  function choose(label: string) {
    if (composing || closed) return
    if (property) {
      finish(property.name, label)
      return
    }
    property = properties.find(({ name }) => name === label)
    if (!property) return
    entries = [...property.values]
      .sort(
        ([a, aCount], [b, bCount]) =>
          bCount - aCount || a.localeCompare(b, undefined, { numeric: true }),
      )
      .map(choiceEntry)
    priorQuery = query.value
    priorLimit = limit
    limit = pageSize
    query.value = ''
    showStage()
  }

  function showProperties() {
    const name = property?.name
    property = undefined
    entries = propertyEntries
    limit = priorLimit
    query.value = priorQuery
    showStage()
    choices.find((option) => option.value === name)?.focus()
  }

  function finish(name?: string, value?: string) {
    if (closed) return
    closed = true
    dialog.close()
    dialog.remove()
    sheet.remove()
    onClose()
    if (name !== undefined) apply(name, value)
    else if (trigger.isConnected && !trigger.closest('[hidden],[inert]')) trigger.focus()
  }

  cancel.addEventListener('click', () => finish())
  back.addEventListener('click', showProperties)
  any.addEventListener('click', () => {
    if (property && !composing) finish(property.name)
  })
  more.addEventListener('click', () => {
    const index = limit
    limit += pageSize
    render()
    choices[index]?.focus()
  })
  query.addEventListener('input', () => {
    if (composing) return
    limit = pageSize
    render()
    viewport.scrollTop = 0
  })
  query.addEventListener('compositionstart', () => (composing = true))
  query.addEventListener('compositionend', () => {
    composing = false
    limit = pageSize
    render()
    viewport.scrollTop = 0
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (composing) return
    if (property) showProperties()
    else finish()
  })
  dialog.addEventListener('keydown', (event) => {
    if (composing || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return
    const anchor = doc.activeElement
    const index = choices.indexOf(anchor as HTMLButtonElement)
    if (anchor !== query && index < 0) return
    if (event.key === 'ArrowDown')
      (choices[index + 1] ?? (!more.hidden ? more : undefined))?.focus()
    else if (event.key === 'ArrowUp' && index >= 0) (choices[index - 1] ?? query).focus()
    else if (event.key === 'Enter' && anchor === query) choices[0]?.click()
    else return
    event.preventDefault()
  })
  doc.body.append(sheet, dialog)
  dialog.showModal()
  showStage()
  return () => finish()
}
