interface MediaFileDropOptions {
  enabled(): boolean
  busy?(): boolean
  onFiles(files: File[]): void
  signal: AbortSignal
}

/** Accept files dragged into the library from outside the document. */
export function bindMediaFileDrop(
  target: HTMLElement,
  { enabled, busy, onFiles, signal }: MediaFileDropOptions,
): void {
  let depth = 0
  let internalDrag = false
  const clear = () => {
    depth = 0
    target.removeAttribute('data-media-file-drag')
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
      target.setAttribute('data-media-file-drag', '')
    },
    { signal },
  )
  target.addEventListener(
    'dragover',
    (event) => {
      const transfer = transferFor(event)
      if (!transfer) return
      transfer.dropEffect = 'copy'
      target.setAttribute('data-media-file-drag', '')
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
