export function watchDrag(
  anchor: HTMLElement,
  move: (event: PointerEvent) => void,
  up: (event: PointerEvent) => void,
  cancel: () => void,
  pointerId: number,
  started: () => boolean,
  onAltChange?: (pressed: boolean) => void,
) {
  const win = anchor.ownerDocument.defaultView!
  const pointerCancel = (event: PointerEvent) => {
    if (event.pointerId === pointerId) cancel()
  }
  const keydown = (event: KeyboardEvent) => {
    if (event.key === 'Alt') return altChange(event)
    if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented || !started()) return
    event.preventDefault()
    event.stopPropagation()
    cancel()
  }
  function altChange(event: KeyboardEvent) {
    if (
      !onAltChange ||
      event.key !== 'Alt' ||
      event.isComposing ||
      event.defaultPrevented ||
      !started()
    )
      return
    event.preventDefault()
    event.stopPropagation()
    onAltChange(event.type === 'keydown')
  }
  win.addEventListener('pointermove', move)
  win.addEventListener('pointerup', up)
  win.addEventListener('pointercancel', pointerCancel)
  win.addEventListener('blur', cancel)
  win.addEventListener('keydown', keydown, true)
  if (onAltChange) win.addEventListener('keyup', altChange, true)
  return () => {
    win.removeEventListener('pointermove', move)
    win.removeEventListener('pointerup', up)
    win.removeEventListener('pointercancel', pointerCancel)
    win.removeEventListener('blur', cancel)
    win.removeEventListener('keydown', keydown, true)
    if (onAltChange) win.removeEventListener('keyup', altChange, true)
  }
}
