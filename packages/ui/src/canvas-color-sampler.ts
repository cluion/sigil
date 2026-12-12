import type { I18n } from '@cluion/sigil-core'
import { iframeClientPoint } from './canvas-overlay-geometry.js'
import { canvasSampledColors } from './canvas-sampled-colors.js'
import { createCanvasImageSampler, imageSamplerStyles } from './canvas-image-sampler.js'
import { revealCanvasTarget, visibleCanvasTargetBounds } from './canvas-visibility.js'
import { uiText } from './i18n.js'

export interface CanvasColorSource {
  container: HTMLElement
  iframe: HTMLIFrameElement
  target: Element
  valid(): boolean
  name(id: string): string
  pan(dx: number, dy: number, target: Element | null, remember: (el: Element) => boolean): void
}

const labels = {
  pick: ['從畫布取色', 'Pick from canvas'],
  source: ['取色來源', 'Source'],
  layer: ['來源元件與上層容器', 'Source layer and parents'],
  hint: ['點選元件，再選一個色票預覽。', 'Pick a layer, then a color to preview.'],
  previous: ['上一個元件', 'Previous component'],
  next: ['下一個元件', 'Next component'],
  cancel: ['取消', 'Cancel'],
  text: ['文字', 'Text'],
  fill: ['背景', 'Fill'],
  ancestor: ['上層背景', 'Parent fill'],
  border: ['邊框', 'Border'],
  stop: ['色標', 'Stop'],
  shadow: ['陰影', 'Shadow'],
  empty: ['找不到可用的顏色，請選擇其他元件。', 'No usable colors. Choose another component.'],
  unavailable: ['此色值無法套用', 'Unavailable for this field'],
} as const

