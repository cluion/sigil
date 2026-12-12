import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import {
  componentDisplayName,
  componentNameUsesChildren,
  isValidComponentName,
} from './component-name.js'
import { findComponentPath } from './component-path.js'
import { subscribeLocale, uiText } from './i18n.js'

interface LayerRenameOptions {
  document?: Document
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  allowNext?: boolean
  onClose(action: 'apply' | 'cancel', nextId?: string): void
}

const messages = {
  name: ['圖層名稱', 'Layer name'],
  apply: ['套用', 'Apply'],
  cancel: ['取消', 'Cancel'],
  next: ['套用並編輯下一個同層', 'Apply and edit next sibling'],
  fallback: ['清空以使用預設名稱「{name}」。', 'Leave blank to use the default name “{name}”.'],
  invalid: [
    '名稱最多 500 個 UTF-8 位元組，請縮短名稱或移除控制字元。',
    'Use up to 500 UTF-8 bytes and remove control characters.',
  ],
  changed: [
    '圖層名稱、父層或鎖定狀態已變更。請載入目前狀態後再編輯。',
    'The layer name, parent, or lock has changed. Reload it to continue editing.',
  ],
  missing: ['這個圖層已移除。', 'This layer was removed.'],
  inactive: ['目前選取已變更。', 'The selection has changed.'],
  retry: [
    '暫時無法套用名稱。草稿已保留，請再試一次。',
    'Could not apply the name. Your draft is here. Try again.',
  ],
  reload: ['載入目前名稱', 'Reload current name'],
} as const

const stylesheet = `
.sigil-layer-rename-form {
  --rename-bg:var(--sigil-color-surface,#fff); --rename-text:var(--sigil-color-text,#172033);
  --rename-muted:var(--sigil-color-muted,#475569); --rename-rule:var(--sigil-color-border-strong,#94a3b8);
  --rename-action:var(--sigil-color-accent,#4f46e5); --rename-on-action:#fff;
  display:grid; box-sizing:border-box; grid-template-columns:minmax(0,1fr); min-inline-size:0;
  gap:6px; margin:4px 0; padding:10px; border:1px solid var(--rename-rule);
  border-radius:var(--sigil-radius-md,8px); background:var(--rename-bg); color:var(--rename-text);
  font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-theme-dark .sigil-layer-rename-form {
  color-scheme:dark; --rename-bg:var(--sigil-color-surface,#1e293b); --rename-text:var(--sigil-color-text,#f1f5f9);
  --rename-muted:var(--sigil-color-muted,#cbd5e1); --rename-rule:var(--sigil-color-border-strong,#64748b);
  --rename-action:var(--sigil-color-accent,#a5b4fc); --rename-on-action:#111827;
}
.sigil-layer-rename-form [hidden] { display:none; }
.sigil-layer-rename-form label { font-weight:600; }
.sigil-layer-rename-form p { margin:0; overflow-wrap:anywhere; }
.sigil-layer-rename-form .sigil-layer-rename-default {color:var(--rename-muted);}
.sigil-layer-rename-form :is(input,button) {
  box-sizing:border-box; min-block-size:32px; min-inline-size:0; max-inline-size:100%;
  padding:4px 8px; border:1px solid var(--rename-rule); border-radius:5px;
  background:var(--rename-bg); color:inherit; font:inherit;
}
.sigil-layer-rename-form input { inline-size:100%; }
.sigil-layer-rename-form button { cursor:pointer; white-space:normal; overflow-wrap:anywhere; }
.sigil-layer-rename-form button:disabled { opacity:.55; cursor:default; }
.sigil-layer-rename-form :is(input,button):focus-visible { outline:2px solid var(--sigil-color-focus,var(--rename-action)); outline-offset:2px; }
.sigil-layer-rename-form .sigil-layer-rename-apply:not(:disabled) { color:var(--rename-on-action); background:var(--rename-action); border-color:var(--rename-action); }
.sigil-layer-rename-actions { display:flex; flex-wrap:wrap; gap:8px; }
.sigil-layer-rename-dialog {
  box-sizing:border-box; inline-size:min(24rem,calc(100% - 24px)); margin:auto; padding:0;
  max-block-size:calc(100dvh - 24px); overflow:auto; overscroll-behavior:contain;
  border:1px solid var(--sigil-color-border-strong,#94a3b8); border-radius:12px;
  color:var(--sigil-color-text,#172033); background:var(--sigil-color-surface,#fff);
  box-shadow:0 14px 48px #0f172a40;
}
.sigil-theme-dark .sigil-layer-rename-dialog { color-scheme:dark;
  color:var(--sigil-color-text,#f1f5f9); background:var(--sigil-color-surface,#1e293b); }
.sigil-layer-rename-dialog::backdrop { background:#0f172a70; }
.sigil-layer-rename-dialog > h2 {
  margin:0; padding:12px 14px; border-block-end:1px solid var(--sigil-color-border,#e2e8f0);
  font:650 16px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-layer-rename-dialog > .sigil-layer-rename-form { margin:0; border:0; padding:14px; }
@media(pointer:coarse),(max-width:900px) {
  .sigil-layer-rename-form :is(input,button) {min-block-size:44px;}
  .sigil-layer-rename-form button {min-inline-size:min(44px,100%);}
  .sigil-layer-rename-form input {font-size:1rem;}
}
`

