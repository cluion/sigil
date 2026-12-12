import type { I18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { canFormatTextSelection } from './inline-text-link.js'
import { matchesTextSelection, type TextSelection } from './plain-text-selection.js'

type Edge = 'start' | 'end'
type Direction = -1 | 1
let segmenter: Intl.Segmenter | undefined

/** Move one boundary in document order, never through a grapheme cluster. */
export function stepSelection(
  value: Pick<TextSelection, 'text' | 'start' | 'end'>,
  edge: Edge,
  direction: Direction,
) {
  if (typeof Intl.Segmenter !== 'function') return
  segmenter ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  const at = value[edge]
  const part = segmenter.segment(value.text).containing(direction < 0 ? at - 1 : at)
  if (!part) return
  const offset = direction < 0 ? part.index : part.index + part.segment.length
  const next = { ...value, [edge]: offset }
  return canFormatTextSelection(next) ? offset : undefined
}

export function moveSelectionEdge(
  source: HTMLElement,
  saved: TextSelection,
  edge: Edge,
  direction: Direction,
): TextSelection | undefined {
  if (!matchesTextSelection(source, saved)) return
  const offset = stepSelection(saved, edge, direction)
  if (offset === undefined) return
  const nodes = source.ownerDocument.createTreeWalker(source, NodeFilter.SHOW_TEXT)
  let base = 0
  for (let text = nodes.nextNode(); text; text = nodes.nextNode()) {
    const length = text.textContent?.length ?? 0
    if (offset < base + length || (edge === 'end' && offset === base + length)) {
      const range = saved.range.cloneRange()
      if (edge === 'start') range.setStart(text, offset - base)
      else range.setEnd(text, offset - base)
      const moved = { ...saved, [edge]: offset, range }
      return matchesTextSelection(source, moved) ? moved : undefined
    }
    base += length
  }
}

const labels = {
  start: ['開頭', 'Start'],
  end: ['結尾', 'End'],
  startBefore: ['開頭多選一字', 'Extend selection start'],
  startAfter: ['開頭少選一字', 'Shrink selection start'],
  endBefore: ['結尾少選一字', 'Shrink selection end'],
  endAfter: ['結尾多選一字', 'Extend selection end'],
} as const

export function createInlineSelectionEdges(
  bar: HTMLElement,
  i18n: I18n | undefined,
  move: (edge: Edge, direction: Direction) => void,
) {
  const doc = bar.ownerDocument
  const element = doc.createElement('div')
  element.className = 'sigil-inline-edges'
  element.hidden = true
  bar.append(element)
  const sides = (['start', 'end'] as const).map((edge) => {
    const caption = doc.createElement('span')
    const controls = ([-1, 1] as const).map((direction) => {
      const button = doc.createElement('button')
      button.type = 'button'
      button.tabIndex = -1
      button.textContent = direction < 0 ? '←' : '→'
      button.addEventListener('mousedown', (event) => event.preventDefault())
      button.addEventListener('click', () => {
        if (!element.hidden && button.getAttribute('aria-disabled') !== 'true')
          move(edge, direction)
      })
      return { button, direction }
    })
    element.append(controls[0]!.button, caption, controls[1]!.button)
    return { edge, caption, controls }
  })
  return {
    element,
    buttons: sides.flatMap((side) => side.controls.map(({ button }) => button)),
    update(selection: TextSelection | undefined, english: boolean) {
      element.hidden = !selection || typeof Intl.Segmenter !== 'function'
      if (!selection || element.hidden) return
      function t(key: keyof typeof labels) {
        return uiText(i18n, 'canvas.adjust_selection_' + key, labels[key][english ? 1 : 0])
      }
      for (const { edge, caption, controls } of sides) {
        caption.textContent = t(edge)
        for (const { button, direction } of controls) {
          button.title = t(direction < 0 ? `${edge}Before` : `${edge}After`)
          button.setAttribute('aria-label', button.title)
          button.setAttribute(
            'aria-disabled',
            String(stepSelection(selection, edge, direction) === undefined),
          )
        }
      }
    },
  }
}