const styles = `
.sigil-color-sampler {
  --sample-ink:var(--sigil-color-text,#172033);--sample-muted:var(--sigil-color-muted,#475569);
  --sample-line:var(--sigil-color-border,#d1dbe9);--sample-accent:var(--sigil-color-accent,#4f46e5);
  --sample-bg:var(--sigil-color-surface,#fff);--sample-tint:var(--sigil-color-accent-soft,#eef2ff);
  position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;box-sizing:border-box;
  padding:0;border:0;margin:0;background:transparent;color:var(--sample-ink);overflow:hidden;
  font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);overscroll-behavior:contain;
}
.sigil-theme-dark .sigil-color-sampler {
  --sample-bg:var(--sigil-color-surface,#1e293b);--sample-ink:var(--sigil-color-text,#f1f5f9);
  --sample-muted:var(--sigil-color-muted,#cbd5e1);--sample-line:var(--sigil-color-border,#475569);
  --sample-accent:var(--sigil-color-accent,#abb7ff);--sample-tint:var(--sigil-color-accent-soft,#353b59);
}
.sigil-color-sampler::backdrop {background:transparent;}
.sigil-sampler-stage {
  position:absolute;cursor:crosshair;touch-action:none;overflow:hidden;outline:1px solid var(--sample-line);
  box-shadow:0 0 0 200vmax #0b132586;user-select:none;-webkit-user-select:none;
}
.sigil-sampler-stage > div {
  position:absolute;pointer-events:none;box-sizing:border-box;outline:2px solid #06635b;
  box-shadow:0 0 0 3px white;
}
.sigil-sampler-stage > div+div {outline-style:dashed;}
.sigil-sampler-stage > div > span {
  position:absolute;top:calc(100% + 2px);inset-inline-end:-2px;display:flex;gap:5px;align-items:center;
  max-width:min(240px,60vw);width:max-content;font:600 12px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
  color:white;background:#06635b;border-radius:0 0 5px 5px;padding:3px 8px;
}
.sigil-sampler-stage > div[data-above] > span {top:auto;bottom:calc(100% + 2px);border-radius:5px 5px 0 0;}
.sigil-sampler-panel {
  position:absolute;box-sizing:border-box;display:grid;gap:8px;grid-template-rows:auto auto minmax(0,1fr);
  padding:10px 12px 12px;width:min(502px,calc(100% - 16px));max-height:min(44%,336px);
  border-radius:14px;border:1px solid var(--sample-line);background:var(--sample-bg);
  box-shadow:0 10px 48px #0f172a48,0 1px 5px #0f172a33;
}
.sigil-sampler-panel header {display:flex;align-items:end;gap:5px;min-width:0;}
.sigil-sampler-panel header div {flex:1;min-width:0;}
.sigil-sampler-panel header :is(strong,select) {display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.sigil-sampler-panel header strong {color:var(--sample-accent);font-size:12px;margin-block-end:4px;}
.sigil-sampler-panel header select {
  box-sizing:border-box;width:100%;min-width:44px;min-height:44px;font:600 15px/1.25 var(--sigil-font-sans,system-ui,sans-serif);
  padding:4px;color:inherit;background:var(--sample-bg);border:1px solid var(--sample-line);border-radius:8px;
}
.sigil-sampler-panel header [role=status] {position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden;}
.sigil-sampler-panel p {margin:0;font-size:13px;color:var(--sample-muted);}
.sigil-sampler-panel button {
  box-sizing:border-box;min-width:44px;min-height:44px;cursor:pointer;border:1px solid var(--sample-line);
  background:var(--sample-bg);color:inherit;border-radius:8px;font:inherit;padding:4px 8px;
}
.sigil-sampler-panel header button[aria-keyshortcuts] {font-size:20px;}
.sigil-sampler-panel button:enabled:hover {background:var(--sample-tint);border-color:var(--sample-accent);}
.sigil-sampler-panel :is(button,select):focus-visible {outline:2px solid var(--sample-accent);outline-offset:-2px;}
.sigil-sampler-panel button:disabled {opacity:.55;cursor:default;}
.sigil-sampler-colors {
  display:grid;gap:6px;grid-template-columns:repeat(auto-fit,minmax(min(130px,100%),1fr));
  overflow:auto;overscroll-behavior:contain;min-width:0;
}
.sigil-sampler-colors button {
  display:grid;grid-template-columns:30px minmax(0,1fr);align-items:center;column-gap:8px;
  text-align:start;font-size:12px;line-height:1.35;overflow-wrap:anywhere;
}
.sigil-sampler-colors button span:first-child {
  grid-row:span 2;block-size:30px;inline-size:30px;border-radius:6px;
  box-shadow:inset 0 0 0 1px #8090a955;
  background:linear-gradient(var(--swatch),var(--swatch)),conic-gradient(#dfe5ee 25%,white 0 50%,#dfe5ee 0 75%,white 0) 0 0 / 8px 8px;
}
.sigil-sampler-colors button span+span {color:var(--sample-muted);}
.sigil-sampler-colors button code {font:550 13px/1.3 var(--sigil-font-sans,system-ui,sans-serif);font-variant-numeric:tabular-nums;}
@media (max-width:380px) {
  .sigil-sampler-panel {padding:8px;gap:6px;}
  .sigil-sampler-colors button {padding-inline:5px;column-gap:6px;}
}
@media (max-height:420px) {
  .sigil-sampler-panel {padding:5px;gap:4px;max-height:50%;}
  .sigil-sampler-panel p:not([data-image]) {display:none;}
  .sigil-sampler-colors {grid-row:3;}
}
`