function snapshot(root: ComponentNode, id: string) {
  const path = findComponentPath(root, id)
  const node = path.at(-1)
  if (!node) return
  const parent = path.at(-2)
  const siblings = parent?.children
  const next = siblings?.[siblings.indexOf(node) + 1]
  return {
    node,
    parent: parent?.id,
    next: next?.id,
    locks: path.filter((part) => part.locked).map((part) => part.id),
  }
}

type LayerSnapshot = NonNullable<ReturnType<typeof snapshot>>

function sameScope(a: LayerSnapshot, b: LayerSnapshot): boolean {
  return (
    a.parent === b.parent &&
    a.locks.length === b.locks.length &&
    a.locks.every((id, i) => id === b.locks[i])
  )
}

/** The caller mounts the form, then focuses it; explicit completion hands focus back to the caller. */
export function createLayerRenameForm(
  engine: Engine,
  node: ComponentNode,
  options: LayerRenameOptions,
) {
  const doc = options.document ?? document
  const { i18n } = options
  const controller = new AbortController()
  const { signal } = controller
  const selection = engine.getSelection()
  let current = snapshot(engine.getTree(), node.id)
  let original = current && { ...current, node }
  let lostTarget = !current
  let selectionChanged = false
  let failure: 'retry' | undefined
  let composing = false
  let submitting = false
  let closed = false

  const el = doc.createElement('form')
  el.className = 'sigil-layer-rename-form'
  el.noValidate = true
  const style = doc.createElement('style')
  style.textContent = stylesheet
  const label = doc.createElement('label')
  const input = doc.createElement('input')
  input.type = 'text'
  input.autocomplete = 'off'
  input.enterKeyHint = 'done'
  input.id = 'sigil-layer-name-' + createId()
  input.value = node.name ?? ''
  // A single-line input normalizes line breaks in names from imported documents.
  let initialValue = input.value
  label.htmlFor = input.id
  const hint = doc.createElement('p')
  hint.id = input.id + '-hint'
  hint.className = 'sigil-layer-rename-default'
  const notice = doc.createElement('p')
  notice.id = input.id + '-notice'
  notice.setAttribute('role', 'status')
  notice.setAttribute('aria-atomic', 'true')
  const actions = doc.createElement('div')
  actions.className = 'sigil-layer-rename-actions'
  function button(action: string) {
    const btn = doc.createElement('button')
    btn.type = 'button'
    btn.className = 'sigil-layer-rename-' + action
    return btn
  }
  const apply = button('apply'),
    next = button('next'),
    cancel = button('cancel'),
    reload = button('reload')
  apply.type = 'submit'
  actions.append(apply)
  if (options.allowNext) actions.append(next)
  actions.append(cancel, reload)
  el.append(style, label, input, hint, notice, actions)

  function t(key: keyof typeof messages) {
    const id = key === 'name' ? 'layers.rename_prompt' : 'layer_rename.' + key
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, id, messages[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }

  function issue() {
    if (!current) return 'missing'
    if (selectionChanged || engine.getSelection() !== selection) return 'inactive'
    if (
      lostTarget ||
      !original ||
      current.node.name !== original.node.name ||
      !sameScope(current, original)
    )
      return 'changed'
    if (!isValidComponentName(input.value)) return 'invalid'
    return failure
  }

  function paint() {
    const issueKey = issue()
    const stale = issueKey === 'missing' || issueKey === 'inactive' || issueKey === 'changed'
    const disabled = composing || stale || issueKey === 'invalid'
    apply.disabled = disabled
    next.disabled = disabled || !current?.next
    reload.hidden = issueKey !== 'changed'
    input.readOnly = issueKey === 'missing' || issueKey === 'inactive'
    input.setAttribute('aria-invalid', String(issueKey === 'invalid'))
    input.setAttribute('aria-describedby', issueKey ? hint.id + ' ' + notice.id : hint.id)
    notice.textContent = issueKey ? t(issueKey) : ''
    notice.hidden = !issueKey
  }

  function refresh() {
    if (closed) return
    current = snapshot(engine.getTree(), node.id)
    if (!current) lostTarget = true
    label.textContent = t('name')
    el.setAttribute('aria-label', label.textContent)
    apply.textContent = t('apply')
    next.textContent = t('next')
    cancel.textContent = t('cancel')
    reload.textContent = t('reload')
    const target = current?.node ?? node
    const fallback = componentDisplayName(
      { ...target, name: undefined },
      {
        root: current?.parent === undefined,
        i18n,
        richText: options.richText,
      },
    )
    input.placeholder = fallback
    hint.textContent = t('fallback').replace('{name}', () => fallback)
    paint()
  }

  function focus() {
    if (closed) return
    input.focus({ preventScroll: true })
    input.select()
  }
  function finish(action: 'apply' | 'cancel', nextId?: string) {
    if (closed) return
    try {
      if (nextId) options.onClose(action, nextId)
      else options.onClose(action)
    } finally {
      destroy()
    }
  }

  function commit(advance: boolean) {
    if (closed || submitting || composing || !el.isConnected || el.closest('[inert],[hidden]'))
      return
    const shownNext = current?.next
    current = snapshot(engine.getTree(), node.id)
    failure = undefined
    paint()
    if (apply.disabled || !current || (advance && (!shownNext || shownNext !== current.next)))
      return
    const desired = input.value.trim()
    if (input.value !== initialValue && (current.node.name ?? '') !== desired) {
      submitting = true
      try {
        engine.update(node.id, { name: desired })
      } catch {
        failure = 'retry'
      } finally {
        submitting = false
      }
      if (closed) return
      current = snapshot(engine.getTree(), node.id)
      if (
        failure ||
        !current ||
        !original ||
        !sameScope(current, original) ||
        selectionChanged ||
        (current.node.name ?? '') !== desired ||
        engine.getSelection() !== selection
      ) {
        failure ??= 'retry'
        paint()
        return
      }
    }
    finish('apply', advance && current.next === shownNext ? current.next : undefined)
  }

  input.addEventListener(
    'input',
    () => {
      failure = undefined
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
  el.addEventListener(
    'keydown',
    (e) => {
      e.stopPropagation()
      if (e.isComposing || e.keyCode === 229 || composing) return
      if (e.key === 'Escape') {
        e.preventDefault()
        finish('cancel')
      } else if (e.key === 'Enter' && e.target === input) {
        e.preventDefault()
        commit(false)
      }
    },
    { signal },
  )
  el.addEventListener(
    'submit',
    (e) => {
      e.preventDefault()
      e.stopPropagation()
      commit(false)
    },
    { signal },
  )
  el.addEventListener('click', (e) => e.stopPropagation(), { signal })
  el.addEventListener('dblclick', (e) => e.stopPropagation(), { signal })
  next.addEventListener('click', () => commit(true), { signal })
  cancel.addEventListener('click', () => finish('cancel'), { signal })
  reload.addEventListener(
    'click',
    () => {
      refresh()
      if (!current || engine.getSelection() !== selection) return
      lostTarget = false
      original = current
      input.value = current.node.name ?? ''
      initialValue = input.value
      failure = undefined
      paint()
      focus()
    },
    { signal },
  )

  const unsubscribe = engine.subscribe((e) => {
    if (e.type === 'selection' && e.id !== selection) selectionChanged = true
    if (submitting || closed || e.type === 'history') return
    if (
      e.type === 'patch' &&
      e.patch.type === 'update' &&
      e.patch.locked === undefined &&
      e.patch.id !== node.id &&
      !(
        current?.node.children?.length &&
        componentNameUsesChildren({ ...current.node, name: undefined }) &&
        findComponentPath(current.node, e.patch.id).length
      )
    )
      return
    refresh()
  })
  const untranslate = subscribeLocale(i18n, refresh)
  function destroy() {
    if (closed) return
    closed = true
    unsubscribe()
    untranslate()
    controller.abort()
    el.remove()
  }
  refresh()
  return { el, focus, refresh, destroy }
}

export function openLayerRenameDialog(
  engine: Engine,
  node: ComponentNode,
  options: Pick<LayerRenameOptions, 'i18n' | 'richText'> & {
    mount: HTMLElement
    onClose: (restoreFocus: boolean) => void
  },
): () => void {
  const { mount, i18n, richText, onClose } = options
  const doc = mount.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-layer-rename-dialog'
  const title = doc.createElement('h2')
  title.id = 'sigil-layer-rename-title-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const form = createLayerRenameForm(engine, node, {
    document: doc,
    i18n,
    richText,
    onClose: () => close(true),
  })
  function translate(): void {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    title.textContent = uiText(
      i18n,
      'layers.rename',
      /^en(?:-|$)/i.test(locale) ? 'Rename layer' : '重新命名圖層',
    )
  }
  translate()
  const stopLocale = subscribeLocale(i18n, translate)
  let closed = false
  function close(restoreFocus: boolean): void {
    if (closed) return
    closed = true
    stopLocale()
    form.destroy()
    if (dialog.open) dialog.close()
    dialog.remove()
    onClose(restoreFocus)
  }
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    close(true)
  })
  dialog.addEventListener('close', () => close(true))
  dialog.append(title, form.el)
  mount.append(dialog)
  dialog.showModal()
  form.focus()
  return () => close(false)
}
