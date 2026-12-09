import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { subscribeLocale } from './i18n.js'
import { attribute } from './link-destination.js'
import { isTransferableSibling } from './sibling-transfer.js'
import { styleCaptions, ungroupStyleLabels } from './ungroup-style-impact.js'
import { presentationSnapshot, readUngroupScope, ungroupComponents } from './ungroup-components.js'

export interface UngroupedChildrenSelection {
  root: ComponentNode
  ids: readonly string[]
}

interface UngroupDialogOptions {
  engine: Engine
  id: string
  trigger?: HTMLElement | null
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  registry?: TypeRegistry
  canSelectChildren?: () => boolean
  onClose?: (firstChildId?: string, selection?: UngroupedChildrenSelection) => void
}

const captions = {
  ...styleCaptions,
  styles_changed: [
    '外層樣式已更新，請確認下列設定。',
    'The container’s styles changed. Review the updated settings.',
  ],
  title: ['解除容器', 'Ungroup container'],
  confirm: ['解除容器', 'Ungroup container'],
  cancel: ['取消', 'Cancel'],
  container: ['容器', 'Container'],
  parent: ['父層', 'Parent'],
  count: ['{count} 個子元件', 'Child components ({count})'],
  promote: [
    '子元件將依原順序移到父層。',
    'The children will move to the parent in their current order.',
  ],
  select_children: ['解除後選取全部子元件', 'Select all children after ungrouping'],
  style_impact: ['外層容器的樣式會一併移除。', 'The container’s styles will be removed.'],
  stale: [
    '容器或子元件已變更。請關閉視窗，重新確認範圍。',
    'The container or its children changed. Close this dialog and review the selection.',
  ],
  retry: ['暫時無法解除容器，請再試一次。', 'Could not ungroup this container. Try again.'],
  changed: [
    '編輯狀態已變更。請關閉視窗並確認畫布上的內容。',
    'The editing state changed. Close this dialog and check the canvas.',
  ],
} as const