export function createCanvasColorSampler(
  source: CanvasColorSource,
  options: {
    i18n?: I18n
    acceptsColorValue?: (value: string) => boolean
    onChoose(value: string): void
  },
) {
  const { container, iframe } = source
  const doc = container.ownerDocument
  const trigger = doc.createElement('button')
  trigger.type = 'button'
  trigger.className = 'sigil-appearance-sample'
  trigger.setAttribute('aria-haspopup', 'dialog')
  const icon = doc.createElementNS('http://www.w3.org/2000/svg', 'svg')
  icon.setAttribute('viewBox', '0 0 24 24')
  icon.setAttribute('width', '19')
  icon.setAttribute('height', '19')
  icon.setAttribute('aria-hidden', 'true')
  const path = doc.createElementNS(icon.namespaceURI, 'path')
  path.setAttribute(
    'd',
    'M14 6l3-3a2.83 2.83 0 0 1 4 4l-3 3m-6-6 8 8m-7-7-2 2 6 6 2-2M12 8l-9 9v2l-1 3 3-1h2l9-9M6 14h7',
  )
  path.setAttribute('fill', 'none')
  path.setAttribute('stroke', 'currentColor')
  path.setAttribute('stroke-width', '1.7')
  path.setAttribute('stroke-linejoin', 'round')
  path.setAttribute('stroke-linecap', 'round')
  icon.append(path)
  const triggerLabel = doc.createElement('span')
  trigger.append(icon, triggerLabel)
  let language: 0 | 1 = 0
  const t = (key: keyof typeof labels) =>
    uiText(options.i18n, 'canvas.sample_' + key, labels[key][language])
  let closeSampler: ((restore: boolean) => void) | undefined

  function accepts(value: string) {
    try {
      return options.acceptsColorValue?.(value) !== false
    } catch {
      return false
    }
  }

  function open() {
    const page = iframe.contentDocument
    const frame = iframe.contentWindow
    const win = doc.defaultView
    if (!page || !frame || !win || !trigger.isConnected || closeSampler || !source.valid()) return
    const dialog = doc.createElement('dialog')
    dialog.className = 'sigil-color-sampler'
    dialog.setAttribute('aria-label', t('pick'))
    const style = doc.createElement('style')
    style.textContent = styles + imageSamplerStyles
    const stage = doc.createElement('div')
    stage.className = 'sigil-sampler-stage'
    stage.setAttribute('aria-hidden', 'true')
    const outline = doc.createElement('div')
    const badge = doc.createElement('span')
    const pipette = icon.cloneNode(true) as SVGSVGElement
    pipette.setAttribute('width', '14')
    pipette.setAttribute('height', '14')
    badge.append(pipette, t('source'))
    outline.append(badge)
    const hover = doc.createElement('div')
    hover.hidden = true
    stage.append(outline, hover)
    const panel = doc.createElement('div')
    panel.className = 'sigil-sampler-panel'
    const header = doc.createElement('header')
    const info = doc.createElement('div')
    const heading = doc.createElement('strong')
    heading.textContent = t('pick')
    const name = doc.createElement('bdi')
    name.setAttribute('role', 'status')
    const layers = doc.createElement('select')
    layers.setAttribute('aria-label', t('layer'))
    info.append(heading, layers, name)
    header.append(info)
    function control(label: string, caption: string, onClick: () => void) {
      const button = doc.createElement('button')
      button.type = 'button'
      button.setAttribute('aria-label', label)
      button.title = label
      button.textContent = caption
      button.addEventListener('click', onClick)
      header.append(button)
      return button
    }
    const previous = control(t('previous'), '←', () => step(-1))
    const next = control(t('next'), '→', () => step(1))
    previous.setAttribute('aria-keyshortcuts', 'ArrowLeft')
    next.setAttribute('aria-keyshortcuts', 'ArrowRight')
    control(t('cancel'), t('cancel'), () => close(true))
    const hint = doc.createElement('p')
    hint.setAttribute('aria-live', 'polite')
    hint.textContent = t('hint')
    const choices = doc.createElement('div')
    choices.className = 'sigil-sampler-colors'
    panel.append(header, hint, choices)
    dialog.append(style, stage, panel)
    const abort = new AbortController()
    const { signal } = abort
    let active = source.target
    let picture: ReturnType<typeof createCanvasImageSampler> | undefined
    const selector = '[data-sigil-id]'
    const positions = new Map<Element | Window, ScrollToOptions>()
    function remember(scroller: Element | Window) {
      if (!positions.has(scroller)) {
        const left = 'scrollLeft' in scroller ? scroller.scrollLeft : scroller.scrollX
        const top = 'scrollTop' in scroller ? scroller.scrollTop : scroller.scrollY
        positions.set(scroller, { left, top, behavior: 'instant' })
      }
      return true
    }
    remember(frame)
    remember(container)
    function close(restore: boolean) {
      if (signal.aborted) return
      abort.abort()
      picture?.destroy()
      closeSampler = undefined
      dialog.close()
      dialog.remove()
      if (iframe.contentDocument === page && source.valid()) {
        for (const [scroller, position] of positions) scroller.scrollTo(position)
        if (restore && trigger.isConnected && !trigger.disabled)
          trigger.focus({ preventScroll: true })
      }
    }

    function rectangle(
      element: HTMLElement,
      left: number,
      top: number,
      right: number,
      bottom: number,
    ) {
      element.style.left = left + 'px'
      element.style.top = top + 'px'
      element.style.width = Math.max(0, right - left) + 'px'
      element.style.height = Math.max(0, bottom - top) + 'px'
    }

    function mark(marker: HTMLElement, target?: Element | null) {
      const box = target && visibleCanvasTargetBounds(container, iframe, target)
      marker.hidden = !box
      if (!box) return
      const frameRect = iframe.getBoundingClientRect()
      const x = frameRect.width / iframe.offsetWidth
      const y = frameRect.height / iframe.offsetHeight
      const bounds = stage.getBoundingClientRect()
      const left = frameRect.left + iframe.clientLeft * x - bounds.left
      const top = frameRect.top + iframe.clientTop * y - bounds.top
      if (marker === outline) {
        const above = top + y * box.bottom + 26 > bounds.height
        outline.toggleAttribute('data-above', above)
        badge.style.visibility =
          (above && top + y * box.top < 26) || left + x * box.right < 88 ? 'hidden' : ''
      }
      rectangle(
        marker,
        left + x * box.left,
        top + y * box.top,
        left + x * box.right,
        top + y * box.bottom,
      )
    }

    function position() {
      if (!source.valid() || iframe.contentDocument !== page) return close(false)
      const view = container.getBoundingClientRect()
      const box = iframe.getBoundingClientRect()
      const left = Math.max(0, view.left, box.left)
      const right = Math.min(dialog.clientWidth, view.right, box.right)
      const top = Math.max(0, view.top, box.top)
      const bottom = Math.min(dialog.clientHeight, view.bottom, box.bottom)
      rectangle(stage, left, top, right, bottom)
      const x = (left + right - panel.offsetWidth) / 2
      const limit = dialog.clientHeight - panel.offsetHeight - 8
      panel.style.left = Math.max(8, Math.min(x, dialog.clientWidth - panel.offsetWidth - 8)) + 'px'
      panel.style.top = Math.max(8, Math.min(bottom + 10, limit)) + 'px'
      hover.hidden = true
      mark(outline, active)
      picture?.place()
    }

    let branch: Element[] = []
    function show(target: Element, keepBranch = false, event?: PointerEvent) {
      if (signal.aborted || !source.valid()) return close(false)
      const component = target.closest(selector)
      if (!component) return
      active = target
      if (!keepBranch) {
        branch = [target]
        for (
          let parent = component.parentElement?.closest(selector);
          parent;
          parent = parent.parentElement?.closest(selector)
        )
          branch.push(parent)
        layers.replaceChildren(
          ...branch.map((el) => {
            const option = doc.createElement('option')
            option.textContent = source.name(el.closest(selector)!.getAttribute('data-sigil-id')!)
            return option
          }),
        )
        layers.selectedIndex = 0
      }
      name.textContent = layers.title = layers.selectedOptions[0]!.textContent
      picture?.destroy()
      picture = undefined
      choices.replaceChildren()
      let available = false
      for (const color of canvasSampledColors(target)) {
        const button = doc.createElement('button')
        button.type = 'button'
        const swatch = doc.createElement('span')
        swatch.setAttribute('aria-hidden', 'true')
        swatch.style.setProperty('--swatch', color.value)
        const caption = doc.createElement('span')
        caption.textContent = t(color.kind) + (color.index ? ' ' + color.index : '')
        const value = doc.createElement('code')
        value.textContent = color.value
        button.append(swatch, caption, value)
        button.disabled = !accepts(color.value)
        if (button.disabled) {
          button.title = t('unavailable')
          button.setAttribute('aria-description', button.title)
        } else available = true
        button.addEventListener('click', () => {
          if (signal.aborted || !choices.contains(button)) return
          if (!target.isConnected || !source.valid()) return close(false)
          if (!accepts(color.value)) return show(target, true)
          close(true)
          if (source.valid()) options.onChoose(color.value)
        })
        choices.append(button)
      }
      hint.textContent = available ? t('hint') : t('empty')
      hint.toggleAttribute('data-image', target.localName === 'img')
      if (target.localName === 'img') {
        picture = createCanvasImageSampler(target as HTMLImageElement, {
          container,
          iframe,
          stage,
          choices,
          hint,
          language,
          i18n: options.i18n,
          initial: event && iframeClientPoint(iframe, event.clientX, event.clientY),
          accepts,
          choose(value) {
            if (signal.aborted || !target.isConnected || !source.valid()) return close(false)
            close(true)
            if (source.valid()) options.onChoose(value)
          },
          focusColor,
          reposition: position,
        })
      }
      choices.scrollTop = 0
      position()
    }

    layers.addEventListener('change', () => {
      const target = branch[layers.selectedIndex]
      if (target?.isConnected) show(target, true)
    })

    function focusColor() {
      const color = choices.querySelector<HTMLButtonElement>('button:enabled:not([hidden] *)')
      const control = color ?? next
      control.focus({ preventScroll: true })
    }

    function step(direction: number) {
      if (!source.valid() || iframe.contentDocument !== page) return close(false)
      const components = Array.from(page!.querySelectorAll(selector))
      const start = components.indexOf(active.closest(selector) ?? active)
      for (let i = 1; i < components.length; i++) {
        const el = components[(start + direction * i + components.length) % components.length]!
        if (!el.getClientRects().length || el.closest('[hidden],[inert],[data-sigil-hidden="1"]'))
          continue
        if (el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) === false)
          continue
        if (revealCanvasTarget(container, iframe, el, 'reveal-entire', remember) === 'unreachable')
          continue
        if (!visibleCanvasTargetBounds(container, iframe, el)) continue
        const usingChoices = choices.contains(doc.activeElement)
        show(el)
        if (usingChoices) focusColor()
        return
      }
    }

    function hit(event: MouseEvent) {
      const point = iframeClientPoint(iframe, event.clientX, event.clientY)
      return page!.elementFromPoint(point.x, point.y)
    }
    let drag:
      | {
          id: number
          x: number
          y: number
          target: Element | null
          moved: boolean
          sampling?: boolean
        }
      | undefined
    stage.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.button !== 0) return
      drag = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        target: hit(event),
        moved: false,
        sampling: picture?.canDrag(event),
      }
      stage.setPointerCapture(event.pointerId)
      hover.hidden = true
    })
    stage.addEventListener('pointermove', (event) => {
      if (!drag) {
        if (event.pointerType === 'mouse') {
          const element = hit(event)
          mark(hover, element?.closest(selector) && element !== active ? element : null)
        }
        return
      }
      if (drag.id !== event.pointerId) return
      const dx = drag.x - event.clientX
      const dy = drag.y - event.clientY
      if (!drag.moved && Math.hypot(dx, dy) < (drag.sampling ? 2 : 6)) return
      drag.moved = true
      if (drag.sampling) return picture?.move(event)
      drag.x = event.clientX
      drag.y = event.clientY
      source.pan(dx, dy, drag.target, remember)
    })
    stage.addEventListener('pointerleave', () => (hover.hidden = true))
    stage.addEventListener('pointercancel', () => (drag = undefined))
    stage.addEventListener('pointerup', (event) => {
      if (drag?.id !== event.pointerId) return
      const { moved, target, sampling } = drag
      drag = undefined
      if (moved && sampling) {
        picture?.move(event)
        focusColor()
        return
      }
      if (moved || !target?.closest(selector)) return
      show(target, false, event)
      focusColor()
    })
    stage.addEventListener(
      'wheel',
      (event) => {
        if (event.ctrlKey) return
        event.preventDefault()
        const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1
        source.pan(event.deltaX * unit, event.deltaY * unit, hit(event), remember)
      },
      { passive: false },
    )
    dialog.addEventListener('keydown', (event) => {
      if (event.isComposing || event.altKey || event.metaKey || event.ctrlKey) return
      if (event.target === layers && event.key !== 'Escape') return
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      if (event.key === 'Escape') close(true)
      else step(event.key === 'ArrowLeft' ? -1 : 1)
    })
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault()
      close(true)
    })
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) close(true)
    })
    dialog.addEventListener('close', () => close(true))
    closeSampler = close
    container.append(dialog)
    dialog.showModal()
    show(active)
    if (signal.aborted) return
    next.focus({ preventScroll: true })
    frame.addEventListener('scroll', position, { signal, capture: true })
    win.addEventListener('scroll', position, { signal, capture: true })
    win.addEventListener('resize', position, { signal })
    const observer = new ResizeObserver(position)
    observer.observe(container)
    observer.observe(iframe)
    observer.observe(panel)
    signal.addEventListener('abort', () => observer.disconnect(), { once: true })
  }

  trigger.addEventListener('click', open)
  return {
    button: trigger,
    refresh(disabled: boolean, locale: 0 | 1) {
      if (disabled || language !== locale) closeSampler?.(!disabled)
      language = locale
      trigger.disabled = disabled
      trigger.title = t('pick')
      triggerLabel.textContent = trigger.title
      trigger.setAttribute('aria-label', trigger.title)
    },
    destroy() {
      closeSampler?.(false)
    },
  }
}
