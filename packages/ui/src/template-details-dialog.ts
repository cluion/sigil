import { createId, type I18n, type ReactiveI18n, type TemplateDef } from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import type { TemplateSaveResult } from './template-library.js'
import { templateCardSummary } from './template-card-summary.js'
import { createTemplateUsageNoteField, isTemplateUsageNote } from './template-usage-note.js'

const labels = {
  edit: ['編輯範本資料', 'Edit template details'],
  copy: ['複製範本', 'Duplicate template'],
  import: ['匯入範本', 'Import template'],
  copy_name: ['{name} 副本', 'Copy of {name}'],
  name: ['範本名稱', 'Template name'],
  category: ['分類', 'Category'],
  usage_note: ['使用備註（選填）', 'Usage note (optional)'],
  invalid_usage_note: [
    '請縮短備註或移除特殊控制字元。',
    'Shorten the note or remove control characters.',
  ],
  close: ['關閉', 'Close'],
  cancel: ['取消', 'Cancel'],
  save: ['儲存變更', 'Save changes'],
  create: ['建立副本', 'Create copy'],
  saving: ['正在儲存範本…', 'Saving template…'],
  loading: ['正在載入範本…', 'Loading template…'],
  required: ['請輸入範本名稱。', 'Enter a template name.'],
  failed: [
    '範本儲存失敗，資料仍保留。',
    'Could not save the template. Your changes are still here.',
  ],
  stale: [
    '範本已變更。重新載入後即可核對並儲存。',
    'The template changed. Reload it to review and save.',
  ],
  missing: ['圖庫目前找不到原範本。', 'The original template is no longer in the library.'],
  load_failed: ['無法載入範本。', 'Could not load the template.'],
  saved: ['已儲存「{name}」。', 'Saved “{name}”.'],
  needs_reload: [
    '已儲存「{name}」。重新載入即可在圖庫查看。',
    'Saved “{name}”. Reload to see it in the library.',
  ],
  reload: ['重新載入範本', 'Reload template'],
  reload_library: ['重新載入圖庫', 'Reload library'],
  reveal: ['在區塊庫查看', 'Show in block library'],
} as const

export const templateDetailsDialogCss = `
.sigil-template-details-dialog {
  --template-bg:var(--sigil-color-surface,#fff);--template-text:var(--sigil-color-text,#0f172a);
  --template-muted:var(--sigil-color-muted,#475569);--template-line:var(--sigil-color-border,#cbd5e1);
  --template-accent:var(--sigil-color-accent,#4338ca);--template-on-accent:#fff;
  box-sizing:border-box;inline-size:min(26rem,calc(100% - 24px));max-block-size:calc(100dvh - 24px);
  overflow:auto;overscroll-behavior:contain;padding:16px;border-radius:10px;color-scheme:light;
  border:1px solid var(--template-line);background:var(--template-bg);
  color:var(--template-text);font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);
  box-shadow:0 16px 48px #0f172a45;
}
.sigil-template-details-dialog.sigil-theme-dark {
  color-scheme:dark;--template-bg:var(--sigil-color-surface,#1e293b);
  --template-text:var(--sigil-color-text,#f1f5f9);--template-muted:var(--sigil-color-muted,#cbd5e1);
  --template-line:var(--sigil-color-border,#64748b);--template-accent:var(--sigil-color-accent,#a5b4fc);
  --template-on-accent:#0f172a;
}
.sigil-template-details-dialog::backdrop {background:#0f172a70;}
.sigil-template-details-dialog h2 {font-size:1.125rem;margin:0 0 12px;overflow-wrap:anywhere;}
.sigil-template-details-dialog .sigil-template-details-fields {display:grid;gap:10px;}
.sigil-template-details-dialog label {display:grid;gap:4px;}
.sigil-template-details-dialog :is(input,textarea) {inline-size:100%;min-inline-size:0;box-sizing:border-box;font-size:16px;}
.sigil-template-details-dialog textarea {resize:vertical;}
.sigil-template-details-dialog :is(button,input,textarea) {
  min-block-size:44px;border:1px solid var(--template-line);border-radius:6px;padding:6px 10px;
  background:var(--template-bg);color:var(--template-text);
}
.sigil-template-details-dialog button {font:inherit;font-weight:550;cursor:pointer;}
.sigil-template-details-dialog button.sigil-btn--primary {background:var(--template-accent);color:var(--template-on-accent);border-color:transparent;}
.sigil-template-details-dialog button:disabled {opacity:.55;cursor:default;}
.sigil-template-details-dialog :is(button,input,textarea):focus-visible {
  outline:2px solid var(--sigil-color-focus,#4f46e5);outline-offset:1px;
}
.sigil-template-details-dialog small {color:var(--template-muted);overflow-wrap:anywhere;}
.sigil-template-details-dialog footer {display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;margin-block-start:12px;}
.sigil-template-details-dialog [role=status] {margin:8px 0 0;overflow-wrap:anywhere;}
.sigil-template-details-dialog [role=status]:empty,.sigil-template-details-dialog [hidden] {display:none;}
`

