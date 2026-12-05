import type { I18n, ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import type { LayerSelectionState } from './layer-batch.js'

const styles = `
.sigil-canvas-layer-selection {
  box-sizing:border-box; display:flex; flex-wrap:wrap; align-items:center; gap:4px 8px;
  padding:4px 8px; margin:0; min-width:0; color:var(--sigil-color-text,#0f172a);
  background:var(--sigil-color-surface,#fff); border:1px solid var(--sigil-color-border,#cbd5e1);
  border-radius:var(--sigil-radius-sm,6px); font:13px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-canvas-layer-selection[hidden] { display:none; }
.sigil-canvas-layer-selection[data-floating] { position:absolute; inset:auto 8px 8px; z-index:3; }
.sigil-canvas-layer-selection-status { flex:1 1 7em; min-width:0; overflow-wrap:anywhere; }
.sigil-canvas-layer-selection[data-invalid] .sigil-canvas-layer-selection-status { flex-basis:100%; }
.sigil-canvas-layer-selection button { min-height:30px; font:inherit; }
.sigil-canvas-select-toggle { min-height:44px; min-width:44px; white-space:nowrap; }
.sigil-canvas-select-toggle[aria-pressed=true] {
  color:var(--sigil-color-accent,#4338ca); background:var(--sigil-color-accent-soft,#eef2ff);
  border-color:currentColor; font-weight:600;
}
@media (pointer:coarse), (max-width:480px) {
  .sigil-canvas-layer-selection button { min-height:44px; min-width:44px; }
}
`

export function createCanvasLayerSelection(
  mount: HTMLElement,
  options: {
    floating: boolean
    i18n?: I18n
    toggleMount?: HTMLElement
    toggle(): void
    open(trigger: HTMLButtonElement): (() => void) | undefined
    clear(): void
  },
) {
  const doc = mount.ownerDocument
  const bar = doc.createElement('div')
  bar.className = 'sigil-canvas-layer-selection'
  bar.setAttribute('role', 'group')
  bar.toggleAttribute('data-floating', options.floating)
  bar.hidden = true
  const style = doc.createElement('style')
  style.textContent = styles
  const status = doc.createElement('span')
  status.className = 'sigil-canvas-layer-selection-status'
  status.setAttribute('role', 'status')
  function button() {
    const element = doc.createElement('button')
    element.type = 'button'
    element.className = 'sigil-btn'
    return element
  }
  const actions = button()
  const clear = button()
  const toggle = options.toggleMount ? button() : undefined
  if (toggle) {
    toggle.classList.add('sigil-canvas-select-toggle')
    toggle.hidden = true
    toggle.addEventListener('click', options.toggle)
    options.toggleMount?.append(toggle)
  }
  let closeMenu: (() => void) | undefined
  let actionMode: 'menu' | 'reveal' | 'hidden' = 'hidden'
  const open = () => {
    closeMenu = options.open(actions)
  }
  actions.addEventListener('click', open)
  actions.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown' || actions.getAttribute('aria-haspopup') !== 'menu') return
    event.preventDefault()
    open()
  })
  clear.addEventListener('click', options.clear)
  bar.append(style, status, actions, clear)
  mount.append(bar)

  function text(key: string, zh: string, en: string) {
    const { i18n } = options
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'canvas.layer_selection_' + key, /^en(?:-|$)/i.test(locale) ? en : zh)
  }
  return {
    element: bar,
    toggle,
    focusActions() {
      if (!bar.closest('[hidden],[inert]') && !actions.hidden && !actions.disabled)
        actions.focus({ preventScroll: true })
    },
    setActions(mode: 'menu' | 'reveal' | 'hidden') {
      closeMenu?.()
      closeMenu = undefined
      actionMode = mode
      actions.classList.toggle('sigil-layer-batch-actions', mode === 'menu')
      if (mode === 'menu') {
        actions.setAttribute('aria-haspopup', 'menu')
        actions.setAttribute('aria-expanded', 'false')
      } else {
        actions.removeAttribute('aria-haspopup')
        actions.removeAttribute('aria-expanded')
      }
    },
    update(
      state: LayerSelectionState,
      settings: { visible: boolean; choosing: boolean; canToggle: boolean; announce: boolean },
    ) {
      const { visible, choosing, canToggle, announce } = settings
      if (toggle) {
        toggle.hidden = !visible || !canToggle
        toggle.textContent = text('start', '多選', 'Select')
        toggle.setAttribute(
          'aria-label',
          text('start_label', '畫布多選', 'Select layers on canvas'),
        )
        toggle.setAttribute('aria-pressed', String(choosing))
      }
      const hasControls = !!state.ids.size || state.invalid || choosing
      bar.hidden = !visible || (!hasControls && !state.message)
      if (bar.hidden) {
        closeMenu?.()
        closeMenu = undefined
        return
      }
      bar.toggleAttribute('data-has-selection', state.ids.size > 0 || choosing)
      bar.toggleAttribute('data-invalid', state.invalid)
      status.setAttribute('aria-live', announce || state.message ? 'polite' : 'off')
      bar.setAttribute('aria-label', text('label', '畫布多選', 'Canvas selection'))
      const count = state.ids.size
      const label = text(
        count === 1 ? 'count_one' : 'count',
        '已選 {count} 個元件',
        count === 1 ? '{count} layer selected' : '{count} layers selected',
      ).replace('{count}', String(count))
      const message = state.invalid
        ? (count ? label + '。' : '') +
          (state.message ??
            text(
              'invalid',
              '請選取同一容器內、未被鎖定元件隔開的圖層。',
              'Choose siblings on the same side of locked layers.',
            ))
        : (state.message ??
          (choosing && !count
            ? text('instruction', '點選畫布上的同層元件。', 'Tap sibling components on the canvas.')
            : label))
      if (status.textContent !== message) status.textContent = message
      actions.textContent = text('actions', '圖層動作', 'Layer actions')
      actions.hidden =
        !!state.choosingRange || (!count && choosing) || !hasControls || actionMode === 'hidden'
      actions.disabled = !count
      clear.textContent = state.choosingRange
        ? text('cancel_range', '取消連選', 'Cancel range')
        : text('clear', '取消多選', 'Clear multi-selection')
      clear.hidden = !hasControls
    },
    destroy() {
      closeMenu?.()
      bar.remove()
      toggle?.remove()
    },
  }
}
