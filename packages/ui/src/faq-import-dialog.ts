import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
} from '@cluion/sigil-core'
import type { FAQEditingOptions } from './faq-fields.js'
import { parseFAQImport } from './faq-import.js'
import { subscribeLocale, uiText } from './i18n.js'
import { selectTextareaRange } from './select-textarea-range.js'

const captions = {
  title: ['批次加入問答', 'Add questions in bulk'],
  draft: ['問答內容', 'Questions and answers'],
  hint: [
    '貼上試算表的問題與答案兩欄，或把問題和答案分行輸入，每組之間留一個空白行。',
    'Paste two spreadsheet columns for questions and answers, or put each question above its answer and leave a blank line between pairs.',
  ],
  preview: ['預覽（{count} 組問答）', 'Preview ({count} pairs)'],
  preview_one: ['預覽（1 組問答）', 'Preview (1 pair)'],
  question: ['第 {line} 行缺少問題。', 'Line {line} is missing a question.'],
  answer: ['第 {line} 行的問題缺少答案。', 'The question on line {line} needs an answer.'],
  columns: [
    '第 {line} 行需要兩欄，依序為問題與答案。',
    'Line {line} needs two columns, question and answer.',
  ],
  quotes: [
    '請檢查第 {line} 行的試算表引號。',
    'Check the spreadsheet quotation marks on line {line}.',
  ],
  locate: ['前往錯誤行', 'Go to line'],
  previous: ['上一頁', 'Previous'],
  next: ['下一頁', 'Next'],
  page: ['預覽頁碼', 'Preview page'],
  apply: ['加入 {count} 組問答', 'Add {count} pairs'],
  apply_one: ['加入 1 組問答', 'Add 1 pair'],
  empty_apply: ['加入問答', 'Add pairs'],
  cancel: ['取消', 'Cancel'],
  unavailable: ['這組 FAQ 目前無法修改。', 'This FAQ is currently unavailable for editing.'],
  failed: [
    '無法加入問答，內容已保留。請再試一次。',
    'Could not add the questions. Your text is here to try again.',
  ],
} as const

