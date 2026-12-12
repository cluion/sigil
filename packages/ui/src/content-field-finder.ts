import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { nativeFormControlLabel, type NativeFormControl } from './preview-form-validation.js'
import { normalizeSearchText } from './search-excerpt.js'

const controlSelector = 'input:not([type=hidden]):not([type=file]),textarea,select,button'
const labels = {
  title: ['尋找內容設定', 'Find content settings'],
  placeholder: ['欄位或操作名稱', 'Field or action name'],
  empty: ['找不到符合的內容設定。', 'No matching content settings.'],
  unavailable: [
    '這個元件目前沒有可定位的內容設定。',
    'This component has no content settings to locate.',
  ],
  go: ['定位「{name}」', 'Go to {name}'],
} as const

const styles = `
.sigil-content-field-finder {min-inline-size:0;margin-block-end:8px;}
.sigil-content-field-finder[hidden] {display:none;}
.sigil-content-field-finder summary {
  min-block-size:36px;align-content:center;padding-inline:8px;cursor:pointer;
  border:1px solid var(--sigil-color-border,var(--chrome-line,#cbd5e1));border-radius:6px;
}
.sigil-content-field-finder[open] > summary {background:var(--sigil-color-surface-2,var(--chrome-tint,#eef2ff));}
.sigil-content-field-finder input {
  display:block;box-sizing:border-box;inline-size:100%;min-block-size:40px;
  font:inherit;font-size:16px;margin-block:6px;
}
.sigil-content-field-finder ul {
  list-style:none;padding:0;margin:4px 0;max-block-size:min(34dvh,13rem);overflow:auto;
}
.sigil-content-field-finder ul:empty,.sigil-content-field-finder p:empty {display:none;}
.sigil-content-field-finder p {margin:4px 0;font-size:.875em;color:var(--sigil-color-muted,var(--chrome-muted,#475569));}
.sigil-content-field-finder button {
  box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:6px;
  inline-size:100%;min-block-size:36px;padding:6px 8px;
  text-align:start;white-space:normal;overflow-wrap:anywhere;
}
.sigil-content-field-finder button::after {content:'›' / '';flex:none;font-size:1.2em;line-height:1;}
.sigil-content-field-finder button:dir(rtl)::after {transform:rotate(180deg);}
.sigil-content-field-finder :is(summary,input,button):focus-visible {
  outline:2px solid var(--sigil-color-focus,var(--chrome-accent,#4f46e5));outline-offset:-2px;
}
@media (pointer:coarse),(max-width:480px) {
  .sigil-content-field-finder :is(summary,input,button) {min-block-size:44px;}
}
`

