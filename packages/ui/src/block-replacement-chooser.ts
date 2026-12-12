import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'

const styles = `
.sigil-replacement-chooser {
  box-sizing:border-box;width:min(31rem,calc(100% - 24px));max-height:calc(100dvh - 24px);
  padding:14px;overflow:auto;color:var(--sigil-color-text,#0f172a);
  background:var(--sigil-color-surface,#fff);border:1px solid var(--sigil-color-border,#64748b);
  border-radius:10px;font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);color-scheme:light;
}
.sigil-replacement-chooser.sigil-theme-dark {
  color:var(--sigil-color-text,#f1f5f9);background:var(--sigil-color-surface,#1e293b);color-scheme:dark;
}
.sigil-replacement-chooser::backdrop {background:#0f172a70;}
.sigil-replacement-chooser h2,.sigil-replacement-chooser p {margin:0;overflow-wrap:anywhere;}
.sigil-replacement-chooser h2 {font-size:1.125rem;}
.sigil-replacement-chooser header {display:grid;gap:4px;margin-block-end:10px;}
.sigil-replacement-chooser header p {color:var(--sigil-color-muted,#475569);}
.sigil-replacement-chooser.sigil-theme-dark :is(header p,[role=status]) {color:var(--sigil-color-muted,#cbd5e1);}
.sigil-replacement-chooser .sigil-replacement-search {display:grid;gap:4px;margin-block-end:10px;}
.sigil-replacement-search input {
  box-sizing:border-box;width:100%;min-height:44px;padding:6px 8px;
  border:1px solid var(--sigil-color-border-strong,#64748b);border-radius:6px;background:transparent;
  color:inherit;font:inherit;font-size:16px;
}
.sigil-replacement-chooser fieldset {min-inline-size:0;margin:0;padding:0;border:0;}
.sigil-replacement-chooser legend {margin-block-end:4px;padding:0;}
.sigil-replacement-results {
  display:grid;gap:4px;max-height:min(42dvh,22rem);overflow:auto;overscroll-behavior:contain;padding:2px;
}
.sigil-replacement-results label {
  box-sizing:border-box;min-height:44px;display:grid;grid-template-columns:auto minmax(0,1fr);
  gap:8px;align-items:center;padding:6px 8px;overflow-wrap:anywhere;cursor:pointer;
  border:1px solid var(--sigil-color-border,#cbd5e1);border-radius:6px;
}
.sigil-replacement-results label:has(input:checked) {
  background:var(--sigil-color-accent-soft,#6366f123);border-color:var(--sigil-color-focus,#4f46e5);
}
.sigil-replacement-results input {margin:0;accent-color:var(--sigil-color-focus,#4f46e5);}
.sigil-replacement-results small {display:block;color:var(--sigil-color-muted,#475569);}
.sigil-replacement-chooser.sigil-theme-dark .sigil-replacement-results small {color:var(--sigil-color-muted,#cbd5e1);}
.sigil-replacement-chooser [role=status]:empty {display:none;}
.sigil-replacement-chooser .sigil-replacement-more {margin-block-start:6px;}
.sigil-replacement-chooser footer {display:flex;gap:8px;flex-wrap:wrap;justify-content:end;margin-block-start:12px;}
.sigil-replacement-chooser button {
  min-height:44px;min-width:44px;font:inherit;color:inherit;background:transparent;cursor:pointer;
  border:1px solid var(--sigil-color-border-strong,#64748b);border-radius:6px;padding:5px 10px;
}
.sigil-replacement-chooser button:enabled[data-preview] {background:#4338ca;border-color:#4338ca;color:#fff;}
.sigil-replacement-chooser.sigil-theme-dark button:enabled[data-preview] {background:#a5b4fc;border-color:#a5b4fc;color:#111827;}
.sigil-replacement-chooser :is(button,input[type=search]):focus-visible,
.sigil-replacement-results label:has(input:focus-visible) {outline:2px solid var(--sigil-color-focus,#6366f1);outline-offset:-2px;}
.sigil-replacement-chooser button:disabled {opacity:.55;cursor:default;}
.sigil-replacement-chooser [hidden] {display:none;}
`

