import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { MAX_VIEWPORT_PRESET_NAME_LENGTH } from './viewport-preset-names.js'
import {
  MAX_VIEWPORT_SIZE_SHORTCUTS,
  viewportSizeKey,
  type ViewportSize,
  type ViewportSizeShortcut,
  type ViewportSizeShortcutStore,
} from './viewport-size-shortcuts.js'

const copy = {
  title: ['常用預覽尺寸', 'Saved viewport sizes'],
  enterSize: [
    '輸入寬度與高度後，即可儲存尺寸。',
    'Enter a width and height to save a viewport size.',
  ],
  review: ['巡覽常用尺寸', 'Review saved sizes'],
  add: ['儲存 {size}', 'Save {size}'],
  manage: ['管理', 'Manage'],
  name: ['尺寸名稱（選填）', 'Size name (optional)'],
  save: ['儲存尺寸', 'Save size'],
  rename: ['儲存名稱', 'Save name'],
  remove: ['移除尺寸', 'Remove size'],
  cancel: ['取消命名', 'Cancel naming'],
  saved: ['已儲存 {size}。', 'Saved {size}.'],
  removed: ['已移除 {size}。', 'Removed {size}.'],
  session: ['這項變更只保留到編輯器關閉。', 'This change lasts until the editor closes.'],
  duplicate: ['這組尺寸已儲存。', 'This viewport size is already saved.'],
  limit: ['最多儲存 {n} 組預覽尺寸。', 'Save up to {n} viewport sizes.'],
  invalid: ['請輸入 {n} 字以內的名稱。', 'Enter a name up to {n} characters.'],
  changed: ['這組尺寸已變更。請重新選取。', 'This size changed. Select it again.'],
} as const

const styles = `
.sigil-viewport-sizes {margin-block:10px;border:1px solid var(--vw-line);border-radius:8px;}
.sigil-viewport-sizes summary {box-sizing:border-box;display:list-item;align-content:center;min-block-size:44px;padding:4px 8px;cursor:pointer;font-weight:650;overflow-wrap:anywhere;}
.sigil-viewport-sizes summary:focus-visible {outline:2px solid var(--sigil-color-focus,var(--vw-accent));outline-offset:-2px;}
.sigil-viewport-sizes-content {display:grid;gap:6px;min-inline-size:0;padding:0 8px 8px;}
.sigil-viewport-sizes-content ul:not([hidden]) {display:grid;gap:5px;list-style:none;margin:0;padding:2px;max-block-size:11rem;overflow:auto;overscroll-behavior:contain;scroll-padding:2px;}
.sigil-viewport-sizes-content li {display:grid;grid-template-columns:minmax(0,1fr) auto;gap:5px;min-inline-size:0;}
.sigil-viewport-sizes-content li > button:first-child {min-inline-size:0;display:grid;align-content:center;text-align:start;padding-inline:8px;}
.sigil-viewport-sizes-content li button span {font-size:.86em;color:var(--vw-muted);}
.sigil-viewport-sizes-content li button[aria-pressed=true] {border-color:var(--vw-accent);box-shadow:inset 0 0 0 1px var(--vw-accent);}
.sigil-viewport-sizes-content button:disabled {opacity:.55;cursor:default;}
.sigil-viewport-sizes-edit {display:grid;gap:4px;}
.sigil-viewport-sizes-edit[hidden] {display:none;}
.sigil-viewport-sizes-actions {display:flex;flex-wrap:wrap;gap:5px;}
`

type Editor = { kind: 'add'; size: ViewportSize } | { kind: 'rename'; size: ViewportSizeShortcut }
type Notice = { key: keyof typeof copy; size?: ViewportSize; session?: boolean }

