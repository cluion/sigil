import { createId, type I18n, type ReactiveI18n, type TemplateDef } from '@cluion/sigil-core'
import { downloadFile, downloadFilename } from './download-file.js'
import { subscribeLocale, uiText } from './i18n.js'
import { templateDetailsDialogCss } from './template-details-dialog.js'
import {
  prepareTemplateCollectionEntry,
  TEMPLATE_COLLECTION_COUNT,
  TEMPLATE_COLLECTION_LIMIT,
  templateCollectionBytes,
  writeTemplateCollection,
} from './template-file.js'
import { templateFileListCss } from './template-import-dialog.js'

const labels = {
  title: ['下載範本套件', 'Download collection'],
  download: ['下載已選範本', 'Download selected templates'],
  cancel: ['取消', 'Cancel'],
  select_all: ['選取所有可下載範本', 'Select all downloadable templates'],
  selected: ['已選 {count} 份範本', '{count} selected'],
  unsupported: ['此範本包含檔案格式不支援的內容。', 'This template contains unsupported content.'],
  size: [
    '套件最多 {limit} MiB，請減少選取的範本。',
    'Collections can be up to {limit} MiB. Select fewer templates.',
  ],
  count: [
    '每個套件最多 {limit} 份範本，請調整選取項目。',
    'Collections can contain up to {limit} templates. Select fewer templates.',
  ],
  failed: ['無法下載範本套件，可以重試。', 'Could not download the collection. You can try again.'],
} as const

const css = `
.sigil-template-export-dialog[open] {
  grid-template-rows:auto auto minmax(0,1fr) auto auto;
}
.sigil-template-export-dialog > label {
  display:flex;align-items:center;gap:8px;min-block-size:44px;margin-block-end:8px;
  padding-inline:10px;cursor:pointer;
}
.sigil-template-export-dialog label > span {min-inline-size:0;overflow-wrap:anywhere;}
.sigil-template-export-dialog li:has(input:disabled) > label {cursor:default;}
`

export function openTemplateExportDialog(options: {
  mount: HTMLElement
  surface: HTMLElement
  trigger: HTMLElement
  templates: readonly { template: TemplateDef; description?: string }[]
  i18n?: I18n
  onClose(): void
}): { close(): void } {
  const { mount, surface, trigger, i18n } = options
  const doc = mount.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className =
    'sigil-template-details-dialog sigil-template-file-list-dialog sigil-template-export-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = templateDetailsDialogCss + templateFileListCss + css
  const title = doc.createElement('h2')
  title.id = 'sigil-template-export-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const list = doc.createElement('ul')
  list.setAttribute('aria-labelledby', title.id)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  status.setAttribute('aria-atomic', 'true')
  const footer = doc.createElement('footer')
  const dismiss = doc.createElement('button')
  dismiss.type = 'button'
  const submit = doc.createElement('button')
  submit.type = 'button'
  submit.className = 'sigil-btn sigil-btn--primary'
  footer.append(dismiss, submit)

  function checkbox() {
    const label = doc.createElement('label')
    const input = doc.createElement('input')
    input.type = 'checkbox'
    label.append(input)
    return { label, input }
  }

  const master = checkbox()
  const selectAllCaption = doc.createElement('span')
  master.label.append(selectAllCaption)
  dialog.append(style, title, master.label, list, status, footer)
  const rows = options.templates.map(({ template, description }, index) => {
    const row = doc.createElement('li')
    const selection = checkbox()
    const text = doc.createElement('span')
    const name = doc.createElement('strong')
    name.textContent = template.label
    name.id = title.id + '-name-' + index
    selection.input.setAttribute('aria-labelledby', name.id)
    text.append(name)
    const clue = [template.category, description]
      .filter((value, i, values) => value && values.indexOf(value) === i)
      .join(' · ')
    if (clue) {
      const detail = doc.createElement('small')
      detail.textContent = clue
      detail.id = title.id + '-clue-' + index
      selection.input.setAttribute('aria-describedby', detail.id)
      text.append(detail)
    }
    selection.label.append(text)
    row.append(selection.label)
    const bytes = prepareTemplateCollectionEntry(template)?.bytes ?? 0
    selection.input.checked = bytes > 0
    selection.input.disabled = !bytes
    const error = doc.createElement('p')
    error.dataset.error = ''
    if (!bytes) row.append(error)
    list.append(row)
    selection.input.addEventListener('change', selectionChanged)
    return { input: selection.input, template, bytes, error }
  })
  const available = rows.filter((row) => row.bytes)
  let closed = false
  let failed = false

  function t(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'template_export.' + key, labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }

  function selectedRows() {
    return available.filter(({ input }) => input.checked)
  }

  function render() {
    title.textContent = t('title')
    selectAllCaption.textContent = t('select_all')
    dismiss.textContent = t('cancel')
    submit.textContent = t('download')
    for (const row of rows) {
      if (!row.bytes) row.error.textContent = t('unsupported')
    }
    const selection = selectedRows()
    const count = selection.length
    const overCount = count > TEMPLATE_COLLECTION_COUNT
    const overSize = templateCollectionBytes(selection) > TEMPLATE_COLLECTION_LIMIT
    master.input.disabled = !available.length
    master.input.checked = count > 0 && count === available.length
    master.input.indeterminate = count > 0 && count < available.length
    submit.disabled = !count || overCount || overSize
    const messages = [t('selected').replace('{count}', String(count))]
    if (overCount) messages.push(t('count').replace('{limit}', String(TEMPLATE_COLLECTION_COUNT)))
    if (overSize)
      messages.push(t('size').replace('{limit}', String(TEMPLATE_COLLECTION_LIMIT / (1024 * 1024))))
    if (failed) messages.push(t('failed'))
    status.textContent = messages.join(' · ')
    status.toggleAttribute('data-error', overCount || overSize || failed)
  }

  function selectionChanged() {
    failed = false
    render()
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

  function close() {
    if (closed) return
    closed = true
    observer.disconnect()
    stopLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    options.onClose()
  }

  master.input.addEventListener('change', () => {
    for (const row of available) row.input.checked = master.input.checked
    selectionChanged()
  })
  submit.addEventListener('click', () => {
    if (!current() || submit.disabled) return
    const selection = selectedRows()
    const entries = []
    let bytes = 0
    for (const row of selection) {
      const entry = prepareTemplateCollectionEntry(row.template)
      if (!entry || bytes + entry.bytes > TEMPLATE_COLLECTION_LIMIT) break
      bytes += entry.bytes
      entries.push(entry)
    }
    const text = entries.length === selection.length ? writeTemplateCollection(entries) : undefined
    if (
      text &&
      downloadFile(
        mount,
        new Blob([text], { type: 'application/json' }),
        downloadFilename('templates', 'templates', 'sigil-template-collection.json'),
      )
    )
      close()
    else {
      failed = true
      render()
    }
  })
  dismiss.addEventListener('click', close)
  dialog.addEventListener('close', close)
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
    const firstControl = master.input.disabled ? dismiss : master.input
    firstControl.focus({ preventScroll: true })
  } catch {
    close()
  }
  return { close }
}