export function openBlockReplacementChooser(options: {
  mount: HTMLElement
  trigger: HTMLElement
  target: string
  i18n?: I18n
  isCurrent(): boolean
  templates(query: string): readonly { id: string; name: string; detail: string }[]
  preview(id: string, trigger: HTMLButtonElement, query: string): boolean
  onClose(): void
}) {
  const { mount, trigger, i18n } = options
  const doc = mount.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-replacement-chooser'
  dialog.classList.toggle('sigil-theme-dark', !!mount.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-replacement-chooser-' + createId()
  title.tabIndex = -1
  dialog.setAttribute('aria-labelledby', title.id)
  const target = doc.createElement('p')
  target.id = title.id + '-target'
  dialog.setAttribute('aria-describedby', target.id)
  header.append(title, target)
  const alert = doc.createElement('p')
  alert.setAttribute('role', 'alert')
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const form = doc.createElement('form')
  const searchLabel = doc.createElement('label')
  searchLabel.className = 'sigil-replacement-search'
  const searchCaption = doc.createElement('span')
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  searchLabel.append(searchCaption, search)
  const choices = doc.createElement('fieldset')
  const legend = doc.createElement('legend')
  const list = doc.createElement('div')
  list.className = 'sigil-replacement-results'
  choices.append(legend, list)
  const more = doc.createElement('button')
  more.type = 'button'
  more.className = 'sigil-replacement-more'
  const footer = doc.createElement('footer')
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const preview = doc.createElement('button')
  preview.type = 'submit'
  preview.dataset.preview = ''
  footer.append(cancel, preview)
  form.append(searchLabel, choices, status, more, footer)
  dialog.append(style, header, alert, form)
  const pageSize = 20
  let limit = pageSize
  let selectedId: string | undefined
  let composing = false
  let closed = false
  const unsubscribe = subscribeLocale(i18n, refresh)

  function isEnglish() {
    return /^en(?:-|$)/i.test(
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang,
    )
  }

  function refresh() {
    if (closed) return
    const english = isEnglish()
    title.textContent = uiText(
      i18n,
      'blocks.replacement_title',
      english ? 'Replace with a template' : '用範本替換',
    )
    target.textContent = uiText(
      i18n,
      'blocks.replacement_target',
      english ? 'Replace {name}' : '替換「{name}」',
    ).replace('{name}', () => options.target)
    cancel.textContent = uiText(i18n, 'blocks.replacement_cancel', english ? 'Cancel' : '取消')
    const current = options.isCurrent()
    const hadFocus = form.contains(doc.activeElement)
    alert.hidden = current
    alert.textContent = current
      ? ''
      : uiText(
          i18n,
          'blocks.replacement_target_changed',
          english
            ? 'The selected block changed. Close this dialog and start again.'
            : '選取的區塊已變更。請關閉後重新選取。',
        )
    searchCaption.textContent = uiText(
      i18n,
      'blocks.replacement_search',
      english ? 'Search templates' : '搜尋範本',
    )
    legend.textContent = uiText(
      i18n,
      'blocks.replacement_matches',
      english ? 'Matching templates' : '符合的範本',
    )
    more.textContent = uiText(
      i18n,
      'blocks.replacement_more',
      english ? 'Show more templates' : '顯示更多範本',
    )
    preview.textContent = uiText(
      i18n,
      'blocks.replacement_use',
      english ? 'Preview replacement' : '預覽替換',
    )
    searchLabel.hidden = preview.hidden = !current
    const visible = current ? options.templates(search.value) : []
    const shown = visible.slice(0, limit)
    selectedId = shown.find(({ id }) => id === selectedId)?.id ?? shown[0]?.id
    const focused = doc.activeElement
    const focusedId =
      focused instanceof HTMLInputElement && list.contains(focused) ? focused.value : undefined
    const radios: HTMLInputElement[] = []
    list.replaceChildren(
      ...shown.map(({ id, name, detail }) => {
        const row = doc.createElement('label')
        const radio = doc.createElement('input')
        radio.type = 'radio'
        radio.name = title.id + '-template'
        radio.value = id
        radio.checked = id === selectedId
        radio.addEventListener('change', () => {
          selectedId = id
        })
        radios.push(radio)
        const text = doc.createElement('span')
        const heading = doc.createElement('strong')
        heading.textContent = name
        text.append(heading)
        if (detail) {
          const summary = doc.createElement('small')
          summary.textContent = detail
          text.append(summary)
        }
        row.append(radio, text)
        return row
      }),
    )
    choices.hidden = !shown.length
    preview.disabled = !selectedId
    more.hidden = visible.length <= limit
    status.textContent =
      current && !shown.length
        ? uiText(
            i18n,
            'blocks.replacement_empty',
            english
              ? 'No matching templates. Try a different search.'
              : '找不到符合的範本。試試其他搜尋詞。',
          )
        : ''
    if (current && focusedId)
      (radios.find((radio) => radio.value === focusedId) ?? search).focus({ preventScroll: true })
    if (!current && (hadFocus || (dialog.open && doc.activeElement === doc.body)))
      cancel.focus({ preventScroll: true })
  }

  function close(restoreFocus = true) {
    if (closed) return
    closed = true
    unsubscribe()
    if (dialog.open) dialog.close()
    dialog.remove()
    options.onClose()
    if (restoreFocus && trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
  }

  function filter() {
    limit = pageSize
    refresh()
    list.scrollTop = 0
  }
  search.addEventListener('compositionstart', () => {
    composing = true
  })
  search.addEventListener('compositionend', () => {
    composing = false
    filter()
  })
  search.addEventListener('input', () => {
    if (!composing) filter()
  })
  search.addEventListener('keydown', (event) => {
    if (composing || event.isComposing || event.keyCode === 229 || event.key !== 'ArrowDown') return
    const selected = list.querySelector<HTMLInputElement>('input:checked')
    if (!selected) return
    event.preventDefault()
    selected.focus()
  })
  list.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    form.requestSubmit(preview)
  })
  more.addEventListener('click', () => {
    const firstNew = limit
    limit += pageSize
    refresh()
    list.querySelectorAll<HTMLInputElement>('input')[firstNew]?.focus()
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (composing || !selectedId || !options.isCurrent()) return
    if (options.preview(selectedId, preview, search.value)) return
    refresh()
    status.textContent = uiText(
      i18n,
      'blocks.replacement_missing',
      isEnglish()
        ? 'This template is unavailable. Choose another one.'
        : '這份範本已無法使用，請重新選取。',
    )
    search.focus()
  })
  cancel.addEventListener('click', () => close())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    close()
  })
  dialog.addEventListener('close', () => close())
  mount.append(dialog)
  refresh()
  dialog.showModal()
  const touch = doc.defaultView?.matchMedia('(pointer:coarse), (max-width:480px)').matches
  const focus = touch ? title : search
  focus.focus({ preventScroll: true })
  return { close, refresh }
}
