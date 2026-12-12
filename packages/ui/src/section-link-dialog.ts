import {
  createId,
  type ComponentNode,
  type Engine,
  type HistoryEngine,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import {
  applySectionLink,
  inspectSectionLink,
  readerSectionLink,
  sameSectionLinkTarget,
} from './section-link.js'

export interface SectionLinkDialogOptions {
  mount: HTMLElement
  engine: Engine
  nodeId: string
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  registry?: Pick<TypeRegistry, 'get'>
  publicPageUrl?: string
  trigger?: HTMLElement
  onClose?(reason: 'done' | 'dismiss'): void
}

const messages = {
  title: ['複製區段連結', 'Copy section link'],
  close: ['關閉', 'Close'],
  target: ['連到', 'Link to'],
  format: ['連結格式', 'Link format'],
  fragment: ['頁內連結', 'Page fragment'],
  reader: ['讀者網址', 'Reader URL'],
  name: ['錨點名稱', 'Anchor name'],
  value: ['將複製的連結', 'Link to copy'],
  create: ['建立並複製', 'Create and copy'],
  copy: ['複製連結', 'Copy link'],
  copying: ['複製中…', 'Copying…'],
  undo: ['復原建立錨點', 'Undo anchor creation'],
  refresh: ['重新核對', 'Review again'],
  duplicate: [
    '有其他元件使用 {name}。建立專用錨點後，原有連結仍使用舊名稱，可能跳到另一個同名元件。',
    'Another component uses {name}. Existing links keep the old name and may jump to another component.',
  ],
  unavailable: ['這個元件目前無法提供專用連結。', 'A link to this component is unavailable.'],
  failed: [
    '無法完成這次操作，請重新核對後再試一次。',
    'The operation could not be completed. Review the link and try again.',
  ],
  stale: [
    '元件或錨點已變更。請重新核對要複製的連結。',
    'The component or anchor changed. Review the link again.',
  ],
  invalid: [
    '請輸入有效的錨點名稱，避免空白或反斜線。',
    'Enter a valid anchor name without spaces or backslashes.',
  ],
  conflict: [
    '這個名稱會與頁面中的其他連結衝突。請換一個名稱。',
    'This name conflicts with another link on the page. Choose a different name.',
  ],
  copied: ['已複製連結。', 'Link copied.'],
  created: ['已建立錨點並複製連結。', 'Anchor created and link copied.'],
  publish: [
    '更新讀者頁面後，即可使用這個新錨點。',
    'Update the reader page to make this new anchor available.',
  ],
  manual: [
    '已選取連結。請使用系統的複製功能。',
    'The link is selected. Use your device’s Copy command.',
  ],
  manualCreated: [
    '錨點已建立，連結已選取。請使用系統的複製功能。',
    'The anchor was created and the link is selected. Use your device’s Copy command.',
  ],
  undone: ['已復原建立錨點。', 'Anchor creation undone.'],
} as const

type Message = keyof typeof messages

const styles = `
.sigil-section-link-dialog {
  --sl-bg:var(--sigil-color-surface,white);--sl-fill:var(--sigil-color-surface-2,#f5f7fa);--sl-text:var(--sigil-color-text,#172033);--sl-muted:var(--sigil-color-muted,#465568);--sl-line:var(--sigil-color-border-strong,#94a3b8);--sl-accent:var(--sigil-color-accent,#4f46e5);--sl-on-accent:white;
  box-sizing:border-box;width:min(30rem,calc(100% - 24px));max-width:100%;max-height:calc(100dvh - 24px);margin:auto;overflow:hidden;padding:0;border:1px solid var(--sl-line);border-radius:12px;
  background:var(--sl-bg);color:var(--sl-text);font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);box-shadow:0 16px 48px #0f172a40;
}
.sigil-section-link-dialog.sigil-theme-dark {color-scheme:dark;--sl-bg:var(--sigil-color-surface,#1e293b);--sl-fill:var(--sigil-color-surface-2,#263349);--sl-text:var(--sigil-color-text,#f1f5f9);--sl-muted:var(--sigil-color-muted,#cbd5e1);--sl-line:var(--sigil-color-border-strong,#64748b);--sl-accent:var(--sigil-color-accent,#a5b4fc);--sl-on-accent:var(--sigil-color-bg,#101827);}
.sigil-section-link-dialog[open] {display:flex;flex-direction:column;}
.sigil-section-link-dialog::backdrop {background:#0f172a70;}
.sigil-section-link-dialog :is(header,footer) {display:flex;align-items:center;gap:8px;flex:none;padding:8px 14px;}
.sigil-section-link-dialog header {justify-content:space-between;border-bottom:1px solid var(--sl-line);}
.sigil-section-link-dialog footer {justify-content:flex-end;flex-wrap:wrap;border-top:1px solid var(--sl-line);}
.sigil-section-link-dialog h2, .sigil-section-link-dialog p {margin:0;overflow-wrap:anywhere;}
.sigil-section-link-dialog h2 {font-size:1.15rem;}
.sigil-section-link-dialog :is(button,input,select,textarea) {box-sizing:border-box;min-width:0;min-height:44px;border:1px solid var(--sl-line);border-radius:6px;padding:7px 10px;color:inherit;background:var(--sl-bg);font:inherit;}
.sigil-section-link-dialog button {cursor:pointer;}
.sigil-section-link-dialog button:disabled {cursor:default;opacity:.55;}
.sigil-section-link-dialog :is(button,input,select,textarea):focus-visible {outline:2px solid var(--sigil-color-focus,var(--sl-accent));outline-offset:-2px;}
.sigil-section-link-dialog button[data-section-link-action=copy] {background:var(--sl-accent);color:var(--sl-on-accent);border-color:transparent;font-weight:650;}
.sigil-section-link-body {display:grid;align-content:start;gap:12px;padding:14px;min-height:0;overflow:auto;overscroll-behavior:contain;}
.sigil-section-link-body label {min-width:0;display:grid;gap:4px;}
.sigil-section-link-body :is(input,select,textarea) {width:100%;font-size:1rem;}
.sigil-section-link-body textarea {resize:vertical;overflow-wrap:anywhere;direction:ltr;text-align:start;}
.sigil-section-link-body [data-section-link-target] {display:grid;gap:2px;padding:8px 10px;background:var(--sl-fill);border-inline-start:3px solid var(--sl-accent);border-radius:4px;overflow-wrap:anywhere;}
.sigil-section-link-body small {color:var(--sl-muted);font-size:.85rem;}
.sigil-section-link-dialog [hidden] {display:none;}
@media(max-width:480px){.sigil-section-link-dialog :is(header,footer),.sigil-section-link-body {padding-inline:10px;}}
`

export function openSectionLinkDialog(opts: SectionLinkDialogOptions): { close(): void } {
  const { mount, engine, nodeId, i18n } = opts
  const doc = mount.ownerDocument
  const trigger = opts.trigger ?? (doc.activeElement as HTMLElement | null)
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-section-link-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!mount.closest('.sigil-theme-dark'))
  dialog.setAttribute('aria-modal', 'true')
  dialog.setAttribute('role', 'dialog')
  const style = doc.createElement('style')
  style.textContent = styles
  const header = doc.createElement('header'),
    title = doc.createElement('h2')
  title.id = 'sigil-section-link-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const body = doc.createElement('div'),
    footer = doc.createElement('footer')
  body.className = 'sigil-section-link-body'
  const identity = doc.createElement('div'),
    destinationLabel = doc.createElement('small'),
    destination = doc.createElement('strong'),
    context = doc.createElement('span')
  identity.dataset.sectionLinkTarget = ''
  identity.append(destinationLabel, destination, context)
  const duplicate = doc.createElement('p'),
    status = doc.createElement('p')
  status.setAttribute('role', 'status')
  status.id = title.id + '-status'
  const format = doc.createElement('select')
  format.dataset.sectionLinkFormat = ''
  const reader = doc.createElement('option'),
    fragment = doc.createElement('option')
  reader.value = 'reader'
  fragment.value = 'fragment'
  format.append(reader, fragment)
  const supportsReader = !!readerSectionLink(opts.publicPageUrl, '#section')
  format.value = supportsReader ? 'reader' : 'fragment'
  const name = doc.createElement('input'),
    output = doc.createElement('textarea')
  name.dataset.sectionLinkName = ''
  name.spellcheck = false
  name.autocomplete = 'off'
  name.setAttribute('autocapitalize', 'none')
  name.setAttribute('aria-describedby', status.id)
  output.dataset.sectionLinkValue = ''
  output.rows = 3
  output.readOnly = true
  output.spellcheck = false
  function field(control: HTMLElement) {
    const el = doc.createElement('label'),
      caption = doc.createElement('span')
    el.append(caption, control)
    return { el, caption }
  }
  const nameField = field(name),
    formatField = field(format),
    valueField = field(output)
  function action(key: 'close' | 'copy' | 'undo' | 'refresh', run: () => void) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.dataset.sectionLinkAction = key
    button.addEventListener('click', () => {
      if (!closed && !button.disabled && !button.hidden && available()) run()
    })
    return button
  }
  const close = action('close', () => finish('done'))
  const copy = action('copy', () => void copyLink())
  const undo = action('undo', undoCreation)
  const refresh = action('refresh', reviewAgain)
  header.append(title, close)
  body.append(identity, duplicate, nameField.el, formatField.el, valueField.el, status)
  footer.append(undo, refresh, copy)
  dialog.append(style, header, body, footer)
  mount.append(dialog)

  const history = engine as Partial<HistoryEngine>
  const inspect = () => inspectSectionLink(engine.getTree(), nodeId, opts)
  let target = inspect()
  let currentTree = engine.getTree()
  let stale = false,
    closed = false,
    pending = false,
    composing = false,
    writing = false
  let notice: Message | undefined,
    attempt = 0
  let undoId: number | undefined, undoTree: ComponentNode | undefined
  let createdName: string | undefined
  function t(key: Message) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'section_link.' + key, messages[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  function available() {
    return !closed && dialog.isConnected && !dialog.closest('[hidden],[inert]')
  }
  function canUndo() {
    return (
      undoId !== undefined &&
      engine.getTree() === undoTree &&
      history.getHistory?.().currentId === undoId &&
      engine.canUndo()
    )
  }
  function resetName() {
    name.value = target?.fragment ? target.name : (target?.suggestedName ?? '')
  }
  function cancelCopy() {
    attempt++
    pending = false
    notice = undefined
  }
  function render() {
    title.textContent = t('title')
    close.textContent = t('close')
    refresh.textContent = t('refresh')
    undo.textContent = t('undo')
    formatField.caption.textContent = t('format')
    nameField.caption.textContent = t('name')
    valueField.caption.textContent = t('value')
    destinationLabel.textContent = t('target')
    destination.textContent = target?.label ?? ''
    context.textContent = target?.context ?? ''
    context.hidden = !context.textContent
    identity.hidden = !target
    reader.textContent = t('reader')
    fragment.textContent = t('fragment')
    const creating = !!target && !target.fragment && !!target.suggestedName
    const usable = !!target && (!!target.fragment || creating)
    duplicate.hidden = !target?.duplicate
    duplicate.textContent = t('duplicate').replace('{name}', () => '#' + (target?.name ?? ''))
    nameField.el.hidden = !creating
    name.disabled = stale
    formatField.el.hidden = !supportsReader || !usable
    format.disabled = stale || pending
    const preview = usable && !stale ? target!.preview(name.value) : undefined
    const link = preview?.ok ? preview.fragment : ''
    const shown =
      format.value === 'reader' && link ? (readerSectionLink(opts.publicPageUrl, link) ?? '') : link
    if (output.value !== shown) output.value = shown
    valueField.el.hidden = !usable || stale
    const problem = preview && !preview.ok ? preview.reason : undefined
    name.setAttribute('aria-invalid', String(!!problem))
    const message = stale ? 'stale' : !usable ? 'unavailable' : (problem ?? notice)
    status.textContent = message ? t(message) : ''
    if (
      (message === 'created' ||
        message === 'manualCreated' ||
        message === 'copied' ||
        message === 'manual') &&
      !!createdName &&
      target?.name === createdName &&
      format.value === 'reader'
    )
      status.textContent += ' ' + t('publish')
    status.hidden = !status.textContent
    refresh.hidden = !stale
    undo.hidden = undoId === undefined || stale
    undo.disabled = !canUndo() || pending
    copy.hidden = !usable || stale
    copy.disabled = !shown || !!problem
    copy.setAttribute('aria-busy', String(pending))
    copy.setAttribute('aria-disabled', String(copy.disabled || pending))
    copy.textContent = t(pending ? 'copying' : creating ? 'create' : 'copy')
    footer.hidden = undo.hidden && copy.hidden && refresh.hidden
  }
  function updateFromDocument() {
    if (closed || writing) return
    const focused = doc.activeElement
    const tree = engine.getTree()
    if (tree !== currentTree || engine.getSelection() !== nodeId) {
      currentTree = tree
      const fresh = inspect()
      if (
        engine.getSelection() !== nodeId ||
        !target ||
        !fresh ||
        !sameSectionLinkTarget(target, fresh)
      ) {
        if (!stale) cancelCopy()
        stale = true
      } else target = fresh
    }
    render()
    if (
      stale &&
      focused &&
      dialog.contains(focused) &&
      (focused.closest('[hidden]') || focused.matches(':disabled'))
    ) {
      refresh.focus({ preventScroll: true })
    }
  }
  function reviewAgain() {
    const draft =
      target && !target.fragment && name.value !== target.suggestedName ? name.value : undefined
    if (engine.getSelection() === nodeId) target = inspect()
    else target = undefined
    currentTree = engine.getTree()
    cancelCopy()
    stale = false
    undoId = undefined
    createdName = undefined
    resetName()
    if (draft !== undefined && target && !target.fragment) name.value = draft
    render()
    focusFirst()
  }
  function focusFirst() {
    if (
      !nameField.el.hidden &&
      !stale &&
      !doc.defaultView?.matchMedia('(pointer: coarse)').matches
    ) {
      name.focus()
      name.select()
    } else if (!copy.hidden && !copy.disabled) copy.focus()
    else close.focus()
  }
  async function copyLink() {
    if (closed || pending || stale || !target || !available() || composing) return
    updateFromDocument()
    if (stale || copy.disabled || !target) return
    const creating = !target.fragment
    const before = creating ? history.checkpointHistory?.() : undefined
    const reviewed = output.value
    const focused = doc.activeElement
    writing = true
    let result: ReturnType<typeof applySectionLink>
    try {
      result = applySectionLink(engine, target, name.value, { ...opts, canApply: available })
    } catch {
      if (available()) {
        notice = 'failed'
        render()
      }
      return
    } finally {
      writing = false
    }
    if (!available()) return
    currentTree = engine.getTree()
    if (!result.ok) {
      stale = result.reason === 'stale'
      if (!stale) target = inspect()
      notice = result.reason
      render()
      if (stale) refresh.focus()
      return
    }
    target = inspect()
    if (creating && target?.fragment) {
      const state = history.getHistory?.()
      const at = state?.entries.findIndex((entry) => entry.id === state.currentId) ?? -1
      undoId =
        before !== undefined && at > 0 && state?.entries[at - 1]?.id === before
          ? state.currentId
          : undefined
      undoTree = currentTree
      createdName = target.name
    }
    resetName()
    render()
    if (
      !target ||
      !target.fragment ||
      !reviewed ||
      output.value !== reviewed ||
      engine.getSelection() !== nodeId
    ) {
      stale = true
      render()
      refresh.focus()
      return
    }
    const token = ++attempt
    pending = true
    notice = undefined
    render()
    if (creating && (focused === name || focused === format)) copy.focus({ preventScroll: true })
    let copied = false
    try {
      const clipboard = doc.defaultView?.navigator.clipboard
      if (clipboard?.writeText) {
        await clipboard.writeText(reviewed)
        copied = true
      }
    } catch {
      /* The selected field supports the system Copy command. */
    }
    if (closed || token !== attempt) return
    pending = false
    updateFromDocument()
    if (stale || !available()) return
    notice = copied ? (creating ? 'created' : 'copied') : creating ? 'manualCreated' : 'manual'
    render()
    if (!copied) {
      output.focus()
      output.select()
    }
  }
  function undoCreation() {
    if (!canUndo() || pending) return
    writing = true
    try {
      engine.undo()
    } finally {
      writing = false
    }
    reviewAgain()
    notice = 'undone'
    render()
  }
  name.addEventListener('input', () => {
    cancelCopy()
    render()
  })
  format.addEventListener('change', () => {
    if (!pending) {
      notice = undefined
      render()
    }
  })
  dialog.addEventListener('compositionstart', () => {
    composing = true
  })
  dialog.addEventListener('compositionend', () => {
    composing = false
  })
  const unsub = engine.subscribe(updateFromDocument)
  const unsubLocale = subscribeLocale(i18n, () => {
    if (!stale && engine.getSelection() === nodeId) {
      const keepDraft = target && !target.fragment && name.value !== target.suggestedName
      target = inspect()
      if (!keepDraft) resetName()
    }
    render()
  })
  function finish(reason: 'done' | 'dismiss') {
    if (closed) return
    closed = true
    unsub()
    unsubLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (trigger?.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
    opts.onClose?.(reason)
  }
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault()
    if (!composing) finish('done')
  })
  dialog.addEventListener('close', () => finish('done'))
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return
    const r = dialog.getBoundingClientRect()
    if (
      event.clientX < r.left ||
      event.clientX > r.right ||
      event.clientY < r.top ||
      event.clientY > r.bottom
    )
      finish('done')
  })
  dialog.addEventListener('keydown', (e) => {
    if (composing || e.isComposing || e.keyCode === 229 || e.defaultPrevented) return
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      finish('done')
    }
    if (e.key === 'Enter' && e.target === name) {
      e.preventDefault()
      copy.click()
    }
    if (e.key !== 'Tab') return
    const stops = [close, name, format, output, undo, refresh, copy].filter(
      (el) => !el.disabled && !el.closest('[hidden],[inert]'),
    )
    if (e.shiftKey && doc.activeElement === stops[0]) {
      e.preventDefault()
      stops.at(-1)?.focus()
    } else if (!e.shiftKey && doc.activeElement === stops.at(-1)) {
      e.preventDefault()
      stops[0]?.focus()
    }
  })
  resetName()
  render()
  dialog.showModal()
  focusFirst()
  return { close: () => finish('dismiss') }
}
