import {
  createId,
  findNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { copyPlainText } from './clipboard-text.js'
import {
  componentCssSelector,
  writeDeviceDeclarations,
  writeResponsiveComponentCss,
} from './component-css.js'
import { componentDisplayName } from './component-name.js'
import { cssDeclarationDialogStyles } from './css-declaration-dialog-styles.js'
import { downloadFile, downloadFilename } from './download-file.js'
import { uiText } from './i18n.js'
import { deviceLabel } from './style-device.js'

const labels = {
  title: ['複製元件 CSS', 'Copy component CSS'],
  format: ['CSS 格式', 'CSS format'],
  declarations: ['目前裝置宣告', 'Current device declarations'],
  responsive: ['響應式 CSS', 'Responsive CSS'],
  selector: ['CSS 選擇器', 'CSS selector'],
  selectorError: ['請輸入有效的 CSS 選擇器。', 'Enter a valid CSS selector.'],
  output: ['CSS 文字', 'CSS text'],
  copy: ['複製 CSS', 'Copy CSS'],
  copied: ['已複製 CSS。', 'CSS copied.'],
  manual: [
    '已選取 CSS 文字，可使用系統複製。',
    'CSS text selected. Use your system’s Copy command.',
  ],
  download: ['下載 .css', 'Download .css'],
  downloadFailed: [
    '無法下載 CSS。可以改用複製。',
    'Could not download the CSS. You can copy it instead.',
  ],
  skipped: ['有 {count} 項宣告格式有誤，未列入輸出。', '{count} malformed declarations omitted.'],
  empty: ['這個範圍沒有可輸出的宣告。', 'There are no declarations to export in this scope.'],
  close: ['關閉', 'Close'],
} as const

const styles = `
${cssDeclarationDialogStyles}
.sigil-component-css-dialog header {display:flex;align-items:center;justify-content:space-between;gap:8px;}
.sigil-component-css-dialog header button {flex:none;}
.sigil-component-css-dialog :is(select,input) {min-block-size:44px;}
.sigil-component-css-dialog select {font-family:inherit;}
.sigil-component-css-dialog label ~ label {margin-block-start:8px;}
.sigil-component-css-dialog textarea {max-block-size:42dvh;font-size:.9rem;scrollbar-width:thin;}
.sigil-component-css-dialog [data-css-copy-note]:not(:empty) {color:var(--st-muted);margin-block-start:8px;}
`

export function openComponentCssDialog(options: {
  engine: Engine
  nodeId: string
  device: ResponsiveDevice
  trigger: HTMLButtonElement
  signal: AbortSignal
  i18n?: I18n
}) {
  const { engine, nodeId, device, trigger, signal, i18n } = options
  const doc = trigger.ownerDocument
  const mount = trigger.closest<HTMLElement>('.sigil-app,.sigil-sdk') ?? doc.body
  const rootId = engine.getTree().id
  function target() {
    const root = engine.getTree()
    if (!signal.aborted && root.id === rootId && nodeId === engine.getSelection())
      return findNode(root, nodeId)
  }
  const initial = target()
  if (
    !initial ||
    !trigger.isConnected ||
    trigger.closest('[hidden],[inert]') ||
    mount.querySelector('.sigil-component-css-dialog[open]')
  )
    return

  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  const language = /^en(?:-|$)/i.test(locale) ? 1 : 0
  const t = (key: keyof typeof labels) =>
    uiText(i18n, 'style.copy_css_' + key, labels[key][language])
  const id = 'sigil-copy-css-' + createId()
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-css-declaration-dialog sigil-component-css-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = id + '-title'
  title.textContent = t('title')
  const scope = doc.createElement('p')
  scope.id = id + '-scope'
  scope.setAttribute('data-css-dialog-scope', '')
  dialog.setAttribute('aria-labelledby', title.id)
  dialog.setAttribute('aria-describedby', scope.id)

  function label(key: keyof typeof labels, input: HTMLElement) {
    const container = doc.createElement('label')
    const caption = doc.createElement('span')
    caption.textContent = t(key)
    container.append(caption, input)
    return container
  }
  const format = doc.createElement('select')
  for (const key of ['declarations', 'responsive'] as const) {
    const option = doc.createElement('option')
    option.value = key
    option.textContent = t(key)
    format.append(option)
  }
  format.value = writeDeviceDeclarations(initial, device).text ? 'declarations' : 'responsive'
  const selector = doc.createElement('input')
  selector.value = componentCssSelector(initial, (value) => CSS.escape(value))
  selector.autocomplete = 'off'
  selector.spellcheck = false
  const selectorField = label('selector', selector)
  const selectorError = doc.createElement('p')
  selectorError.id = id + '-selector-error'
  selectorError.setAttribute('role', 'alert')
  selectorError.textContent = t('selectorError')
  selector.setAttribute('aria-describedby', selectorError.id)
  const output = doc.createElement('textarea')
  output.readOnly = true
  output.rows = 9
  const note = doc.createElement('p')
  note.setAttribute('data-css-copy-note', '')
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  status.setAttribute('data-css-copy-note', '')
  const footer = doc.createElement('footer')
  function button(parent: HTMLElement, key: keyof typeof labels, action: () => void) {
    const control = doc.createElement('button')
    control.type = 'button'
    control.textContent = t(key)
    control.addEventListener('click', action)
    parent.append(control)
    return control
  }
  header.append(title)
  button(header, 'close', close)
  const download = button(footer, 'download', downloadCss)
  const copy = button(footer, 'copy', () => void copyCss())
  copy.setAttribute('data-css-dialog-primary', '')
  dialog.append(
    style,
    header,
    scope,
    label('format', format),
    selectorField,
    selectorError,
    label('output', output),
    note,
    status,
    footer,
  )

  let closed = false
  let copying = false
  let revision = 0
  let componentName = ''
  function validSelector(value: string): boolean {
    try {
      doc.createDocumentFragment().querySelector(value)
      return true
    } catch {
      return false
    }
  }

  function refresh() {
    const node = target()
    if (!node) return close()
    const responsive = format.value === 'responsive'
    componentName = componentDisplayName(node, { i18n, root: nodeId === rootId })
    scope.textContent = responsive
      ? componentName
      : `${componentName} · ${deviceLabel(device, i18n)}`
    selectorField.hidden = download.hidden = !responsive
    const rule = selector.value.trim()
    const invalid = responsive && !validSelector(rule)
    selectorError.hidden = !invalid
    if (invalid) selector.setAttribute('aria-invalid', 'true')
    else selector.removeAttribute('aria-invalid')
    const result = invalid
      ? undefined
      : responsive
        ? writeResponsiveComponentCss(node, rule)
        : writeDeviceDeclarations(node, device)
    const text = result?.text ?? ''
    if (text !== output.value) {
      revision++
      output.value = text
      status.textContent = ''
    }
    note.textContent = result?.skipped.length
      ? t('skipped').replace('{count}', String(result.skipped.length))
      : result && !text
        ? t('empty')
        : ''
    copy.disabled = download.disabled = !text
  }

  function change() {
    status.textContent = ''
    refresh()
  }
  async function copyCss() {
    if (copying || !dialog.open || closed || !output.value) return
    const generation = revision
    copying = true
    copy.setAttribute('aria-disabled', 'true')
    const copied = await copyPlainText(doc, output.value)
    copying = false
    if (!dialog.open || closed) return
    copy.removeAttribute('aria-disabled')
    if (generation !== revision) return
    status.textContent = t(copied ? 'copied' : 'manual')
    if (!copied) {
      output.focus({ preventScroll: true })
      output.select()
    }
  }
  function downloadCss() {
    if (!dialog.open || closed || download.hidden || !output.value) return
    const filename = downloadFilename(componentName, 'component', 'css')
    if (
      !downloadFile(
        mount,
        new Blob([output.value + '\n'], { type: 'text/css;charset=utf-8' }),
        filename,
      )
    )
      status.textContent = t('downloadFailed')
  }

  const unsubscribe = engine.subscribe((event) => {
    if (event.type === 'patch' || event.type === 'tree' || event.type === 'selection') refresh()
  })
  const abort = () => close()
  function close() {
    if (closed) return
    closed = true
    unsubscribe()
    signal.removeEventListener('abort', abort)
    if (dialog.open) dialog.close()
    dialog.remove()
    if (!signal.aborted && trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
  }
  signal.addEventListener('abort', abort, { once: true })
  format.addEventListener('change', change)
  selector.addEventListener('input', change)
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    close()
  })
  dialog.addEventListener('close', close)
  refresh()
  mount.append(dialog)
  try {
    dialog.showModal()
    format.focus({ preventScroll: true })
  } catch {
    close()
  }
}
