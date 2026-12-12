interface FileDropOptions {
  enabled(): boolean
  busy?(): boolean
  onFiles(files: File[]): void
  signal: AbortSignal
  dragAttribute?: 'data-file-drag' | 'data-media-file-drag'
}

/** Accept files dragged from outside the document. */
export function bindFileDrop(
  target: HTMLElement,
  { enabled, busy, onFiles, signal, dragAttribute = 'data-file-drag' }: FileDropOptions,
): void {
  let depth = 0
  let internalDrag = false
  const highlight = (active: boolean) => {
    if (dragAttribute === 'data-media-file-drag')
      target.toggleAttribute('data-media-file-drag', active)
    else target.toggleAttribute('data-file-drag', active)
  }
  const clear = () => {
    depth = 0
    highlight(false)
  }
  const transferFor = (event: DragEvent) => {
    const transfer = event.dataTransfer
    if (
      internalDrag ||
      !transfer ||
      (!transfer.types.includes('Files') && !transfer.files.length) ||
      !target.isConnected ||
      target.closest('[hidden], [inert], [aria-hidden="true"]') ||
      !enabled()
    ) {
      clear()
      return
    }
    event.preventDefault()
    if (busy?.()) {
      transfer.dropEffect = 'none'
      clear()
      return
    }
    return transfer
  }
  const doc = target.ownerDocument
  const capture = { capture: true, signal }
  doc.addEventListener(
    'dragstart',
    (event) => {
      internalDrag = !event.defaultPrevented
      if (internalDrag)
        queueMicrotask(() => {
          if (event.defaultPrevented) internalDrag = false
        })
    },
    capture,
  )
  doc.addEventListener(
    'dragend',
    () => {
      internalDrag = false
      clear()
    },
    capture,
  )
  target.addEventListener(
    'dragenter',
    (event) => {
      if (!transferFor(event)) return
      depth++
      highlight(true)
    },
    { signal },
  )
  target.addEventListener(
    'dragover',
    (event) => {
      const transfer = transferFor(event)
      if (!transfer) return
      transfer.dropEffect = 'copy'
      highlight(true)
    },
    { signal },
  )
  target.addEventListener(
    'dragleave',
    (event) => {
      depth = Math.max(0, depth - 1)
      const next = event.relatedTarget
      if (next instanceof Node ? !target.contains(next) : !depth) clear()
    },
    { signal },
  )
  target.addEventListener(
    'drop',
    (event) => {
      const transfer = transferFor(event)
      clear()
      if (transfer?.files.length) onFiles(Array.from(transfer.files))
    },
    { signal },
  )
  signal.addEventListener('abort', clear, { once: true })
}
