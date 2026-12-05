import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveBreakpoint,
  type ResponsiveStyles,
} from '@cluion/sigil-core'
import { deviceDeclarations, ownDeviceStyle } from './device-declarations-dialog.js'
import { uiText } from './i18n.js'
import { deviceLabel } from './style-device.js'

interface OverrideEntry {
  device: ResponsiveBreakpoint
  property: string
  value: string
}

const devices = ['tablet', 'mobile'] as const
const captions = {
  title: ['批次移除裝置覆寫', 'Remove device overrides'],
  pick: ['勾選要移除的覆寫。', 'Select overrides to remove.'],
  review: ['核對要移除的覆寫', 'Review overrides to remove'],
  reversible: ['整批可用一次復原取回。', 'Undo restores all selected overrides in one step.'],
  search: ['搜尋覆寫', 'Search overrides'],
  count: ['已選 {count} 項', '{count} selected'],
  empty: ['找不到符合的覆寫。', 'No matching overrides.'],
  back: ['返回對照', 'Back to comparison'],
  backToPick: ['修改勾選', 'Edit selection'],
  remove: ['移除所選', 'Remove selected'],
  updated: [
    '已取消值有變動的勾選，請重新核對。',
    'Overrides changed. Review the updated selection.',
  ],
  unavailable: ['目前無法修改此元件的覆寫。', 'Overrides for this component are unavailable.'],
  failed: [
    '未能移除覆寫，請核對後再試。',
    'Could not remove the overrides. Review them and try again.',
  ],
} as const

function entryKey({ device, property }: OverrideEntry): string {
  return `${device}:${property}`
}

function searchable(text: string): string {
  return text.normalize('NFKC').trim().toLowerCase()
}

