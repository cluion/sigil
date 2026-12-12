import {
  createId,
  listHtmlReferencesAffectedByRemoval,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import { subscribeLocale, uiText } from './i18n.js'
import type { SiblingBatch } from './sibling-transfer.js'

const styles = `
.sigil-layer-remove {
  box-sizing:border-box; width:min(29rem,calc(100% - 24px)); max-height:calc(100dvh - 24px);
  padding:16px; border:1px solid var(--sigil-color-border,#cbd5e1); border-radius:12px;
  color:var(--sigil-color-text,#0f172a); background:var(--sigil-color-surface,#fff);
  font:14px/1.5 var(--sigil-font-sans,system-ui,sans-serif); box-shadow:0 16px 56px #0f172a35;
}
.sigil-layer-remove.sigil-theme-dark {
  color-scheme:dark; background:var(--sigil-color-surface,#1e293b); color:var(--sigil-color-text,#f1f5f9);
}
.sigil-layer-remove::backdrop { background:#0f172a70; }
.sigil-layer-remove :is(h2,p,ul) { margin:0 0 12px; overflow-wrap:anywhere; }
.sigil-layer-remove h2 { font-size:1.125rem; }
.sigil-layer-remove ul { padding-inline-start:20px; }
.sigil-layer-remove p[hidden] { display:none; }
.sigil-layer-remove-warning {
  padding:8px 10px; border-inline-start:3px solid currentColor; border-radius:4px;
  background:var(--sigil-color-warning-soft,#fffbeb); color:var(--sigil-color-warning-text,#92400e);
}
.sigil-layer-remove.sigil-theme-dark .sigil-layer-remove-warning {
  background:var(--sigil-color-warning-soft,#3b2914); color:var(--sigil-color-warning-text,#fcd38a);
}
.sigil-layer-remove-actions { display:flex; flex-wrap:wrap; justify-content:flex-end; gap:8px; }
.sigil-layer-remove button {
  box-sizing:border-box; min-height:36px; padding:4px 10px; font:inherit; color:inherit; cursor:pointer;
  background:transparent; border:1px solid var(--sigil-color-border-strong,#64748b); border-radius:6px;
}
.sigil-layer-remove button:focus-visible {
  outline:2px solid var(--sigil-color-focus,#6366f1); outline-offset:1px;
}
.sigil-layer-remove-confirm:not(:disabled) { background:#b42318; color:#fff; border-color:transparent; }
.sigil-layer-remove button:disabled { opacity:.55; cursor:default; }
@media (pointer:coarse), (max-width:480px) { .sigil-layer-remove button { min-height:44px; min-width:44px; } }
`

export function openLayerRemoveDialog(options: {
  engine: Engine
  batch: SiblingBatch
  trigger: HTMLElement
  members: readonly ComponentNode[]
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  onClose(removed: boolean): void
}): () => void {
  const { engine, batch, trigger, members, i18n, richText } = options
  const doc = trigger.ownerDocument
  const expected = engine.getTree()
  const affected = listHtmlReferencesAffectedByRemoval(expected, new Set(batch.ids)).length
  function isLocked(node: ComponentNode): boolean {
    return !!node.locked || !!node.children?.some(isLocked)
  }
  const locked = members.some(isLocked)
  let stale = false
  let applying = false
  let closed = false
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-layer-remove'
  dialog.classList.toggle('sigil-theme-dark', !!trigger.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const title = doc.createElement('h2')
  title.id = 'sigil-layer-remove-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const summary = doc.createElement('p')
  summary.id = title.id + '-summary'
  dialog.setAttribute('aria-describedby', summary.id)
  const list = doc.createElement('ul')
  const warning = doc.createElement('p')
  warning.className = 'sigil-layer-remove-warning'
  warning.setAttribute('role', 'status')
  const actions = doc.createElement('div')
  actions.className = 'sigil-layer-remove-actions'
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const remove = doc.createElement('button')
  remove.type = 'button'
  remove.className = 'sigil-layer-remove-confirm'
  actions.append(cancel, remove)
  dialog.append(style, title, summary, list, warning, actions)

  function text(key: string, zh: string, en: string, count = members.length) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'layers.remove_' + key, /^en(?:-|$)/i.test(locale) ? en : zh).replace(
      '{count}',
      String(count),
    )
  }
  function render() {
    title.textContent = text('title', '刪除 {count} 個圖層？', 'Delete {count} layers?')
    summary.textContent = text(
      'undo',
      '所選圖層及其子圖層會一起刪除，可一次復原。',
      'The selected layers and their children will be removed in one undoable step.',
    )
    const names = members
      .slice(0, 4)
      .map((member) => componentDisplayName(member, { i18n, richText }))
    if (members.length > names.length)
      names.push(
        text('more', '另有 {count} 個圖層', '{count} more layers', members.length - names.length),
      )
    list.replaceChildren(
      ...names.map((name) => {
        const item = doc.createElement('li')
        item.textContent = name
        return item
      }),
    )
    warning.textContent = stale
      ? text(
          'stale',
          '頁面或選取已變更，請關閉後重新檢查。',
          'The page or selection changed. Close this dialog and review the selection again.',
        )
      : locked
        ? text(
            'locked',
            '所選範圍包含鎖定圖層。請先解鎖後再刪除。',
            'The selection contains locked layers. Unlock them before deleting.',
          )
        : affected
          ? text(
              'references',
              '保留的圖層中，有 {count} 處連結或其他參照會失去目標。',
              '{count} links or other references in remaining layers will lose their target.',
              affected,
            )
          : ''
    warning.hidden = !warning.textContent
    remove.disabled = stale || locked
    cancel.textContent = text('cancel', '取消', 'Cancel')
    remove.textContent = text('confirm', '刪除圖層', 'Delete layers')
  }
  const unsubscribe = engine.subscribe(() => {
    if (
      applying ||
      stale ||
      (engine.getTree() === expected && engine.getSelection() === batch.anchorId)
    )
      return
    stale = true
    render()
  })
  const stopLocale = subscribeLocale(i18n, render)
  function finish(removed: boolean) {
    if (closed) return
    closed = true
    unsubscribe()
    stopLocale()
    dialog.close()
    dialog.remove()
    if (!removed && trigger.isConnected && !trigger.closest('[hidden], [inert]'))
      trigger.focus({ preventScroll: true })
    options.onClose(removed)
  }
  cancel.addEventListener('click', () => finish(false))
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    finish(false)
  })
  remove.addEventListener('click', () => {
    if (remove.disabled || applying || engine.getSelection() !== batch.anchorId) return
    applying = true
    const removed = engine.removeChildren?.(expected, batch.parentId, batch.ids)
    applying = false
    if (removed) finish(true)
    else {
      stale = true
      render()
      cancel.focus()
    }
  })
  render()
  doc.body.append(dialog)
  dialog.showModal()
  cancel.focus()
  return () => finish(false)
}
