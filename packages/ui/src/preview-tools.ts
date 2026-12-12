import { createId, RESPONSIVE_BREAKPOINT_WIDTHS, type I18n } from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'

const styles = `
.sigil-preview-tools-panel {display:contents;}
.sigil-preview-tools-panel[hidden], .sigil-preview-tools-trigger[hidden] {display:none;}
[data-preview-tools-compact] > .sigil-preview-tools-panel:not([hidden]) {
  display:flex;flex:0 0 100%;box-sizing:border-box;min-inline-size:0;gap:4px;flex-wrap:wrap;
  padding-block-start:4px;border-block-start:1px solid var(--chrome-line,var(--sigil-color-border,#cbd5e1));
}
[data-preview-tools-compact] > .sigil-preview-tools-trigger[aria-expanded=true],
[data-preview-tools-compact]:has(.sigil-preview-tools-panel :is([data-active],[aria-expanded=true])) > .sigil-preview-tools-trigger {
  background:var(--chrome-tint,var(--sigil-color-accent-soft,#eef2ff));
  color:var(--chrome-accent,var(--sigil-color-accent,#4338ca));
}
[data-preview-tools-compact] .sigil-preview-tools-panel .sigil-preview-color-vision {
  inline-size:auto;max-inline-size:100%;
}
[data-preview-tools-compact] > .sigil-preview-bookmarks > span {display:none;}
[data-preview-tools-compact] > .sigil-preview-bookmarks::before {
  content:'';display:block;margin-inline:auto;inline-size:12px;block-size:16px;
  background:currentColor;clip-path:polygon(0 0,100% 0,100% 100%,50% 75%,0 100%);
}
@media (forced-colors:active) {
  [data-preview-tools-compact] > .sigil-preview-bookmarks::before {
    forced-color-adjust:none;background:ButtonText;
  }
}
`

export interface PreviewToolsOptions {
  mount: HTMLElement
  workspace: HTMLElement
  controls: readonly [HTMLButtonElement, ...HTMLButtonElement[]]
}

export function createPreviewTools(options: PreviewToolsOptions, i18n?: I18n) {
  const { mount, workspace, controls } = options
  const doc = mount.ownerDocument
  const style = doc.createElement('style')
  style.textContent = styles
  const trigger = doc.createElement('button')
  trigger.type = 'button'
  trigger.className = 'sigil-btn sigil-preview-tools-trigger'
  const panel = doc.createElement('div')
  panel.className = 'sigil-preview-tools-panel'
  panel.id = 'sigil-preview-tools-' + createId()
  trigger.setAttribute('aria-controls', panel.id)
  controls[0].before(style, trigger, panel)
  panel.append(...controls)

  let previewing = false
  let compact = false
  let expanded = false

  function render() {
    const disclosure = previewing && compact
    mount.toggleAttribute('data-preview-tools-compact', disclosure)
    trigger.hidden = !disclosure
    trigger.setAttribute('aria-expanded', String(disclosure && expanded))
    panel.hidden = !previewing || (compact && !expanded)
  }

  function translate() {
    const english = /^en(?:-|$)/i.test(doc.documentElement.lang)
    trigger.textContent = uiText(i18n, 'canvas.preview_tools_short', english ? 'Tools' : '工具')
    const name = uiText(i18n, 'canvas.preview_tools', english ? 'Preview tools' : '預覽工具')
    trigger.setAttribute('aria-label', name)
    trigger.title = name
  }

  function resize() {
    const width = workspace.getBoundingClientRect().width
    if (width <= 0) return
    const next = width <= RESPONSIVE_BREAKPOINT_WIDTHS.mobile
    if (compact === next) return
    const focused = doc.activeElement
    compact = next
    expanded = next && panel.contains(focused)
    render()
    if (!next && focused === trigger)
      controls
        .find((control) => !control.hidden && !control.disabled)
        ?.focus({ preventScroll: true })
  }

  const events = new AbortController()
  const { signal } = events
  trigger.addEventListener(
    'click',
    () => {
      if (!previewing || !compact) return
      expanded = !expanded
      render()
    },
    { signal },
  )
  mount.addEventListener(
    'keydown',
    (event) => {
      if (
        !expanded ||
        !compact ||
        !previewing ||
        event.defaultPrevented ||
        event.key !== 'Escape' ||
        event.isComposing ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      )
        return
      event.preventDefault()
      event.stopPropagation()
      expanded = false
      render()
      trigger.focus({ preventScroll: true })
    },
    { signal },
  )

  const unsubscribe = subscribeLocale(i18n, translate)
  const Observer = doc.defaultView?.ResizeObserver
  const observer = Observer && new Observer(resize)
  if (observer) observer.observe(workspace)
  else doc.defaultView?.addEventListener('resize', resize, { signal })
  translate()
  render()
  resize()

  return {
    reveal(control: HTMLElement | undefined) {
      if (!previewing || !compact || !control || !panel.contains(control)) return
      expanded = true
      render()
    },
    focusTarget(control: HTMLElement): HTMLElement {
      return !trigger.hidden && panel.hidden && panel.contains(control) ? trigger : control
    },
    setPreviewing(next: boolean) {
      previewing = next
      if (!next) expanded = false
      render()
    },
    destroy() {
      observer?.disconnect()
      events.abort()
      unsubscribe()
      mount.removeAttribute('data-preview-tools-compact')
      panel.before(...controls)
      panel.remove()
      trigger.remove()
      style.remove()
    },
  }
}
