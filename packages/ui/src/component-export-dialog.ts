import {
  createId,
  escapeHtml,
  isPageDirection,
  isPageLanguageTag,
  listUnresolvedHtmlReferences,
  readPageMetadataUrl,
  removeHtmlReferencesOutsideFragment,
  type ComponentNode,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
  type SigilDoc,
} from '@cluion/sigil-core'
import { BLOCK_PREVIEW_DEVICE_WIDTHS, createBlockPreviewFrame } from './block-preview-frame.js'
import { copyPlainText } from './clipboard-text.js'
import { collectComponentExportLinks, referComponentLinksToPage } from './component-export-links.js'
import { readComponentMarkdown } from './component-export-markdown.js'
import { readComponentText } from './component-export-text.js'
import { componentDisplayName } from './component-name.js'
import { downloadFile, downloadFilename } from './download-file.js'
import { subscribeLocale, uiText } from './i18n.js'
import {
  deviceForViewportWidth,
  isViewportWidth,
  MAX_VIEWPORT_WIDTH,
  MIN_VIEWPORT_WIDTH,
} from './viewport-width.js'

type HtmlParts = { styles: string; html: string }

const copy = {
  title: ['匯出元件', 'Export component'],
  source: ['HTML 片段', 'HTML fragment'],
  text: ['純文字', 'Plain text'],
  markdown: ['Markdown', 'Markdown'],
  textContext: ['取自開啟匯出時的畫布內容。', 'From the canvas when this export was opened.'],
  preview: ['版面預覽', 'Layout preview'],
  view: ['檢視方式', 'View'],
  device: ['預覽裝置', 'Preview device'],
  width: ['預覽寬度（px）', 'Preview width (px)'],
  invalidWidth: ['請輸入 {min} 至 {max} 之間的整數。', 'Enter a whole number from {min} to {max}.'],
  desktop: ['桌面', 'Desktop'],
  tablet: ['平板', 'Tablet'],
  mobile: ['手機', 'Mobile'],
  previewFailed: ['目前無法顯示版面預覽。', 'The layout preview is unavailable.'],
  include: ['包含頁面 CSS', 'Include page CSS'],
  pageStyle: [
    '頁面 CSS 可能影響貼入頁面的其他內容。',
    'Page CSS can affect other content where you paste the fragment.',
  ],
  references: [
    '{count} 個參照缺少片段內的目標',
    '{count} references without a target in this fragment',
  ],
  oneReference: ['1 個參照缺少片段內的目標', '1 reference without a target in this fragment'],
  cleanedReferences: ['片段外參照已清理', 'References outside the fragment removed'],
  handledReferences: ['片段外參照已處理', 'References outside the fragment resolved'],
  cleanReferences: ['清理指向原頁的參照', 'Remove references to the original page'],
  cleanReferencesHelp: [
    '只清理能在原頁找到目標的參照。受影響的頁內連結會保留文字並取消跳轉。',
    'This removes references with known targets on the original page. Affected links keep their text and stop navigating.',
  ],
  cleanReferencesWithLinks: [
    '保留已轉換的連結，清理其餘指向片段外已知目標的參照。',
    'Keeps the updated links and removes other references to known targets outside the fragment.',
  ],
  referLinks: ['讓片段外的連結連回原頁', 'Link back to the original page'],
  referLinksHelp: [
    'HTML 會用原頁網址開啟片段外的區段。',
    'The exported HTML will open those sections on the original page.',
  ],
  originalUrl: ['原頁網址', 'Original page URL'],
  originalUrlInvalid: [
    '請輸入完整的 HTTP 或 HTTPS 頁面網址，並移除 # 後的區段。',
    'Enter a full HTTP or HTTPS page URL without a # fragment.',
  ],
  originalUrlRequired: ['請確認原頁網址', 'Check the original page URL'],
  copy: ['複製 HTML', 'Copy HTML'],
  copyText: ['複製純文字', 'Copy plain text'],
  copyMarkdown: ['複製 Markdown', 'Copy Markdown'],
  copied: ['已複製 HTML。', 'HTML copied.'],
  copiedText: ['已複製純文字。', 'Plain text copied.'],
  copiedMarkdown: ['已複製 Markdown。', 'Markdown copied.'],
  manual: ['請複製已選取的 HTML。', 'Copy the selected HTML.'],
  manualText: ['請複製已選取的純文字。', 'Copy the selected plain text.'],
  manualMarkdown: ['請複製已選取的 Markdown。', 'Copy the selected Markdown.'],
  download: ['下載 .html', 'Download .html'],
  downloadText: ['下載 .txt', 'Download .txt'],
  downloadMarkdown: ['下載 .md', 'Download .md'],
  preparing: ['正在準備下載…', 'Preparing download…'],
  downloaded: ['已開始下載。', 'Download started.'],
  downloadFailed: [
    '無法下載元件。可重試或複製 HTML。',
    'Could not download the component. Retry or copy the HTML.',
  ],
  unavailable: ['這個元件沒有可匯出的 HTML。', 'This component has no HTML to export.'],
  noText: [
    '此元件在目前畫布沒有可匯出的文字。',
    'This component has no text to export on the current canvas.',
  ],
  downloadTextFailed: [
    '無法下載純文字。可重試或複製文字。',
    'Could not download the text. Retry or copy the text.',
  ],
  downloadMarkdownFailed: [
    '無法下載 Markdown。可重試或複製 Markdown。',
    'Could not download the Markdown. Retry or copy the Markdown.',
  ],
  close: ['關閉', 'Close'],
} as const
const previewDevices = ['desktop', 'tablet', 'mobile'] as const

