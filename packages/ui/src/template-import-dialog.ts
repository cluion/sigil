import { createId, type I18n, type ReactiveI18n, type TemplateDef } from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import { templateCardSummary } from './template-card-summary.js'
import { templateDetailsDialogCss } from './template-details-dialog.js'

type ImportError = { key: string; zh: string; en: string }
export type TemplateImportFile = { filename: string } & (
  { template: TemplateDef; error?: never } | { error: ImportError; template?: never }
)

const labels = {
  title: ['批次匯入範本', 'Import templates'],
  details: ['編輯名稱與分類', 'Edit name and category'],
  name: ['範本名稱', 'Template name'],
  category: ['分類', 'Category'],
  required: ['請輸入範本名稱。', 'Enter a template name.'],
  selected: ['已選 {count} 份', '{count} selected'],
  imported: ['已匯入 {count} 份', 'Imported {count}'],
  invalid: ['{count} 份無法匯入', '{count} unavailable'],
  saved: ['已匯入', 'Imported'],
  failed: ['儲存失敗，可以重試。', 'Could not save. You can try again.'],
  saving: ['正在匯入範本…', 'Importing templates…'],
  import: ['匯入所選範本', 'Import selected templates'],
  reload: ['重新載入圖庫', 'Reload library'],
  needs_reload: [
    '重新載入圖庫即可查看已匯入的範本。',
    'Reload the library to see the imported templates.',
  ],
  reveal: ['在區塊庫查看', 'Show in block library'],
  cancel: ['取消', 'Cancel'],
  close: ['關閉', 'Close'],
} as const

export const templateFileListCss = `
.sigil-template-file-list-dialog[open] {
  display:grid;grid-template-rows:auto minmax(0,1fr) auto auto;overflow:hidden;
  inline-size:min(37rem,calc(100% - 24px));
}
.sigil-template-file-list-dialog ul {
  display:grid;gap:8px;overflow:auto;overscroll-behavior:contain;
  list-style:none;margin:0;padding:2px 3px;scrollbar-gutter:stable;
}
.sigil-template-file-list-dialog li {
  min-inline-size:0;padding:8px 10px;border:1px solid var(--template-line);border-radius:8px;
}
.sigil-template-file-list-dialog li > label {
  display:flex;align-items:center;gap:8px;min-block-size:44px;cursor:pointer;
}
.sigil-template-file-list-dialog strong {display:block;overflow-wrap:anywhere;}
.sigil-template-file-list-dialog input[type=checkbox] {
  flex:none;inline-size:1.125rem;min-block-size:1.125rem;accent-color:var(--template-accent);
}
.sigil-template-file-list-dialog li p {margin:4px 0;overflow-wrap:anywhere;}
.sigil-template-file-list-dialog [data-error] {
  color:var(--sigil-color-danger,#9f1239);
}
.sigil-template-file-list-dialog.sigil-theme-dark [data-error] {
  color:var(--sigil-color-danger,#fda4af);
}
@media(max-width:420px) {
  .sigil-template-file-list-dialog footer > .sigil-btn--primary {flex:1 1 10rem;}
}
`

const css = `
.sigil-template-import-dialog .sigil-template-import-file {display:block;}
.sigil-template-import-dialog details {margin-block-start:4px;}
.sigil-template-import-dialog summary {min-block-size:44px;line-height:44px;cursor:pointer;}
.sigil-template-import-dialog .sigil-template-details-fields {
  grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr));
}
.sigil-template-import-dialog [aria-invalid=true] {border-color:currentColor;}
`

