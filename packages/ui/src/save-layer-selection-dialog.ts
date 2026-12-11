import { createId, type Engine, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import {
  MAX_VIEWPORT_PRESET_NAME_LENGTH,
  normalizeViewportPresetName,
} from './viewport-preset-names.js'

const labels = {
  title: ['儲存所選圖層', 'Save layer selection'],
  name: ['組合名稱', 'Selection name'],
  count: ['將 {count} 個所選圖層加入常用搜尋。', 'Save {count} selected layers in Saved searches.'],
  more: ['另有 {count} 個', '{count} more'],
  save: ['儲存', 'Save selection'],
  cancel: ['取消', 'Cancel'],
  invalid: ['請輸入有效的組合名稱。', 'Enter a valid selection name.'],
  duplicate: [
    '這批圖層已儲存，可以從常用搜尋改名。',
    'These layers are already saved. Rename them in Saved searches.',
  ],
  stale: [
    '選取已變更，請關閉視窗後重新選取。',
    'The selection changed. Close this dialog and choose the layers again.',
  ],
} as const

const styles = `
.sigil-save-layer-selection {
  box-sizing:border-box;inline-size:min(27rem,calc(100% - 24px));max-block-size:calc(100dvh - 24px);
  overflow:auto;padding:14px;border:1px solid var(--sigil-color-border-strong,#94a3b8);border-radius:10px;
  color:var(--sigil-color-text,#172033);background:var(--sigil-color-surface,#fff);
  font:14px/1.5 var(--sigil-font-sans,system-ui,sans-serif);box-shadow:0 16px 56px #0f172a35;color-scheme:light;
}
.sigil-save-layer-selection.sigil-theme-dark {
  color:var(--sigil-color-text,#f1f5f9);background:var(--sigil-color-surface,#1e293b);color-scheme:dark;
}
.sigil-save-layer-selection::backdrop {background:#0f172a70;}
.sigil-save-layer-selection form {display:grid;gap:8px;}
.sigil-save-layer-selection :is(h2,p) {margin:0;overflow-wrap:anywhere;}
.sigil-save-layer-selection h2 {font-size:1.25rem;}
.sigil-save-layer-selection .sigil-save-layer-selection-members {color:var(--sigil-color-muted,#475569);}
.sigil-save-layer-selection.sigil-theme-dark .sigil-save-layer-selection-members {color:var(--sigil-color-muted,#cbd5e1);}
.sigil-save-layer-selection label {display:grid;gap:4px;font-weight:600;}
.sigil-save-layer-selection :is(input,button) {
  box-sizing:border-box;min-inline-size:44px;min-block-size:44px;border:1px solid var(--sigil-color-border-strong,#94a3b8);
  border-radius:6px;padding:5px 10px;color:inherit;background:transparent;font:inherit;
}
.sigil-save-layer-selection input {inline-size:100%;font-size:16px;}
.sigil-save-layer-selection :is(input,button):focus-visible {outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:1px;}
.sigil-save-layer-selection button:enabled {cursor:pointer;}
.sigil-save-layer-selection button:disabled {opacity:.55;}
.sigil-save-layer-selection button[type=submit] {background:var(--sigil-color-accent,#4338ca);color:var(--sigil-color-on-accent,#fff);border-color:transparent;}
.sigil-save-layer-selection.sigil-theme-dark button[type=submit] {background:var(--sigil-color-accent,#a5b4fc);color:var(--sigil-color-on-accent,#111827);}
.sigil-save-layer-selection footer {display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;}
.sigil-save-layer-selection [role=status]:empty {display:none;}
`

export function openSaveLayerSelectionDialog(options: {
  trigger: HTMLElement
  engine: Engine
  i18n?: I18n
  names: readonly string[]
  isCurrent(): boolean
  save(name: string): boolean
  onClose(saved: boolean): void
}) {
  const { trigger, engine, i18n, names } = options
  const doc = trigger.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-save-layer-selection'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const form = doc.createElement('form')
  const heading = doc.createElement('h2')
  heading.id = 'sigil-save-layer-selection-' + createId()
  dialog.setAttribute('aria-labelledby', heading.id)
  const count = doc.createElement('p')
  const members = doc.createElement('p')
  members.className = 'sigil-save-layer-selection-members'
  const label = doc.createElement('label')
  const caption = doc.createElement('span')
  const input = doc.createElement('input')
  input.maxLength = MAX_VIEWPORT_PRESET_NAME_LENGTH
  input.required = true
  label.append(caption, input)
  const notice = doc.createElement('p')
  notice.setAttribute('role', 'status')
  const footer = doc.createElement('footer')
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const save = doc.createElement('button')
  save.type = 'submit'
  footer.append(cancel, save)
  form.append(heading, count, members, label, notice, footer)
  const style = doc.createElement('style')
  style.textContent = styles
  dialog.append(style, form)

  let error: 'invalid' | 'duplicate' | undefined
  let closed = false
  function t(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'layers.save_selection_' + key,
      labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }
  function render() {
    const current = options.isCurrent()
    heading.textContent = t('title')
    count.textContent = t('count').replace('{count}', String(names.length))
    const preview = names.slice(0, 3)
    if (names.length > 3) preview.push(t('more').replace('{count}', String(names.length - 3)))
    members.textContent = preview.join(' · ')
    caption.textContent = t('name')
    cancel.textContent = t('cancel')
    save.textContent = t('save')
    save.disabled = !current
    input.readOnly = !current
    input.setAttribute('aria-invalid', String(current && error === 'invalid'))
    notice.textContent = !current ? t('stale') : error ? t(error) : ''
    if (!current && doc.activeElement === save) cancel.focus()
  }
  function close(saved = false) {
    if (closed) return
    closed = true
    stopEngine()
    stopLocale()
    dialog.close()
    dialog.remove()
    options.onClose(saved)
    if (trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
  }
  input.addEventListener('input', () => {
    if (!error) return
    error = undefined
    render()
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (!options.isCurrent()) return render()
    const name = normalizeViewportPresetName(input.value)
    if (name && options.save(name)) return close(true)
    error = name ? 'duplicate' : 'invalid'
    render()
    input.focus()
  })
  cancel.addEventListener('click', () => close())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    close()
  })
  dialog.addEventListener('close', () => close())
  const stopEngine = engine.subscribe(render)
  const stopLocale = subscribeLocale(i18n, render)
  render()
  doc.body.append(dialog)
  dialog.showModal()
  input.focus()
  return close
}