export function faqImportText(
  doc: Document,
  i18n: I18n | undefined,
  key: keyof typeof captions,
): string {
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  return uiText(i18n, 'faq.import_' + key, captions[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
}

const styles = `
.sigil-faq-import-dialog {
  --faq-paper:var(--sigil-color-surface,#fff);--faq-ink:var(--sigil-color-text,#172033);
  --faq-muted:var(--sigil-color-muted,#475569);--faq-edge:var(--sigil-color-border-strong,#94a3b8);
  --faq-line:var(--sigil-color-border,#cbd5e1);--faq-accent:var(--sigil-color-accent,#4f46e5);
  --faq-error:var(--sigil-color-danger,#b42318);--faq-on-accent:#fff;
  position:fixed;inset:0 auto 0 var(--faq-center,50%);transform:translateX(-50%);margin:auto 0;
  box-sizing:border-box;inline-size:min(32rem,calc(100% - 20px),var(--faq-host,100%));max-inline-size:100%;
  max-block-size:calc(100dvh - 20px);padding:0;overflow:hidden;color-scheme:light;
  background:var(--faq-paper);color:var(--faq-ink);border:1px solid var(--faq-edge);
  border-radius:var(--sigil-radius-md,10px);box-shadow:0 16px 48px #0f172a38;
  font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-theme-dark .sigil-faq-import-dialog,.sigil-faq-import-dialog.sigil-theme-dark {
  color-scheme:dark;--faq-paper:var(--sigil-color-surface,#1e293b);--faq-ink:var(--sigil-color-text,#f1f5f9);
  --faq-muted:var(--sigil-color-muted,#cbd5e1);--faq-edge:var(--sigil-color-border-strong,#64748b);
  --faq-line:var(--sigil-color-border,#475569);--faq-accent:var(--sigil-color-accent,#a5b4fc);--faq-error:#fda4af;--faq-on-accent:#101827;
}
.sigil-faq-import-dialog[open] {display:flex;flex-direction:column;}
.sigil-faq-import-dialog::backdrop {background:#0f172a70;}
.sigil-faq-import-dialog [hidden] {display:none;}
.sigil-faq-import-body {min-block-size:0;overflow:auto;overscroll-behavior:contain;display:grid;gap:8px;padding:14px 16px;}
.sigil-faq-import-dialog h2 {margin:0;padding:12px 16px 0;font-size:1.1rem;}
.sigil-faq-import-dialog :is(h3,p,ol) {margin:0;}
.sigil-faq-import-dialog p {color:var(--faq-muted);overflow-wrap:anywhere;}
.sigil-faq-import-dialog h3,.sigil-faq-import-dialog label {font-size:inherit;font-weight:650;}
.sigil-faq-import-dialog :is(textarea,input,button) {box-sizing:border-box;max-inline-size:100%;min-inline-size:0;
  border:1px solid var(--faq-edge);border-radius:6px;background:var(--faq-paper);color:inherit;font:inherit;}
.sigil-faq-import-dialog textarea {width:100%;resize:vertical;min-height:5rem;padding:8px 10px;font-size:1rem;}
.sigil-faq-import-dialog button {min-block-size:44px;padding:6px 12px;cursor:pointer;}
.sigil-faq-import-dialog button:disabled {opacity:.55;cursor:default;}
.sigil-faq-import-dialog :is(textarea,input,button):focus-visible {outline:2px solid var(--faq-accent);outline-offset:1px;}
.sigil-faq-import-dialog [aria-invalid=true] {border-color:var(--faq-error);}
.sigil-faq-import-dialog .sigil-faq-import-error {color:var(--faq-error);}
.sigil-faq-import-dialog [role=status]:empty {display:none;}
.sigil-faq-import-dialog ol {padding-inline-start:1.8em;overflow-wrap:anywhere;}
.sigil-faq-import-dialog li {padding:6px 0;border-bottom:1px solid var(--faq-line);white-space:pre-wrap;}
.sigil-faq-import-dialog li :is(strong,span) {display:block;}
.sigil-faq-import-dialog footer,.sigil-faq-import-pages {display:flex;align-items:center;gap:8px;flex-wrap:wrap;}
.sigil-faq-import-dialog footer {justify-content:flex-end;padding:8px 16px;border-top:1px solid var(--faq-line);}
.sigil-faq-import-pages {justify-content:space-between;}
.sigil-faq-import-pages label {display:flex;align-items:center;gap:4px;white-space:nowrap;}
.sigil-faq-import-pages input {width:3.4em;min-height:44px;text-align:center;font-size:1rem;}
.sigil-faq-import-dialog [data-faq-import-apply] {background:var(--faq-accent);color:var(--faq-on-accent);border-color:transparent;}
`

export function openFAQImportDialog(
  panel: HTMLElement,
  engine: Engine,
  id: string,
  current: () => ComponentNode | undefined,
  factory: FAQEditingOptions,
  i18n: I18n | undefined,
  onClose: () => void,
  focusInserted: (id: string) => boolean,
): () => void {
  const doc = panel.ownerDocument
  const t = (key: keyof typeof captions) => faqImportText(doc, i18n, key)
  const events = new AbortController()
  const { signal } = events
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-faq-import-dialog'
  const host = panel.closest<HTMLElement>('.sigil-app,.sigil-sdk')
  const style = doc.createElement('style')
  style.textContent = styles
  dialog.classList.toggle('sigil-theme-dark', !!panel.closest('.sigil-theme-dark'))
  const title = doc.createElement('h2')
  title.id = 'sigil-faq-import-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  dialog.setAttribute('aria-modal', 'true')
  const body = doc.createElement('div')
  body.className = 'sigil-faq-import-body'
  const label = doc.createElement('label')
  const hint = doc.createElement('p')
  const input = doc.createElement('textarea')
  input.id = label.htmlFor = title.id + '-draft'
  input.rows = 4
  input.dataset.faqImportText = ''
  hint.id = title.id + '-hint'
  const status = doc.createElement('p')
  status.id = title.id + '-status'
  status.className = 'sigil-faq-import-error'
  status.setAttribute('role', 'status')
  input.setAttribute('aria-describedby', hint.id + ' ' + status.id)
  function button(run: () => void) {
    const element = doc.createElement('button')
    element.type = 'button'
    element.addEventListener('click', run, { signal })
    return element
  }
  const locate = button(() => {
    const error = parsed.errors[0]
    if (!error) return
    const lines = input.value.split('\n')
    const start = lines.slice(0, error.line - 1).reduce((size, line) => size + line.length + 1, 0)
    selectTextareaRange(input, start, start + (lines[error.line - 1]?.length ?? 0))
  })
  const previewHeading = doc.createElement('h3')
  previewHeading.id = title.id + '-preview'
  const list = doc.createElement('ol')
  list.setAttribute('aria-labelledby', previewHeading.id)
  list.dataset.faqImportPreview = ''
  const pageSize = 6
  const pages = doc.createElement('div')
  pages.className = 'sigil-faq-import-pages'
  const previous = button(() => changePage(page - 1))
  const pageLabel = doc.createElement('label')
  const pageNumber = doc.createElement('input')
  pageNumber.type = 'number'
  pageNumber.inputMode = 'numeric'
  pageNumber.min = '1'
  const range = doc.createElement('span')
  pageLabel.append(pageNumber, range)
  const next = button(() => changePage(page + 1))
  pages.append(previous, pageLabel, next)
  body.append(label, hint, input, status, locate, previewHeading, pages, list)
  const footer = doc.createElement('footer')
  const cancel = button(() => finish(true))
  const apply = button(commit)
  apply.dataset.faqImportApply = ''
  footer.append(cancel, apply)
  dialog.append(style, title, body, footer)
  ;(host ?? doc.body).append(dialog)

  let parsed = parseFAQImport('')
  let page = 0
  let composing = false
  let submitting = false
  let failed = false
  function statusText() {
    const error = parsed.errors[0]
    const available = !!current() && !!engine.insertChildren
    apply.disabled = !available || composing || submitting || !parsed.items.length || !!error
    input.setAttribute('aria-invalid', String(!!error))
    status.textContent = !available
      ? t('unavailable')
      : failed
        ? t('failed')
        : error
          ? t(error.reason).replace('{line}', String(error.line))
          : ''
    locate.hidden = !error
  }
  function renderPage() {
    const start = page * pageSize
    list.start = start + 1
    list.replaceChildren(
      ...parsed.items.slice(start, start + pageSize).map(({ question, answer }) => {
        const row = doc.createElement('li')
        const q = doc.createElement('strong')
        const a = doc.createElement('span')
        q.textContent = question
        a.textContent = answer
        row.append(q, a)
        return row
      }),
    )
    previous.disabled = page === 0
    const total = Math.ceil(parsed.items.length / pageSize)
    next.disabled = page + 1 >= total
  }
  function draw() {
    const count = String(parsed.items.length)
    title.textContent = t('title')
    label.textContent = t('draft')
    hint.textContent = t('hint')
    locate.textContent = t('locate')
    previewHeading.textContent =
      parsed.items.length === 1 ? t('preview_one') : t('preview').replace('{count}', count)
    previewHeading.hidden = list.hidden = !parsed.items.length
    renderPage()
    const total = Math.ceil(parsed.items.length / pageSize)
    pages.hidden = total <= 1
    previous.textContent = t('previous')
    next.textContent = t('next')
    pageNumber.setAttribute('aria-label', t('page'))
    pageNumber.value = String(page + 1)
    pageNumber.max = String(total)
    range.textContent = '/ ' + total
    apply.textContent =
      parsed.items.length === 1
        ? t('apply_one')
        : parsed.items.length
          ? t('apply').replace('{count}', count)
          : t('empty_apply')
    cancel.textContent = t('cancel')
    statusText()
  }
  function changePage(index: number, normalize = true) {
    if (normalize) pageNumber.value = String(index + 1)
    if (index === page) return
    const focused = doc.activeElement
    page = index
    renderPage()
    if (focused === previous && previous.disabled) next.focus()
    else if (focused === next && next.disabled) previous.focus()
  }
  function jump(normalize: boolean) {
    const value = pageNumber.valueAsNumber
    changePage(
      Number.isInteger(value) ? Math.max(0, Math.min(value, Number(pageNumber.max)) - 1) : page,
      normalize,
    )
  }
  // Settle the preview height before a pointer press can blur the page field.
  pageNumber.addEventListener('input', () => jump(false), { signal })
  pageNumber.addEventListener('change', () => jump(true), { signal })
  pageNumber.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault()
        jump(true)
      }
    },
    { signal },
  )
  function read() {
    parsed = parseFAQImport(input.value)
    page = 0
    failed = false
    draw()
  }
  function commit() {
    if (composing || submitting || signal.aborted || !dialog.open || !current()) return
    parsed = parseFAQImport(input.value)
    if (parsed.errors.length || !parsed.items.length) return draw()
    submitting = true
    try {
      const members = parsed.items.map((item) => factory.createItem(item))
      const target = current()
      if (
        target &&
        !signal.aborted &&
        engine.insertChildren?.(id, members, target.children?.length ?? 0)
      ) {
        finish(true, members[0]!.id)
        return
      }
      failed = true
    } catch {
      failed = true
    } finally {
      submitting = false
      if (!signal.aborted) statusText()
    }
  }
  function finish(restoreFocus: boolean, addedId?: string) {
    if (signal.aborted) return
    events.abort()
    observer?.disconnect()
    stopLocale()
    stopEngine()
    if (dialog.open) dialog.close()
    dialog.remove()
    onClose()
    if (!restoreFocus || engine.getSelection() !== id) return
    if (addedId && focusInserted(addedId)) return
    const target = panel.querySelector<HTMLButtonElement>('[data-faq-import-open]')
    if (target?.isConnected && !target.disabled && !target.closest('[hidden],[inert]'))
      target.focus()
  }
  input.addEventListener(
    'compositionstart',
    () => {
      composing = true
      statusText()
    },
    { signal },
  )
  input.addEventListener(
    'compositionend',
    () => {
      composing = false
      read()
    },
    { signal },
  )
  input.addEventListener(
    'input',
    (event) => {
      if (!composing && !(event as InputEvent).isComposing) read()
    },
    { signal },
  )
  dialog.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || composing || event.isComposing || event.keyCode === 229) return
      event.preventDefault()
      event.stopPropagation()
      finish(true)
    },
    { signal },
  )
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault()
      if (!composing) finish(true)
    },
    { signal },
  )
  const stopEngine = engine.subscribe((event) => {
    if (event.type === 'selection' && event.id !== id) finish(false)
    else if (event.type !== 'history') statusText()
  })
  const stopLocale = subscribeLocale(i18n, draw)
  function fit() {
    if (!host) return
    const rect = host.getBoundingClientRect()
    const left = Math.max(0, rect.left)
    const right = Math.min(
      doc.documentElement.clientWidth || doc.defaultView!.innerWidth,
      rect.right,
    )
    if (right > left) {
      dialog.style.setProperty('--faq-host', Math.max(1, right - left - 20) + 'px')
      dialog.style.setProperty('--faq-center', (left + right) / 2 + 'px')
    }
  }
  const observer = host && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null
  if (host) observer?.observe(host)
  doc.defaultView?.addEventListener('resize', fit, { signal })
  fit()
  draw()
  dialog.showModal()
  input.focus()
  return () => finish(false)
}