export function createContentFieldFinder(doc: Document, i18n?: I18n) {
  const element = doc.createElement('details')
  element.className = 'sigil-content-field-finder'
  const style = doc.createElement('style')
  style.textContent = styles
  const trigger = doc.createElement('summary')
  const query = doc.createElement('input')
  query.type = 'search'
  query.className = 'sigil-input'
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const results = doc.createElement('ul')
  results.id = 'sigil-content-field-results-' + createId()
  query.setAttribute('aria-controls', results.id)
  element.append(trigger, style, query, status, results)

  let selection: string | undefined
  let scope: readonly Element[] = []

  function t(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'content_field_finder.' + key,
      labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }

  function available(control: NativeFormControl, root: Element) {
    const hidden = control.closest('[hidden],[inert],[aria-hidden=true],dialog:not([open])')
    return !control.matches(':disabled,[readonly],[aria-disabled=true]') && !root.contains(hidden)
  }

  function entries() {
    const fields: { control: NativeFormControl; label: string }[] = []
    for (const root of scope) {
      const controls = Array.from(root.querySelectorAll<NativeFormControl>(controlSelector))
      if (root.matches(controlSelector)) controls.unshift(root as NativeFormControl)
      for (const control of controls) {
        if (!available(control, root)) continue
        const label =
          nativeFormControlLabel(control) ||
          (control.localName === 'button' ? control.textContent?.trim() : '')
        if (label) fields.push({ control, label })
      }
    }
    return fields
  }

  function clear() {
    element.open = false
    query.value = ''
    results.replaceChildren()
    status.textContent = ''
  }

  function reveal(control: NativeFormControl) {
    const root = scope.find((root) => root.contains(control))
    if (!root || !control.isConnected || !available(control, root)) {
      renderResults()
      query.focus()
      return
    }
    for (
      let parent = control.parentElement;
      parent && !parent.contains(element);
      parent = parent.parentElement
    ) {
      if (parent instanceof HTMLDetailsElement) parent.open = true
    }
    control.focus({ preventScroll: true })
    if (doc.activeElement !== control) {
      query.focus()
      return
    }
    clear()
    control.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }

  function renderResults() {
    const term = normalizeSearchText(query.value)
    const words = term.split(' ')
    const searchableEntries = entries()
    const matched = term
      ? searchableEntries
          .map((entry) => ({ ...entry, searchable: normalizeSearchText(entry.label) }))
          .filter(({ searchable }) => words.every((word) => searchable.includes(word)))
          .sort(
            (left, right) => Number(right.searchable === term) - Number(left.searchable === term),
          )
      : []
    status.textContent = !searchableEntries.length
      ? t('unavailable')
      : term && !matched.length
        ? t('empty')
        : ''
    results.replaceChildren(
      ...matched.map(({ control, label }) => {
        const item = doc.createElement('li')
        const button = doc.createElement('button')
        button.className = 'sigil-btn sigil-btn--ghost'
        button.type = 'button'
        button.textContent = label
        button.setAttribute(
          'aria-label',
          t('go').replace('{name}', () => label),
        )
        button.addEventListener('click', () => reveal(control))
        item.append(button)
        return item
      }),
    )
  }

  function refreshLocale() {
    trigger.textContent = t('title')
    query.setAttribute('aria-label', t('title'))
    query.placeholder = t('placeholder')
    if (element.open) renderResults()
  }
  function open() {
    if (!element.isConnected || element.parentElement?.closest('[hidden],[inert]')) return false
    element.hidden = false
    element.open = true
    renderResults()
    query.focus()
    return doc.activeElement === query
  }
  trigger.addEventListener('click', (event) => {
    event.preventDefault()
    if (element.open) clear()
    else open()
  })
  query.addEventListener('input', (event) => {
    if (!(event as InputEvent).isComposing) renderResults()
  })
  query.addEventListener('compositionend', renderResults)
  element.addEventListener('keydown', (event) => {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.keyCode === 229 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      !element.open
    )
      return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      clear()
      trigger.focus({ preventScroll: true })
      return
    }
    const target = event.target
    if (event.key === 'Enter' && target === query) {
      event.preventDefault()
      results.querySelector<HTMLButtonElement>('button')?.click()
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const buttons = Array.from(results.querySelectorAll('button'))
    if (!buttons.length) return
    const at = target instanceof HTMLButtonElement ? buttons.indexOf(target) : -1
    const next =
      event.key === 'ArrowDown'
        ? buttons[Math.min(at + 1, buttons.length - 1)]
        : at > 0
          ? buttons[at - 1]
          : at < 0
            ? buttons.at(-1)
            : query
    event.preventDefault()
    next?.focus()
  })

  return {
    open,
    hasFocus: () => element.contains(doc.activeElement),
    mount(heading: HTMLElement, id: string, roots: readonly Element[], restoreFocus: boolean) {
      if (selection !== id) clear()
      selection = id
      scope = roots
      heading.after(element)
      element.hidden =
        !element.open &&
        !scope.some((root) => root.matches(controlSelector) || root.querySelector(controlSelector))
      refreshLocale()
      if (restoreFocus && !element.hidden)
        (element.open ? query : trigger).focus({ preventScroll: true })
    },
    detach() {
      clear()
      selection = undefined
      scope = []
      element.remove()
    },
    refreshLocale,
  }
}