export function createDeviceOverrideRemoval(options: {
  doc: Document
  engine: Engine
  initial: ComponentNode
  editableNode: () => ComponentNode | undefined
  query: string
  fieldLabel: (property: string) => string | undefined
  onClose: (removed?: number) => void
  i18n?: I18n
}) {
  const { doc, engine, initial, editableNode, query, fieldLabel, onClose, i18n } = options
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  const language = /^en(?:-|$)/i.test(locale) ? 1 : 0
  function text(key: keyof typeof captions) {
    return uiText(i18n, `style.override_removal_${key}`, captions[key][language])
  }

  const section = doc.createElement('section')
  section.className = 'sigil-device-override-removal'
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = `sigil-override-removal-${createId()}`
  title.tabIndex = -1
  const hint = doc.createElement('p')
  const label = doc.createElement('label')
  const search = doc.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  search.spellcheck = false
  search.value = query
  label.append(text('search'), search)
  const notice = doc.createElement('p')
  notice.setAttribute('role', 'alert')
  header.append(title, hint, label, notice)
  const list = doc.createElement('ul')
  list.setAttribute('role', 'list')
  const footer = doc.createElement('footer')
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const actions = doc.createElement('div')
  actions.className = 'sigil-comparison-actions'
  const back = doc.createElement('button')
  const next = doc.createElement('button')
  back.type = next.type = 'button'
  actions.append(back, next)
  footer.append(status, actions)
  section.append(header, list, footer)

  const checked = new Map<string, OverrideEntry>()
  let latest: ComponentNode | undefined = initial
  let selecting = true
  let applying = false
  let pickerScroll = 0
  let feedback: 'updated' | 'failed' | undefined

  function refreshFooter() {
    status.textContent = text('count').replace('{count}', String(checked.size))
    next.disabled = !checked.size || !latest || applying
    back.textContent = text(selecting ? 'back' : 'backToPick')
    next.textContent = text(selecting ? 'review' : 'remove')
    next.classList.toggle('sigil-override-remove-confirm', !selecting)
  }

  function makeRow(entry: OverrideEntry, selected: boolean) {
    const row = doc.createElement('li')
    const name = doc.createElement('strong')
    name.textContent = entry.property
    const device = doc.createElement('small')
    device.textContent = deviceLabel(entry.device, i18n)
    const value = doc.createElement('code')
    value.textContent = entry.value
    const details = doc.createElement('span')
    details.className = 'sigil-override-removal-value'
    details.append(name, device, value)
    if (selecting) {
      const key = entryKey(entry)
      const choice = doc.createElement('label')
      choice.className = 'sigil-override-removal-choice'
      const input = doc.createElement('input')
      input.type = 'checkbox'
      input.dataset.entry = key
      input.checked = selected
      input.disabled = !latest
      input.addEventListener('change', () => {
        if (input.checked) checked.set(key, entry)
        else checked.delete(key)
        refreshFooter()
      })
      choice.append(input, details)
      row.append(choice)
    } else row.append(details)
    return row
  }

  function render(): void {
    const active = doc.activeElement
    const activeEntry =
      active instanceof HTMLInputElement && list.contains(active) ? active.dataset.entry : undefined
    const scrollTop = list.scrollTop
    const snapshot = latest ?? initial
    const term = searchable(search.value)
    const entries = selecting
      ? devices
          .flatMap((device) =>
            deviceDeclarations(snapshot, device).map(([property, value]) => ({
              device,
              property,
              value,
            })),
          )
          .filter(
            (entry) =>
              !term ||
              [
                entry.property,
                entry.value,
                fieldLabel(entry.property),
                deviceLabel(entry.device, i18n),
              ].some((value) => value !== undefined && searchable(value).includes(term)),
          )
      : [...checked.values()]
    title.textContent = text(selecting ? 'title' : 'review')
    hint.textContent = text(selecting ? 'pick' : 'reversible')
    label.hidden = !selecting
    const message = !latest ? text('unavailable') : feedback ? text(feedback) : ''
    if (notice.textContent !== message) notice.textContent = message
    notice.hidden = !message
    list.setAttribute('aria-label', title.textContent)
    const rows = entries.map((entry) => makeRow(entry, checked.has(entryKey(entry))))
    if (!rows.length) {
      const empty = doc.createElement('li')
      empty.textContent = text('empty')
      rows.push(empty)
    }
    list.replaceChildren(...rows)
    list.scrollTop = scrollTop
    if (activeEntry) {
      const nextFocus = [...list.querySelectorAll<HTMLInputElement>('input')].find(
        (input) => input.dataset.entry === activeEntry && !input.disabled,
      )
      ;(nextFocus ?? search).focus({ preventScroll: true })
    }
    refreshFooter()
  }

  function cancel(): void {
    if (selecting) onClose()
    else {
      selecting = true
      render()
      list.scrollTop = pickerScroll
      if (!next.disabled) next.focus({ preventScroll: true })
      else title.focus({ preventScroll: true })
    }
  }

  function sync(): boolean {
    if (applying) return true
    const current = editableNode()
    if (current === latest) return !!current
    latest = current
    const wasReviewing = !selecting
    let changed = false
    for (const [key, entry] of checked) {
      if (current && ownDeviceStyle(current, entry.device)?.[entry.property] === entry.value)
        continue
      checked.delete(key)
      changed = true
    }
    if (changed) {
      feedback = 'updated'
      selecting = true
    }
    render()
    if (changed && wasReviewing) title.focus({ preventScroll: true })
    return !changed && !!current
  }

  back.addEventListener('click', cancel)
  function filter() {
    render()
    list.scrollTop = 0
  }
  search.addEventListener('input', filter)
  search.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !search.value || event.isComposing || event.keyCode === 229)
      return
    event.preventDefault()
    event.stopPropagation()
    search.value = ''
    filter()
  })
  next.addEventListener('click', () => {
    if (applying || !sync() || !checked.size) return
    if (selecting) {
      pickerScroll = list.scrollTop
      selecting = false
      feedback = undefined
      render()
      list.scrollTop = 0
      title.focus({ preventScroll: true })
      return
    }
    const reviewed = [...checked.values()]
    const responsiveStyles: ResponsiveStyles = {}
    for (const device of devices) {
      const entries = reviewed.filter((entry) => entry.device === device)
      if (entries.length)
        responsiveStyles[device] = Object.fromEntries(entries.map(({ property }) => [property, '']))
    }
    applying = true
    try {
      engine.update(initial.id, { responsiveStyles })
    } catch {
      feedback = 'failed'
    } finally {
      applying = false
    }
    const after = editableNode()
    if (
      after &&
      reviewed.every(({ device, property }) => !ownDeviceStyle(after, device)?.[property])
    ) {
      onClose(reviewed.length)
    } else if (sync()) {
      feedback = 'failed'
      render()
    }
  })
  render()
  return { section, title, cancel, sync }
}
