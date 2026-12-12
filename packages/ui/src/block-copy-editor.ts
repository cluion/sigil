import {
  createTypeRegistry,
  type ComponentNode,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import { pageDevices } from './component-path.js'
import { uiText } from './i18n.js'
import { layerKindForTag } from './layer-kind.js'
import { normalizeSearchText } from './search-excerpt.js'
import { visitPageText, type PageTextSearchOptions } from './page-text-search.js'

const pageSize = 8
const sourceLimit = 30
const native = createTypeRegistry()
type Field = {
  node: ComponentNode
  text: string
  role?: string
  visibleOn: readonly ResponsiveDevice[]
}
type Control = {
  field: Field
  element: HTMLElement
  caption: HTMLElement
  input: HTMLTextAreaElement
  locate?: HTMLButtonElement
  source?: {
    caption: HTMLElement
    select: HTMLSelectElement
    placeholder: HTMLOptionElement
    truncated: boolean
    sync(): void
  }
}

export interface BlockCopyDraft {
  original: ComponentNode
  edits: ReadonlyMap<string, string>
}

const copy = {
  title: ['這次插入的文案', 'Copy for this insertion'],
  replacementTitle: ['這次替換的文案', 'Copy for this replacement'],
  duplicateTitle: ['這次副本的文案', 'Text for this copy'],
  search: ['搜尋文案欄位', 'Find text fields'],
  sourceSearch: ['搜尋原區塊文字', 'Find original text'],
  copyMatches: ['沿用可配對的原文', 'Copy matching text'],
  source: ['從原區塊帶入', 'Copy from original'],
  pick: ['選擇原文', 'Choose original text'],
  narrow: ['請用搜尋縮小原文範圍。', 'Search to narrow the original text choices.'],
  copied: ['已帶入 {count} 個欄位。', 'Copied to {count} fields.'],
  copiedOne: ['已帶入 1 個欄位。', 'Copied to 1 field.'],
  empty: ['找不到符合的文案欄位。', 'No matching text fields.'],
  reset: ['還原範本文字', 'Reset to template text'],
  resetOriginal: ['還原原始文案', 'Reset to original text'],
  resetShort: ['還原文案', 'Reset text'],
  more: ['顯示更多文案', 'Show more text fields'],
  locate: ['定位預覽', 'Locate'],
  locateNamed: ['在預覽定位「{field}」', 'Locate “{field}” in preview'],
} as const

export const blockCopyEditorStyles = `
.sigil-block-preview-dialog .sigil-block-copy-toggle {border-color:var(--bp-line);}
.sigil-block-preview-dialog .sigil-block-copy-toggle[aria-expanded=true] {border-color:currentColor;background:var(--bp-soft);color:var(--bp-accent);}
.sigil-block-preview-content {min-inline-size:0;}
.sigil-block-preview-content[data-copy-open] {display:grid;gap:12px;align-items:start;margin-block-end:12px;}
.sigil-block-copy-previews {min-inline-size:0;}
.sigil-block-copy-location:not([hidden]) {display:flex;align-items:center;flex-wrap:wrap;justify-content:space-between;
  position:sticky;inset-block-start:0;z-index:3;gap:4px 8px;padding:4px;margin-block-end:6px;
  background:var(--bp-bg);border:1px solid var(--bp-line);border-radius:6px;}
.sigil-block-copy-location p {flex:1 1 8rem;min-inline-size:0;margin:0;overflow-wrap:anywhere;}
.sigil-block-preview-dialog .sigil-block-copy-location button {border-color:var(--bp-line);padding-inline:8px;}
.sigil-block-copy-editor {min-inline-size:0;border:1px solid var(--bp-line);border-radius:7px;background:var(--bp-soft);}
.sigil-block-copy-editor header {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:4px 8px;padding:6px 10px;}
.sigil-block-copy-editor h3 {font-size:1rem;margin:0;}
.sigil-block-copy-editor[data-replacement-copy] h3 {flex:1 1 100%;}
.sigil-block-copy-status {margin:0 10px;color:var(--bp-muted);}
.sigil-block-preview-dialog .sigil-block-copy-editor button {border-color:var(--bp-line);background:var(--bp-bg);padding-inline:8px;}
.sigil-block-copy-editor label {display:grid;gap:4px;min-inline-size:0;overflow-wrap:anywhere;font-weight:550;}
.sigil-block-copy-editor > label {margin:0 10px 8px;}
.sigil-block-copy-editor :is(input,textarea,select) {width:100%;box-sizing:border-box;min-inline-size:0;min-block-size:44px;
  padding:7px 8px;color:var(--bp-text);background:var(--bp-bg);border:1px solid var(--bp-line);border-radius:5px;font:inherit;font-size:16px;font-weight:400;}
.sigil-block-copy-editor textarea {resize:vertical;}
.sigil-block-copy-editor :is(input,textarea,select):focus-visible {outline:2px solid var(--bp-accent);outline-offset:-2px;}
.sigil-block-copy-field {display:grid;gap:6px;min-inline-size:0;}
.sigil-block-copy-field-head {display:flex;align-items:center;justify-content:space-between;gap:6px;}
.sigil-block-copy-field-head button {flex:none;}
.sigil-block-copy-field > .sigil-block-copy-source {font-weight:400;color:var(--bp-muted);}
.sigil-block-copy-source {position:relative;}
.sigil-block-copy-source::after {content:'';pointer-events:none;position:absolute;inset-inline-end:13px;inset-block-end:20px;
  width:6px;height:6px;border-right:2px solid var(--bp-muted);border-bottom:2px solid var(--bp-muted);transform:rotate(45deg);}
.sigil-block-copy-fields {display:grid;gap:8px;overflow:auto;overscroll-behavior:contain;padding:4px 10px 10px;
  max-block-size:clamp(130px,43dvh,390px);}
.sigil-block-copy-fields p {margin:0;color:var(--bp-muted);}
.sigil-block-copy-fields button {justify-self:start;}
.sigil-block-preview-content[data-copy-open] .sigil-block-preview-frame-host {margin-inline:0;}
@container sigil-block-preview (min-width:720px) {
  .sigil-block-preview-content[data-copy-open] {grid-template-columns:minmax(230px, .85fr) minmax(0,1.4fr);}
  .sigil-block-preview-content[data-copy-open] .sigil-block-preview-frame-host {
    --sigil-block-preview-height:clamp(200px,54dvh,520px);
  }
}
@container sigil-block-preview (max-width:719px) {
  .sigil-block-copy-fields {max-block-size:clamp(115px,29dvh,230px);}
  .sigil-block-copy-editor[data-replacement-copy] .sigil-block-copy-fields {max-block-size:clamp(140px,23.5dvh,190px);}
  .sigil-block-preview-content[data-copy-open] .sigil-block-preview-frame-host {
    --sigil-block-preview-height:clamp(125px,25dvh,240px);
  }
}
`

export function readBlockCopyFields(root: ComponentNode, options: PageTextSearchOptions): Field[] {
  const fields: Field[] = []
  const registry = options.registry ?? native
  visitPageText(root, { ...options, devices: pageDevices }, (node, text, locked, visibleOn) => {
    if (locked || node.children?.length || node.contentsSource || !text.trim()) return
    const tag = (node.tagName ?? registry.get(node.type)?.tagName ?? '').toLowerCase()
    const kind = layerKindForTag(node, tag)
    const role =
      kind === 'heading' || kind === 'link' || kind === 'button'
        ? kind
        : kind === 'text' || tag === 'li'
          ? tag
          : undefined
    fields.push({ node, text, role, visibleOn })
  })
  return fields
}

function fieldsByRole(fields: readonly Field[]) {
  const groups = new Map<string, Field[]>()
  for (const field of fields) {
    if (!field.role) continue
    const items = groups.get(field.role) ?? []
    items.push(field)
    groups.set(field.role, items)
  }
  return groups
}

function sharesDevice(target: Field, source: Field) {
  return source.visibleOn.some((device) => target.visibleOn.includes(device))
}

export function projectBlockCopy(root: ComponentNode, edits: ReadonlyMap<string, string>) {
  if (!edits.size) return root
  function project(node: ComponentNode): ComponentNode {
    const content = edits.get(node.id)
    if (content !== undefined) return { ...node, content }
    const children = node.children?.map(project)
    return children?.some((child, index) => child !== node.children![index])
      ? { ...node, children }
      : node
  }
  return project(root)
}

export function createBlockCopyEditor(
  doc: Document,
  id: string,
  i18n: I18n | undefined,
  onChange?: (control?: HTMLElement) => void,
  options?: { duplicate?: boolean; onLocate?(id: string, name: string): void },
) {
  const element = doc.createElement('section')
  element.id = id
  element.className = 'sigil-block-copy-editor'
  element.hidden = true
  const header = doc.createElement('header')
  const title = doc.createElement('h3')
  title.id = id + '-title'
  element.setAttribute('aria-labelledby', title.id)
  const reset = doc.createElement('button')
  reset.type = 'button'
  const copyMatches = doc.createElement('button')
  copyMatches.type = 'button'
  copyMatches.hidden = true
  header.append(title, copyMatches, reset)
  const searchLabel = doc.createElement('label')
  const searchCaption = doc.createElement('span')
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  searchLabel.append(searchCaption, search)
  const sourceSearchLabel = doc.createElement('label')
  sourceSearchLabel.hidden = true
  const sourceSearchCaption = doc.createElement('span')
  const sourceSearch = doc.createElement('input')
  sourceSearch.type = 'search'
  sourceSearch.autocomplete = 'off'
  sourceSearchLabel.append(sourceSearchCaption, sourceSearch)
  const status = doc.createElement('p')
  status.className = 'sigil-block-copy-status'
  status.setAttribute('role', 'status')
  status.hidden = true
  const list = doc.createElement('div')
  list.className = 'sigil-block-copy-fields'
  const message = doc.createElement('p')
  const more = doc.createElement('button')
  more.type = 'button'
  element.append(header, searchLabel, sourceSearchLabel, status, list)
  let fields: readonly Field[] = []
  let edits = new Map<string, string>()
  let replacementMode = false
  let fromTemplate = true
  let sourceGroups = new Map<string, Field[]>()
  let matches: { target: Field; source: Field }[] = []
  let copied = 0
  let count = pageSize
  let controls: Control[] = []
  let names = new Map<Field, string>()
  let displayedLocale: string | undefined

  function locale() {
    return (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  }

  function t(key: keyof typeof copy) {
    return uiText(i18n, 'block_copy.' + key, copy[key][/^en(?:-|$)/i.test(locale()) ? 1 : 0])
  }

  function fieldName(field: Field) {
    return componentDisplayName(field.node, { i18n })
  }

  function value(field: Field) {
    return edits.get(field.node.id) ?? field.text
  }

  function write(field: Field, text: string) {
    if (text === field.text) edits.delete(field.node.id)
    else edits.set(field.node.id, text)
  }

  function refreshActions() {
    reset.disabled = !edits.size
    copyMatches.disabled = !matches.some(({ target }) => !edits.has(target.node.id))
    status.hidden = copied === 0
    const message = copied
      ? t(copied === 1 ? 'copiedOne' : 'copied').replace('{count}', String(copied))
      : ''
    if (status.textContent !== message) status.textContent = message
  }

  function refresh() {
    if (displayedLocale !== locale()) {
      displayedLocale = locale()
      const grouped = new Map<string, Field[]>()
      for (const field of fields) {
        const name = fieldName(field)
        const group = grouped.get(name) ?? []
        group.push(field)
        grouped.set(name, group)
      }
      names = new Map()
      for (const [name, group] of grouped) {
        group.forEach((field, index) => {
          const fragment = field.text.trim().replace(/\s+/gu, ' ')
          const excerpt = fragment.length > 42 ? fragment.slice(0, 41) + '…' : fragment
          const label = group.length === 1 ? name : name + ' (' + (index + 1) + ')'
          names.set(field, group.length > 1 && name !== excerpt ? label + ' · ' + excerpt : label)
        })
      }
    }
    title.textContent = t(
      replacementMode ? 'replacementTitle' : options?.duplicate ? 'duplicateTitle' : 'title',
    )
    const resetLabel = t(options?.duplicate || !fromTemplate ? 'resetOriginal' : 'reset')
    reset.textContent = replacementMode ? t('resetShort') : resetLabel
    reset.setAttribute('aria-label', resetLabel)
    copyMatches.textContent = t('copyMatches')
    copyMatches.hidden = !matches.length
    searchLabel.hidden = fields.length <= pageSize
    searchCaption.textContent = t('search')
    sourceSearchCaption.textContent = t('sourceSearch')
    more.textContent = t('more')
    message.textContent = t('empty')
    for (const { field, caption, locate, source } of controls) {
      const name = names.get(field) ?? ''
      caption.textContent = name
      if (locate) {
        locate.textContent = t('locate')
        locate.setAttribute(
          'aria-label',
          t('locateNamed').replace('{field}', () => name),
        )
      }
      if (source) {
        source.caption.textContent = t('source')
        source.select.setAttribute('aria-label', [t('source'), name].join(' · '))
        source.placeholder.textContent = t(source.truncated ? 'narrow' : 'pick')
      }
    }
    refreshActions()
  }

  function reuseControl(target: Field, input: HTMLTextAreaElement, fieldElement: HTMLElement) {
    const candidates = target.role && sourceGroups.get(target.role)
    if (!candidates) return
    const phrase = normalizeSearchText(sourceSearch.value)
    const from = new Map<string, Field>()
    let truncated = false
    for (const candidate of candidates) {
      if (
        !sharesDevice(target, candidate) ||
        from.has(candidate.text) ||
        (phrase &&
          !normalizeSearchText([fieldName(candidate), candidate.text].join(' ')).includes(phrase))
      )
        continue
      if (from.size >= sourceLimit) {
        truncated = true
        break
      }
      from.set(candidate.text, candidate)
    }
    if (!from.size) return
    const label = doc.createElement('label')
    label.className = 'sigil-block-copy-source'
    const caption = doc.createElement('span')
    const select = doc.createElement('select')
    const placeholder = doc.createElement('option')
    placeholder.value = ''
    select.append(placeholder)
    const entries = [...from.values()]
    entries.forEach((source, index) => {
      const option = doc.createElement('option')
      option.value = String(index)
      const text = source.text.trim().replace(/\s+/gu, ' ')
      const excerpt = text.length > 85 ? text.slice(0, 84) + '…' : text
      option.textContent = source.node.name ? [source.node.name, excerpt].join(' · ') : excerpt
      select.append(option)
    })
    function sync() {
      const index = entries.findIndex((source) => source.text === input.value)
      select.value = index < 0 ? '' : String(index)
    }
    select.addEventListener('change', () => {
      if (!select.value) return
      const source = entries[Number(select.value)]
      if (source) {
        input.value = source.text
        write(target, source.text)
        copied = 1
        refreshActions()
        select.scrollIntoView({ block: 'nearest' })
        onChange?.(select)
      }
    })
    sync()
    label.append(caption, select)
    fieldElement.append(label)
    return { caption, select, placeholder, truncated, sync }
  }

  function renderFields() {
    const phrase = normalizeSearchText(search.value)
    const matches = !phrase
      ? fields
      : fields.filter((field) =>
          normalizeSearchText([fieldName(field), field.text, value(field)].join(' ')).includes(
            phrase,
          ),
        )
    controls = matches.slice(0, count).map((field, index) => {
      const fieldElement = doc.createElement('div')
      fieldElement.className = 'sigil-block-copy-field'
      const label = doc.createElement('label')
      const caption = doc.createElement('span')
      const input = doc.createElement('textarea')
      input.id = id + '-field-' + index
      label.htmlFor = input.id
      input.rows = 2
      input.value = value(field)
      label.append(caption)
      let locate: HTMLButtonElement | undefined
      if (options?.onLocate) {
        const head = doc.createElement('div')
        head.className = 'sigil-block-copy-field-head'
        locate = doc.createElement('button')
        locate.type = 'button'
        locate.addEventListener('click', () =>
          options.onLocate?.(field.node.id, caption.textContent ?? ''),
        )
        head.append(label, locate)
        fieldElement.append(head, input)
      } else {
        label.append(input)
        fieldElement.append(label)
      }
      const source = reuseControl(field, input, fieldElement)
      function setDraft() {
        write(field, input.value)
        source?.sync()
        copied = 0
        refreshActions()
        onChange?.()
      }
      input.addEventListener('input', (event) => {
        if (!(event as InputEvent).isComposing) setDraft()
      })
      input.addEventListener('compositionend', setDraft)
      return { field, element: fieldElement, caption, input, locate, source }
    })
    list.replaceChildren(...controls.map(({ element }) => element))
    if (!matches.length) list.append(message)
    else if (count < matches.length) list.append(more)
    refresh()
  }

  function focus(fieldId?: string) {
    const field =
      fieldId === undefined ? undefined : controls.find(({ field }) => field.node.id === fieldId)
    const first =
      !copyMatches.hidden && !copyMatches.disabled ? copyMatches : (controls[0]?.input ?? search)
    ;(field?.input ?? first).focus()
  }

  search.addEventListener('input', () => {
    count = pageSize
    renderFields()
    list.scrollTop = 0
  })
  sourceSearch.addEventListener('input', () => {
    count = pageSize
    renderFields()
    list.scrollTop = 0
  })
  copyMatches.addEventListener('click', () => {
    copied = 0
    for (const { target, source } of matches) {
      if (edits.has(target.node.id)) continue
      write(target, source.text)
      copied++
    }
    for (const { field, input, source } of controls) {
      input.value = value(field)
      source?.sync()
    }
    refreshActions()
    if (copyMatches.disabled) focus()
    onChange?.()
  })
  more.addEventListener('click', () => {
    const next = count
    count += pageSize
    renderFields()
    controls[next]?.input.focus()
  })
  reset.addEventListener('click', () => {
    edits.clear()
    copied = 0
    renderFields()
    focus()
    onChange?.()
  })
  return {
    element,
    load(
      next: readonly Field[],
      draft: Map<string, string>,
      context?: { source?: readonly Field[]; fromTemplate?: boolean },
    ) {
      fields = next
      edits = draft
      fromTemplate = context?.fromTemplate ?? true
      const source = context?.source
      replacementMode = source !== undefined
      element.toggleAttribute('data-replacement-copy', replacementMode)
      sourceGroups = fieldsByRole(source ?? [])
      const targets = fieldsByRole(fields)
      matches = []
      for (const [role, [target, more]] of targets) {
        const candidates = sourceGroups.get(role)
        const original = candidates?.[0]
        if (
          !more &&
          candidates?.length === 1 &&
          original &&
          target &&
          sharesDevice(target, original) &&
          target.text !== original.text
        )
          matches.push({ target, source: original })
      }
      sourceSearchLabel.hidden = ![...targets.keys()].some(
        (role) => (sourceGroups.get(role)?.length ?? 0) > sourceLimit,
      )
      sourceSearch.value = ''
      copied = 0
      displayedLocale = undefined
      search.value = ''
      count = pageSize
      renderFields()
      list.scrollTop = 0
    },
    refresh,
    focus,
  }
}
