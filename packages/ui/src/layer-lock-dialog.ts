import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import { subscribeLocale, uiText } from './i18n.js'
import { attribute } from './link-destination.js'

const styles = `
.sigil-layer-lock-dialog {
  --lock-accent:var(--sigil-color-accent,#4338ca);
  --lock-on-accent:var(--sigil-color-on-accent,#fff);
  box-sizing:border-box; width:min(29rem,calc(100% - 24px)); max-height:calc(100dvh - 24px);
  padding:16px; border:1px solid var(--sigil-color-border,#64748b); border-radius:12px;
  color:var(--sigil-color-text,#0f172a); background:var(--sigil-color-surface,#fff);
  font:14px/1.5 var(--sigil-font-sans,system-ui,sans-serif); box-shadow:0 16px 56px #0f172a35;
}
.sigil-layer-lock-dialog.sigil-theme-dark {
  --lock-accent:var(--sigil-color-accent,#a5b4fc);
  --lock-on-accent:var(--sigil-color-on-accent,#111827);
  color-scheme:dark; background:var(--sigil-color-surface,#1e293b); color:var(--sigil-color-text,#f1f5f9);
}
.sigil-layer-lock-dialog::backdrop { background:#0f172a70; }
.sigil-layer-lock-dialog [hidden] { display:none; }
.sigil-layer-lock-dialog form { display:grid; gap:12px; }
.sigil-layer-lock-dialog[data-search-scope] { overflow:hidden; }
.sigil-layer-lock-dialog[data-search-scope] form {
  display:flex; flex-direction:column; max-block-size:calc(100dvh - 58px);
}
.sigil-layer-lock-dialog :is(h2,p,ul) { margin:0; overflow-wrap:anywhere; }
.sigil-layer-lock-dialog h2 { font-size:1.125rem; }
.sigil-layer-lock-dialog ul {
  padding-block:8px; padding-inline:28px 12px;
  border:1px solid var(--sigil-color-border,#64748b); border-radius:6px;
}
.sigil-layer-lock-preview { min-block-size:0; overflow:auto; overscroll-behavior:contain; }
.sigil-layer-lock-preview ul { padding:4px 12px; list-style:none; }
.sigil-layer-lock-preview li { padding-block:6px; }
.sigil-layer-lock-preview li + li { border-block-start:1px solid var(--sigil-color-border,#cbd5e1); }
.sigil-layer-lock-preview small { display:block; }
.sigil-layer-lock-preview button { margin-block-start:8px; }
.sigil-layer-lock-actions { display:flex; flex-wrap:wrap; justify-content:flex-end; gap:8px; }
.sigil-layer-lock-dialog button {
  box-sizing:border-box; min-height:36px; padding:4px 10px; font:inherit; color:inherit;
  background:transparent; border:1px solid var(--sigil-color-border-strong,#64748b);
  border-radius:6px; cursor:pointer;
}
.sigil-layer-lock-dialog :is(button,li[tabindex]):focus-visible {
  outline:2px solid var(--sigil-color-focus,var(--lock-accent)); outline-offset:2px;
}
.sigil-layer-lock-dialog button[type=submit]:not(:disabled) {
  background:var(--lock-accent); color:var(--lock-on-accent); border-color:transparent;
}
.sigil-layer-lock-dialog button:disabled { opacity:.55; cursor:default; }
@media (pointer:coarse),(max-width:480px) {
  .sigil-layer-lock-dialog button { min-height:44px; min-width:44px; }
}
`

