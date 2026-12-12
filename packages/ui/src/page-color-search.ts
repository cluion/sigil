import {
  createId,
  type ComponentNode,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
} from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import { subscribeLocale, uiText } from './i18n.js'
import { pageColorUses, reusableColorKey } from './page-colors.js'

const labels = {
  title: ['搜尋頁面色彩', 'Find page colors'],
  search: ['搜尋色碼或元件名稱', 'Search by color or component'],
  text: ['文字色', 'Text color'],
  background: ['背景色', 'Background color'],
  close: ['關閉', 'Close'],
  none: [
    '找不到相符色彩，試試較短的元件名稱或其他色碼。',
    'No matching colors. Try a shorter component name or another color value.',
  ],
  one: ['1 個色彩', '1 color'],
  count: ['{count} 個色彩', '{count} colors'],
  more: [
    '顯示前 {count} 個色彩，可再縮小搜尋範圍。',
    'Showing the first {count} colors. Narrow your search to see other matches.',
  ],
} as const

const css = `
.sigil-page-color-search {
  --finder-surface:var(--chrome-surface,var(--sigil-color-surface,#fff));
  --finder-text:var(--chrome-text,var(--sigil-color-text,#172033));
  --finder-muted:var(--chrome-muted,var(--sigil-color-muted,#475569));
  --finder-line:var(--sigil-color-border-strong,var(--chrome-line,#94a3b8));
  --finder-hover:var(--chrome-tint,var(--sigil-color-surface-2,#f1f5f9));
  --finder-focus:var(--sigil-color-focus,var(--chrome-accent,#4f46e5));
  box-sizing:border-box;inline-size:min(35rem,calc(100% - 20px));max-block-size:calc(100dvh - 20px);
  padding:0;overflow:hidden;border:1px solid var(--finder-line);border-radius:10px;
  color:var(--finder-text);background:var(--finder-surface);
  box-shadow:0 18px 54px #0f172a40;font:14px/1.45 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-page-color-search[open] {display:flex;flex-direction:column;}
.sigil-page-color-search::backdrop {background:#0f172a70;}
.sigil-theme-dark .sigil-page-color-search {color-scheme:dark;}
.sigil-page-color-search header {display:flex;justify-content:space-between;align-items:center;gap:8px;
  padding:10px 14px;border-bottom:1px solid var(--finder-line);}
.sigil-page-color-search h2 {margin:0;font-size:1.125rem;overflow-wrap:anywhere;}
.sigil-page-color-search label {display:grid;gap:6px;padding:12px 14px 0;font-weight:600;}
.sigil-page-color-search :is(input,button) {box-sizing:border-box;min-block-size:44px;min-inline-size:44px;
  padding:6px 10px;color:inherit;font:inherit;background:var(--finder-surface);
  border:1px solid var(--finder-line);border-radius:6px;}
.sigil-page-color-search input {inline-size:100%;font-size:16px;}
.sigil-page-color-search button {cursor:pointer;}
.sigil-page-color-search :is(input,button):focus-visible {outline:2px solid var(--finder-focus);outline-offset:2px;}
.sigil-page-color-search [role=status] {margin:8px 14px;color:var(--finder-muted);}
.sigil-page-color-results {min-block-size:0;overflow:auto;overscroll-behavior:contain;
  padding:4px 14px 14px;margin:0;list-style:none;display:grid;gap:8px;}
.sigil-page-color-results:empty {display:none;}
.sigil-page-color-results button {inline-size:100%;display:grid;grid-template-columns:32px minmax(0,1fr);
  align-items:center;gap:10px;text-align:start;overflow-wrap:anywhere;}
.sigil-page-color-results button:hover {background:var(--finder-hover);}
.sigil-page-color-search-chip {box-sizing:border-box;block-size:28px;inline-size:32px;
  border:1px solid var(--finder-line);border-radius:5px;
  background:linear-gradient(var(--sigil-search-color),var(--sigil-search-color)),
  conic-gradient(#d8e1ec 25%,#fff 0 50%,#d8e1ec 0 75%,#fff 0) 0 0/8px 8px;}
.sigil-page-color-results small {display:block;color:var(--finder-muted);font-size:.85rem;}
`

const resultLimit = 24
const normalize = (value: string) => value.normalize('NFKC').toLowerCase()

