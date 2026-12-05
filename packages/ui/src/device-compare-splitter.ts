import { watchDrag } from './pointer-drag.js'

interface SplitterOptions {
  body: HTMLElement
  panels: readonly [HTMLElement, HTMLElement]
  focusFallback(): HTMLElement
  captureReading(): () => void
  onChange(ratio: number | undefined): void
  initial?: number
}

export function createDeviceCompareSplitter(options: SplitterOptions) {
  const { body, panels } = options
  const doc = body.ownerDocument
  const win = doc.defaultView!
  const separator = doc.createElement('div')
  separator.className = 'sigil-compare-divider'
  separator.tabIndex = -1
  separator.setAttribute('role', 'separator')
  separator.setAttribute('aria-orientation', 'vertical')
  separator.setAttribute('aria-controls', panels[0].id)
  panels[0].after(separator)

  let enabled = false
  const initial = options.initial
  let ratio = typeof initial === 'number' && initial > 0 && initial < 1 ? initial : undefined
  let finishDrag: ((cancelled: boolean) => void) | undefined

  function metrics() {
    const first = panels[0].getBoundingClientRect().width
    const second = panels[1].getBoundingClientRect().width
    const span = first + second
    const style = win.getComputedStyle(body)
    const scale = body.getBoundingClientRect().width / body.offsetWidth || 1
    const min = Math.min(0.5, (parseFloat(style.getPropertyValue('--dc-panel-min')) * scale) / span)
    return { span, current: first / span, min, direction: style.direction === 'rtl' ? -1 : 1 }
  }

  function refresh(ready = enabled) {
    enabled = ready
    const visible = enabled && separator.offsetWidth > 0
    const hadFocus = doc.activeElement === separator
    separator.toggleAttribute('data-ready', visible)
    separator.tabIndex = visible ? 0 : -1
    if (!visible) {
      finishDrag?.(true)
      if (hadFocus) options.focusFallback().focus({ preventScroll: true })
      return
    }
    const { current, min } = metrics()
    separator.setAttribute('aria-valuemin', String(Math.round(min * 100)))
    separator.setAttribute('aria-valuemax', String(Math.round((1 - min) * 100)))
    separator.setAttribute('aria-valuenow', String(Math.round(current * 100)))
  }

  function change(value: number | undefined, restore = options.captureReading) {
    if (value === ratio) return
    const applyPosition = restore()
    ratio = value
    options.onChange(ratio)
    applyPosition()
  }

  separator.addEventListener('pointerdown', (event) => {
    if (separator.tabIndex !== 0 || finishDrag || event.button !== 0 || !event.isPrimary) return
    event.preventDefault()
    separator.focus({ preventScroll: true })
    const original = ratio
    const { span, current, min, direction } = metrics()
    const { clientX: start, pointerId } = event
    let latest = start
    let frame: number | undefined
    let restoreReading: (() => void) | undefined
    const reading = () => (restoreReading ??= options.captureReading())

    function apply(x: number) {
      if (Math.abs(x - start) < 2) change(original, reading)
      else
        change(
          Math.max(min, Math.min(1 - min, current + ((x - start) * direction) / span)),
          reading,
        )
    }

    function move(next: PointerEvent) {
      if (next.pointerId !== pointerId) return
      latest = next.clientX
      frame ??= win.requestAnimationFrame(() => {
        frame = undefined
        apply(latest)
      })
    }

    function end(next: PointerEvent) {
      if (next.pointerId !== pointerId) return
      const value = next.clientX
      finish(false)
      apply(value)
    }

    function finish(cancelled: boolean) {
      finishDrag = undefined
      unwatch()
      if (frame !== undefined) win.cancelAnimationFrame(frame)
      separator.removeEventListener('lostpointercapture', cancel)
      separator.removeAttribute('data-dragging')
      if (separator.hasPointerCapture?.(pointerId)) separator.releasePointerCapture(pointerId)
      if (cancelled) change(original, reading)
    }

    const cancel = () => finish(true)
    const unwatch = watchDrag(separator, move, end, cancel, pointerId, () => true)
    finishDrag = finish
    separator.setAttribute('data-dragging', '')
    separator.addEventListener('lostpointercapture', cancel)
    separator.setPointerCapture?.(pointerId)
  })

  separator.addEventListener('keydown', (event) => {
    if (
      separator.tabIndex !== 0 ||
      finishDrag ||
      event.isComposing ||
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return
    const { current, min, direction } = metrics()
    const step = (event.shiftKey ? 0.1 : 0.025) * direction
    let next: number | undefined
    switch (event.key) {
      case 'ArrowLeft':
        next = current - step
        break
      case 'ArrowRight':
        next = current + step
        break
      case 'Home':
        next = min
        break
      case 'End':
        next = 1 - min
        break
      case 'Enter':
        break
      default:
        return
    }
    event.preventDefault()
    if (next === undefined) change(undefined)
    else change(Math.max(min, Math.min(1 - min, next)))
  })

  separator.addEventListener('dblclick', () => {
    if (separator.tabIndex === 0 && !finishDrag) change(undefined)
  })

  const observer =
    typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => refresh())
  observer?.observe(body)

  return {
    get ratio() {
      return ratio
    },
    swap() {
      if (ratio !== undefined) ratio = 1 - ratio
    },
    refresh,
    translate(label: string, hint: string) {
      separator.setAttribute('aria-label', label)
      separator.title = hint
    },
    destroy() {
      observer?.disconnect()
      finishDrag?.(false)
    },
  }
}