const styles = `
.sigil-component-export {
  --export-surface:var(--sigil-color-surface,var(--chrome-surface,#fff));
  --export-line:var(--sigil-color-border-strong,var(--chrome-line,#94a3b8));
  --export-accent:var(--sigil-color-accent,var(--chrome-accent,#4338ca));
  box-sizing:border-box;width:min(680px,calc(100% - 20px));max-height:calc(100dvh - 20px);
  padding:0;border:1px solid var(--export-line);border-radius:12px;
  color:var(--sigil-color-text,var(--chrome-text,#172033));background:var(--export-surface);
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-theme-dark .sigil-component-export {color-scheme:dark;}
.sigil-component-export[open] {display:grid;grid-template-rows:auto minmax(0,1fr) auto;}
.sigil-component-export::backdrop {background:#0f172a88;}
.sigil-component-export :is(header,section,footer) {padding:10px 14px;min-width:0;}
.sigil-component-export header {border-block-end:1px solid var(--export-line);}
.sigil-component-export h2 {margin:0;font-size:18px;}
.sigil-component-export header p {margin:3px 0 0;overflow-wrap:anywhere;color:var(--sigil-color-muted,var(--chrome-muted,#475569));}
.sigil-component-export section {display:grid;gap:8px;overflow:auto;}
.sigil-component-export-check:not([hidden]) {
  display:flex;gap:8px;min-height:44px;align-items:center;cursor:pointer;
}
.sigil-component-export-check input {flex-shrink:0;}
.sigil-component-export-reference-help {
  color:var(--sigil-color-muted,var(--chrome-muted,#475569));
}
.sigil-component-export-url:not([hidden]) {display:grid;gap:4px;margin-block:6px;}
.sigil-component-export-url input {
  box-sizing:border-box;inline-size:100%;min-height:44px;padding:6px 8px;
  border:1px solid var(--export-line);border-radius:6px;background:var(--export-surface);color:inherit;font:inherit;font-size:16px;
}
.sigil-component-export-url input[aria-invalid=true] {border-color:var(--sigil-color-danger,#b91c1c);}
.sigil-component-export-link-results {display:grid;gap:4px;}
.sigil-component-export textarea {
  box-sizing:border-box;width:100%;min-height:clamp(92px,33dvh,320px);resize:vertical;padding:8px;
  border:1px solid var(--export-line);border-radius:6px;
  background:var(--sigil-color-surface-2,var(--chrome-tint,#f1f5f9));color:inherit;font:13px/1.6 var(--sigil-font-mono,monospace);
}
.sigil-component-export :is(p,ul) {margin:0;}
.sigil-component-export ul {padding-inline-start:24px;overflow-wrap:anywhere;}
.sigil-component-export summary {min-height:44px;align-content:center;cursor:pointer;}
.sigil-component-export-controls {
  display:flex;align-items:center;flex-wrap:wrap;gap:4px;
}
.sigil-component-export-views {gap:8px;}
.sigil-component-export-width {
  margin-inline-start:auto;display:flex;align-items:center;gap:4px;
  color:var(--sigil-color-muted,var(--chrome-muted,#475569));white-space:nowrap;
}
.sigil-component-export-width input {
  box-sizing:border-box;width:64px;min-height:44px;padding:4px;
  border:1px solid var(--export-line);border-radius:6px;background:var(--export-surface);
  color:var(--sigil-color-text,var(--chrome-text,#172033));text-align:center;
  font:inherit;font-size:16px;font-variant-numeric:tabular-nums;appearance:textfield;
}
.sigil-component-export-width input::-webkit-inner-spin-button {appearance:none;}
.sigil-component-export-width input[aria-invalid=true] {border-color:var(--sigil-color-danger,#b91c1c);}
.sigil-component-export-preview {display:grid;gap:8px;min-width:0;}
.sigil-component-export-preview .sigil-block-preview-frame {
  border:1px solid var(--export-line);border-radius:6px;
}
.sigil-component-export footer {
  display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:6px;
  border-block-start:1px solid var(--export-line);
}
.sigil-component-export button {
  box-sizing:border-box;min-height:44px;padding:4px 10px;border:1px solid var(--export-line);
  border-radius:6px;background:var(--export-surface);color:inherit;font:inherit;cursor:pointer;
}
.sigil-component-export button:is([data-primary],[aria-pressed=true]) {
  background:var(--export-accent);color:var(--sigil-color-on-accent,var(--chrome-on-accent,#fff));
}
.sigil-component-export footer button:disabled {opacity:.55;cursor:default;}
.sigil-component-export :is(input,textarea,summary,button,[role=region]):focus-visible {
  outline:2px solid var(--sigil-color-focus,var(--export-accent));outline-offset:-2px;
}
.sigil-component-export [role=status] {flex:1 0 100%;min-width:0;text-align:start;}
.sigil-component-export [role=status]:empty {display:none;}
.sigil-component-export [role=alert]:empty {display:none;}
.sigil-component-export [hidden] {display:none;}
@media(max-width:480px){
  .sigil-component-export :is(header,section,footer){padding:8px;}
  .sigil-component-export footer{gap:4px;}
  .sigil-component-export footer > button{flex:1 1 0;}
  .sigil-component-export footer > [data-primary]{flex-basis:100%;}
  .sigil-component-export :is(footer, .sigil-component-export-devices) button{padding-inline:6px;}
  .sigil-component-export-width input{width:51px;}
  .sigil-component-export-views {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));}
}
`

