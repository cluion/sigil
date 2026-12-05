import {
  createId,
  isPageDirection,
  isPageLanguageTag,
  isPageMetadataText,
  PAGE_METADATA_LIMITS,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type PageMetadataPatch,
} from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import { createPageIconField } from './page-icon-field.js'
import { applyPageReading } from './page-reading.js'

export interface PageMetadataDialogOptions {
  mount: HTMLElement
  engine: Engine
  i18n?: I18n
  trigger?: HTMLElement
  fallbackTitle?: string
  section?: 'reading'
  onClose?(reason: 'done' | 'dismiss', applied: boolean): void
}

const copy = {
  title: ['頁面標題與摘要', 'Page title and description'],
  readingTitle: ['頁面語言與閱讀方向', 'Page language and reading direction'],
  readingHelp: [
    '套用到畫布、裝置比較和下載的完整 HTML。',
    'Applies to the canvas, device comparison, and standalone HTML.',
  ],
  language: ['內容語言', 'Content language'],
  languageHint: [
    '輸入語言標籤，例如 zh-Hant、en 或 ar。留空代表未指定。',
    'Enter a language tag such as zh-Hant, en, or ar, or leave it blank.',
  ],
  languageInvalid: [
    '請輸入有效的語言標籤，最多 255 個字元。',
    'Enter a well-formed language tag of up to 255 characters.',
  ],
  direction: ['閱讀方向', 'Reading direction'],
  defaultDirection: ['預設', 'Default'],
  leftToRight: ['由左至右', 'Left to right'],
  rightToLeft: ['由右至左', 'Right to left'],
  readingPreview: ['閱讀方向預覽', 'Reading direction preview'],
  help: [
    '這些欄位會隨頁面儲存，並寫入完整 HTML 的頁首。',
    'These details are saved with the page and included in the head of the standalone HTML.',
  ],
  seoTitle: ['分頁標題', 'Browser tab title'],
  description: ['頁面摘要', 'Page description'],
  icon: ['分頁圖示', 'Browser tab icon'],
  iconChoose: ['選擇 PNG', 'Choose PNG'],
  iconHint: [
    'PNG，最多 1 MB，最長邊 1024 px。',
    'PNG, up to 1 MB and 1024 px on the longest side.',
  ],
  iconReading: ['正在處理分頁圖示…', 'Preparing the tab icon…'],
  iconInvalid: [
    '無法讀取這張 PNG。請改選圖片或取消這次選擇。',
    'Could not read this PNG. Choose another file or cancel this selection.',
  ],
  iconClear: ['移除圖示', 'Remove icon'],
  iconCancel: ['取消這次選擇', 'Cancel image selection'],
  fallback: ['預設分頁標題', 'Default page title'],
  preview: ['標題與摘要預覽', 'Title and description preview'],
  empty: ['未設定頁面摘要', 'No page description'],
  count: ['{count} / {limit} 字元', '{count} of {limit} characters'],
  invalid: [
    '請縮短文字或移除不支援的控制字元。',
    'Shorten the text or remove unsupported control characters.',
  ],
  stale: [
    '其他操作已修改頁面資料。請關閉後重新開啟。',
    'The page details changed. Close and reopen this dialog.',
  ],
  failed: ['未能套用。請關閉後重新檢查。', 'Unable to apply. Close this dialog and try again.'],
  cancel: ['取消', 'Cancel'],
  apply: ['套用', 'Apply'],
} as const

