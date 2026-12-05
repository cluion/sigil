import type { ComponentNode, I18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { headingRank, layerSectionTitles } from './layer-section.js'
import { attribute, sectionHref } from './link-destination.js'
import type { PageLinkTargets } from './page-link-targets.js'
import { normalizeSearchText } from './search-excerpt.js'

type Choice = {
  id: string
  label: string
  context: string[]
  anchor?: string
  keywords: string
  disabled: boolean
}

function sameLabels(choices: readonly Choice[]): Choice[][] {
  const groups = new Map<string, Choice[]>()
  for (const choice of choices) {
    const key = normalizeSearchText(choice.label)
    const peers = groups.get(key)
    if (peers) peers.push(choice)
    else groups.set(key, [choice])
  }
  return [...groups.values()].filter((peers) => peers.length > 1)
}

function describeTargets(
  root: ComponentNode,
  available: PageLinkTargets,
  exclude?: string,
  hideInvalid?: boolean,
) {
  const targets = new Set(available.targets.filter((target) => target.id !== exclude))
  const choices: Choice[] = []
  if (!targets.size) return { choices, searchable: false }
  const { sections, headingTitles } = available
  function collect(node: ComponentNode, parents: string[]) {
    const name = node.name?.trim() || attribute(node, 'aria-label')?.trim()
    if (targets.has(node)) {
      const anchor = attribute(node, 'id')
      const heading = headingTitles.get(node.id)
      const title = heading || name || node.content?.trim() || anchor || node.id
      const rank = heading && headingRank(node)
      const label = rank ? 'H' + rank + ' · ' + title : title
      const context = [
        ...new Set([...parents, ...layerSectionTitles(sections.get(node.id))]),
      ].filter((parent) => normalizeSearchText(parent) !== normalizeSearchText(title))
      const href = anchor && sectionHref(anchor, available.hasTarget)
      const disabled = !!anchor && !href
      if (!disabled || !hideInvalid)
        choices.push({
          id: node.id,
          label,
          context,
          anchor,
          keywords: normalizeSearchText([label, ...context, anchor, href, node.content].join(' ')),
          disabled,
        })
    }
    if (!node.children?.length) return
    const next = name ? [...parents, name] : parents
    for (const child of node.children) collect(child, next)
  }
  collect(root, [])

  const duplicates = sameLabels(choices)
  for (const peers of duplicates) {
    const occurrences = new Map<string, number>()
    for (const choice of peers) {
      for (const detail of new Set(choice.context.map(normalizeSearchText)))
        occurrences.set(detail, (occurrences.get(detail) ?? 0) + 1)
    }
    for (const choice of peers) {
      const distinct = [...choice.context]
        .reverse()
        .find((detail) => occurrences.get(normalizeSearchText(detail)) === 1)
      const context = distinct ?? choice.context.slice(-2).join(' › ')
      if (context) choice.label = context + ' › ' + choice.label
    }
  }
  for (const peers of sameLabels(choices)) {
    for (const choice of peers) if (choice.anchor) choice.label += ' · #' + choice.anchor
  }
  for (const peers of sameLabels(choices))
    peers.forEach((choice, i) => {
      choice.label += ` (${i + 1}/${peers.length})`
    })
  return { choices, searchable: choices.length >= 8 || !!duplicates.length }
}

export function createLinkTargetPicker(
  select: HTMLSelectElement,
  options: { i18n?: I18n; signal: AbortSignal; hideInvalid?: boolean },
) {
  const doc = select.ownerDocument
  const t = (key: string, fallback: string) => uiText(options.i18n, 'link.' + key, fallback)
  const el = doc.createElement('div')
  el.className = 'sigil-link-target-filter'
  const label = doc.createElement('label')
  label.className = 'sigil-field-label'
  const search = doc.createElement('input')
  search.className = 'sigil-input'
  search.type = 'search'
  search.dataset.linkTargetQuery = ''
  search.autocomplete = 'off'
  search.id = select.id + '-search'
  search.setAttribute('aria-controls', select.id)
  label.htmlFor = search.id
  const status = doc.createElement('p')
  status.className = 'sigil-muted'
  status.setAttribute('role', 'status')
  el.append(label, search, status)
  let choices: readonly Choice[] = []
  let searchable = false
  let selected = ''
  let hasMatches = false

  function append(choices: readonly Choice[], fragment: DocumentFragment) {
    for (const item of choices) {
      const option = doc.createElement('option')
      option.value = item.id
      option.textContent = item.label
      option.disabled = item.disabled
      fragment.append(option)
    }
  }

  function render() {
    const terms = normalizeSearchText(search.value).trim().split(/\s+/u).filter(Boolean)
    const visible = !terms.length
      ? choices
      : choices.filter((choice) => terms.every((term) => choice.keywords.includes(term)))
    hasMatches = visible.some((choice) => !choice.disabled)
    const entries = doc.createDocumentFragment()
    const placeholder = doc.createElement('option')
    placeholder.value = ''
    placeholder.textContent = t('choose', '選擇區段…')
    entries.append(placeholder)
    const current = selected ? choices.find((choice) => choice.id === selected) : undefined
    if (current && !visible.includes(current)) {
      append(
        [
          {
            ...current,
            label: t('current_section', '目前 · {name}').replace('{name}', () => current.label),
          },
        ],
        entries,
      )
    }
    append(visible, entries)
    select.replaceChildren(entries)
    select.value = current?.id ?? ''
    el.hidden = !searchable && !search.value
    status.hidden = !terms.length
    const message = visible.length
      ? t('section_matches', '找到 {count} 個區段').replace('{count}', String(visible.length))
      : t('no_matching_sections', '找不到符合的區段')
    if (status.textContent !== message) status.textContent = message
  }

  search.addEventListener('input', render, { signal: options.signal })
  search.addEventListener(
    'keydown',
    (event) => {
      if (event.isComposing || event.keyCode === 229) return
      if (event.key === 'Escape' && search.value) {
        event.preventDefault()
        event.stopPropagation()
        search.value = ''
        render()
        if (el.hidden && !select.disabled) select.focus({ preventScroll: true })
      } else if (event.key === 'Enter' || event.key === 'ArrowDown') {
        event.preventDefault()
        if (hasMatches && !select.disabled) select.focus({ preventScroll: true })
      }
    },
    { signal: options.signal },
  )

  return {
    el,
    getQuery: () => search.value,
    setTargets(root: ComponentNode, available: PageLinkTargets, exclude?: string) {
      const result = describeTargets(root, available, exclude, options.hideInvalid)
      choices = result.choices
      searchable = result.searchable
      render()
      return choices.length
    },
    setSelection(id: string, disabled: boolean) {
      search.disabled = select.disabled = disabled
      if (selected === id) {
        select.value = id
        return
      }
      selected = id
      if (search.value) render()
      else select.value = selected
    },
    refreshLocale() {
      label.textContent = t('search_sections', '搜尋區段')
      render()
    },
  }
}
