import {
  createId,
  findNode,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
} from '@cluion/sigil-core'
import {
  applyFigureCaption,
  readFigureCaption,
  type FigureCaptionOptions,
  type FigureCaptionState,
} from './figure-caption.js'
import { supportsImageFraming } from './image-framing.js'
import { uiText } from './i18n.js'
import { attribute } from './link-destination.js'
import { galleryImageFilename } from './page-images.js'

const words = {
  add: ['新增圖說', 'Add caption'],
  edit: ['編輯圖說', 'Edit caption'],
  label: ['相片圖說', 'Photo caption'],
  apply: ['套用圖說', 'Apply caption'],
  remove: ['移除圖說', 'Remove caption'],
  confirmRemoval: ['確認移除', 'Confirm removal'],
  cancel: ['取消', 'Cancel'],
  reload: ['重新載入圖說', 'Reload caption'],
  stale: [
    '這張照片或圖說已變更，請重新載入後再編輯。',
    'This photo or caption changed. Reload it before editing.',
  ],
  unavailable: [
    '目前無法編輯這張照片的圖說。你仍可複製草稿。',
    'This caption is no longer editable. You can still copy your draft.',
  ],
  invalid: [
    '這段圖說無法儲存。請修改文字後再試一次。',
    'This caption could not be saved. Edit the text and try again.',
  ],
} as const

const css = `
.sigil-figure-caption {
  --caption-surface:var(--sigil-color-surface,#fff);--caption-fill:var(--sigil-color-surface-2,#f8fafc);
  --caption-text:var(--sigil-color-text,#0f172a);--caption-muted:var(--sigil-color-muted,#475569);
  --caption-line:var(--sigil-color-border-strong,#94a3b8);--caption-accent:var(--sigil-color-accent,#4f46e5);--caption-on-accent:#fff;
  --caption-error:var(--sigil-color-danger,#b42318);min-width:0;margin-block:8px;
  color:var(--caption-text);font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-theme-dark .sigil-figure-caption {
  color-scheme:dark;--caption-surface:var(--sigil-color-surface,#1e293b);--caption-fill:var(--sigil-color-surface-2,#334155);
  --caption-text:var(--sigil-color-text,#f8fafc);--caption-muted:color-mix(in srgb,var(--sigil-color-muted,#cbd5e1) 80%,var(--caption-text));--caption-line:var(--sigil-color-border-strong,#64748b);
  --caption-accent:var(--sigil-color-accent,#a5b4fc);--caption-on-accent:var(--sigil-color-bg,#0f172a);--caption-error:#fca5a5;
}
.sigil-figure-caption [data-caption-fields] {display:grid;grid-template-columns:minmax(0,1fr);gap:6px;min-width:0;padding:10px;border:1px solid var(--caption-line);border-radius:var(--sigil-radius-md,8px);background:var(--caption-fill);}
.sigil-figure-caption label {font-weight:650;}
.sigil-figure-caption :is([data-caption-photo],[data-figure-caption-summary]) {display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin:0;overflow-wrap:anywhere;}
.sigil-figure-caption [data-caption-photo] {color:var(--caption-muted);font-size:.9em;}
.sigil-figure-caption [data-figure-caption-summary] {width:fit-content;max-width:100%;white-space:pre-line;margin-block:4px 0;padding-inline:4px;background:var(--caption-surface);color:var(--caption-text);}
.sigil-figure-caption :is(button,textarea) {box-sizing:border-box;border:1px solid var(--caption-line);border-radius:var(--sigil-radius-sm,6px);background:var(--caption-surface);color:var(--caption-text);font:inherit;}
.sigil-figure-caption textarea {width:100%;min-height:5.5em;padding:8px;resize:vertical;}
.sigil-figure-caption [data-caption-actions] {display:flex;align-items:center;flex-wrap:wrap;gap:8px;}
.sigil-figure-caption button {min-width:44px;max-width:100%;min-height:44px;padding:6px 10px;overflow-wrap:anywhere;cursor:pointer;}
.sigil-figure-caption button:disabled {opacity:.55;cursor:default;}
.sigil-figure-caption [data-figure-caption-apply]:enabled {border-color:var(--caption-accent);background:var(--caption-accent);color:var(--caption-on-accent);font-weight:650;}
.sigil-figure-caption button:enabled:hover {border-color:var(--caption-accent);}
.sigil-figure-caption [role=alert] {margin:0;color:var(--caption-error);overflow-wrap:anywhere;}
.sigil-figure-caption textarea[aria-invalid=true] {border-color:var(--caption-error);}
.sigil-figure-caption :is(button,textarea):focus-visible {outline:2px solid var(--sigil-color-focus,var(--caption-accent));outline-offset:1px;}
.sigil-figure-caption[hidden],.sigil-figure-caption [hidden] {display:none;}
@media(max-width:480px) {.sigil-figure-caption textarea {font-size:16px;}}
`

