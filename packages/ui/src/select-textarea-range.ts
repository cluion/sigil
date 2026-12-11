/** Native textarea selection may stay offscreen. Measure wrapped lines at the same content width. */
export function selectTextareaRange(input: HTMLTextAreaElement, start: number, end: number): void {
  input.focus()
  input.setSelectionRange(start, end)
  if (input.scrollHeight <= input.clientHeight) return
  const probe = input.ownerDocument.createElement('textarea')
  probe.className = input.className
  probe.setAttribute('aria-hidden', 'true')
  probe.tabIndex = -1
  probe.style.cssText =
    'position:absolute;visibility:hidden;overflow:hidden;box-sizing:border-box;height:0;min-height:0;padding-block:0;border:0;'
  probe.style.width = input.clientWidth + 'px'
  input.after(probe)
  probe.value = 'M'
  const lineHeight = probe.scrollHeight
  probe.value = input.value.slice(0, start) + 'M'
  const top = probe.scrollHeight - lineHeight
  probe.remove()
  input.scrollTop = top - (input.clientHeight - lineHeight) / 2
}

export function selectTextareaLine(input: HTMLTextAreaElement, line: number): void {
  const lines = input.value.split('\n')
  const index = line - 1
  const start = lines.slice(0, index).reduce((offset, text) => offset + text.length + 1, 0)
  selectTextareaRange(input, start, start + (lines[index]?.length ?? 0))
}