export function openTemplateDetailsDialog(options: {
  mount: HTMLElement
  surface: HTMLElement
  trigger: HTMLElement
  template: TemplateDef
  copy: boolean
  imported?: boolean
  i18n?: I18n
  save(
    expected: TemplateDef,
    next: TemplateDef,
    canWrite: () => boolean,
  ): Promise<TemplateSaveResult | 'stale'>
  read(id: string): Promise<TemplateDef | undefined>
  reload(id: string): Promise<boolean>
  onClose(reveal?: string): void
}): { close(): void } {
  const { mount, trigger, copy, i18n } = options
  const doc = mount.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-template-details-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = templateDetailsDialogCss
  const title = doc.createElement('h2')
  title.id = 'sigil-template-details-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  dialog.setAttribute('aria-modal', 'true')
  const form = doc.createElement('form')
  form.noValidate = true
  const fields = doc.createElement('div')
  fields.className = 'sigil-template-details-fields'
  function field() {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    const input = doc.createElement('input')
    input.className = 'sigil-input'
    input.type = 'text'
    input.autocomplete = 'off'
    label.append(caption, input)
    fields.append(label)
    return { caption, input }
  }
  const name = field()
  name.input.required = true
  const category = field()
  const usageNote = createTemplateUsageNoteField(doc)
  fields.append(usageNote.label)
  if (options.imported) {
    name.input.maxLength = category.input.maxLength = 200
    const { title, detail } = templateCardSummary(options.template.node)
    const summary = doc.createElement('small')
    summary.textContent = [title, detail].filter(Boolean).join(' · ')
    if (summary.textContent) fields.append(summary)
  }
  const status = doc.createElement('p')
  status.id = title.id + '-status'
  status.setAttribute('role', 'status')
  status.setAttribute('aria-atomic', 'true')
  const footer = doc.createElement('footer')
  const dismiss = doc.createElement('button')
  dismiss.type = 'button'
  dismiss.className = 'sigil-btn sigil-btn--ghost'
  const primary = doc.createElement('button')
  primary.type = 'submit'
  primary.className = 'sigil-btn sigil-btn--primary'
  footer.append(dismiss, primary)
  form.append(fields, status, footer)
  dialog.append(style, title, form)

  let expected = structuredClone(options.template)
  const id = copy ? createId() : expected.id
  let phase: 'edit' | 'stale' | 'saved' | 'needs-reload' = 'edit'
  let message: keyof typeof labels | undefined
  let savedName = ''
  let busy = false
  let closed = false
  let composing = false
  let imeTimer: number | undefined
  function t(key: keyof typeof labels, name = '') {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(
      i18n,
      'template_details.' + key,
      labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    ).replace('{name}', () => name)
  }

  function render() {
    title.textContent = t(options.imported ? 'import' : copy ? 'copy' : 'edit')
    name.caption.textContent = t('name')
    category.caption.textContent = t('category')
    usageNote.caption.textContent = t('usage_note')
    fields.hidden = phase === 'saved' || phase === 'needs-reload'
    name.input.readOnly =
      category.input.readOnly =
      usageNote.input.readOnly =
        busy || phase === 'stale'
    if (message === 'required') name.input.setAttribute('aria-invalid', 'true')
    else name.input.removeAttribute('aria-invalid')
    if (message === 'invalid_usage_note') {
      usageNote.input.setAttribute('aria-invalid', 'true')
      usageNote.input.setAttribute('aria-describedby', status.id)
    } else {
      usageNote.input.removeAttribute('aria-invalid')
      usageNote.input.removeAttribute('aria-describedby')
    }
    dismiss.disabled = busy
    primary.disabled = busy || (phase === 'edit' && !changed())
    dismiss.textContent = t(fields.hidden ? 'close' : 'cancel')
    if (phase === 'edit')
      primary.textContent = t(options.imported ? 'import' : copy ? 'create' : 'save')
    else if (phase === 'saved') primary.textContent = t('reveal')
    else primary.textContent = t(phase === 'stale' ? 'reload' : 'reload_library')
    const feedback = busy
      ? phase === 'edit'
        ? 'saving'
        : 'loading'
      : (message ??
        (phase === 'edit' ? undefined : phase === 'needs-reload' ? 'needs_reload' : phase))
    status.textContent = feedback ? t(feedback, savedName) : ''
  }

  function close(reveal?: string) {
    if (closed) return
    closed = true
    if (imeTimer !== undefined) doc.defaultView?.clearTimeout(imeTimer)
    observer.disconnect()
    stopLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    options.onClose(reveal)
  }

  function canWrite() {
    return (
      !closed &&
      dialog.isConnected &&
      options.surface.isConnected &&
      dialog.open &&
      !mount.closest('[hidden],[inert]') &&
      !options.surface.closest('[hidden],[inert]')
    )
  }

  function changed() {
    return (
      copy ||
      name.input.value.trim() !== expected.label ||
      category.input.value.trim() !== (expected.category ?? '') ||
      usageNote.input.value.trim() !== (expected.usageNote ?? '')
    )
  }

  async function submit() {
    if (!canWrite() || busy || composing || imeTimer !== undefined) return
    if (phase === 'saved') return close(id)
    if (phase === 'edit' && !name.input.value.trim()) {
      message = 'required'
      render()
      name.input.focus()
      return
    }
    const note = usageNote.input.value.trim()
    if (phase === 'edit') {
      if (!changed()) return
      if (!isTemplateUsageNote(note)) {
        message = 'invalid_usage_note'
        render()
        usageNote.input.focus()
        return
      }
    }
    message = undefined
    busy = true
    render()
    try {
      if (phase === 'stale') {
        const current = await options.read(id)
        if (!canWrite()) return
        if (current) {
          if (name.input.value.trim() === expected.label) name.input.value = current.label
          if (category.input.value.trim() === (expected.category ?? ''))
            category.input.value = current.category ?? ''
          if (note === (expected.usageNote ?? '')) usageNote.input.value = current.usageNote ?? ''
          expected = current
          phase = 'edit'
        } else message = 'missing'
      } else if (phase === 'needs-reload') {
        if (await options.reload(id)) phase = 'saved'
        else message = 'load_failed'
      } else {
        const label = name.input.value.trim()
        const group = category.input.value.trim()
        const next: TemplateDef = { ...expected, id, label }
        if (group) next.category = group
        else delete next.category
        if (note) next.usageNote = note
        else delete next.usageNote
        const result = await options.save(expected, next, canWrite)
        if (result === 'stale') phase = 'stale'
        else if (result === 'failed') message = 'failed'
        else {
          savedName = label
          phase = result === 'saved' ? 'saved' : 'needs-reload'
        }
      }
    } catch {
      message = phase === 'edit' ? 'failed' : 'load_failed'
    } finally {
      busy = false
      if (canWrite()) {
        render()
        if (phase === 'edit' && !message) name.input.focus()
        else primary.focus()
      }
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault()
    void submit()
  })
  form.addEventListener('compositionstart', () => {
    composing = true
  })
  form.addEventListener('compositionend', () => {
    composing = false
    if (imeTimer !== undefined) doc.defaultView?.clearTimeout(imeTimer)
    imeTimer = doc.defaultView?.setTimeout(() => {
      imeTimer = undefined
    })
  })
  form.addEventListener('input', () => {
    if (phase === 'edit' && !busy) {
      message = undefined
      render()
    }
  })
  dismiss.addEventListener('click', () => close())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (!busy) close()
  })
  dialog.addEventListener('close', () => close())
  const stopLocale = subscribeLocale(i18n, render)
  const observer = new MutationObserver(() => {
    if (!canWrite()) close()
  })
  for (
    let ancestor: HTMLElement | null = options.surface;
    ancestor;
    ancestor = ancestor.parentElement
  )
    observer.observe(ancestor, { childList: true, attributeFilter: ['hidden', 'inert'] })
  name.input.value = copy && !options.imported ? t('copy_name', expected.label) : expected.label
  category.input.value = expected.category ?? ''
  usageNote.input.value = expected.usageNote ?? ''
  render()
  mount.append(dialog)
  try {
    dialog.showModal()
    name.input.focus()
    name.input.select()
  } catch {
    close()
  }
  return { close }
}
