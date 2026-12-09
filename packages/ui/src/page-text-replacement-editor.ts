import { createId } from '@cluion/sigil-core'

const styles = `
.sigil-page-text-replacement-editor {
  box-sizing:border-box;inline-size:min(26rem,calc(100% - 24px));max-block-size:calc(100dvh - 24px);
  overflow:auto;padding:14px;border:1px solid var(--find-border);border-radius:10px;
  background:var(--find-bg);color:var(--find-text);font:inherit;
}
.sigil-page-text-replacement-editor::backdrop {background:#0f172a70;}
.sigil-page-text-replacement-editor h2 {margin:0;font-size:1.125rem;overflow-wrap:anywhere;}
.sigil-page-text-replacement-editor form,.sigil-page-text-replacement-editor label {display:grid;gap:6px;}
.sigil-page-text-replacement-editor form {gap:12px;margin-block-start:12px;}
.sigil-page-text-replacement-editor footer {display:flex;justify-content:flex-end;flex-wrap:wrap;gap:6px;}
.sigil-page-text-replacement-editor input {font-size:16px;}
`

export function openPageTextReplacementEditor(options: {
  mount: HTMLElement
  title: string
  caption: string
  original: HTMLElement
  value: string
  hasOverride: boolean
  labels: { reset: string; cancel: string; apply: string }
  onApply(value?: string): void
  onClose(restoreFocus: boolean): void
}) {
  const { mount, labels } = options
  const doc = mount.ownerDocument
  const editor = doc.createElement('dialog')
  editor.className = 'sigil-page-text-replacement-editor'
  const style = doc.createElement('style')
  style.textContent = styles
  const title = doc.createElement('h2')
  title.id = 'sigil-page-text-replacement-' + createId()
  title.textContent = options.title
  editor.setAttribute('aria-labelledby', title.id)
  const form = doc.createElement('form')
  const label = doc.createElement('label')
  const input = doc.createElement('input')
  input.type = 'text'
  input.autocomplete = 'off'
  input.value = options.value
  label.append(options.caption, input)
  const footer = doc.createElement('footer')
  const reset = doc.createElement('button')
  reset.type = 'button'
  reset.textContent = labels.reset
  reset.hidden = !options.hasOverride
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  cancel.textContent = labels.cancel
  const apply = doc.createElement('button')
  apply.type = 'submit'
  apply.className = 'sigil-page-text-primary'
  apply.textContent = labels.apply
  footer.append(reset, cancel, apply)
  form.append(options.original, label, footer)
  editor.append(style, title, form)
  let closed = false
  let composing = false

  function close(restoreFocus = true) {
    if (closed) return
    closed = true
    if (editor.open) editor.close()
    editor.remove()
    options.onClose(restoreFocus)
  }
  input.addEventListener('compositionstart', () => (composing = true))
  input.addEventListener('compositionend', () => (composing = false))
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (closed || composing) return
    options.onApply(input.value)
    close()
  })
  reset.addEventListener('click', () => {
    if (closed || composing) return
    options.onApply()
    close()
  })
  cancel.addEventListener('click', () => close())
  editor.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229 || composing) return
    event.preventDefault()
    event.stopPropagation()
    close()
  })
  editor.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (!composing) close()
  })
  editor.addEventListener('close', () => close())
  mount.append(editor)
  editor.showModal()
  input.focus()
  input.select()
  return { close }
}