const styles = `
.sigil-page-metadata-dialog {
  color-scheme:light; box-sizing:border-box; width:min(32rem,calc(100% - 24px));
  max-height:calc(100dvh - 24px); padding:0; color:var(--sigil-color-text,#172033);
  background:var(--sigil-color-surface,#fff); border:1px solid var(--sigil-color-border,#cbd5e1);
  border-radius:12px; font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);
  box-shadow:0 16px 56px #0f172a35; overflow:hidden;
}
.sigil-theme-dark .sigil-page-metadata-dialog {
  color-scheme:dark; color:var(--sigil-color-text,#f1f5f9); background:var(--sigil-color-surface,#1e293b);
}
.sigil-page-metadata-dialog::backdrop { background:#0f172a70; }
.sigil-page-metadata-dialog form { display:flex; flex-direction:column; max-height:calc(100dvh - 26px); }
.sigil-page-metadata-dialog :is(header,footer) { padding:12px 16px; flex:none; }
.sigil-page-metadata-dialog header { border-bottom:1px solid var(--sigil-color-border,#cbd5e1); }
.sigil-page-metadata-dialog :is(h2,h3,p) { margin:0; overflow-wrap:anywhere; }
.sigil-page-metadata-dialog h2 { font-size:1.125rem; }
.sigil-page-metadata-dialog h3 { font-size:.85rem; margin-bottom:4px; }
.sigil-page-metadata-body { overflow:auto; overscroll-behavior:contain; padding:14px 16px; display:grid; gap:12px; }
.sigil-page-metadata-field { min-width:0; display:grid; gap:4px; }
.sigil-page-metadata-field label { font-weight:600; }
.sigil-page-metadata-field small { color:var(--sigil-color-muted,#475569); justify-self:end; }
.sigil-page-metadata-field:has(input[list]) small { justify-self:start; }
.sigil-page-metadata-field:has(.sigil-page-icon-file) small { justify-self:start; }
.sigil-page-icon-caption { font-weight:600; }
.sigil-page-icon-actions { display:flex; flex-wrap:wrap; align-items:center; gap:8px; }
.sigil-page-metadata-dialog .sigil-page-icon-file { position:absolute; inline-size:1px; block-size:1px; min-height:0; padding:0; border:0; clip-path:inset(50%); }
.sigil-page-icon-actions label { display:flex; align-items:center; min-height:36px; box-sizing:border-box; padding:5px 8px;
  border:1px solid var(--sigil-color-border-strong,#64748b); border-radius:6px; cursor:pointer; font-weight:inherit; }
.sigil-page-icon-file:focus-visible + label { outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:1px; }
.sigil-page-icon-file[aria-invalid=true] + label { border-color:var(--sigil-color-danger,#b91c1c); }
.sigil-page-icon-preview { inline-size:24px; block-size:24px; flex:none; }
.sigil-page-icon-preview[hidden],.sigil-page-icon-clear[hidden] { display:none; }
.sigil-page-tab-preview { display:flex; align-items:center; gap:8px; margin-block-end:4px; }
.sigil-page-metadata-dialog :is(input,select,textarea,button) {
  min-width:0; box-sizing:border-box; min-height:36px; padding:5px 8px; font:inherit; color:inherit;
  background:transparent; border:1px solid var(--sigil-color-border-strong,#64748b); border-radius:6px;
}
.sigil-page-metadata-dialog textarea { min-height:64px; resize:vertical; }
.sigil-page-metadata-dialog :is(input,select,textarea,button):focus-visible {
  outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:1px;
}
.sigil-page-metadata-dialog [aria-invalid=true] { border-color:var(--sigil-color-danger,#b91c1c); }
.sigil-page-metadata-preview {
  padding:9px 10px; border-radius:6px; background:var(--sigil-color-surface-sunken,#f1f5f9);
}
.sigil-theme-dark .sigil-page-metadata-preview { background:var(--sigil-color-surface-sunken,#0f172a); }
.sigil-page-metadata-preview p + p { margin-top:4px; }
.sigil-page-metadata-preview [data-page-metadata-title] { font-size:1.05em; font-weight:650; }
.sigil-page-metadata-preview [data-page-metadata-description] { white-space:pre-line; }
.sigil-page-metadata-preview [data-page-reading-example] {
  text-align:start; border-inline-start:3px solid var(--sigil-color-accent,#4338ca);
  padding-inline-start:10px; padding-block:6px; font-size:1.05em; font-weight:650;
}
.sigil-page-metadata-preview [data-empty] { color:var(--sigil-color-muted,#475569); }
.sigil-page-metadata-dialog footer {
  display:flex; flex-wrap:wrap; justify-content:flex-end; gap:8px;
  border-top:1px solid var(--sigil-color-border,#cbd5e1);
}
.sigil-page-metadata-dialog button[type=submit]:not(:disabled) {
  background:var(--sigil-color-accent,#4338ca); border-color:transparent; color:var(--sigil-color-on-accent,#fff);
}
.sigil-theme-dark .sigil-page-metadata-dialog button[type=submit]:not(:disabled) {
  color:var(--sigil-color-on-accent,#111827);
}
.sigil-page-metadata-dialog button:disabled { opacity:.55; }
@media (pointer:coarse),(max-width:480px) {
  .sigil-page-metadata-dialog :is(input,select,textarea,button),.sigil-page-icon-actions label { min-height:44px; }
}
`

