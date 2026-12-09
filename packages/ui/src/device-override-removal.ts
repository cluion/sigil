import {
  createId,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveBreakpoint,
  type ResponsiveDevice,
  type ResponsiveStyles,
} from '@cluion/sigil-core'
import { componentDisplayName } from './component-name.js'
import { deviceDeclarations, ownDeviceStyle } from './device-declarations-dialog.js'
import { uiText } from './i18n.js'
import { deviceLabel } from './style-device.js'
import { createStyleChangesPreviewPanel, previewCaptions } from './style-transfer-preview-panel.js'
import { COMPARE_DEVICE_WIDTHS } from './viewport-width.js'

interface OverrideEntry {
  device: ResponsiveBreakpoint
  property: string
  value: string
}

const devices = ['tablet', 'mobile'] as const
const captions = {
  title: ['批次移除裝置覆寫', 'Remove device overrides'],
  pick: ['勾選要移除的覆寫。', 'Select overrides to remove.'],
  pickCompared: ['{scope} · 相符的裝置覆寫。', '{scope} · Matching overrides in this comparison.'],
  review: ['核對要移除的覆寫', 'Review overrides to remove'],
  reversible: ['整批可用一次復原取回。', 'Undo restores all selected overrides in one step.'],
  search: ['搜尋覆寫', 'Search overrides'],
  count: ['已選 {count} 項', '{count} selected'],
  empty: ['找不到符合的覆寫。', 'No matching overrides.'],
  emptyCompared: [
    '目前對照範圍沒有可移除的覆寫。',
    'No stored overrides to remove in this comparison.',
  ],
  back: ['返回對照', 'Back to comparison'],
  backToPick: ['修改勾選', 'Edit selection'],
  preview: ['預覽版面', 'Preview layout'],
  backToReview: ['返回核對', 'Back to review'],
  before: ['移除前', 'Before removal'],
  after: ['移除後', 'After removal'],
  previewChanged: ['頁面已變更，請重新開啟預覽。', 'The page changed. Open the preview again.'],
  previewFailed: ['目前無法顯示移除後的版面。', 'Could not preview the removal.'],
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
  canvasFrame?: HTMLIFrameElement
  device: ResponsiveDevice
  query: string
  scope?: { label: string; includes(node: ComponentNode, entry: OverrideEntry): boolean }
  fieldLabel: (property: string) => string | undefined
  onClose: (removed?: number) => void
  i18n?: I18n
}) {
  const {
    doc,
    engine,
    initial,
    editableNode,
    canvasFrame,
    query,
    scope,
    fieldLabel,
    onClose,
    i18n,
  } = options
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
  const previewMount = doc.createElement('div')
  previewMount.className = 'sigil-style-target-preview sigil-override-removal-preview'
  previewMount.hidden = true
  const footer = doc.createElement('footer')
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  const actions = doc.createElement('div')
  actions.className = 'sigil-comparison-actions'
  const back = doc.createElement('button')
  const showPreview = doc.createElement('button')
  const next = doc.createElement('button')
  back.type = showPreview.type = next.type = 'button'
  showPreview.textContent = text('preview')
  actions.append(back, showPreview, next)
  footer.append(status, actions)
  section.append(header, list, previewMount, footer)

  const checked = new Map<string, OverrideEntry>()
  let latest: ComponentNode | undefined = initial
  let selecting = true
  let applying = false
  let pickerScroll = 0
  let feedback: 'updated' | 'failed' | 'previewChanged' | 'previewFailed' | undefined
  let preview: ReturnType<typeof createStyleChangesPreviewPanel> | undefined
  let previewRoot: ComponentNode | undefined
  let previewWidths: ReadonlyMap<ResponsiveDevice, number> | undefined

  function refreshFooter() {
    status.textContent = text('count').replace('{count}', String(checked.size))
    next.disabled = !checked.size || !latest || applying
    back.textContent = text(preview ? 'backToReview' : selecting ? 'back' : 'backToPick')
    showPreview.hidden = !canvasFrame || selecting || !!preview
    showPreview.disabled = next.disabled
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
          .filter((entry) => scope?.includes(snapshot, entry) ?? true)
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
    hint.textContent =
      selecting && scope
        ? text('pickCompared').replace('{scope}', () => scope.label)
        : text(selecting ? 'pick' : 'reversible')
    label.hidden = !selecting
    const message = !latest ? text('unavailable') : feedback ? text(feedback) : ''
    if (notice.textContent !== message) notice.textContent = message
    notice.hidden = !message
    list.setAttribute('aria-label', title.textContent)
    const rows = entries.map((entry) => makeRow(entry, checked.has(entryKey(entry))))
    if (!rows.length) {
      const empty = doc.createElement('li')
      empty.textContent = text(selecting && scope && !term ? 'emptyCompared' : 'empty')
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
    if (preview) stopPreview(true)
    else if (selecting) onClose()
    else {
      selecting = true
      render()
      list.scrollTop = pickerScroll
      if (!next.disabled) next.focus({ preventScroll: true })
      else title.focus({ preventScroll: true })
    }
  }

  function sync(metadataChanged = false): boolean {
    if (applying) return true
    const current = editableNode()
    const previewChanged = !!preview && (metadataChanged || previewRoot !== engine.getTree())
    if (previewChanged) {
      stopPreview(false)
      feedback = 'previewChanged'
    }
    if (current === latest) {
      if (previewChanged) {
        render()
        ;(showPreview.disabled ? title : showPreview).focus({ preventScroll: true })
      }
      return !!current
    }
    latest = current
    const wasReviewing = !selecting
    let changed = false
    for (const [key, entry] of checked) {
      if (
        current &&
        ownDeviceStyle(current, entry.device)?.[entry.property] === entry.value &&
        (scope?.includes(current, entry) ?? true)
      )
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
    else if (previewChanged)
      (showPreview.disabled ? title : showPreview).focus({ preventScroll: true })
    return !changed && !!current
  }

  function removalStyles(): ResponsiveStyles {
    const styles: ResponsiveStyles = {}
    for (const device of devices) {
      const entries = [...checked.values()].filter((entry) => entry.device === device)
      if (entries.length)
        styles[device] = Object.fromEntries(entries.map(({ property }) => [property, '']))
    }
    return styles
  }

  function setPreviewLayout(active: boolean) {
    section.toggleAttribute('data-previewing', active)
    list.hidden = active
    previewMount.hidden = !active
  }

  function stopPreview(restoreFocus: boolean) {
    if (preview) previewWidths = preview.getCustomWidths()
    preview?.destroy()
    preview = undefined
    previewRoot = undefined
    setPreviewLayout(false)
    refreshFooter()
    if (restoreFocus) showPreview.focus({ preventScroll: true })
  }

  function openPreview() {
    if (!canvasFrame || preview || selecting || !sync() || !latest || !checked.size) return
    const root = engine.getTree()
    const { stylesheets } = engine.toJSON()
    const responsiveStyles = removalStyles()
    const device =
      options.device === 'desktop'
        ? responsiveStyles.tablet
          ? 'tablet'
          : 'mobile'
        : options.device
    previewRoot = root
    feedback = undefined
    setPreviewLayout(true)
    try {
      preview = createStyleChangesPreviewPanel(previewMount, {
        canvasFrame,
        root,
        stylesheets,
        device,
        viewportWidth: options.device === device ? undefined : COMPARE_DEVICE_WIDTHS[device],
        initialPreviewDevice: responsiveStyles[device]
          ? device
          : responsiveStyles.tablet
            ? 'tablet'
            : 'mobile',
        previewDeviceLabel: (item) => deviceLabel(item, i18n),
        applyingDevices: devices.filter((item) => responsiveStyles[item]),
        widthControl: {
          mount: section.closest('dialog') ?? section,
          i18n,
          initialWidths: previewWidths,
        },
        styleLayers: new Map([[initial.id, { responsiveStyles }]]),
        targets: [{ id: initial.id, path: componentDisplayName(latest, { i18n }) }],
        text: (key) => {
          if (key === 'before' || key === 'after') return text(key)
          return uiText(i18n, 'style.bulk_' + key, previewCaptions[key][language])
        },
        onEscape: () => stopPreview(true),
      })
      render()
      preview.focus()
    } catch {
      previewMount.replaceChildren()
      feedback = 'previewFailed'
      stopPreview(true)
      render()
    }
  }

  back.addEventListener('click', cancel)
  showPreview.addEventListener('click', openPreview)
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
    const responsiveStyles = removalStyles()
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
  return { section, title, cancel, sync, destroy: () => stopPreview(false) }
}
