import { createId, type ReactiveI18n } from '@cluion/sigil-core'

export function createCompactPanelExpansion({
  panels,
  panel,
  button,
  i18n,
  attribute,
  labels,
  beforeExpand,
  canCollapseOnEscape,
}: {
  panels: HTMLElement
  panel: HTMLElement
  button: HTMLButtonElement
  i18n: ReactiveI18n
  attribute: 'data-block-library-expanded' | 'data-settings-expanded'
  labels: { expand: string; collapse: string; shortExpand?: string; shortCollapse?: string }
  beforeExpand?(): void
  canCollapseOnEscape?(): boolean
}) {
  button.hidden = true
  const originalId = panel.id
  const controlledId = originalId || 'sigil-sdk-panel-' + createId()
  panel.id = controlledId
  button.setAttribute('aria-controls', controlledId)
  const events = new AbortController()
  const { signal } = events
  let composing: EventTarget | null = null
  function onComposition(event: Event) {
    composing = event.type === 'compositionstart' ? event.target : null
  }
  panel.addEventListener('compositionstart', onComposition, { signal })
  panel.addEventListener('compositionend', onComposition, { signal })
  panel.addEventListener('focusout', onComposition, { signal })

  const expanded = () => panels.hasAttribute(attribute)
  function render() {
    const open = expanded()
    const full = i18n.t(open ? labels.collapse : labels.expand)
    const short = open ? labels.shortCollapse : labels.shortExpand
    button.textContent = short ? i18n.t(short) : full
    button.setAttribute('aria-label', full)
    button.title = full
    button.setAttribute('aria-expanded', String(open))
  }
  function collapse() {
    if (signal.aborted || !expanded()) return
    panels.removeAttribute(attribute)
    render()
  }
  function expand() {
    if (signal.aborted || expanded() || button.hidden || panel.closest('[hidden],[inert]')) return
    beforeExpand?.()
    panels.toggleAttribute(attribute, true)
    render()
  }
  button.addEventListener(
    'click',
    () => {
      if (button.hidden || panel.closest('[hidden],[inert]')) return
      if (expanded()) collapse()
      else expand()
      button.focus({ preventScroll: true })
    },
    { signal },
  )
  panel.addEventListener(
    'keydown',
    (event) => {
      if (
        !expanded() ||
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        event.isComposing ||
        event.keyCode === 229 ||
        composing === event.target ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        canCollapseOnEscape?.() === false ||
        panel.querySelector('.sigil-blocks-placement,[aria-haspopup=menu][aria-expanded=true]')
      )
        return
      const target = event.target
      if (
        !(target instanceof HTMLElement) ||
        target.closest(
          'dialog,[role="dialog"],[role="menu"],[role="listbox"],[role="combobox"],[popover],[hidden],[inert]',
        ) ||
        target.isContentEditable ||
        target.matches('select,textarea,input:not([type=search])') ||
        (target instanceof HTMLInputElement && target.value)
      )
        return
      event.preventDefault()
      event.stopPropagation()
      collapse()
      button.focus()
    },
    { signal },
  )
  const unsubscribe = i18n.subscribe(render)
  render()
  return {
    button,
    setCompact(compact: boolean) {
      if (signal.aborted) return
      if (!compact) collapse()
      button.hidden = !compact
    },
    expand,
    collapse,
    destroy() {
      if (signal.aborted) return
      collapse()
      events.abort()
      unsubscribe()
      button.remove()
      if (!originalId && panel.id === controlledId) panel.removeAttribute('id')
    },
  }
}
