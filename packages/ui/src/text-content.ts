import {
  findNode,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
} from '@cluion/sigil-core'
import { documentTag, hasDocumentChildren } from './component-path.js'
import { uiText } from './i18n.js'
import { supportsMultilineDraft } from './plain-text-editing.js'

export function canEditPlainContent(node: ComponentNode, tag = documentTag(node)): boolean {
  return (
    !node.shortcode &&
    node.type !== 'shortcode' &&
    hasDocumentChildren(tag) &&
    (node.type === 'text' || node.type === 'button' || tag === 'a')
  )
}

/** 在同一個控制項同步原生文字與按鈕內容。 */
export function createTextContent(
  engine: Engine,
  node: ComponentNode,
  i18n: I18n | undefined,
  leafLabel: () => string,
  canWrite?: (value: string) => boolean,
  canvasFrame?: HTMLIFrameElement,
) {
  const doc = canvasFrame?.ownerDocument ?? document
  const caption = doc.createTextNode('')
  let leading = !!node.children?.length
  let content = node.content ?? ''
  let input = createControl(needsMultiline(true))
  let compositionStart: string | null = null
  let deferredContent = false
  const events = new AbortController()
  const { signal } = events

  function needsMultiline(checkCanvas: boolean): boolean {
    if (/[\r\n]/.test(content)) return true
    if (!checkCanvas || leading) return false
    const element = canvasFrame?.contentDocument?.querySelector<HTMLElement>(
      `[data-sigil-id="${CSS.escape(node.id)}"]`,
    )
    if (!element) return false
    const current = findNode(engine.getTree(), node.id)
    return !!current && supportsMultilineDraft(element, current)
  }

  function createControl(multiline: boolean) {
    if (multiline) {
      const field = doc.createElement('textarea')
      field.rows = 4
      return field
    }
    return doc.createElement('input')
  }

  function refreshLocale() {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
      input.ownerDocument.documentElement.lang
    caption.data = leading
      ? uiText(i18n, 'props.leading_text', /^en(?:-|$)/i.test(locale) ? 'Leading text' : '開頭文字')
      : leafLabel()
    input.toggleAttribute('data-leading-text', leading)
  }
  input.className =
    input.localName === 'textarea' ? 'sigil-text-content sigil-input' : 'sigil-text-content'
  refreshLocale()
  input.value = content
  input.disabled = !!node.locked

  function sync(checkCanvas = false) {
    const previous = input
    const promote = previous.localName === 'input' && needsMultiline(checkCanvas)
    if (!promote && previous.value === content) return
    const focused = doc.activeElement === previous
    const start = previous.selectionStart
    const end = previous.selectionEnd
    const direction = previous.selectionDirection
    if (promote) {
      input = createControl(true)
      input.className = previous.className
      input.classList.add('sigil-input')
      input.id = previous.id
      input.disabled = previous.disabled
      input.toggleAttribute('data-leading-text', leading)
      bind(input)
      previous.replaceWith(input)
    }
    input.value = content
    if (promote && focused) input.focus({ preventScroll: true })
    if (focused && start !== null && end !== null)
      input.setSelectionRange(start, end, direction ?? undefined)
  }
  function write() {
    if (compositionStart !== null || input.disabled || engine.getSelection() !== node.id) return
    if (input.value === content) return
    if (canWrite && !canWrite(input.value)) {
      sync()
      return
    }
    engine.update(node.id, { content: input.value })
  }
  function bind(field: typeof input) {
    field.addEventListener(
      'input',
      () => {
        if (input === field) write()
      },
      { signal },
    )
    field.addEventListener(
      'compositionstart',
      () => {
        if (input !== field) return
        compositionStart = field.value
        deferredContent = false
      },
      { signal },
    )
    field.addEventListener(
      'compositionend',
      () => {
        if (input !== field || compositionStart === null) return
        const cancelled = field.value === compositionStart
        compositionStart = null
        if (cancelled && deferredContent) sync(true)
        else write()
      },
      { signal },
    )
  }
  bind(input)
  canvasFrame?.addEventListener(
    'load',
    () => {
      if (compositionStart === null) sync(true)
    },
    { signal },
  )
  const unsubscribe = engine.subscribe((event) => {
    if (event.type !== 'patch') return
    const patch = event.patch
    if (patch.type !== 'update') {
      const hasChildren = !!findNode(engine.getTree(), node.id)?.children?.length
      if (leading !== hasChildren) {
        leading = hasChildren
        refreshLocale()
      }
      return
    }
    if (patch.id !== node.id) return
    if (patch.locked !== undefined) {
      input.disabled = patch.locked
      if (input.disabled) compositionStart = null
    }
    if (patch.content !== undefined) content = patch.content
    const styleChanged = !!(patch.style || patch.responsiveStyles || patch.className !== undefined)
    if (patch.content === undefined && patch.locked === undefined && !styleChanged) return
    if (compositionStart === null) sync(styleChanged)
    else if (input.value !== content) deferredContent = true
  })
  return {
    get input() {
      return input
    },
    caption,
    refreshLocale,
    destroy() {
      events.abort()
      unsubscribe()
    },
  }
}
