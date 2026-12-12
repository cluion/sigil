const minCanvas = 30
const maxCanvas = 75

export function createCompactWorkspaceResize(options: {
  panels: HTMLElement
  canvas: HTMLElement
  storageKey?: string
  enabled(): boolean
  label(): string
  resetHint(): string
  focusFallback(): HTMLElement | null
  captureCanvasPosition(): (() => void) | undefined
  onCustomChange(active: boolean): void
}) {
  const { panels, canvas, storageKey } = options
  const doc = panels.ownerDocument
  const view = doc.defaultView!
  const separator = doc.createElement('div')
  separator.className = 'sigil-sdk-compact-divider'
  separator.hidden = true
  separator.tabIndex = 0
  separator.setAttribute('role', 'separator')
  separator.setAttribute('aria-orientation', 'horizontal')
  separator.setAttribute('aria-controls', canvas.id)
  separator.setAttribute('aria-valuemin', String(minCanvas))
  separator.setAttribute('aria-valuemax', String(maxCanvas))
  canvas.after(separator)

  let custom: number | null = null
  let drag: {
    pointer: number
    startY: number
    startRatio: number
    height: number
    previous: number | null
    restore: (() => void) | undefined
  } | null = null
  let frame: number | undefined

  function readPreference(): number | null {
    if (!storageKey) return null
    try {
      const value = Number(view.localStorage.getItem(storageKey))
      if (Number.isInteger(value) && value >= minCanvas && value <= maxCanvas) return value
    } catch {
      // Storage can be unavailable in an embedded editor.
    }
    return null
  }

  function savePreference() {
    if (!storageKey) return
    try {
      if (custom === null) view.localStorage.removeItem(storageKey)
      else view.localStorage.setItem(storageKey, String(custom))
    } catch {
      // The setting still applies to this editor.
    }
  }

  function update(ratio: number | null) {
    if (ratio === custom) return
    custom = ratio
    if (ratio === null) {
      panels.style.removeProperty('--sdk-custom-canvas-row')
      panels.style.removeProperty('--sdk-custom-panels-row')
    } else {
      panels.style.setProperty('--sdk-custom-canvas-row', `minmax(0,${ratio}fr)`)
      panels.style.setProperty('--sdk-custom-panels-row', `minmax(0,${100 - ratio}fr)`)
    }
    options.onCustomChange(ratio !== null)
    refresh()
  }

  function measure() {
    const style = view.getComputedStyle(panels)
    const tracks = style.gridTemplateRows.split(' ')
    const first = parseFloat(tracks[0] ?? '')
    const last = parseFloat(tracks.at(-1) ?? '')
    const height = first + last
    return tracks.length >= 2 && height > 0
      ? { height, ratio: Math.round((first / height) * 100), gap: parseFloat(style.rowGap) }
      : null
  }

  function refresh() {
    const hadFocus = doc.activeElement === separator
    separator.hidden = !options.enabled()
    const measurement = separator.getClientRects().length ? measure() : null
    if (!measurement) {
      finish(true)
      if (hadFocus) options.focusFallback()?.focus({ preventScroll: true })
      return
    }
    const { ratio, gap } = measurement
    separator.style.top = canvas.offsetTop + canvas.offsetHeight + gap / 2 + 'px'
    separator.setAttribute('aria-valuenow', String(ratio))
    separator.setAttribute('aria-valuetext', ratio + '%')
  }

  function finish(cancel: boolean) {
    if (!drag) return
    const { pointer, previous, restore } = drag
    drag = null
    if (frame !== undefined) view.cancelAnimationFrame(frame)
    frame = undefined
    separator.removeAttribute('data-dragging')
    if (separator.hasPointerCapture(pointer)) separator.releasePointerCapture(pointer)
    if (cancel && custom !== previous) {
      update(previous)
      restore?.()
    } else if (custom !== previous) savePreference()
  }

  function setRatio(value: number, restore: (() => void) | undefined) {
    const next = Math.max(minCanvas, Math.min(maxCanvas, Math.round(value)))
    if (next === custom) return
    update(next)
    restore?.()
  }

  function reset() {
    finish(true)
    update(null)
    savePreference()
  }

  function resetWithPosition() {
    const restore = options.captureCanvasPosition()
    reset()
    restore?.()
  }

  separator.addEventListener('pointerdown', (event) => {
    if (drag || event.button !== 0 || !event.isPrimary || !options.enabled()) return
    const size = measure()
    if (!size || !panels.offsetHeight) return
    event.preventDefault()
    separator.focus({ preventScroll: true })
    const scale = panels.getBoundingClientRect().height / panels.offsetHeight || 1
    drag = {
      pointer: event.pointerId,
      startY: event.clientY,
      startRatio: custom ?? size.ratio,
      height: size.height * scale,
      previous: custom,
      restore: options.captureCanvasPosition(),
    }
    separator.toggleAttribute('data-dragging', true)
    separator.setPointerCapture(event.pointerId)
  })

  function move(y: number) {
    if (!drag) return
    const delta = y - drag.startY
    const ratio = Math.round(drag.startRatio + (delta / drag.height) * 100)
    if (ratio === drag.startRatio && drag.previous === null) {
      if (custom === null) return
      update(null)
      drag?.restore?.()
    } else setRatio(ratio, drag.restore)
  }

  let latestY = 0
  separator.addEventListener('pointermove', (event) => {
    if (event.pointerId !== drag?.pointer) return
    latestY = event.clientY
    frame ??= view.requestAnimationFrame(() => {
      frame = undefined
      move(latestY)
    })
  })
  separator.addEventListener('pointerup', (event) => {
    if (event.pointerId !== drag?.pointer) return
    move(event.clientY)
    finish(false)
  })
  function cancelPointer(event: PointerEvent) {
    if (event.pointerId === drag?.pointer) finish(true)
  }
  separator.addEventListener('pointercancel', cancelPointer)
  separator.addEventListener('lostpointercapture', cancelPointer)
  const cancelDrag = () => finish(true)
  const events = new AbortController()
  view.addEventListener('blur', cancelDrag, { signal: events.signal })
  view.addEventListener(
    'keydown',
    (event) => {
      if (!drag || event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return
      event.preventDefault()
      event.stopPropagation()
      finish(true)
    },
    { capture: true, signal: events.signal },
  )

  separator.addEventListener('keydown', (event) => {
    if (
      drag ||
      event.defaultPrevented ||
      event.isComposing ||
      event.keyCode === 229 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      !options.enabled()
    )
      return
    const current = measure()?.ratio
    if (current === undefined) return
    const step = event.shiftKey ? 10 : 3
    let next: number | null
    switch (event.key) {
      case 'ArrowUp':
        next = current - step
        break
      case 'ArrowDown':
        next = current + step
        break
      case 'Home':
        next = minCanvas
        break
      case 'End':
        next = maxCanvas
        break
      case 'Enter':
        next = null
        break
      default:
        return
    }
    event.preventDefault()
    event.stopPropagation()
    if (next === null) resetWithPosition()
    else if (next !== current) {
      setRatio(next, options.captureCanvasPosition())
      savePreference()
    }
  })
  separator.addEventListener('dblclick', resetWithPosition)

  function translate() {
    const label = options.label()
    separator.setAttribute('aria-label', label)
    separator.title = label + ' · ' + options.resetHint()
  }

  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(refresh)
  observer?.observe(panels)
  observer?.observe(canvas)
  translate()
  update(readPreference())

  return {
    refresh,
    reset,
    translate,
    destroy() {
      finish(true)
      observer?.disconnect()
      events.abort()
      separator.remove()
    },
  }
}
