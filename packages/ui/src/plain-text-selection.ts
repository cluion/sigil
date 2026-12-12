export const readOnlySelector =
  '[inert],[hidden],[readonly],[disabled],[aria-hidden="true" i],[aria-readonly="true" i],[aria-disabled="true" i]'
export const managedDescendant = '[data-sigil-id],[contenteditable],' + readOnlySelector

export function splitsSurrogate(text: string, index: number): boolean {
  const before = text.charCodeAt(index - 1)
  const after = text.charCodeAt(index)
  return before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff
}

export function editableTextSurface(element: HTMLElement): boolean {
  const mode = element.getAttribute('contenteditable')?.toLowerCase()
  return (
    (mode === '' || mode === 'true' || mode === 'plaintext-only') &&
    !element.closest(readOnlySelector + ',[contenteditable="false" i]')
  )
}

/** Convert UTF-16 DOM range boundaries to offsets in the plain draft, including native line breaks. */
function readPlainTextRange(
  element: HTMLElement,
  range: Range,
  purpose: 'list' | 'link' | 'draft',
) {
  if (!editableTextSurface(element)) return
  if (!element.contains(range.startContainer) || !element.contains(range.endContainer)) return
  let text = ''
  let start: number | undefined
  let end: number | undefined
  function boundary(node: Node, offset: number) {
    if (node === range.startContainer && offset === range.startOffset) start = text.length
    if (node === range.endContainer && offset === range.endOffset) end = text.length
  }
  function visit(parent: Node): boolean {
    let previousBlock = false
    let previousBreak = false
    for (let i = 0; i < parent.childNodes.length; i++) {
      const node = parent.childNodes[i]!
      boundary(parent, i)
      const child = node.nodeType === 1 ? (node as Element) : undefined
      if (child?.matches(managedDescendant)) return false
      const tag = child?.localName ?? ''
      const block = tag === 'div' || tag === 'p'
      // Link creation cannot represent pasted formatting or destination attributes in a plain leaf.
      if (
        purpose === 'link' &&
        child &&
        (child.attributes.length || (!block && tag !== 'span' && tag !== 'br'))
      )
        return false
      if (i && !previousBreak && (block || previousBlock)) text += '\n'
      previousBlock = block
      previousBreak = tag === 'br'
      if (node.nodeType === 3) {
        if (node === range.startContainer) start = text.length + range.startOffset
        if (node === range.endContainer) end = text.length + range.endOffset
        text += node.textContent ?? ''
      } else if (tag === 'br') {
        boundary(node, 0)
        // Browsers keep a lone <br> as the caret placeholder in an empty editable or line.
        const trailingCaret =
          purpose === 'draft' && parent === element && node === element.lastChild
        if (parent.childNodes.length !== 1 && !trailingCaret) text += '\n'
      } else if (
        !tag ||
        !/^(?:div|p|span|b|strong|i|em|u|s|mark|code|a|font|small|sub|sup|strike)$/.test(tag) ||
        !visit(node)
      )
        return false
    }
    boundary(parent, parent.childNodes.length)
    return true
  }
  if (!visit(element) || start === undefined || end === undefined) return
  // A link must retain exactly the draft that ordinary plain-text editing would commit.
  if (purpose === 'link' && text !== element.textContent) return
  return { text, start, end }
}

export function readPlainTextSelection(element: HTMLElement, purpose: 'list' | 'draft' = 'list') {
  const selection = element.ownerDocument.getSelection()
  if (selection?.rangeCount !== 1) return
  return readPlainTextRange(element, selection.getRangeAt(0), purpose)
}

export function readPlainTextDraft(element: HTMLElement): string {
  const range = element.ownerDocument.createRange()
  range.selectNodeContents(element)
  return readPlainTextRange(element, range, 'draft')?.text ?? element.textContent ?? ''
}

export function captureTextSelection(element: HTMLElement) {
  const selection = element.ownerDocument.getSelection()
  if (selection?.rangeCount !== 1) return
  const range = selection.getRangeAt(0)
  const value = readPlainTextRange(element, range, 'link')
  if (!value || value.start === value.end) return
  const backward =
    selection.anchorNode === range.endContainer && selection.anchorOffset === range.endOffset
  return { ...value, range: range.cloneRange(), backward }
}

export type TextSelection = NonNullable<ReturnType<typeof captureTextSelection>>

/** Restore a selection after the editor renders the saved text in a new plain leaf. */
export function selectTextOffsets(
  element: HTMLElement,
  value: Pick<TextSelection, 'text' | 'start' | 'end'>,
  backward: boolean,
): void {
  const node = element.firstChild
  if (
    node?.nodeType !== 3 ||
    node.textContent !== value.text ||
    value.start < 0 ||
    value.end < value.start ||
    value.end > value.text.length
  )
    return
  const range = element.ownerDocument.createRange()
  range.setStart(node, value.start)
  range.setEnd(node, value.end)
  restoreTextSelection(element, { ...value, range, backward })
}

export function matchesTextSelection(element: HTMLElement, snapshot: TextSelection): boolean {
  const value = readPlainTextRange(element, snapshot.range, 'link')
  return (
    value?.text === snapshot.text && value.start === snapshot.start && value.end === snapshot.end
  )
}

export function restoreTextSelection(element: HTMLElement, snapshot: TextSelection): void {
  const selection = element.ownerDocument.getSelection()
  if (!selection || !matchesTextSelection(element, snapshot)) return
  const range = snapshot.range
  if (snapshot.backward && typeof selection.setBaseAndExtent === 'function') {
    selection.setBaseAndExtent(
      range.endContainer,
      range.endOffset,
      range.startContainer,
      range.startOffset,
    )
  } else {
    selection.removeAllRanges()
    selection.addRange(range)
  }
}