export function createViewportSizeShortcutsControl(options: {
  doc: Document
  i18n?: I18n
  store: ViewportSizeShortcutStore
  readDraft(): ViewportSize | undefined
  readCurrent(): ViewportSize | undefined
  choose(size: ViewportSize): void
  review?(sizes: readonly ViewportSizeShortcut[], current: ViewportSize | undefined): void
}) {
  const { doc, i18n, store } = options
  const element = doc.createElement('details')
  element.className = 'sigil-viewport-sizes'
  element.open = !!store.list().length
  const style = doc.createElement('style')
  style.textContent = styles
  const summary = doc.createElement('summary')
  const body = doc.createElement('div')
  body.className = 'sigil-viewport-sizes-content'
  const list = doc.createElement('ul')
  const review = button(() => {
    const saved = store.list()
    if (saved.length > 1 && !editing) options.review?.(saved, options.readCurrent())
  })
  const hint = doc.createElement('p')
  const add = button(() => {
    const size = options.readDraft()
    if (size) begin({ kind: 'add', size })
  })
  const feedback = doc.createElement('p')
  feedback.setAttribute('aria-live', 'polite')
  const editor = doc.createElement('div')
  editor.className = 'sigil-viewport-sizes-edit'
  editor.hidden = true
  const context = doc.createElement('p')
  context.id = `sigil-viewport-size-name-${createId()}`
  const label = doc.createElement('label')
  const caption = doc.createElement('span')
  const name = doc.createElement('input')
  name.type = 'text'
  name.autocomplete = 'off'
  name.setAttribute('aria-describedby', context.id)
  label.append(caption, name)
  const actions = doc.createElement('div')
  actions.className = 'sigil-viewport-sizes-actions'
  const save = button(() => commit(false))
  const remove = button(() => commit(true))
  const cancel = button(cancelEdit)
  actions.append(save, cancel, remove)
  editor.append(context, label, actions)
  body.append(list, review, hint, add, editor, feedback)
  element.append(summary, style, body)
  let editing: Editor | undefined
  let notice: Notice | undefined
  let controls = new Map<string, { choose: HTMLButtonElement; manage: HTMLButtonElement }>()

  function button(action: () => void) {
    const item = doc.createElement('button')
    item.type = 'button'
    item.addEventListener('click', action)
    return item
  }
  function t(key: keyof typeof copy) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, `viewport_size.${key}`, copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  const describe = ({ width, height }: ViewportSize) => `${width} × ${height} px`
  function say(message: Notice) {
    return (
      t(message.key)
        .replace('{size}', message.size ? describe(message.size) : '')
        .replace(
          '{n}',
          String(
            message.key === 'invalid'
              ? MAX_VIEWPORT_PRESET_NAME_LENGTH
              : MAX_VIEWPORT_SIZE_SHORTCUTS,
          ),
        ) + (message.session ? ` ${t('session')}` : '')
    )
  }
  function render() {
    const active = doc.activeElement
    const lastFocus = Array.from(controls).find(
      ([, row]) => active === row.choose || active === row.manage,
    )
    const saved = store.list()
    const size = options.readDraft()
    const current = options.readCurrent()
    const currentKey = current && viewportSizeKey(current)
    controls = new Map()
    summary.textContent = t('title')
    review.textContent = t('review')
    review.hidden = !options.review || saved.length < 2 || !!editing
    list.hidden = !saved.length
    list.replaceChildren(
      ...saved.map((item) => {
        const id = viewportSizeKey(item)
        const description = describe(item)
        const label = item.name ? `${item.name} · ${description}` : description
        const row = doc.createElement('li')
        const choose = button(() => options.choose(item))
        choose.setAttribute('aria-pressed', String(id === currentKey))
        choose.setAttribute('aria-label', label)
        const heading = doc.createElement('strong')
        heading.textContent = item.name || description
        choose.append(heading)
        if (item.name) {
          const detail = doc.createElement('span')
          detail.textContent = description
          choose.append(detail)
        }
        const manage = button(() => begin({ kind: 'rename', size: item }))
        manage.textContent = t('manage')
        manage.setAttribute('aria-label', `${t('manage')} · ${label}`)
        row.append(choose, manage)
        controls.set(id, { choose, manage })
        return row
      }),
    )
    hint.textContent = t('enterSize')
    hint.hidden = !!size || !!editing
    add.textContent = size ? t('add').replace('{size}', describe(size)) : ''
    add.hidden =
      !size || !!editing || saved.some((item) => viewportSizeKey(item) === viewportSizeKey(size))
    editor.hidden = !editing
    if (editing) {
      context.textContent = describe(editing.size)
      caption.textContent = t('name')
      save.textContent = t(editing.kind === 'add' ? 'save' : 'rename')
      remove.textContent = t('remove')
      remove.hidden = editing.kind === 'add'
      cancel.textContent = t('cancel')
      name.setAttribute('aria-invalid', String(notice?.key === 'invalid'))
    }
    const message = notice ? say(notice) : ''
    if (feedback.textContent !== message) feedback.textContent = message
    if (lastFocus) {
      const [id, previous] = lastFocus
      const next = controls.get(id)
      ;(next?.[active === previous.manage ? 'manage' : 'choose'] ?? summary).focus({
        preventScroll: true,
      })
    }
  }

  function begin(action: Editor) {
    editing = action
    notice = undefined
    name.value = action.kind === 'rename' ? action.size.name : ''
    render()
    name.focus()
    name.select()
  }
  function cancelEdit() {
    const action = editing
    if (!action) return
    editing = undefined
    notice = undefined
    render()
    const focus =
      action.kind === 'rename'
        ? controls.get(viewportSizeKey(action.size))?.manage
        : !add.hidden
          ? add
          : undefined
    ;(focus ?? summary).focus()
  }
  function commit(deleting: boolean) {
    const action = editing
    if (!action || (deleting && action.kind === 'add')) return
    const result =
      action.kind === 'add'
        ? store.add(action.size, name.value)
        : deleting
          ? store.remove(action.size)
          : store.rename(action.size, name.value)
    if (result.status === 'saved') {
      editing = undefined
      notice = {
        key: deleting ? 'removed' : 'saved',
        size: action.size,
        session: !result.persisted,
      }
      render()
      const focus = controls.get(viewportSizeKey(action.size))?.choose
      ;(focus ?? (!add.hidden ? add : summary)).focus()
    } else {
      if (result.status === 'changed' || result.status === 'duplicate') editing = undefined
      notice = { key: result.status }
      render()
      ;(editing ? name : summary).focus()
    }
  }
  name.addEventListener('input', () => {
    if (!notice) return
    notice = undefined
    name.removeAttribute('aria-invalid')
    feedback.textContent = ''
  })
  editor.addEventListener('keydown', (event) => {
    if (event.isComposing || event.keyCode === 229) return
    if (event.key === 'Escape' || (event.key === 'Enter' && event.target === name)) {
      event.preventDefault()
      if (event.key === 'Escape') cancelEdit()
      else commit(false)
    }
  })
  return { element, render }
}