export function openPageMetadataDialog(options: PageMetadataDialogOptions): { close(): void } {
  const { mount, engine, i18n } = options
  const doc = mount.ownerDocument
  const reading = options.section === 'reading'
  const snapshot = engine.toJSON()
  const expected = snapshot.meta
  const fallback = options.fallbackTitle || expected?.title?.trim() || snapshot.root.name?.trim()
  const id = 'sigil-page-metadata-' + createId()
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-page-metadata-dialog'
  dialog.setAttribute('aria-labelledby', id)
  const style = doc.createElement('style')
  style.textContent = styles
  const form = doc.createElement('form')
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = id
  header.append(title)
  const body = doc.createElement('div')
  body.className = 'sigil-page-metadata-body'
  const help = doc.createElement('p')
  help.id = id + '-help'
  dialog.setAttribute('aria-describedby', help.id)
  body.append(help)
  function field<
    K extends keyof PageMetadataPatch,
    T extends HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  >(key: K, input: T) {
    input.id = id + '-' + key
    input.value = expected?.[key] ?? ''
    const wrap = doc.createElement('div')
    wrap.className = 'sigil-page-metadata-field'
    const label = doc.createElement('label')
    label.htmlFor = input.id
    const detail = doc.createElement('small')
    detail.id = input.id + '-detail'
    input.setAttribute('aria-describedby', detail.id)
    wrap.append(label, input, detail)
    body.append(wrap)
    return { key, input, label, detail }
  }
  const preview = doc.createElement('section')
  preview.className = 'sigil-page-metadata-preview'
  const previewTitle = doc.createElement('h3')
  previewTitle.id = id + '-preview'
  preview.setAttribute('aria-labelledby', previewTitle.id)
  preview.append(previewTitle)

  function titleFields() {
    const name = field('seoTitle', doc.createElement('input'))
    const description = field('description', doc.createElement('textarea'))
    description.input.rows = 3
    const icon = createPageIconField(doc, id + '-icon', expected?.icon, paint)
    body.append(icon.el)
    const fields = [name, description]
    const tabTitle = doc.createElement('p')
    tabTitle.dataset.pageMetadataTitle = ''
    tabTitle.dir = 'auto'
    const summary = doc.createElement('p')
    summary.dataset.pageMetadataDescription = ''
    summary.dir = 'auto'
    const tab = doc.createElement('div')
    tab.className = 'sigil-page-tab-preview'
    tab.append(icon.preview, tabTitle)
    preview.append(tab, summary)
    return {
      first: name.input,
      destroy: icon.destroy,
      controls: fields.map(({ input }) => input),
      translate() {
        name.input.placeholder = fallback || text('fallback')
        for (const control of fields) control.label.textContent = text(control.key)
      },
      draft(): PageMetadataPatch {
        const patch: PageMetadataPatch = {}
        for (const { key, input } of fields)
          if (input.value.trim() !== (expected?.[key]?.trim() ?? '')) patch[key] = input.value
        if (icon.value !== expected?.icon) patch.icon = icon.value
        return patch
      },
      paint(): keyof typeof copy | undefined {
        let valid = true
        for (const { key, input, detail } of fields) {
          const allowed = isPageMetadataText(key, input.value)
          valid &&= allowed
          input.setAttribute('aria-invalid', String(!allowed))
          detail.textContent = text('count')
            .replace('{count}', String([...input.value].length))
            .replace('{limit}', String(PAGE_METADATA_LIMITS[key]))
        }
        tabTitle.textContent = name.input.value.trim() || fallback || text('fallback')
        summary.textContent = description.input.value.trim() || text('empty')
        summary.toggleAttribute('data-empty', !description.input.value.trim())
        icon.translate(text)
        return icon.issue ?? (valid ? undefined : 'invalid')
      },
    }
  }

  function readingFields() {
    const language = field('language', doc.createElement('input'))
    language.input.dir = 'ltr'
    language.input.spellcheck = false
    language.input.autocapitalize = 'none'
    language.input.autocomplete = 'off'
    language.input.placeholder = 'zh-Hant'
    const suggestions = doc.createElement('datalist')
    suggestions.id = language.input.id + '-suggestions'
    for (const [tag, label] of [
      ['zh-Hant', '繁體中文'],
      ['zh-Hans', '简体中文'],
      ['en', 'English'],
      ['ja', '日本語'],
      ['ko', '한국어'],
      ['es', 'Español'],
      ['fr', 'Français'],
      ['ar', 'العربية'],
      ['he', 'עברית'],
    ] as const) {
      const option = doc.createElement('option')
      option.value = tag
      option.label = label
      suggestions.append(option)
    }
    language.input.setAttribute('list', suggestions.id)
    body.append(suggestions)
    const direction = field('direction', doc.createElement('select'))
    direction.detail.hidden = true
    direction.input.removeAttribute('aria-describedby')
    const directions = [
      ['', 'defaultDirection'],
      ['ltr', 'leftToRight'],
      ['rtl', 'rightToLeft'],
    ] as const
    const choices = directions.map(([value]) => {
      const option = doc.createElement('option')
      option.value = value
      return option
    })
    direction.input.append(...choices)
    direction.input.value = expected?.direction ?? ''
    const sample = doc.createElement('p')
    sample.dataset.pageReadingExample = ''
    preview.append(sample)
    return {
      first: language.input,
      destroy() {},
      controls: [language.input, direction.input],
      translate() {
        language.label.textContent = text('language')
        language.detail.textContent = text('languageHint')
        direction.label.textContent = text('direction')
        directions.forEach(([, key], index) => {
          choices[index]!.textContent = text(key)
        })
      },
      draft(): PageMetadataPatch {
        const patch: PageMetadataPatch = {}
        const tag = language.input.value.trim()
        if (tag !== (expected?.language ?? '')) patch.language = tag
        const dir = direction.input.value
        if (dir !== (expected?.direction ?? ''))
          patch.direction = isPageDirection(dir) ? dir : undefined
        return patch
      },
      paint(): keyof typeof copy | undefined {
        const tag = language.input.value.trim()
        const valid = !tag || isPageLanguageTag(tag)
        language.input.setAttribute('aria-invalid', String(!valid))
        sample.textContent = expected?.seoTitle || fallback || text('fallback')
        applyPageReading(sample, { language: tag, direction: direction.input.value })
        return valid ? undefined : 'languageInvalid'
      },
    }
  }
  const content = reading ? readingFields() : titleFields()
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  body.append(preview, status)
  const footer = doc.createElement('footer')
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const apply = doc.createElement('button')
  apply.type = 'submit'
  footer.append(cancel, apply)
  form.append(header, body, footer)
  dialog.append(style, form)

  let closed = false
  let applying = false
  let blocked: 'stale' | 'failed' | undefined
  function text(key: keyof typeof copy) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const [zh, en] = copy[key]
    return uiText(i18n, 'page_metadata.' + key, /^en(?:-|$)/i.test(locale) ? en : zh)
  }
  function paint() {
    const validation = content.paint()
    const localIssue = validation === 'iconReading' || validation === 'iconInvalid'
    const message = blocked ? text(blocked) : validation && !localIssue ? text(validation) : ''
    if (status.textContent !== message) status.textContent = message
    status.hidden = !message
    apply.disabled =
      !!blocked ||
      !!validation ||
      !Object.keys(content.draft()).length ||
      !engine.updatePageMetadata
  }
  function translate() {
    title.textContent = text(reading ? 'readingTitle' : 'title')
    help.textContent = text(reading ? 'readingHelp' : 'help')
    previewTitle.textContent = text(reading ? 'readingPreview' : 'preview')
    content.translate()
    cancel.textContent = text('cancel')
    apply.textContent = text('apply')
    paint()
  }
  function checkCurrent() {
    if (engine.toJSON().meta === expected) return true
    blocked = 'stale'
    paint()
    return false
  }
  const unsubscribe = engine.subscribe(({ type }) => {
    if (type === 'metadata' && !applying) checkCurrent()
  })
  const stopLocale = subscribeLocale(i18n, translate)
  function finish(reason: 'done' | 'dismiss', applied = false) {
    if (closed) return
    closed = true
    content.destroy()
    unsubscribe()
    stopLocale()
    dialog.close()
    dialog.remove()
    const trigger = options.trigger
    if (reason === 'done' && trigger?.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
    options.onClose?.(reason, applied)
  }
  for (const control of content.controls) {
    control.addEventListener(control.tagName === 'SELECT' ? 'change' : 'input', paint)
  }
  cancel.addEventListener('click', () => finish('done'))
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    finish('done')
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (apply.disabled || applying || !checkCurrent()) return
    applying = true
    let result: boolean
    try {
      result = engine.updatePageMetadata?.(expected, content.draft()) === true
    } catch {
      blocked = 'failed'
      paint()
      return
    } finally {
      applying = false
    }
    if (result) finish('done', true)
    else {
      blocked = 'failed'
      paint()
    }
  })
  translate()
  mount.append(dialog)
  dialog.showModal()
  content.first.focus({ preventScroll: true })
  return { close: () => finish('dismiss') }
}