export function openLayerLockDialog(
  options: {
    engine: Engine
    members: readonly ComponentNode[]
    locked: boolean
    trigger: HTMLElement
    i18n?: I18n
    richText?: Pick<RichTextResolver, 'supports'>
    onClose(count: number): void
  } & (
    | { parentId: string; search?: undefined }
    | { parentId?: undefined; search: { paths: ReadonlyMap<string, string>; isCurrent(): boolean } }
  ),
): () => void {
  const { engine, parentId, members, locked, trigger, i18n, richText, search } = options
  const expected = engine.getTree()
  const selection = engine.getSelection()
  const ids = members.map((node) => node.id)
  const doc = trigger.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-layer-lock-dialog'
  dialog.toggleAttribute('data-search-scope', !!search)
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const form = doc.createElement('form')
  const title = doc.createElement('h2')
  title.id = 'sigil-layer-lock-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const summary = doc.createElement('p')
  summary.id = title.id + '-summary'
  dialog.setAttribute('aria-describedby', summary.id)
  const list = doc.createElement('ul')
  list.id = title.id + '-layers'
  if (search) list.setAttribute('role', 'list')
  const preview = doc.createElement('div')
  preview.className = 'sigil-layer-lock-preview'
  const more = doc.createElement('button')
  more.type = 'button'
  more.setAttribute('aria-controls', list.id)
  if (search) preview.append(list, more)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const actions = doc.createElement('div')
  actions.className = 'sigil-layer-lock-actions'
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const apply = doc.createElement('button')
  apply.type = 'submit'
  actions.append(cancel, apply)
  form.append(title, summary, search ? preview : list, status, actions)
  dialog.append(style, form)

  const pageSize = 6
  let limit = pageSize
  let blocked: 'stale' | 'failed' | undefined
  let applying = false
  let closed = false
  function text(key: string, zh: string, en: string, count = ids.length): string {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'layers.lock_batch_' + key, /^en(?:-|$)/i.test(locale) ? en : zh).replace(
      '{count}',
      String(count),
    )
  }
  function render() {
    title.textContent = locked
      ? text('title', '鎖定 {count} 個圖層？', 'Lock {count} layers?')
      : text('unlock_title', '解鎖 {count} 個圖層？', 'Unlock {count} layers?')
    summary.textContent = locked
      ? text(
          'summary',
          '鎖定可防止誤改圖層，可一次復原。',
          'Locking protects the layers from accidental edits. You can undo it in one step.',
        )
      : text(
          'unlock_summary',
          '這些圖層會恢復可編輯。可一次復原。',
          'These layers become editable again. You can undo the unlock in one step.',
        )
    const rows = members.slice(0, limit).map((node) => {
      const row = doc.createElement('li')
      row.textContent = componentDisplayName(node, { i18n, richText })
      const path = search?.paths.get(node.id)
      const id = search && attribute(node, 'id')
      if (path || id) {
        const location = doc.createElement('small')
        location.textContent = [path, id && '#' + id].filter(Boolean).join(' · ')
        row.append(location)
      }
      return row
    })
    if (!search && members.length > limit) {
      const remaining = doc.createElement('li')
      remaining.textContent = text(
        'more',
        '另有 {count} 個圖層',
        '{count} more layers',
        members.length - limit,
      )
      rows.push(remaining)
    }
    list.replaceChildren(...rows)
    more.hidden = limit >= members.length
    more.textContent = text('show_more', '顯示更多圖層', 'Show more layers')
    status.textContent =
      blocked === 'stale'
        ? text(
            'stale',
            '頁面或選取已變更，請關閉後重新檢查。',
            'The page or selection changed. Close this dialog and review the layers again.',
          )
        : blocked === 'failed'
          ? text('failed', '無法更新圖層鎖定狀態。', 'The layer lock state could not be updated.')
          : ''
    status.hidden = !blocked
    apply.disabled = !!blocked
    cancel.textContent = text('cancel', '取消', 'Cancel')
    apply.textContent = locked
      ? text('confirm', '鎖定圖層', 'Lock layers')
      : text('unlock_confirm', '解鎖圖層', 'Unlock layers')
  }
  function reviewIsCurrent() {
    return (
      expected === engine.getTree() &&
      (search ? search.isCurrent() : selection === engine.getSelection())
    )
  }
  function invalidate(reason: NonNullable<typeof blocked> = 'stale') {
    if (blocked) return
    blocked = reason
    render()
    cancel.focus({ preventScroll: true })
  }
  const unsubscribe = engine.subscribe(() => {
    if (!applying && !reviewIsCurrent()) invalidate()
  })
  const stopLocale = subscribeLocale(i18n, render)
  function finish(count = 0) {
    if (closed) return
    closed = true
    unsubscribe()
    stopLocale()
    dialog.close()
    dialog.remove()
    if (trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
    options.onClose(count)
  }
  cancel.addEventListener('click', () => finish())
  more.addEventListener('click', () => {
    const firstNew = limit
    limit += pageSize
    render()
    const row = list.children[firstNew] as HTMLElement | undefined
    if (row) {
      row.tabIndex = -1
      row.focus()
    }
  })
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    finish()
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (blocked || applying) return
    if (!reviewIsCurrent()) return invalidate()
    applying = true
    let changed: number | undefined
    try {
      changed = search
        ? engine.setLayersLocked?.(expected, ids, locked)
        : engine.setChildrenLocked?.(expected, parentId, ids, locked)
    } catch {
      invalidate('failed')
      return
    } finally {
      applying = false
    }
    if (changed) finish(changed)
    else invalidate(reviewIsCurrent() ? 'failed' : 'stale')
  })
  render()
  doc.body.append(dialog)
  dialog.showModal()
  cancel.focus()
  return () => finish()
}
