import type { I18n } from '@cluion/sigil-core'
import {
  canvasFrameViewport,
  canvasViewportScale,
  revealCanvasTarget,
  visibleCanvasTargetBounds,
} from './canvas-visibility.js'
import { uiText } from './i18n.js'

export interface FocusedLayerBranch {
  id: string
  name: string
  exitDisabled: boolean
  exit(): void
  previous?: { name: string; back(): void }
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
  canvas: { overlay: HTMLElement; viewport: HTMLElement; frame: HTMLIFrameElement },
  i18n?: I18n,
) {
  const doc = mount.ownerDocument
  const view = doc.defaultView
  const { overlay, viewport, frame } = canvas
  const style = doc.createElement('style')
  style.textContent = `
.sigil-canvas-layer-shade {position:absolute;pointer-events:none;forced-color-adjust:none;background:#0f172a53;}
.sigil-canvas-layer-branch:not([hidden]) {
  display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;justify-content:space-between;min-width:0;
  margin-block-end:6px;padding:4px 6px 4px 10px;
  border:1px solid var(--sigil-color-border-strong,var(--chrome-line,#94a3b8));
  border-radius:var(--sigil-radius-sm,6px);
  background:var(--sigil-color-surface-2,var(--chrome-tint,#f1f5f9));
  color:var(--sigil-color-text,var(--chrome-text,#0f172a));
  font:500 .875rem/1.35 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-canvas-layer-branch strong {
  display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;
  flex:1 1 8rem;min-inline-size:0;overflow:hidden;overflow-wrap:anywhere;
}
.sigil-canvas-layer-branch-actions {display:flex;flex-wrap:wrap;gap:8px;max-inline-size:100%;}
.sigil-canvas-layer-branch button {
  min-block-size:32px;max-inline-size:100%;padding:4px 8px;border-radius:5px;
  border:1px solid var(--sigil-color-border,var(--chrome-line,#94a3b8));
  background:var(--sigil-color-surface,var(--chrome-surface,#fff));color:inherit;font:inherit;
  white-space:normal;overflow-wrap:anywhere;cursor:pointer;
}
.sigil-canvas-layer-branch button[hidden] {display:none;}
.sigil-canvas-layer-branch button:hover:not(:disabled) {
  background:var(--sigil-color-surface-2,var(--chrome-tint,#f1f5f9));
}
.sigil-canvas-layer-branch button[aria-pressed=true] {
  border-color:var(--sigil-color-accent,var(--chrome-accent,#4f46e5));
  background:var(--sigil-color-accent-soft,var(--chrome-tint,#eef2ff));
}
.sigil-canvas-layer-branch button:disabled {opacity:.55;cursor:default;}
.sigil-canvas-layer-branch button:focus-visible {
  outline:2px solid var(--sigil-color-focus,var(--chrome-accent,#4f46e5));outline-offset:2px;
}
@media(pointer:coarse),(max-width:900px) {
  .sigil-canvas-layer-branch button {min-block-size:44px;min-inline-size:44px;}
}
@media(max-width:430px) {
  .sigil-canvas-layer-branch-actions {
    display:grid;grid-auto-flow:column;grid-auto-columns:minmax(44px,1fr);inline-size:100%;
  }
}`
  const shade = doc.createElement('div')
  shade.className = 'sigil-canvas-layer-shade'
  shade.setAttribute('aria-hidden', 'true')
  shade.hidden = true
  overlay.prepend(shade)
  const bar = doc.createElement('div')
  bar.className = 'sigil-canvas-layer-branch'
  bar.setAttribute('role', 'group')
  bar.hidden = true
  const label = doc.createElement('strong')
  const actions = doc.createElement('div')
  actions.className = 'sigil-canvas-layer-branch-actions'
  const previous = doc.createElement('button')
  previous.type = 'button'
  previous.className = 'sigil-btn sigil-btn--ghost'
  previous.hidden = true
  const dim = doc.createElement('button')
  dim.type = 'button'
  dim.className = 'sigil-btn sigil-btn--ghost'
  dim.setAttribute('aria-pressed', 'false')
  const exit = doc.createElement('button')
  exit.type = 'button'
  exit.className = 'sigil-btn sigil-btn--ghost'
  actions.append(previous, dim, exit)
  bar.append(label, actions)
  mount.append(style, bar)

  let branch: FocusedLayerBranch | null = null
  let editing = true
  let marked: Element | null = null
  let dimmed = false
  let observedTarget: Element | undefined
  let shadeEvents: AbortController | undefined
  let shadeFrame: number | undefined
  const resizeObserver = view?.ResizeObserver && new view.ResizeObserver(refreshShade)

  function paintShade() {
    shadeFrame = undefined
    const target = observedTarget
    if (!target?.isConnected || frame.contentDocument !== target.ownerDocument) {
      shade.hidden = true
      return
    }
    const scale = canvasViewportScale(viewport)
    const port = canvasFrameViewport(viewport, frame, target.ownerDocument)
    const left = Math.max(0, port.left)
    const top = Math.max(0, port.top)
    const width = (port.right - left) * scale
    const height = (port.bottom - top) * scale
    if (width <= 0 || height <= 0) {
      shade.hidden = true
      return
    }
    const cutout = visibleCanvasTargetBounds(viewport, frame, target)
    let clip = 'none'
    if (cutout) {
      const x1 = Math.max(0, (cutout.left - left) * scale)
      const x2 = Math.min(width, (cutout.right - left) * scale)
      const y1 = Math.max(0, (cutout.top - top) * scale)
      const y2 = Math.min(height, (cutout.bottom - top) * scale)
      if (x2 > x1 && y2 > y1) {
        clip = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0,
          ${x1}px ${y1}px, ${x2}px ${y1}px, ${x2}px ${y2}px, ${x1}px ${y2}px, ${x1}px ${y1}px)`
      }
    }
    shade.style.left = `${frame.offsetLeft + left * scale + frame.clientLeft * scale}px`
    shade.style.top = `${frame.offsetTop + top * scale + frame.clientTop * scale}px`
    shade.style.width = `${width}px`
    shade.style.height = `${height}px`
    shade.style.clipPath = clip
    shade.hidden = false
  }

  function refreshShade() {
    if (observedTarget && view && shadeFrame === undefined)
      shadeFrame = view.requestAnimationFrame(paintShade)
  }

  function watchShade() {
    const target = dimmed && editing ? (marked ?? undefined) : undefined
    if (target !== observedTarget) {
      shadeEvents?.abort()
      shadeEvents = undefined
      resizeObserver?.disconnect()
      if (shadeFrame !== undefined) view?.cancelAnimationFrame(shadeFrame)
      shadeFrame = undefined
      shade.hidden = true
      observedTarget = target
      if (target) {
        shadeEvents = new AbortController()
        const { signal } = shadeEvents
        viewport.addEventListener('scroll', refreshShade, { passive: true, signal })
        for (const type of ['scroll', 'load', 'toggle'])
          target.ownerDocument.addEventListener(type, refreshShade, {
            capture: true,
            passive: true,
            signal,
          })
        resizeObserver?.observe(viewport)
        resizeObserver?.observe(frame)
        resizeObserver?.observe(target)
      }
    }
    refreshShade()
  }

  function refreshMarker() {
    if (!branch && !marked) return
    const target = editing && branch ? resolve(branch.id) : null
    if (target !== marked) {
      marked?.removeAttribute('data-sigil-layer-branch-root')
      marked = target
    }
    marked?.toggleAttribute('data-sigil-layer-branch-root', true)
    watchShade()
  }

  function translate() {
    bar.setAttribute('aria-label', uiText(i18n, 'layers.canvas_scope', '畫布圖層範圍'))
    previous.textContent = uiText(i18n, 'layers.previous_scope', '上一個範圍')
    dim.textContent = uiText(i18n, 'layers.dim_outside_scope', '淡化其他區段')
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

  previous.addEventListener('click', () => branch?.previous?.back())
  dim.addEventListener('click', () => {
    if (!branch || !editing) return
    dimmed = !dimmed
    dim.setAttribute('aria-pressed', String(dimmed))
    // Reveal an offscreen container while keeping the current component selected.
    if (dimmed && marked) revealCanvasTarget(viewport, frame, marked, 'reveal-offscreen')
    watchShade()
  })
  exit.addEventListener('click', () => branch?.exit())
  return {
    visible: () => !bar.hidden,
    hasFocus: () => actions.contains(doc.activeElement),
    set(next: FocusedLayerBranch | null) {
      const changed = branch?.id !== next?.id || branch?.name !== next?.name
      branch = next
      if (!branch) {
        dimmed = false
        dim.setAttribute('aria-pressed', 'false')
      }
      const hadBackFocus = doc.activeElement === previous
      previous.hidden = !branch?.previous
      previous.title = branch?.previous?.name ?? ''
      previous.disabled = !!branch?.exitDisabled
      dim.disabled = !!branch?.exitDisabled
      exit.disabled = !!branch?.exitDisabled
      if (hadBackFocus && branch && previous.hidden) exit.focus({ preventScroll: true })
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
    refreshShade,
    translate,
    destroy() {
      branch = null
      refreshMarker()
      style.remove()
      shade.remove()
      bar.remove()
    },
  }
}