export function createFigureCaptionField(
  engine: Engine,
  opts?: FigureCaptionOptions & {
    i18n?: I18n
    onDone?(): void
    onDraft?(value: string, stale: boolean): void
  },
) {
  const events = new AbortController()
  const { signal } = events
  const el = document.createElement('div')
  el.className = 'sigil-figure-caption'
  el.hidden = true
  const style = document.createElement('style')
  style.textContent = css
  function button(action: 'open' | 'apply' | 'cancel' | 'remove' | 'reload') {
    const result = document.createElement('button')
    result.type = 'button'
    result.className = 'sigil-btn'
    result.setAttribute('data-figure-caption-' + action, '')
    return result
  }
  const open = button('open'),
    apply = button('apply'),
    cancel = button('cancel'),
    remove = button('remove'),
    reload = button('reload')
  const fields = document.createElement('div')
  fields.dataset.captionFields = ''
  fields.id = 'sigil-figure-caption-' + createId()
  open.setAttribute('aria-controls', fields.id)
  const label = document.createElement('label')
  const summary = document.createElement('p')
  summary.dataset.figureCaptionSummary = ''
  summary.id = fields.id + '-summary'
  const photo = document.createElement('p')
  photo.dataset.captionPhoto = ''
  photo.id = fields.id + '-photo'
  const input = document.createElement('textarea')
  input.dataset.figureCaptionText = ''
  input.className = 'sigil-input'
  input.rows = 3
  input.id = fields.id + '-text'
  label.htmlFor = input.id
  const error = document.createElement('p')
  error.dataset.figureCaptionError = ''
  error.id = fields.id + '-error'
  error.setAttribute('role', 'alert')
  const actions = document.createElement('div')
  actions.dataset.captionActions = ''
  actions.append(apply, cancel, remove, reload)
  fields.append(label, photo, input, error, actions)
  el.append(style, open, summary, fields)

  let imageId: string | undefined
  let current: FigureCaptionState | null = null
  let draft: FigureCaptionState | null = null
  let issue: 'invalid' | 'stale' | undefined
  let hostMessage = ''
  let composing = false
  function t(key: keyof typeof words) {
    const locale =
      (opts?.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
      el.ownerDocument.documentElement.lang
    return uiText(
      opts?.i18n,
      'image.caption_' + key,
      words[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
    )
  }
  function available() {
    return (
      !signal.aborted &&
      el.isConnected &&
      !!imageId &&
      engine.getSelection() === imageId &&
      !el.closest('[hidden],[inert],.sigil-app[data-mode=preview],.sigil-sdk[data-preview]')
    )
  }
  function paint() {
    el.hidden = !current && !draft
    open.hidden = !!draft
    open.setAttribute('aria-expanded', String(!!draft))
    open.textContent = t(current?.captionId ? 'edit' : 'add')
    summary.hidden = !!draft || !current?.text
    if (!summary.hidden && current) {
      const excerpt = /^.{140}(?=.)/su.exec(current.text)?.[0]
      const visible = excerpt ? excerpt.trimEnd() + '…' : current.text
      if (summary.textContent !== visible) summary.textContent = visible
      open.setAttribute('aria-describedby', summary.id)
    } else open.removeAttribute('aria-describedby')
    fields.hidden = !draft
    if (!draft) return
    const stale =
      issue === 'stale' ||
      !current ||
      draft.figureId !== current.figureId ||
      draft.imageSource !== current.imageSource ||
      draft.captionId !== current.captionId ||
      draft.text !== current.text
    const removing = !!draft.captionId && !input.value.trim()
    label.textContent = t('label')
    cancel.textContent = t('cancel')
    remove.textContent = t('remove')
    reload.textContent = t('reload')
    reload.hidden = !stale || !current
    remove.hidden = stale || !draft.captionId || removing
    apply.textContent = t(removing ? 'confirmRemoval' : 'apply')
    apply.disabled =
      composing || stale || (!removing && (!input.value.trim() || input.value === draft.text))
    if (issue === 'invalid' || hostMessage) input.setAttribute('aria-invalid', 'true')
    else input.removeAttribute('aria-invalid')
    const message = stale
      ? t(current ? 'stale' : 'unavailable')
      : hostMessage || (issue ? t(issue) : '')
    if (error.textContent !== message) error.textContent = message
    error.hidden = !message
    input.setAttribute(
      'aria-describedby',
      [photo.hidden ? '' : photo.id, message ? error.id : ''].filter(Boolean).join(' '),
    )
    opts?.onDraft?.(input.value, stale)
  }
  function sync() {
    if (signal.aborted || !imageId) return
    current = readFigureCaption(engine.getTree(), imageId, opts)
    if (draft) {
      const node = findNode(engine.getTree(), imageId) ?? undefined
      photo.textContent =
        attribute(node, 'alt')?.trim() ||
        node?.name?.trim() ||
        galleryImageFilename(attribute(node, 'src'))
      photo.hidden = !photo.textContent
    }
    paint()
  }
  function begin() {
    if (!available()) return false
    sync()
    if (!current) return false
    draft = current
    issue = undefined
    hostMessage = ''
    input.value = draft.text
    sync()
    input.focus()
    return true
  }
  function close() {
    if (opts?.onDone) return opts.onDone()
    draft = null
    composing = false
    issue = undefined
    hostMessage = ''
    sync()
    if (available()) open.focus()
  }
  function submit() {
    if (!draft || composing || !available() || apply.disabled) return
    const expected = draft
    const value = input.value
    const outcome = applyFigureCaption(engine, expected, value, {
      ...opts,
      canEdit: () =>
        draft === expected && input.value === value && available() && opts?.canEdit?.() !== false,
    })
    if (draft !== expected || !available()) return
    if (outcome.status === 'applied' || outcome.status === 'unchanged') return close()
    issue = outcome.status === 'rejected' ? undefined : outcome.status
    hostMessage = outcome.status === 'rejected' ? outcome.message : ''
    sync()
    if (!reload.hidden) reload.focus()
    else input.focus()
  }
  open.addEventListener('click', begin, { signal })
  reload.addEventListener('click', begin, { signal })
  cancel.addEventListener('click', close, { signal })
  apply.addEventListener('click', submit, { signal })
  remove.addEventListener(
    'click',
    () => {
      if (!draft || !available() || remove.hidden) return
      input.value = ''
      hostMessage = ''
      issue = undefined
      paint()
      apply.focus()
    },
    { signal },
  )
  input.addEventListener(
    'input',
    () => {
      hostMessage = ''
      if (issue === 'invalid') issue = undefined
      paint()
    },
    { signal },
  )
  input.addEventListener(
    'compositionstart',
    () => {
      composing = true
      paint()
    },
    { signal },
  )
  input.addEventListener(
    'compositionend',
    () => {
      composing = false
      paint()
    },
    { signal },
  )
  fields.addEventListener(
    'keydown',
    (event) => {
      if (composing || event.isComposing || event.keyCode === 229 || !draft) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        close()
      } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault()
        event.stopPropagation()
        submit()
      }
    },
    { signal },
  )
  const unsubscribe = engine.subscribe((event) => {
    if (event.type !== 'history' && imageId) sync()
  })
  return {
    el,
    begin,
    isComposing: () => composing,
    bind(image?: ComponentNode | null) {
      const id = image && supportsImageFraming(image) ? image.id : undefined
      if (imageId !== id) {
        imageId = id
        current = draft = null
        issue = undefined
        hostMessage = ''
        composing = false
        input.value = ''
        el.hidden = true
      }
      if (imageId) sync()
    },
    refreshLocale: sync,
    preserveFocus() {
      const active = el.ownerDocument.activeElement
      if (active instanceof HTMLElement && el.contains(active))
        return () => {
          if (el.contains(active) && available() && !active.closest('[hidden]'))
            active.focus({ preventScroll: true })
        }
    },
    destroy() {
      events.abort()
      unsubscribe()
      draft = null
      el.remove()
    },
  }
}
