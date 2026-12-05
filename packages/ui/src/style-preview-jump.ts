import { createId } from '@cluion/sigil-core'

export interface StylePreviewTarget {
  id: string
  path: string
}

export const jumpCaptions = {
  jump: ['跳至元件', 'Jump to component'],
  findComponent: ['搜尋已選元件', 'Search selected components'],
  closeSearch: ['關閉搜尋', 'Close search'],
  noComponents: ['找不到符合的元件。', 'No matching components.'],
  moreComponents: ['顯示更多元件', 'Show more components'],
} as const

const pageSize = 12
const fold = (value: string) => value.normalize('NFKC').toLowerCase()

export function createStylePreviewJump(
  mount: HTMLElement,
  trigger: HTMLButtonElement,
  text: (key: keyof typeof jumpCaptions) => string,
  goTo: (index: number) => void,
) {
  const doc = mount.ownerDocument
  const panel = doc.createElement('div')
  panel.className = 'sigil-style-preview-jump'
  panel.hidden = true
  panel.id = 'sigil-preview-jump-' + createId()
  panel.setAttribute('role', 'search')
  trigger.dataset.stylePreviewJump = ''
  trigger.setAttribute('aria-controls', panel.id)
  trigger.setAttribute('aria-expanded', 'false')
  const head = doc.createElement('div')
  const query = doc.createElement('input')
  query.type = 'search'
  const close = doc.createElement('button')
  close.type = 'button'
  head.append(query, close)
  const results = doc.createElement('div')
  results.className = 'sigil-style-preview-jump-results'
  const none = doc.createElement('p')
  none.setAttribute('role', 'status')
  const more = doc.createElement('button')
  more.type = 'button'
  panel.append(head, results, none, more)
  mount.append(panel)

  let targets: readonly StylePreviewTarget[] = []
  let limit = pageSize
  let composing = false
  let tabbing = false
  const scope = mount.closest('dialog') ?? doc
  function hide(returnFocus = false) {
    if (panel.hidden) return
    panel.hidden = true
    tabbing = false
    trigger.setAttribute('aria-expanded', 'false')
    if (returnFocus) trigger.focus({ preventScroll: true })
  }
  function render() {
    const terms = fold(query.value).trim().split(/\s+/u).filter(Boolean)
    const focused = doc.activeElement
    const keep =
      focused instanceof HTMLButtonElement && results.contains(focused) ? focused.value : undefined
    const options = doc.createDocumentFragment()
    let shown = 0
    for (const [index, target] of targets.entries()) {
      const candidate = fold(target.path)
      if (!terms.every((part) => candidate.includes(part))) continue
      if (++shown > limit) break
      const option = doc.createElement('button')
      option.type = 'button'
      option.value = String(index)
      option.textContent = target.path
      options.append(option)
    }
    results.replaceChildren(options)
    more.hidden = shown <= limit
    none.hidden = !!shown
    if (keep !== undefined) {
      const restored = [...results.querySelectorAll('button')].find(
        (button) => button.value === keep,
      )
      ;(restored ?? query).focus({ preventScroll: true })
    }
  }
  function pick(button: HTMLButtonElement) {
    hide(true)
    goTo(Number(button.value))
  }
  trigger.addEventListener('click', () => {
    if (!panel.hidden) return hide(true)
    query.value = ''
    limit = pageSize
    render()
    panel.hidden = false
    trigger.setAttribute('aria-expanded', 'true')
    query.focus({ preventScroll: true })
  })
  close.addEventListener('click', () => hide(true))
  results.addEventListener('click', (event) => {
    const option = event.target
    if (option instanceof HTMLButtonElement && results.contains(option)) pick(option)
  })
  more.addEventListener('click', () => {
    const firstNew = limit
    limit += pageSize
    render()
    results.querySelectorAll('button')[firstNew]?.focus()
  })
  query.addEventListener('input', () => {
    limit = pageSize
    render()
    results.scrollTop = 0
  })
  query.addEventListener('compositionstart', () => {
    composing = true
  })
  query.addEventListener('compositionend', () => {
    composing = false
  })
  function dismissOutside(event: Event) {
    tabbing = false
    if (
      !panel.hidden &&
      event.target instanceof Node &&
      !panel.contains(event.target) &&
      !trigger.contains(event.target)
    )
      hide()
  }
  scope.addEventListener('pointerdown', dismissOutside, true)
  panel.addEventListener('keydown', (event) => {
    tabbing = event.key === 'Tab'
    if (composing || event.isComposing || event.keyCode === 229 || event.defaultPrevented) return
    const first = results.querySelector('button')
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      hide(true)
    } else if (event.target === query && first) {
      if (event.key === 'Enter') {
        event.preventDefault()
        pick(first)
      } else if (event.key === 'ArrowDown') {
        event.preventDefault()
        first.focus()
      }
    } else if (
      event.target instanceof HTMLButtonElement &&
      results.contains(event.target) &&
      (event.key === 'ArrowDown' || event.key === 'ArrowUp')
    ) {
      event.preventDefault()
      const next =
        event.key === 'ArrowUp'
          ? (event.target.previousElementSibling ?? query)
          : (event.target.nextElementSibling ?? (more.hidden ? undefined : more))
      if (next instanceof HTMLElement) next.focus()
    }
  })
  panel.addEventListener('focusout', (event) => {
    // WebKit can focus the parent dialog while clicking a button inside the search panel.
    if (
      tabbing &&
      event.relatedTarget instanceof Element &&
      event.relatedTarget !== trigger &&
      !panel.contains(event.relatedTarget)
    )
      hide()
    tabbing = false
  })
  return {
    destroy() {
      scope.removeEventListener('pointerdown', dismissOutside, true)
    },
    update(next: readonly StylePreviewTarget[]) {
      targets = next
      trigger.hidden = targets.length <= 6
      trigger.textContent = text('jump')
      panel.setAttribute('aria-label', text('jump'))
      query.setAttribute('aria-label', text('findComponent'))
      query.placeholder = text('findComponent')
      close.textContent = text('closeSearch')
      more.textContent = text('moreComponents')
      none.textContent = text('noComponents')
      if (trigger.hidden) hide()
      else if (!panel.hidden) render()
    },
  }
}