const styles = `
.sigil-ungroup-dialog {
  color-scheme:light; --ug-bg:var(--sigil-color-surface,#fff); --ug-text:var(--sigil-color-text,#172033);
  --ug-muted:var(--sigil-color-muted,#475569); --ug-border:var(--sigil-color-border-strong,#94a3b8);
  --ug-accent:var(--sigil-color-accent,#4f46e5); --ug-soft:var(--sigil-color-accent-soft,#eef2ff); --ug-on-accent:#fff;
  box-sizing:border-box; inline-size:min(28rem,calc(100% - 2rem)); max-block-size:calc(100dvh - 2rem);
  overflow:auto; overscroll-behavior:contain; padding:0; border:1px solid var(--ug-border); border-radius:var(--sigil-radius-md,10px);
  color:var(--ug-text); background:var(--ug-bg); box-shadow:0 16px 48px #0f172a33; font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-ungroup-dialog.sigil-theme-dark {
  color-scheme:dark; --ug-bg:var(--sigil-color-surface,#1e293b); --ug-text:var(--sigil-color-text,#f1f5f9);
  --ug-muted:var(--sigil-color-muted,#b6c2d3); --ug-border:var(--sigil-color-border-strong,#596980);
  --ug-accent:var(--sigil-color-accent,#a5b4fc); --ug-soft:var(--sigil-color-accent-soft,#343557); --ug-on-accent:#111827;
}
.sigil-ungroup-dialog::backdrop { background:#0f172a70; }
.sigil-ungroup-dialog [hidden] { display:none; }
.sigil-ungroup-body { display:grid; grid-template-columns:minmax(0,1fr); gap:10px; padding:16px; overflow-wrap:anywhere; }
.sigil-ungroup-body :is(h2,p,dl,dd) { margin:0; }
.sigil-ungroup-body h2 { font-size:1.125rem; line-height:1.3; }
.sigil-ungroup-body dl { display:grid; grid-template-columns:auto minmax(0,1fr); gap:2px 12px; }
.sigil-ungroup-body dt,.sigil-ungroup-impact { color:var(--ug-muted); }
.sigil-ungroup-impact ul { display:flex; flex-wrap:wrap; gap:4px; margin:6px 0 0; padding:0; list-style:none; }
.sigil-ungroup-impact li { max-inline-size:100%; box-sizing:border-box; padding:2px 6px; border:1px solid var(--ug-border);
  border-radius:4px; color:var(--ug-text); font-size:.8rem; }
.sigil-ungroup-preview { display:grid; gap:2px; padding:8px 10px; border-inline-start:3px solid var(--ug-accent); background:var(--ug-soft); border-radius:5px; }
.sigil-ungroup-selection:not([hidden]) { display:flex; align-items:center; gap:8px; min-block-size:44px; cursor:pointer; -webkit-tap-highlight-color:var(--ug-soft); }
.sigil-ungroup-selection input { flex:none; inline-size:16px; block-size:16px; margin:0; accent-color:var(--ug-accent); }
.sigil-ungroup-selection:has(input:disabled) { color:var(--ug-muted); cursor:default; }
.sigil-ungroup-selection input:focus-visible { outline:2px solid var(--sigil-color-focus,var(--ug-accent)); outline-offset:2px; }
.sigil-ungroup-actions { position:sticky; inset-block-end:0; display:flex; flex-wrap:wrap; justify-content:flex-end; gap:8px;
  padding:10px 16px; background:var(--ug-bg); border-block-start:1px solid var(--ug-border); }
.sigil-ungroup-actions button { box-sizing:border-box; min-block-size:44px; padding:5px 12px; border:1px solid var(--ug-border);
  border-radius:6px; background:var(--ug-bg); color:var(--ug-text); font:inherit; cursor:pointer; }
.sigil-ungroup-actions .sigil-ungroup-confirm { color:var(--ug-on-accent); background:var(--ug-accent); border-color:var(--ug-accent); }
.sigil-ungroup-actions button:disabled { opacity:.55; cursor:default; }
.sigil-ungroup-actions button:focus-visible { outline:2px solid var(--sigil-color-focus,var(--ug-accent)); outline-offset:2px; }
`

function label(node: ComponentNode): string {
  return (
    node.name?.trim() ||
    attribute(node, 'aria-label')?.trim() ||
    attribute(node, 'alt')?.trim() ||
    node.content?.trim().slice(0, 64) ||
    attribute(node, 'id') ||
    node.tagName ||
    node.type
  )
}

