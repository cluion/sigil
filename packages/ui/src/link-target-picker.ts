import type {
  ComponentNode,
  Engine,
  I18n,
  ReactiveI18n,
  ResponsiveDevice,
} from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { headingRank, layerSectionTitles } from './layer-section.js'
import { attribute, sectionHref } from './link-destination.js'
import type { PageLinkTargets } from './page-link-targets.js'
import { normalizeSearchText } from './search-excerpt.js'
import { deviceLabel } from './style-device.js'

type Choice = {
  id: string
  label: string
  context: string[]
  anchor?: string
  keywords: string
  disabled: boolean
  unavailableOn: readonly ResponsiveDevice[]
}

const reachabilityCopy = {
  reachable_only: ['只看各來源裝置都可見的區段', 'Only sections visible on all source devices'],
  section_hidden_on: ['{devices}隱藏', 'Hidden on {devices}'],
  current_hidden_on: ['目前區段在{devices}隱藏', 'The current section is hidden on {devices}'],
} as const

const reachabilityStyles = `
.sigil-link-target-reachable:not([hidden]) {
  align-items:center;display:flex;gap:8px;min-block-size:32px;cursor:pointer;
}
.sigil-link-target-reachable input {
  flex:none;margin:0;accent-color:var(--sigil-color-accent,#4f46e5);
}
@media (pointer:coarse), (max-width:480px) {
  .sigil-link-target-reachable:not([hidden]) {min-block-size:44px;}
}
`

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
          unavailableOn: available.unavailableOn(node.id),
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
  options: { i18n?: I18n; signal: AbortSignal; hideInvalid?: boolean; alwaysSearch?: boolean },
) {
  const doc = select.ownerDocument
  const t = (key: string, fallback: string) => uiText(options.i18n, 'link.' + key, fallback)
  function reachabilityText(key: keyof typeof reachabilityCopy) {
    const locale =
      (options.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return t(key, reachabilityCopy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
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
  const reachability = doc.createElement('label')
  reachability.className = 'sigil-link-target-reachable'
  const reachableOnly = doc.createElement('input')
  reachableOnly.type = 'checkbox'
  reachableOnly.dataset.linkTargetReachable = ''
  reachableOnly.setAttribute('aria-controls', select.id)
  const reachabilityCaption = doc.createTextNode('')
  reachability.append(reachableOnly, reachabilityCaption)
  const style = doc.createElement('style')
  style.textContent = reachabilityStyles
  const status = doc.createElement('p')
  status.className = 'sigil-muted'
  status.setAttribute('role', 'status')
  el.append(style, label, search, reachability, status)
  let choices: readonly Choice[] = []
  let searchable = false
  let selected = ''
  let hasMatches = false

  function describeDevices(devices: readonly ResponsiveDevice[]): string {
    return devices
      .map((device) => deviceLabel(device, options.i18n))
      .join(uiText(options.i18n, 'layers.device_separator', ', '))
  }

  function append(choices: readonly Choice[], fragment: DocumentFragment) {
    for (const item of choices) {
      const option = doc.createElement('option')
      option.value = item.id
      const restriction =
        !item.disabled && item.unavailableOn.length
          ? reachabilityText('section_hidden_on').replace('{devices}', () =>
              describeDevices(item.unavailableOn),
            )
          : ''
      option.textContent = [item.label, restriction].filter(Boolean).join(' · ')
      option.disabled = item.disabled
      fragment.append(option)
    }
  }

  function render() {
    const terms = normalizeSearchText(search.value).trim().split(/\s+/u).filter(Boolean)
    const candidates =
      !terms.length && !reachableOnly.checked
        ? choices
        : choices.filter(
            (choice) =>
              (!reachableOnly.checked || (!choice.disabled && !choice.unavailableOn.length)) &&
              terms.every((term) => choice.keywords.includes(term)),
          )
    hasMatches = candidates.some((choice) => !choice.disabled)
    const entries = doc.createDocumentFragment()
    const placeholder = doc.createElement('option')
    placeholder.value = ''
    placeholder.textContent = t('choose', '選擇區段…')
    entries.append(placeholder)
    const current = selected ? choices.find((choice) => choice.id === selected) : undefined
    const retainedCurrent = current && !candidates.includes(current)
    if (retainedCurrent) {
      append(
        [
          {
            ...current,
            label: t('current_section', '目前 · {name}').replace('{name}', () => current.label),
            unavailableOn: reachableOnly.checked ? [] : current.unavailableOn,
          },
        ],
        entries,
      )
    }
    append(candidates, entries)
    select.replaceChildren(entries)
    select.value = current?.id ?? ''
    reachability.hidden =
      !reachableOnly.checked &&
      !choices.some((choice) => !choice.disabled && choice.unavailableOn.length)
    label.hidden = search.hidden =
      !options.alwaysSearch && !searchable && !search.value && reachability.hidden
    el.hidden = search.hidden && reachability.hidden
    status.hidden = !terms.length && !reachableOnly.checked
    const count = candidates.length
      ? t('section_matches', '找到 {count} 個區段').replace('{count}', String(candidates.length))
      : t('no_matching_sections', '找不到符合的區段')
    const message =
      reachableOnly.checked && retainedCurrent && current.unavailableOn.length
        ? count +
          ' · ' +
          reachabilityText('current_hidden_on').replace('{devices}', () =>
            describeDevices(current.unavailableOn),
          )
        : count
    if (status.textContent !== message) status.textContent = message
  }

  search.addEventListener('input', render, { signal: options.signal })
  reachableOnly.addEventListener('change', render, { signal: options.signal })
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
    reachableOnly: () => reachableOnly.checked,
    setFilters(query: string, reachable: boolean) {
      search.value = query
      reachableOnly.checked = reachable
      render()
    },
    setTargets(root: ComponentNode, available: PageLinkTargets, exclude?: string) {
      const result = describeTargets(root, available, exclude, options.hideInvalid)
      choices = result.choices
      searchable = result.searchable
      render()
      return choices.length
    },
    setSelection(id: string, disabled: boolean) {
      reachableOnly.disabled = search.disabled = select.disabled = disabled
      if (selected === id) {
        select.value = id
        return
      }
      selected = id
      if (search.value || reachableOnly.checked) render()
      else select.value = selected
    },
    refreshLocale() {
      label.textContent = t('search_sections', '搜尋區段')
      reachabilityCaption.data = reachabilityText('reachable_only')
      render()
    },
  }
}

export function createLinkSectionPreviewAction(options: {
  mount: HTMLElement
  engine: Engine
  iframe: HTMLIFrameElement
  i18n?: I18n
  signal: AbortSignal
  picker: Pick<ReturnType<typeof createLinkTargetPicker>, 'getQuery' | 'reachableOnly'>
  getDevice?: () => ResponsiveDevice
  canChoose(): boolean
  readTargets(): { available: PageLinkTargets; exclude?: string; selected: string }
  choose(id: string): boolean
}) {
  const { mount, signal, i18n } = options
  const doc = mount.ownerDocument
  const button = doc.createElement('button')
  button.type = 'button'
  button.className = 'sigil-btn sigil-btn--ghost'
  button.setAttribute('aria-haspopup', 'dialog')
  const error = doc.createElement('p')
  error.className = 'sigil-muted'
  error.setAttribute('role', 'status')
  error.hidden = true
  mount.append(button, error)
  let close: ((restoreFocus?: boolean) => void) | undefined
  let pending = false

  const usable = () =>
    !signal.aborted &&
    button.isConnected &&
    !button.closest('[hidden],[inert],.sigil-app[data-mode=preview],.sigil-sdk[data-preview]') &&
    options.canChoose()
  function localized(key: string, zh: string, en: string) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, key, /^en(?:-|$)/i.test(locale) ? en : zh)
  }
  function refresh() {
    button.textContent = localized('link.preview_section', '預覽頁內區段', 'Preview page section')
    button.disabled = !options.canChoose()
  }

  button.addEventListener(
    'click',
    async () => {
      if (pending || close || !usable()) return
      pending = true
      error.hidden = true
      button.setAttribute('aria-busy', 'true')
      try {
        const { openLinkSectionPreview } = await import('./link-section-preview-dialog.js')
        if (!usable()) return
        close = openLinkSectionPreview({
          ...options,
          ...options.readTargets(),
          trigger: button,
          query: options.picker.getQuery(),
          reachableOnly: options.picker.reachableOnly(),
          canChoose: usable,
          onClose: () => {
            close = undefined
          },
        })
      } catch {
        if (!usable()) return
        error.textContent = localized(
          'link.preview_section_failed',
          '無法開啟區段預覽，請再試一次。',
          'Could not open the section preview. Try again.',
        )
        error.hidden = false
      } finally {
        pending = false
        button.removeAttribute('aria-busy')
      }
    },
    { signal },
  )
  signal.addEventListener('abort', () => close?.(false), { once: true })
  refresh()
  return { refresh }
}