export function createPageColorSearchTrigger(options: {
  doc: Document
  i18n?: I18n
  root(): ComponentNode
  device: ResponsiveDevice
  acceptsColorValue?: (value: string) => boolean
  choose(value: string): void
}) {
  const { doc, i18n } = options
  const button = doc.createElement('button')
  button.type = 'button'
  button.className = 'sigil-btn sigil-btn--ghost sigil-page-color-search-trigger'
  button.setAttribute('aria-haspopup', 'dialog')
  let closeDialog: ((restoreFocus?: boolean) => void) | undefined

  function t(key: keyof typeof labels) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'color.search_' + key, labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }

  button.textContent = t('title')
  button.addEventListener('click', () => {
    if (closeDialog || button.closest('[hidden],[inert]')) return
    const dialog = doc.createElement('dialog')
    const style = doc.createElement('style')
    style.textContent = css
    dialog.className = 'sigil-page-color-search'
    const header = doc.createElement('header')
    const title = doc.createElement('h2')
    title.id = 'sigil-page-color-search-' + createId()
    dialog.setAttribute('aria-labelledby', title.id)
    const dismiss = doc.createElement('button')
    dismiss.type = 'button'
    header.append(title, dismiss)
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    const query = doc.createElement('input')
    query.type = 'search'
    query.autocomplete = 'off'
    query.spellcheck = false
    query.autofocus = true
    label.append(caption, query)
    const status = doc.createElement('p')
    status.setAttribute('role', 'status')
    const list = doc.createElement('ul')
    list.className = 'sigil-page-color-results'
    dialog.append(style, header, label, status, list)

    type Use = {
      value: string
      key: string
      property: 'text' | 'background'
      path: string
      query: string
    }
    let uses: Use[] = []
    let indexedRoot: ComponentNode | undefined

    function indexPage(root: ComponentNode) {
      const keys = new Map<string, string | undefined>()
      const names = new Map<ComponentNode, string>()
      indexedRoot = root
      uses = []
      for (const { source, property, value } of pageColorUses(root, options.device)) {
        if (!keys.has(value)) {
          const key = reusableColorKey(value)
          keys.set(value, key && options.acceptsColorValue?.(value) !== false ? key : undefined)
        }
        const key = keys.get(value)
        if (!key) continue
        const path = []
        const ids = []
        for (let step: typeof source | undefined = source; step; step = step.parent) {
          const { node } = step
          let name = names.get(node)
          if (name === undefined) {
            name = componentDisplayName(node, { i18n, root: node === root })
            names.set(node, name)
          }
          path.push(name)
          ids.push(node.id, node.attributes?.id ?? '')
        }
        const location = path.reverse().join(' › ')
        const role = property === 'color' ? 'text' : 'background'
        uses.push({
          value,
          key,
          property: role,
          path: location,
          query: normalize(
            [value, key, location, ...ids, t(role), labels[role][0], labels[role][1]].join(' '),
          ),
        })
      }
    }

    let results: HTMLButtonElement[] = []
    function render() {
      const root = options.root()
      if (root !== indexedRoot) indexPage(root)
      const words = normalize(query.value).trim().split(/\s+/u).filter(Boolean)
      const seen = new Set<string>()
      const rows = []
      let more = false
      results = []
      for (const { value, key, path, property, query: haystack } of uses) {
        if (seen.has(key) || !words.every((word) => haystack.includes(word))) continue
        if (rows.length === resultLimit) {
          more = true
          break
        }
        seen.add(key)
        const row = doc.createElement('li')
        const pick = doc.createElement('button')
        pick.type = 'button'
        const chip = doc.createElement('span')
        chip.className = 'sigil-page-color-search-chip'
        chip.setAttribute('aria-hidden', 'true')
        chip.style.setProperty('--sigil-search-color', value)
        const description = doc.createElement('span')
        const color = doc.createElement('strong')
        color.textContent = value
        const source = doc.createElement('small')
        source.textContent = `${t(property)} · ${path}`
        description.append(color, source)
        pick.append(chip, description)
        pick.onclick = () => {
          if (options.root() !== indexedRoot) {
            render()
            query.focus({ preventScroll: true })
            return
          }
          close()
          options.choose(value)
        }
        row.append(pick)
        rows.push(row)
        results.push(pick)
      }
      list.replaceChildren(...rows)
      list.scrollTop = 0
      status.textContent = t(
        more ? 'more' : rows.length === 1 ? 'one' : rows.length ? 'count' : 'none',
      ).replace('{count}', String(rows.length))
    }

    function translate() {
      title.textContent = button.textContent = t('title')
      dismiss.textContent = t('close')
      caption.textContent = t('search')
      indexedRoot = undefined
      render()
    }

    function close(restoreFocus = true) {
      if (closeDialog !== close) return
      closeDialog = undefined
      stopLocale()
      if (dialog.open) dialog.close()
      dialog.remove()
      if (restoreFocus && button.isConnected && !button.closest('[hidden],[inert]'))
        button.focus({ preventScroll: true })
    }

    const stopLocale = subscribeLocale(i18n, translate)
    closeDialog = close
    dismiss.onclick = () => close()
    dialog.onclose = () => close()
    dialog.oncancel = (event) => {
      event.preventDefault()
      close()
    }
    query.oninput = (event) => {
      if (!(event as InputEvent).isComposing) render()
    }
    query.addEventListener('compositionend', render)
    dialog.onkeydown = (event) => {
      if (event.isComposing || event.keyCode === 229) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        close()
        return
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Enter') return
      if (event.key === 'Enter' && event.target !== query) return
      const position = results.findIndex((result) => result === event.target)
      if (position === -1 && event.target !== query) return
      const next =
        event.key === 'ArrowUp' ? (results[position - 1] ?? query) : results[position + 1]
      if (!next) return
      event.preventDefault()
      if (event.key === 'Enter' && results.length === 1) next.click()
      else next.focus()
    }
    const host = button.closest('.sigil-app, .sigil-sdk') ?? doc.body
    host.append(dialog)
    try {
      translate()
      dialog.showModal()
      query.focus({ preventScroll: true })
    } catch (error) {
      close()
      throw error
    }
  })

  return {
    button,
    isOpen: () => !!closeDialog,
    refresh() {
      button.textContent = t('title')
    },
    close() {
      closeDialog?.(false)
    },
  }
}