export function openUngroupDialog(opts: UngroupDialogOptions): () => void {
  const { engine, id, i18n, richText, registry } = opts
  const doc = opts.trigger?.ownerDocument ?? document
  const trigger = opts.trigger ?? (doc.activeElement as HTMLElement | null)
  const origin = trigger?.closest<HTMLElement>('[role=tree],[role=toolbar]') ?? trigger
  const hostUnavailable = () =>
    (origin && !origin.isConnected) || origin?.closest('[inert]') || trigger?.closest('[inert]')
  let scope: ReturnType<typeof readUngroupScope>
  let error: 'retry' | 'stale' | 'changed' | 'styles_changed' | undefined
  try {
    scope =
      engine.getSelection() === id
        ? readUngroupScope(engine.getTree(), id, richText, registry)
        : null
  } catch {
    scope = null
    error = 'retry'
  }
  if ((!scope && !error) || hostUnavailable()) {
    opts.onClose?.()
    return () => {}
  }
  function fingerprint(current: NonNullable<typeof scope>) {
    return {
      parentId: current.parent.id,
      ids: current.children.map((child) => child.id),
      presentation: presentationSnapshot(current.wrapper),
    }
  }
  let expected = scope && fingerprint(scope)
  let closed = false
  let submitting = false
  let changedDuringSubmit = false
  let pending = false
  const events = new AbortController()
  const { signal } = events
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-ungroup-dialog'
  dialog.classList.toggle('sigil-theme-dark', !!trigger?.closest('.sigil-theme-dark'))
  dialog.setAttribute('role', 'dialog')
  dialog.setAttribute('aria-modal', 'true')
  const style = doc.createElement('style')
  style.textContent = styles
  const body = doc.createElement('div')
  body.className = 'sigil-ungroup-body'
  const title = doc.createElement('h2')
  title.id = 'sigil-ungroup-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const scopeInfo = doc.createElement('dl')
  const containerCaption = doc.createElement('dt')
  const containerName = doc.createElement('dd')
  const parentCaption = doc.createElement('dt')
  const parentName = doc.createElement('dd')
  scopeInfo.append(containerCaption, containerName, parentCaption, parentName)
  const preview = doc.createElement('p')
  preview.className = 'sigil-ungroup-preview'
  preview.setAttribute('role', 'status')
  const count = doc.createElement('strong')
  const names = doc.createElement('span')
  preview.append(count, names)
  const promote = doc.createElement('p')
  const impact = doc.createElement('div')
  impact.className = 'sigil-ungroup-impact'
  const impactCaption = doc.createElement('p')
  const impactList = doc.createElement('ul')
  impactList.setAttribute('role', 'list')
  impact.append(impactCaption, impactList)
  const selectChildrenLabel = doc.createElement('label')
  selectChildrenLabel.className = 'sigil-ungroup-selection'
  const selectChildren = doc.createElement('input')
  selectChildren.type = 'checkbox'
  const selectChildrenCaption = doc.createElement('span')
  selectChildrenLabel.append(selectChildren, selectChildrenCaption)
  const alert = doc.createElement('p')
  alert.setAttribute('role', 'alert')
  body.append(title, scopeInfo, preview, promote, impact, selectChildrenLabel, alert)
  const actions = doc.createElement('div')
  actions.className = 'sigil-ungroup-actions'
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  const confirm = doc.createElement('button')
  confirm.type = 'button'
  confirm.className = 'sigil-ungroup-confirm'
  actions.append(cancel, confirm)
  dialog.append(style, body, actions)
  doc.body.append(dialog)

  function t(key: keyof typeof captions) {
    const full = 'ungroup.' + key
    const translated = i18n?.t(full)
    if (translated && translated !== full) return translated
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return captions[key][/^en(?:-|$)/i.test(locale) ? 1 : 0]
  }
  function render() {
    const current = scope
    title.textContent = t('title')
    cancel.textContent = t('cancel')
    confirm.textContent = t('confirm')
    containerCaption.textContent = t('container')
    parentCaption.textContent = t('parent')
    promote.textContent = t('promote')
    selectChildrenCaption.textContent = t('select_children')
    impactCaption.textContent = t('style_impact')
    const styles = current?.hasStyles ? ungroupStyleLabels(current.wrapper, doc, t) : []
    impactList.replaceChildren(
      ...styles.map((caption) => {
        const item = doc.createElement('li')
        item.textContent = caption
        return item
      }),
    )
    scopeInfo.hidden = preview.hidden = promote.hidden = !current
    impact.hidden = !current?.hasStyles
    alert.hidden = !error
    alert.textContent = error ? t(error) : ''
    confirm.disabled = error === 'changed' || error === 'stale'
    selectChildrenLabel.hidden =
      !current ||
      current.children.length < 2 ||
      opts.canSelectChildren?.() !== true ||
      !current.children.every((child) => isTransferableSibling(current.parent, child))
    selectChildren.disabled = selectChildrenLabel.hidden || confirm.disabled
    if (
      (confirm.disabled && doc.activeElement === confirm) ||
      (selectChildren.disabled && doc.activeElement === selectChildren)
    )
      cancel.focus({ preventScroll: true })
    if (!current) return
    const children = current.children
    containerName.textContent = label(current.wrapper)
    parentName.textContent = label(current.parent)
    count.textContent = t('count').replace('{count}', String(children.length))
    names.textContent = (
      children.length <= 4
        ? children.map(label)
        : [label(children[0]!), '…', label(children.at(-1)!)]
    ).join(' · ')
  }
  function refresh(confirming = false): boolean {
    if (closed || error === 'stale' || error === 'changed') return false
    if (hostUnavailable() || engine.getSelection() !== id) {
      finish()
      return false
    }
    let current: typeof scope
    try {
      current = readUngroupScope(engine.getTree(), id, richText, registry)
    } catch {
      error = 'retry'
      render()
      return false
    }
    if (
      !current ||
      (expected &&
        (expected.parentId !== current.parent.id ||
          expected.ids.length !== current.children.length ||
          current.children.some((node, i) => node.id !== expected!.ids[i])))
    ) {
      error = 'stale'
      render()
      return false
    }
    scope = current
    const hadPreview = !!expected
    const updated = presentationSnapshot(current.wrapper)
    if (expected && expected.presentation !== updated) {
      expected.presentation = updated
      error = 'styles_changed'
      render()
      return false
    }
    if (error !== 'styles_changed' || confirming) error = undefined
    expected ??= fingerprint(current)
    render()
    return hadPreview
  }
  function finish(firstChildId?: string, selection?: UngroupedChildrenSelection) {
    if (closed) return
    closed = true
    events.abort()
    stopEngine()
    stopLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    const restore = trigger?.isConnected ? trigger : origin
    if (restore?.isConnected && !restore.closest('[hidden],[inert]')) {
      const row =
        trigger?.getAttribute('role') === 'treeitem' && restore !== trigger
          ? [...restore.querySelectorAll<HTMLElement>('[role=treeitem]')].find(
              (el) => el.dataset.layerId === (firstChildId ?? id),
            )
          : undefined
      const next = row ?? restore
      next.focus({ preventScroll: true })
    }
    if (selection) opts.onClose?.(firstChildId, selection)
    else opts.onClose?.(firstChildId)
  }
  const stopEngine = engine.subscribe((event) => {
    if (closed) return
    if (submitting) {
      changedDuringSubmit = true
      return
    }
    if (event.type === 'selection' && event.id !== id) {
      finish()
      return
    }
    if (pending || (event.type !== 'patch' && event.type !== 'tree')) return
    pending = true
    queueMicrotask(() => {
      pending = false
      refresh()
    })
  })
  const stopLocale = subscribeLocale(i18n, render)
  confirm.addEventListener(
    'click',
    () => {
      if (submitting || !refresh(true) || !expected) return
      const selectAll = selectChildren.checked && !selectChildren.disabled
      submitting = true
      changedDuringSubmit = false
      let before: ComponentNode | undefined
      let first: string | null
      let selection: UngroupedChildrenSelection | undefined
      try {
        before = engine.getTree()
        first = ungroupComponents(engine, id, expected, richText, registry)
        if (first && selectAll) selection = { root: engine.getTree(), ids: expected.ids }
      } catch {
        let unchanged = false
        try {
          unchanged =
            !changedDuringSubmit && before === engine.getTree() && engine.getSelection() === id
        } catch {
          // Retrying requires a live document and selection.
        }
        error = unchanged ? 'retry' : 'changed'
        render()
        return
      } finally {
        submitting = false
      }
      if (first) finish(first, selection)
      else {
        error = changedDuringSubmit ? 'changed' : 'stale'
        render()
      }
    },
    { signal },
  )
  cancel.addEventListener('click', () => finish(), { signal })
  dialog.addEventListener('close', () => finish(), { signal })
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault()
      finish()
    },
    { signal },
  )
  dialog.addEventListener(
    'keydown',
    (event) => {
      if (event.isComposing || event.keyCode === 229) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        finish()
      } else if (event.key === 'Tab') {
        const first = selectChildren.disabled ? cancel : selectChildren
        const last = confirm.disabled ? cancel : confirm
        if (event.shiftKey && doc.activeElement === first) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && doc.activeElement === last) {
          event.preventDefault()
          first.focus()
        }
      }
    },
    { signal },
  )
  render()
  dialog.showModal()
  cancel.focus()
  return () => finish()
}