export function openComponentExportDialog(options: {
  mount: HTMLElement
  trigger: HTMLElement
  document: SigilDoc
  node: ComponentNode
  canvasFrame?: HTMLIFrameElement
  publicPageUrl?: string
  initialDevice?: ResponsiveDevice
  initialViewportWidth?: number | null
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  serialize(doc: SigilDoc): HtmlParts
  prepareDownload?: (doc: SigilDoc, signal: AbortSignal) => SigilDoc | Promise<SigilDoc>
  onClose(): void
}): { close(): void } {
  const { mount, trigger, i18n, node } = options
  const doc = mount.ownerDocument
  const { canvasFrame } = options
  const textFormats = {
    text: {
      label: 'text',
      value: canvasFrame ? readComponentText(canvasFrame, node.id) : '',
      copy: 'copyText',
      copied: 'copiedText',
      manual: 'manualText',
      download: 'downloadText',
      failed: 'downloadTextFailed',
      extension: 'txt',
      mediaType: 'text/plain',
    },
    markdown: {
      label: 'markdown',
      value: canvasFrame ? readComponentMarkdown(canvasFrame, node.id) : '',
      copy: 'copyMarkdown',
      copied: 'copiedMarkdown',
      manual: 'manualMarkdown',
      download: 'downloadMarkdown',
      failed: 'downloadMarkdownFailed',
      extension: 'md',
      mediaType: 'text/markdown',
    },
  } as const
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-component-export'
  const style = doc.createElement('style')
  style.textContent = styles
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-component-export-' + createId()
  const name = doc.createElement('p')
  dialog.setAttribute('aria-labelledby', title.id)
  header.append(title, name)

  const body = doc.createElement('section')
  const cssField = doc.createElement('label')
  cssField.className = 'sigil-component-export-check'
  const include = doc.createElement('input')
  include.type = 'checkbox'
  const cssLabel = doc.createElement('span')
  const hasPageCss = options.document.stylesheets?.some(({ rules }) => rules.trim())
  cssField.append(include, cssLabel)
  const cssNote = doc.createElement('p')
  const dependencies = doc.createElement('details')
  const refsLabel = doc.createElement('summary')
  const refs = listUnresolvedHtmlReferences(node)
  const pageLinks = collectComponentExportLinks(node, options.document.root, refs, options.richText)
  const cleanedRoot = refs.length
    ? removeHtmlReferencesOutsideFragment(node, options.document.root)
    : node
  const refsList = doc.createElement('ul')
  const cleanField = doc.createElement('label')
  cleanField.className = 'sigil-component-export-check'
  cleanField.hidden = cleanedRoot === node
  const clean = doc.createElement('input')
  clean.type = 'checkbox'
  const cleanLabel = doc.createElement('span')
  const cleanHelp = doc.createElement('p')
  cleanHelp.id = title.id + '-reference-help'
  cleanHelp.className = 'sigil-component-export-reference-help'
  cleanHelp.hidden = cleanField.hidden
  clean.setAttribute('aria-describedby', cleanHelp.id)
  cleanField.append(clean, cleanLabel)
  const linkField = doc.createElement('label')
  linkField.className = 'sigil-component-export-check'
  linkField.hidden = !pageLinks.length
  const refer = doc.createElement('input')
  refer.type = 'checkbox'
  const linkLabel = doc.createElement('span')
  linkField.append(refer, linkLabel)
  const urlField = doc.createElement('label')
  urlField.className = 'sigil-component-export-url'
  const urlLabel = doc.createElement('span')
  const pageUrl = doc.createElement('input')
  pageUrl.type = 'url'
  pageUrl.dir = 'ltr'
  pageUrl.spellcheck = false
  pageUrl.value =
    readPageMetadataUrl(options.publicPageUrl?.trim()) ??
    readPageMetadataUrl(options.document.meta?.canonicalUrl) ??
    ''
  urlField.append(urlLabel, pageUrl)
  const linkHint = doc.createElement('p')
  linkHint.className = 'sigil-component-export-reference-help'
  linkHint.id = title.id + '-page-link-help'
  const urlError = doc.createElement('p')
  urlError.id = title.id + '-page-url-error'
  urlError.setAttribute('role', 'alert')
  refer.setAttribute('aria-describedby', linkHint.id)
  const linkResults = doc.createElement('ul')
  linkResults.className = 'sigil-component-export-link-results'
  dependencies.append(
    refsLabel,
    refsList,
    linkField,
    linkHint,
    urlField,
    urlError,
    linkResults,
    cleanField,
    cleanHelp,
  )
  const views = doc.createElement('div')
  views.className = 'sigil-component-export-controls sigil-component-export-views'
  views.setAttribute('role', 'group')
  const sourceButton = doc.createElement('button')
  const textButton = doc.createElement('button')
  const markdownButton = doc.createElement('button')
  const previewButton = doc.createElement('button')
  sourceButton.type = textButton.type = markdownButton.type = previewButton.type = 'button'
  textButton.hidden = markdownButton.hidden = !canvasFrame
  views.append(sourceButton, previewButton, textButton, markdownButton)
  const textContext = doc.createElement('p')
  textContext.id = title.id + '-text-context'
  const source = doc.createElement('textarea')
  source.readOnly = true
  source.wrap = 'soft'
  source.dir = 'ltr'
  source.spellcheck = false
  const previewPanel = doc.createElement('div')
  previewPanel.className = 'sigil-component-export-preview'
  const devices = doc.createElement('div')
  devices.className = 'sigil-component-export-controls sigil-component-export-devices'
  devices.setAttribute('role', 'group')
  const deviceButtons = previewDevices.map((size) => {
    const button = doc.createElement('button')
    button.type = 'button'
    devices.append(button)
    button.addEventListener('click', () => {
      const preset = BLOCK_PREVIEW_DEVICE_WIDTHS[size]
      widthField.value = String(preset)
      applyWidth(preset)
    })
    return { size, button }
  })
  const width = doc.createElement('label')
  width.className = 'sigil-component-export-width'
  const widthField = doc.createElement('input')
  widthField.type = 'number'
  widthField.min = String(MIN_VIEWPORT_WIDTH)
  widthField.max = String(MAX_VIEWPORT_WIDTH)
  widthField.inputMode = 'numeric'
  widthField.setAttribute('enterkeyhint', 'done')
  widthField.dir = 'ltr'
  const widthUnit = doc.createElement('span')
  widthUnit.textContent = 'px'
  widthUnit.setAttribute('aria-hidden', 'true')
  width.append(widthField, widthUnit)
  devices.append(width)
  const widthError = doc.createElement('p')
  widthError.id = title.id + '-preview-width-error'
  widthError.setAttribute('role', 'alert')
  const previewMount = doc.createElement('div')
  const previewMessage = doc.createElement('p')
  previewMessage.setAttribute('role', 'status')
  previewPanel.append(devices, widthError, previewMount, previewMessage)
  body.append(cssField, cssNote, dependencies, views, textContext, source, previewPanel)

  const footer = doc.createElement('footer')
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const dismiss = doc.createElement('button')
  const copyButton = doc.createElement('button')
  const download = doc.createElement('button')
  for (const button of [dismiss, copyButton, download]) button.type = 'button'
  copyButton.toggleAttribute('data-primary', true)
  footer.append(status, dismiss, download, copyButton)
  dialog.append(style, header, body, footer)
  mount.append(dialog)

  let closed = false
  let data: HtmlParts | undefined
  let exportRoot = node
  let remainingRefs = refs
  let changedLinks: ReturnType<typeof referComponentLinksToPage>['changes'] = []
  let invalidPageUrl = false
  let htmlSource = ''
  let notice: keyof typeof copy | undefined
  let preparing: AbortController | undefined
  let revision = 0
  let view: 'source' | 'text' | 'markdown' | 'preview' = 'source'
  const initialWidth = options.initialViewportWidth ?? 0
  let viewportWidth = isViewportWidth(initialWidth)
    ? initialWidth
    : BLOCK_PREVIEW_DEVICE_WIDTHS[options.initialDevice ?? 'desktop']
  widthField.value = String(viewportWidth)
  let invalidWidth = false
  let preview: ReturnType<typeof createBlockPreviewFrame> | undefined
  let previewFailed = false

  function t(key: keyof typeof copy) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'component_export.' + key, copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }

  function snapshot(): SigilDoc {
    return {
      ...options.document,
      root: exportRoot,
      stylesheets: include.checked ? options.document.stylesheets : undefined,
    }
  }
  function textFormat() {
    return view === 'text' || view === 'markdown' ? textFormats[view] : undefined
  }
  function renderReferenceSummary() {
    const count = remainingRefs.length
    if (invalidPageUrl && !dependencies.open) {
      refsLabel.textContent = t('originalUrlRequired')
    } else if (count === 1) {
      refsLabel.textContent = t('oneReference')
    } else if (count > 1) {
      refsLabel.textContent = t('references').replace('{count}', String(count))
    } else {
      refsLabel.textContent = t(changedLinks.length ? 'handledReferences' : 'cleanedReferences')
    }
  }
  function render() {
    const format = textFormat()
    const showingText = !!format
    title.textContent = t('title')
    name.textContent = componentDisplayName(node, { i18n, richText: options.richText })
    cssField.hidden = showingText || !hasPageCss
    cssLabel.textContent = t('include')
    cssNote.textContent = t('pageStyle')
    cssNote.hidden = showingText || !include.checked
    dependencies.hidden = showingText || !refs.length
    renderReferenceSummary()
    cleanLabel.textContent = t('cleanReferences')
    cleanHelp.textContent = t(
      changedLinks.length ? 'cleanReferencesWithLinks' : 'cleanReferencesHelp',
    )
    linkLabel.textContent = t('referLinks')
    linkHint.textContent = t('referLinksHelp')
    linkHint.hidden = !pageLinks.length
    urlLabel.textContent = t('originalUrl')
    urlField.hidden = !refer.checked
    urlError.textContent = invalidPageUrl ? t('originalUrlInvalid') : ''
    pageUrl.setAttribute('aria-invalid', String(invalidPageUrl))
    if (invalidPageUrl) pageUrl.setAttribute('aria-describedby', urlError.id)
    else pageUrl.removeAttribute('aria-describedby')
    views.setAttribute('aria-label', t('view'))
    sourceButton.textContent = t('source')
    sourceButton.setAttribute('aria-pressed', String(view === 'source'))
    textButton.textContent = t('text')
    textButton.setAttribute('aria-pressed', String(view === 'text'))
    markdownButton.textContent = t('markdown')
    markdownButton.setAttribute('aria-pressed', String(view === 'markdown'))
    textContext.textContent = t('textContext')
    textContext.hidden = !showingText
    source.setAttribute('aria-label', t(format?.label ?? 'source'))
    if (showingText) source.setAttribute('aria-describedby', textContext.id)
    else source.removeAttribute('aria-describedby')
    source.dir = showingText ? 'auto' : 'ltr'
    source.hidden = view === 'preview'
    const value = format?.value ?? htmlSource
    if (source.value !== value) source.value = value
    previewButton.textContent = t('preview')
    previewButton.setAttribute('aria-pressed', String(view === 'preview'))
    devices.setAttribute('aria-label', t('device'))
    for (const { size, button } of deviceButtons) button.textContent = t(size)
    widthField.setAttribute('aria-label', t('width'))
    renderPreviewWidth()
    dismiss.textContent = t('close')
    copyButton.textContent = t(format?.copy ?? 'copy')
    download.textContent = t(preparing ? 'preparing' : (format?.download ?? 'download'))
    textButton.disabled = !!preparing
    markdownButton.disabled = !!preparing
    include.disabled = !!preparing
    clean.disabled = !!preparing
    refer.disabled = pageUrl.disabled = !!preparing
    download.disabled = !!preparing || !value
    copyButton.disabled = !value
    status.textContent = notice ? t(notice) : ''
  }
  function renderPreviewWidth() {
    const device = deviceForViewportWidth(viewportWidth)
    for (const { size, button } of deviceButtons)
      button.setAttribute('aria-pressed', String(device === size))
    widthField.setAttribute('aria-invalid', String(invalidWidth))
    if (invalidWidth) widthField.setAttribute('aria-describedby', widthError.id)
    else widthField.removeAttribute('aria-describedby')
    widthError.textContent = invalidWidth
      ? t('invalidWidth')
          .replace('{min}', String(MIN_VIEWPORT_WIDTH))
          .replace('{max}', String(MAX_VIEWPORT_WIDTH))
      : ''
    previewMessage.textContent = previewFailed ? t('previewFailed') : ''
  }
  function clearPreview() {
    preview?.destroy()
    preview = undefined
    previewFailed = false
  }
  function updatePreview() {
    previewPanel.hidden = view !== 'preview' || invalidPageUrl
    if (!previewPanel.hidden) {
      const { root, meta, stylesheets } = snapshot()
      const device = deviceForViewportWidth(viewportWidth)
      previewFailed = false
      try {
        if (preview) preview.setDevice(device, viewportWidth)
        else
          preview = createBlockPreviewFrame(previewMount, root, {
            device,
            viewportWidth,
            i18n,
            canvasFrame: options.canvasFrame,
            preserveComponentIds: true,
            page: { meta, stylesheets },
          })
      } catch {
        clearPreview()
        previewFailed = true
      }
    }
  }
  function applyWidth(value: number) {
    if (value === viewportWidth && !invalidWidth) return
    invalidWidth = !isViewportWidth(value)
    if (!invalidWidth) {
      viewportWidth = value
      updatePreview()
    }
    renderPreviewWidth()
  }
  function setView(next: typeof view) {
    if (view === next || (preparing && (next === 'text' || next === 'markdown'))) return
    const previousFormat = textFormat()
    view = next
    const format = textFormat()
    if (previousFormat !== format) {
      revision++
      notice = format
        ? format.value
          ? undefined
          : 'noText'
        : data?.html
          ? undefined
          : 'unavailable'
    }
    if (view !== 'preview') clearPreview()
    updatePreview()
    render()
  }
  function updateReferences() {
    const rows = doc.createDocumentFragment()
    for (const { attribute, value } of remainingRefs) {
      const row = doc.createElement('li')
      const code = doc.createElement('code')
      code.textContent = `${attribute}="${value}"`
      row.append(code)
      rows.append(row)
    }
    refsList.hidden = !remainingRefs.length
    refsList.replaceChildren(rows)
    linkResults.hidden = !changedLinks.length
    linkResults.replaceChildren(
      ...changedLinks.map(({ before, after }) => {
        const item = doc.createElement('li')
        const old = doc.createElement('bdi')
        old.textContent = before
        const next = doc.createElement('bdi')
        next.textContent = after
        item.append(old, ' → ', next)
        return item
      }),
    )
  }
  function updateSource() {
    revision++
    const url = refer.checked && readPageMetadataUrl(pageUrl.value.trim())
    invalidPageUrl = refer.checked && !url
    const relinked = url ? referComponentLinksToPage(node, pageLinks, url) : undefined
    changedLinks = relinked?.changes ?? []
    exportRoot = relinked?.root ?? node
    if (clean.checked) {
      exportRoot = relinked
        ? removeHtmlReferencesOutsideFragment(exportRoot, options.document.root)
        : cleanedRoot
    }
    remainingRefs = exportRoot === node ? refs : listUnresolvedHtmlReferences(exportRoot)
    updateReferences()
    try {
      data = invalidPageUrl ? undefined : options.serialize(snapshot())
    } catch {
      data = undefined
    }
    htmlSource = data?.html ? [data.styles, data.html].filter(Boolean).join('\n') : ''
    notice = invalidPageUrl || data?.html ? undefined : 'unavailable'
    clearPreview()
    updatePreview()
    render()
  }
  async function copySource() {
    if (!source.value) return
    const version = revision
    const format = textFormat()
    const copied = await copyPlainText(doc, source.value)
    if (closed || revision !== version) return
    if (!copied && view === 'preview') setView('source')
    notice = copied ? (format?.copied ?? 'copied') : (format?.manual ?? 'manual')
    render()
    if (!copied) {
      source.focus()
      source.select()
    }
  }
  async function downloadFileSource() {
    const format = textFormat()
    if (format) {
      if (!format.value || preparing) return
      const success = downloadFile(
        mount,
        new Blob([format.value], { type: `${format.mediaType};charset=utf-8` }),
        downloadFilename(name.textContent, 'component', format.extension),
      )
      notice = success ? 'downloaded' : format.failed
      render()
      return
    }
    const original = data
    if (preparing || !original?.html) return
    const selected = snapshot()
    const controller = new AbortController()
    preparing = controller
    notice = 'preparing'
    render()
    try {
      const output = options.prepareDownload
        ? await options.prepareDownload(structuredClone(selected), controller.signal)
        : selected
      if (controller.signal.aborted || closed) return
      const parts = output === selected ? original : options.serialize(output)
      const { language, direction } = output.meta ?? {}
      const lang = isPageLanguageTag(language) ? ` lang="${escapeHtml(language)}"` : ''
      const dir = isPageDirection(direction) ? ` dir="${direction}"` : ''
      const label = name.textContent
      const file = [
        '<!doctype html>',
        `<html${lang}${dir}><head><meta charset="utf-8">`,
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        `<title>${escapeHtml(label)}</title>${parts.styles}</head><body>`,
        parts.html,
        '</body></html>',
      ].join('\n')
      const success =
        parts.html &&
        downloadFile(
          mount,
          new Blob([file], { type: 'text/html;charset=utf-8' }),
          downloadFilename(label, 'component', 'html'),
        )
      notice = success ? 'downloaded' : 'downloadFailed'
    } catch {
      if (!controller.signal.aborted) notice = 'downloadFailed'
    } finally {
      if (preparing === controller) preparing = undefined
      if (!closed) render()
    }
  }

  function close(restore = true) {
    if (closed) return
    closed = true
    preparing?.abort()
    clearPreview()
    stopLocale()
    dialog.remove()
    options.onClose()
    if (restore && trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
  }
  const stopLocale = subscribeLocale(i18n, render)
  widthField.addEventListener('input', () => {
    if (!invalidWidth) return
    invalidWidth = false
    renderPreviewWidth()
  })
  widthField.addEventListener('change', () => applyWidth(widthField.valueAsNumber))
  widthField.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing) return
    event.preventDefault()
    applyWidth(widthField.valueAsNumber)
  })
  sourceButton.addEventListener('click', () => setView('source'))
  textButton.addEventListener('click', () => setView('text'))
  markdownButton.addEventListener('click', () => setView('markdown'))
  previewButton.addEventListener('click', () => setView('preview'))
  include.addEventListener('change', updateSource)
  dependencies.addEventListener('toggle', renderReferenceSummary)
  clean.addEventListener('change', updateSource)
  refer.addEventListener('change', updateSource)
  pageUrl.addEventListener('input', updateSource)
  copyButton.addEventListener('click', () => void copySource())
  download.addEventListener('click', () => void downloadFileSource())
  dismiss.addEventListener('click', () => close())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    close()
  })
  dialog.addEventListener('close', () => close())
  updateSource()
  try {
    dialog.showModal()
  } catch (error) {
    close(false)
    throw error
  }
  ;(copyButton.disabled ? dismiss : copyButton).focus({ preventScroll: true })
  return { close: () => close(false) }
}
