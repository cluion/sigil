import type { ComponentNode, I18n, ReactiveI18n } from '@cluion/sigil-core'
import {
  blockCopyEditorStyles,
  createBlockCopyEditor,
  readBlockCopyFields,
} from './block-copy-editor.js'
import { uiText } from './i18n.js'
import type { PageTextSearchOptions } from './page-text-search.js'

const labels = {
  edit: ['編輯副本文案', 'Edit copy text'],
  edited: ['已修改 {count} 個欄位', '{count} text fields edited'],
  edited_one: ['已修改 1 個欄位', '1 text field edited'],
} as const

export const moveCopyEditorStyles = `
.sigil-move-copy:not([hidden]) {
  display:grid;gap:6px;min-inline-size:0;
  --bp-bg:var(--move-bg);--bp-text:var(--move-text);--bp-line:var(--move-border);
  --bp-soft:var(--move-tint);--bp-muted:var(--move-muted);--bp-accent:var(--move-accent);
}
.sigil-move-copy-controls {display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;}
.sigil-move-copy-controls button[aria-expanded=true] {
  color:var(--move-accent);border-color:currentColor;background:var(--move-tint);
}
.sigil-move-copy-controls span {color:var(--move-muted);}
${blockCopyEditorStyles}
`

export function createMoveCopyEditor(
  doc: Document,
  id: string,
  i18n: I18n | undefined,
  options: PageTextSearchOptions,
) {
  const element = doc.createElement('div')
  element.className = 'sigil-move-copy'
  element.hidden = true
  const controls = doc.createElement('div')
  controls.className = 'sigil-move-copy-controls'
  const toggle = doc.createElement('button')
  toggle.type = 'button'
  toggle.setAttribute('aria-controls', id)
  toggle.setAttribute('aria-expanded', 'false')
  const status = doc.createElement('span')
  status.setAttribute('role', 'status')
  controls.append(toggle, status)
  const draft = new Map<string, string>()
  const editor = createBlockCopyEditor(doc, id, i18n, refreshStatus, { duplicate: true })
  element.append(controls, editor.element)
  type Fields = ReturnType<typeof readBlockCopyFields>
  const cache = new WeakMap<ComponentNode, Fields>()
  let fields: Fields = []
  let members: readonly ComponentNode[] = []
  let expanded = false
  let composing = false

  function text(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'move.copy_text_' + key, labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }

  function readEdits(): Map<string, string> {
    const active = new Map<string, string>()
    for (const { node, text } of fields) {
      const replacement = draft.get(node.id)
      if (replacement !== undefined && replacement !== text) active.set(node.id, replacement)
    }
    return active
  }

  function refreshStatus() {
    const count = readEdits().size
    const message = count
      ? text(count === 1 ? 'edited_one' : 'edited').replace('{count}', String(count))
      : ''
    if (status.textContent !== message) status.textContent = message
  }

  function setExpanded(next: boolean) {
    expanded = next
    toggle.setAttribute('aria-expanded', String(next))
    editor.element.hidden = !next
    if (next) editor.focus()
    else toggle.focus({ preventScroll: true })
  }
  toggle.addEventListener('click', () => setExpanded(!expanded))
  editor.element.addEventListener('compositionstart', () => {
    composing = true
  })
  editor.element.addEventListener('compositionend', () => {
    composing = false
  })

  return {
    element,
    readEdits,
    isComposing: () => composing && !element.hidden,
    collapse() {
      if (element.closest('[hidden]') || !expanded) return false
      setExpanded(false)
      return true
    },
    update(next?: readonly ComponentNode[]) {
      if (
        next &&
        (members.length !== next.length || next.some((node, index) => node !== members[index]))
      ) {
        members = next
        fields = next.flatMap((node) => {
          const previous = cache.get(node)
          if (previous) return previous
          const current = readBlockCopyFields(node, options)
          cache.set(node, current)
          return current
        })
        const focused = editor.element.contains(doc.activeElement)
        composing = false
        editor.load(fields, draft)
        if (focused && fields.length) editor.focus()
      }
      element.hidden = !next || !fields.length
      toggle.textContent = text('edit')
      editor.refresh()
      refreshStatus()
    },
  }
}
