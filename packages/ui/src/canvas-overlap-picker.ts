import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import type { CanvasOverlapMenu } from './canvas-overlap-menu.js'
import { uiText } from './i18n.js'

const styles = `
.sigil-canvas-overlap-picker {
  --overlap-surface:var(--chrome-surface,var(--sigil-color-surface,#fff));
  --overlap-line:var(--chrome-line,var(--sigil-color-border,#cbd5e1));
  --overlap-focus:var(--sigil-color-focus,var(--chrome-accent,#4f46e5));
  --overlap-accent:var(--sigil-color-accent-hover,var(--chrome-accent,#4338ca));
  --overlap-tint:var(--chrome-tint,var(--sigil-color-accent-soft,#eef2ff));
  box-sizing:border-box;min-inline-size:0;display:grid;gap:8px;padding:8px;
  border:1px solid var(--overlap-line);border-radius:6px;background:var(--overlap-surface);
  color:var(--chrome-text,var(--sigil-color-text,#0f172a));font:var(--sigil-font-size-md,13px)/1.35 var(--sigil-font-sans,system-ui,sans-serif);}
.sigil-theme-dark .sigil-canvas-overlap-picker {color-scheme:dark;}
.sigil-canvas-overlap-picker-title {margin:0;font-weight:600;}
.sigil-canvas-overlap-list {display:grid;gap:4px;max-block-size:min(120px,22dvh);overflow:auto;overscroll-behavior:contain;}
.sigil-canvas-overlap-list label {display:flex;align-items:center;gap:8px;min-block-size:44px;padding:4px 8px;
  box-sizing:border-box;border:1px solid var(--overlap-line);border-radius:5px;overflow-wrap:anywhere;cursor:pointer;}
.sigil-canvas-overlap-list label:has(:checked) {border-color:var(--overlap-focus);
  background:var(--overlap-tint);color:var(--overlap-accent);}
.sigil-canvas-overlap-list input {flex:none;inline-size:16px;block-size:16px;margin:0;accent-color:var(--overlap-accent);}
.sigil-canvas-overlap-list small {color:var(--chrome-muted,var(--sigil-color-muted,#475569));}
.sigil-canvas-overlap-actions {display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;}
.sigil-canvas-overlap-actions button {min-block-size:44px;max-inline-size:100%;padding:5px 10px;box-sizing:border-box;
  border:1px solid var(--overlap-line);border-radius:5px;background:var(--overlap-surface);
  color:inherit;font:inherit;overflow-wrap:anywhere;cursor:pointer;}
.sigil-canvas-overlap-actions button:last-child {font-weight:600;background:var(--overlap-tint);color:var(--overlap-accent);}
.sigil-canvas-overlap-actions button:disabled {opacity:.55;cursor:default;}
.sigil-canvas-overlap-actions button:focus-visible,.sigil-canvas-overlap-list label:has(input:focus-visible) {
  outline:2px solid var(--overlap-focus);outline-offset:-2px;}
`

export function openCanvasOverlapPicker(options: {
  mount: HTMLElement
  menu: CanvasOverlapMenu
  i18n?: I18n
  reveal(id: string): void
  onClose(restoreFocus: boolean, applied: boolean): void
}): (restoreFocus?: boolean) => void {
  const { mount, menu, i18n, reveal, onClose } = options
  const doc = mount.ownerDocument
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  const english = /^en(?:-|$)/i.test(locale)
  const text = (key: string, zh: string, en: string) => uiText(i18n, key, english ? en : zh)
  const id = 'sigil-overlap-' + createId()
  const panel = doc.createElement('section')
  panel.className = 'sigil-canvas-overlap-picker'
  panel.setAttribute('role', 'group')
  panel.setAttribute('aria-labelledby', id)
  const style = doc.createElement('style')
  style.textContent = styles
  const title = doc.createElement('h3')
  title.id = id
  title.className = 'sigil-canvas-overlap-picker-title'
  title.textContent = menu.label
  const list = doc.createElement('div')
  list.className = 'sigil-canvas-overlap-list'
  list.setAttribute('role', 'radiogroup')
  list.setAttribute('aria-labelledby', id)
  const actions = doc.createElement('div')
  actions.className = 'sigil-canvas-overlap-actions'
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  cancel.textContent = text('canvas.overlap_cancel', '取消', 'Cancel')
  const confirm = doc.createElement('button')
  confirm.type = 'button'
  confirm.textContent = text('canvas.overlap_confirm', '選取此元件', 'Select this layer')
  confirm.disabled = true
  actions.append(cancel, confirm)

  const listeners = new AbortController()
  const { signal } = listeners
  let selected = menu.items.find((item) => item.current) ?? menu.items[0]!
  let initial: HTMLInputElement | undefined

  function revealRow(row: HTMLLabelElement): void {
    const bounds = row.getBoundingClientRect()
    const viewport = list.getBoundingClientRect()
    if (bounds.top < viewport.top || bounds.height >= viewport.height) {
      list.scrollTop += Math.floor(bounds.top - viewport.top)
    } else if (bounds.bottom > viewport.bottom) {
      list.scrollTop += Math.ceil(bounds.bottom - viewport.bottom)
    }
  }

  for (const item of menu.items) {
    const label = doc.createElement('label')
    const radio = doc.createElement('input')
    radio.type = 'radio'
    radio.name = id
    radio.setAttribute('aria-label', item.label)
    if (item === selected) {
      radio.checked = true
      initial = radio
    }
    const name = doc.createElement('span')
    name.textContent = item.label
    if (item.current) {
      const current = doc.createElement('small')
      current.textContent = text('canvas.overlap_current', '目前選取', 'Currently selected')
      current.id = id + '-current'
      radio.setAttribute('aria-describedby', current.id)
      name.append(doc.createElement('br'), current)
    }
    label.append(radio, name)
    list.append(label)
    radio.addEventListener('focus', () => revealRow(label), { signal })
    radio.addEventListener(
      'change',
      () => {
        if (!radio.checked) return
        selected = item
        confirm.disabled = !!item.current
        menu.previewItem?.(item.id)
        reveal(item.id)
      },
      { signal },
    )
  }

  function close(restoreFocus = true, applied = false): void {
    if (signal.aborted) return
    listeners.abort()
    menu.previewItem?.(null)
    panel.remove()
    onClose(restoreFocus, applied)
  }

  cancel.addEventListener('click', () => close(), { signal })
  confirm.addEventListener(
    'click',
    () => {
      if (selected.current) return
      close(false, true)
      selected.run()
    },
    { signal },
  )
  panel.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      close()
    },
    { signal },
  )
  for (const type of ['pointerdown', 'focusin']) {
    doc.addEventListener(
      type,
      (event) => {
        if (!panel.contains(event.target as Node | null)) close(false)
      },
      { capture: true, signal },
    )
  }
  panel.append(style, title, list, actions)
  mount.append(panel)
  initial?.focus({ preventScroll: true })
  reveal(selected.id)
  return close
}
