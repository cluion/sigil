import type { I18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'

export interface FocusedLayerBranch {
  id: string
  name: string
  exitDisabled: boolean
  exit(): void
}

export const canvasLayerBranchFrameCss = `
[data-sigil-id][data-sigil-layer-branch-root] {
  outline:3px dashed #0f766e!important;outline-offset:-3px!important;
}
@media (forced-colors:active) {
  [data-sigil-id][data-sigil-layer-branch-root] {outline-color:Highlight!important;}
}`

export function createCanvasLayerBranch(
  mount: HTMLElement,
  resolve: (id: string) => Element | null,
  i18n?: I18n,
) {
  const doc = mount.ownerDocument
  const style = doc.createElement('style')
  style.textContent = `
.sigil-canvas-layer-branch:not([hidden]) {
  display:flex;align-items:center;gap:8px;justify-content:space-between;min-width:0;
  margin-block-end:6px;padding:4px 6px 4px 10px;
  border:1px solid var(--sigil-color-border-strong,var(--chrome-line,#94a3b8));
  border-radius:var(--sigil-radius-sm,6px);
  background:var(--sigil-color-surface-2,var(--chrome-tint,#f1f5f9));
  color:var(--sigil-color-text,var(--chrome-text,#0f172a));
  font:500 .875rem/1.35 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-canvas-layer-branch strong {
  display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;
  min-inline-size:0;overflow:hidden;overflow-wrap:anywhere;
}
.sigil-canvas-layer-branch button {
  min-block-size:32px;max-inline-size:56%;flex:none;padding:4px 8px;border-radius:5px;
  border:1px solid var(--sigil-color-border,var(--chrome-line,#94a3b8));
  background:var(--sigil-color-surface,var(--chrome-surface,#fff));color:inherit;font:inherit;
  white-space:normal;overflow-wrap:anywhere;cursor:pointer;
}
.sigil-canvas-layer-branch button:hover:not(:disabled) {
  background:var(--sigil-color-surface-2,var(--chrome-tint,#f1f5f9));
}
.sigil-canvas-layer-branch button:disabled {opacity:.55;cursor:default;}
.sigil-canvas-layer-branch button:focus-visible {
  outline:2px solid var(--sigil-color-focus,var(--chrome-accent,#4f46e5));outline-offset:2px;
}
@media(pointer:coarse),(max-width:900px) {
  .sigil-canvas-layer-branch button {min-block-size:44px;}
}`
  const bar = doc.createElement('div')
  bar.className = 'sigil-canvas-layer-branch'
  bar.setAttribute('role', 'group')
  bar.hidden = true
  const label = doc.createElement('strong')
  const exit = doc.createElement('button')
  exit.type = 'button'
  exit.className = 'sigil-btn sigil-btn--ghost'
  bar.append(label, exit)
  mount.append(style, bar)

  let branch: FocusedLayerBranch | null = null
  let editing = true
  let marked: Element | null = null

  function refreshMarker() {
    if (!branch && !marked) return
    const target = editing && branch ? resolve(branch.id) : null
    if (target !== marked) {
      marked?.removeAttribute('data-sigil-layer-branch-root')
      marked = target
    }
    marked?.toggleAttribute('data-sigil-layer-branch-root', true)
  }

  function translate() {
    bar.setAttribute('aria-label', uiText(i18n, 'layers.canvas_scope', '畫布圖層範圍'))
    exit.textContent = uiText(i18n, 'layers.canvas_scope_exit', '結束聚焦')
    const name = branch?.name
    if (name === undefined) return
    const text = uiText(i18n, 'layers.canvas_scope_name', '容器 · {name}').replace(
      '{name}',
      () => name,
    )
    label.textContent = text
    label.title = text
  }

  exit.addEventListener('click', () => branch?.exit())
  return {
    visible: () => !bar.hidden,
    hasFocus: () => doc.activeElement === exit,
    set(next: FocusedLayerBranch | null) {
      const changed = branch?.id !== next?.id || branch?.name !== next?.name
      branch = next
      exit.disabled = !!branch?.exitDisabled
      if (!changed) return
      bar.hidden = !editing || !branch
      translate()
      refreshMarker()
    },
    setEditing(value: boolean) {
      editing = value
      bar.hidden = !editing || !branch
      refreshMarker()
    },
    refreshMarker,
    translate,
    destroy() {
      branch = null
      refreshMarker()
      style.remove()
      bar.remove()
    },
  }
}