export function openTemplateImportDialog(options: {
  mount: HTMLElement
  surface: HTMLElement
  trigger: HTMLElement
  files: readonly TemplateImportFile[]
  i18n?: I18n
  save(template: TemplateDef): void | Promise<void>
  refresh(ids: readonly string[]): Promise<boolean>
  onClose(reveal?: string): void
}): { close(): void } {
  const { mount, surface, trigger, i18n } = options
  const doc = mount.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className =
    'sigil-template-details-dialog sigil-template-file-list-dialog sigil-template-import-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = templateDetailsDialogCss + templateFileListCss + css
  const title = doc.createElement('h2')
  title.id = 'sigil-template-import-' + createId()
  title.tabIndex = -1
  dialog.setAttribute('aria-labelledby', title.id)
  const files = doc.createElement('ul')
  files.setAttribute('aria-labelledby', title.id)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  status.setAttribute('aria-atomic', 'true')
  const footer = doc.createElement('footer')
  function button(primary = false) {
    const element = doc.createElement('button')
    element.type = 'button'
    element.className = primary ? 'sigil-btn sigil-btn--primary' : 'sigil-btn sigil-btn--ghost'
    return element
  }
  const dismiss = button()
  const reveal = button()
  const importSelected = button(true)
  footer.append(dismiss, reveal, importSelected)
  dialog.append(style, title, files, status, footer)

  function english() {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return /^en(?:-|$)/i.test(locale)
  }

  function t(key: keyof typeof labels, count = 0) {
    return uiText(i18n, 'template_import.' + key, labels[key][english() ? 1 : 0]).replace(
      '{count}',
      String(count),
    )
  }

  function field(value: string) {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    const input = doc.createElement('input')
    input.type = 'text'
    input.maxLength = 200
    input.autocomplete = 'off'
    input.value = value
    label.append(caption, input)
    return { label, caption, input }
  }

  let busy = false
  let closed = false
  let visibleInLibrary = false
  const savedIds: string[] = []
  const renderErrors: (() => void)[] = []
  const rows = options.files.flatMap(({ filename, template, error }, index) => {
    const item = doc.createElement('li')
    const file = doc.createElement('small')
    file.className = 'sigil-template-import-file'
    file.textContent = filename
    file.id = title.id + '-file-' + index
    files.append(item)
    if (error) {
      const feedback = doc.createElement('p')
      feedback.dataset.error = ''
      item.append(file, feedback)
      renderErrors.push(() => {
        feedback.textContent = uiText(
          i18n,
          'blocks.template_file_' + error.key,
          english() ? error.en : error.zh,
        )
      })
      return []
    }
    const selection = doc.createElement('label')
    const checkbox = doc.createElement('input')
    checkbox.type = 'checkbox'
    checkbox.checked = true
    checkbox.setAttribute('aria-describedby', file.id)
    checkbox.addEventListener('change', render)
    const name = doc.createElement('strong')
    selection.append(checkbox, name)
    const clue = doc.createElement('small')
    const summary = templateCardSummary(template.node)
    const details = doc.createElement('details')
    const edit = doc.createElement('summary')
    const fields = doc.createElement('div')
    fields.className = 'sigil-template-details-fields'
    const label = field(template.label)
    const category = field(template.category ?? '')
    fields.append(label.label, category.label)
    details.append(edit, fields)
    const feedback = doc.createElement('p')
    feedback.id = file.id + '-feedback'
    label.input.setAttribute('aria-describedby', feedback.id)
    label.input.required = true
    const row = {
      template,
      name,
      clue,
      summary,
      edit,
      details,
      label,
      category,
      checkbox,
      feedback,
      state: 'pending' as 'pending' | 'saved' | 'failed' | 'required',
    }
    item.append(selection, file, clue, details, feedback)
    fields.addEventListener('input', () => {
      if (row.state === 'required') row.state = 'pending'
      renderRow(row)
    })
    return [row]
  })

  function renderRow(row: (typeof rows)[number]) {
    const saved = row.state === 'saved'
    row.name.textContent = row.label.input.value.trim() || row.template.label
    row.clue.textContent = [
      row.category.input.value.trim(),
      row.summary.title,
      row.summary.detail,
      row.template.usageNote,
    ]
      .filter(Boolean)
      .join(' · ')
    row.edit.textContent = t('details')
    row.label.caption.textContent = t('name')
    row.category.caption.textContent = t('category')
    row.checkbox.disabled = row.label.input.disabled = row.category.input.disabled = busy || saved
    row.details.hidden = saved
    row.checkbox.checked = !saved && row.checkbox.checked
    if (row.state === 'required') row.label.input.setAttribute('aria-invalid', 'true')
    else row.label.input.removeAttribute('aria-invalid')
    row.feedback.toggleAttribute('data-error', row.state === 'required' || row.state === 'failed')
    row.feedback.textContent = row.state === 'pending' ? '' : t(row.state)
    row.feedback.hidden = row.state === 'pending'
  }

  function selected() {
    return rows.filter((row) => row.checkbox.checked && row.state !== 'saved')
  }

  function render() {
    title.textContent = t('title')
    rows.forEach(renderRow)
    renderErrors.forEach((renderError) => renderError())
    const count = selected().length
    const invalid = options.files.length - rows.length
    const text = [t('selected', count)]
    if (invalid) text.push(t('invalid', invalid))
    if (savedIds.length) {
      text.push(t('imported', savedIds.length))
      if (!visibleInLibrary) text.push(t('needs_reload'))
    }
    status.textContent = busy ? t('saving') : text.join(' · ')
    importSelected.textContent = t('import')
    importSelected.hidden = !rows.length || (!!savedIds.length && !count)
    importSelected.disabled = busy || !count
    dismiss.textContent = t(savedIds.length || !rows.length ? 'close' : 'cancel')
    dismiss.disabled = busy
    reveal.hidden = !savedIds.length
    reveal.textContent = t(visibleInLibrary ? 'reveal' : 'reload')
    reveal.disabled = busy
  }

  function current() {
    return (
      !closed &&
      dialog.open &&
      dialog.isConnected &&
      trigger.isConnected &&
      surface.isConnected &&
      !surface.closest('[hidden],[inert]') &&
      !mount.closest('[hidden],[inert]')
    )
  }

  function close(id?: string) {
    if (closed) return
    closed = true
    observer.disconnect()
    stopLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    options.onClose(id)
  }

  async function refresh() {
    visibleInLibrary = false
    if (savedIds.length) visibleInLibrary = await options.refresh(savedIds)
  }

  function finish() {
    busy = false
    if (!current()) return
    render()
    if (!importSelected.disabled) importSelected.focus()
    else if (!reveal.hidden) reveal.focus()
    else dismiss.focus()
  }

  async function saveSelected() {
    if (!current() || busy) return
    const pending = selected()
    if (!pending.length) return
    const unnamed = pending.find((row) => !row.label.input.value.trim())
    if (unnamed) {
      unnamed.state = 'required'
      unnamed.details.open = true
      renderRow(unnamed)
      unnamed.label.input.focus()
      return
    }
    busy = true
    render()
    try {
      for (const row of pending) {
        if (!current()) break
        const label = row.label.input.value.trim()
        const category = row.category.input.value.trim() || undefined
        try {
          await options.save({ ...row.template, label, category })
          row.state = 'saved'
          savedIds.push(row.template.id)
        } catch {
          row.state = 'failed'
        }
        if (current()) renderRow(row)
      }
      await refresh()
    } finally {
      finish()
    }
  }

  async function showInLibrary() {
    if (!current() || busy) return
    if (visibleInLibrary) return close(savedIds[0])
    busy = true
    render()
    try {
      await refresh()
    } finally {
      finish()
      if (current()) reveal.focus()
    }
  }

  importSelected.addEventListener('click', () => void saveSelected())
  reveal.addEventListener('click', () => void showInLibrary())
  dismiss.addEventListener('click', () => close())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    if (!busy) close()
  })
  dialog.addEventListener('close', () => close())
  const stopLocale = subscribeLocale(i18n, render)
  const observer = new MutationObserver(() => {
    if (!current()) close()
  })
  for (let ancestor: HTMLElement | null = surface; ancestor; ancestor = ancestor.parentElement)
    observer.observe(ancestor, { childList: true, attributeFilter: ['hidden', 'inert'] })
  render()
  mount.append(dialog)
  try {
    dialog.showModal()
    title.focus({ preventScroll: true })
  } catch {
    close()
  }
  return { close }
}
