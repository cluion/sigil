import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import {
  readTextClipping,
  type ClippingAmounts,
  type ClippingCause,
} from './device-compare-clipping.js'
import { formSettingsStyles } from './form-settings-styles.js'
import { subscribeLocale, uiText } from './i18n.js'
import { previewElementText, previewSectionAvailable } from './preview-sections.js'

const pageSize = 16
const axes = ['horizontal', 'vertical'] as const
export type PreviewClippingOptions = { compare: boolean; changedOnly: boolean }

const copy = {
  title: ['檢查文字裁切', 'Review clipped text'],
  close: ['關閉', 'Close'],
  refresh: ['重新量測', 'Measure again'],
  empty: ['目前未發現可量測的文字裁切。', 'No measurable text clipping found.'],
  unavailable: ['目前無法量測預覽。', 'The preview is unavailable for measurement.'],
  stale: [
    '無法再定位此元件。已重新量測。',
    'This element could not be located. The preview was measured again.',
  ],
  one: ['發現 1 處可能的裁切。', '1 possible clipping location.'],
  total: ['發現 {count} 處可能的裁切。', '{count} possible clipping locations.'],
  range: ['顯示第 {from}–{to} 筆，共 {count} 筆。', 'Showing {from}–{to} of {count} locations.'],
  horizontal: ['橫向約 {px} px', 'Horizontal · {px} px'],
  vertical: ['縱向約 {px} px', 'Vertical · {px} px'],
  compare: ['比較原始間距', 'Compare original spacing'],
  changedOnly: ['只看新增或加重的裁切', 'Only show added or worsened clipping'],
  unchanged: ['目前沒有新增或加重的裁切。', 'No added or worsened clipping.'],
  originalUnavailable: [
    '目前無法量測原始間距。',
    'Original spacing is unavailable for measurement.',
  ],
  added: ['測試後新增', 'Added by spacing'],
  worsened: ['測試後加重', 'Worsened by spacing'],
  existing: ['原先已有裁切', 'Existing clipping'],
  previous: ['上一批', 'Previous results'],
  next: ['下一批', 'Next results'],
  locate: ['在畫布定位', 'Locate on canvas'],
  edit: ['編輯', 'Edit'],
  editTarget: ['編輯 {name}', 'Edit {name}'],
  cleared: ['剛編輯的元件已不在裁切清單中。', 'The edited element is no longer listed as clipped.'],
  remains: ['剛編輯的元件仍有可量測的裁切。', 'The edited element still has measurable clipping.'],
} as const

const styles =
  formSettingsStyles +
  `
.sigil-text-clipping-dialog[open] {display:grid;gap:10px;}
.sigil-text-clipping-dialog header {display:flex;align-items:center;flex-wrap:wrap;justify-content:space-between;gap:8px;}
.sigil-text-clipping-options {display:flex;align-items:center;flex-wrap:wrap;column-gap:12px;}
.sigil-text-clipping-options input {margin:0;}
.sigil-text-clipping-dialog .sigil-text-clipping-options [hidden] {display:none;}
.sigil-text-clipping-dialog ol {display:grid;gap:6px;list-style:none;padding:2px;margin:0;max-block-size:min(44dvh,360px);overflow:auto;}
.sigil-text-clipping-dialog li {display:flex;gap:6px;}
.sigil-text-clipping-dialog li button:first-child {display:grid;gap:2px;flex:1;text-align:start;overflow-wrap:anywhere;}
.sigil-text-clipping-dialog li button {cursor:pointer;}
.sigil-text-clipping-dialog small {color:var(--sigil-color-muted,var(--chrome-muted,#475569));}
.sigil-text-clipping-dialog [hidden] {display:none;}
`

export function openPreviewTextClippingDialog(options: {
  frame: HTMLIFrameElement
  trigger: HTMLButtonElement
  i18n?: I18n
  editedId?: string
  initial: PreviewClippingOptions
  edit?: { canEdit(target: Element): boolean; open(target: Element, cause: ClippingCause): boolean }
  withOriginalSpacing<T>(read: () => T): T | undefined
  onLocate(target: Element): boolean
  onClose(settings: PreviewClippingOptions): void
}) {
  const { frame, trigger, i18n, edit, editedId } = options
  const doc = trigger.ownerDocument
  const mount = trigger.closest('.sigil-app,.sigil-sdk') ?? doc.body
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-form-settings-dialog sigil-text-clipping-dialog'
  const style = doc.createElement('style')
  style.textContent = styles
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-preview-clipping-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  const close = doc.createElement('button')
  close.type = 'button'
  header.append(title, close)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  status.tabIndex = -1
  const list = doc.createElement('ol')
  list.id = title.id + '-results'
  list.setAttribute('role', 'list')
  const controls = doc.createElement('div')
  controls.className = 'sigil-text-clipping-options'
  const compareLabel = doc.createElement('label')
  const compare = doc.createElement('input')
  const compareText = doc.createElement('span')
  compareLabel.append(compare, compareText)
  const changedLabel = doc.createElement('label')
  const changedOnly = doc.createElement('input')
  const changedText = doc.createElement('span')
  changedLabel.append(changedOnly, changedText)
  for (const control of [compare, changedOnly]) {
    control.type = 'checkbox'
    control.setAttribute('aria-controls', list.id)
  }
  compare.checked = options.initial.compare
  changedOnly.checked = options.initial.changedOnly
  controls.append(compareLabel, changedLabel)
  const footer = doc.createElement('footer')
  const previous = doc.createElement('button')
  const next = doc.createElement('button')
  const refresh = doc.createElement('button')
  previous.type = next.type = refresh.type = 'button'
  for (const button of [previous, next, refresh]) button.setAttribute('aria-controls', list.id)
  footer.append(previous, next, refresh)
  dialog.append(style, header, controls, status, list, footer)
  let closed = false
  let offset = 0
  let stale = false

  function t(key: keyof typeof copy) {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    return uiText(i18n, 'preview_clipping.' + key, copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }

  function measure() {
    const source = frame.contentDocument
    if (!source) return
    const elements = new Map<string, Element>()
    for (const element of source.body?.querySelectorAll('[data-sigil-id]') ?? []) {
      const id = element.getAttribute('data-sigil-id')
      if (id && !elements.has(id)) elements.set(id, element)
    }
    const report = readTextClipping(source, elements)
    if (!report) return
    const baseline = compare.checked
      ? options.withOriginalSpacing(() => readTextClipping(source, elements))
      : undefined
    const original = baseline && new Map(baseline.targets.map(({ id, clipping }) => [id, clipping]))
    const concealed = new Map<Element, boolean>()
    const entries = report.targets.flatMap(({ id, cause, clipping }) => {
      const target = elements.get(id)
      return target && previewSectionAvailable(target, concealed)
        ? [{ id, target, cause, clipping }]
        : []
    })
    return { entries, original }
  }
  let measurement = measure()

  function change(original: ClippingAmounts | undefined, clipping: ClippingAmounts) {
    if (!original) return 'added'
    return axes.some((axis) => (clipping[axis] ?? 0) - (original[axis] ?? 0) >= 1)
      ? 'worsened'
      : 'existing'
  }

  function render() {
    title.textContent = t('title')
    close.textContent = t('close')
    refresh.textContent = t('refresh')
    previous.textContent = t('previous')
    next.textContent = t('next')
    compareText.textContent = t('compare')
    changedText.textContent = t('changedOnly')
    const original = measurement?.original
    changedLabel.hidden = !compare.checked
    changedOnly.disabled = !original
    const filtered = !!original && changedOnly.checked
    const entries = measurement?.entries
    const shown = filtered
      ? entries?.filter(({ id, clipping }) => change(original.get(id), clipping) !== 'existing')
      : entries
    const count = shown?.length ?? 0
    const end = Math.min(offset + pageSize, count)
    const empty = filtered ? 'unchanged' : 'empty'
    const message = !entries
      ? t('unavailable')
      : t(count === 0 ? empty : count === 1 ? 'one' : count > pageSize ? 'range' : 'total')
    status.textContent =
      (stale ? t('stale') + ' ' : '') +
      (editedId && entries
        ? t(entries.some(({ id }) => id === editedId) ? 'remains' : 'cleared') + ' '
        : '') +
      (entries && compare.checked && !original ? t('originalUnavailable') + ' ' : '') +
      message
        .replace('{from}', String(offset + 1))
        .replace('{to}', String(end))
        .replace('{count}', String(count))
    list.hidden = !count
    previous.hidden = next.hidden = count <= pageSize
    previous.disabled = offset === 0
    next.disabled = end >= count
    const rows =
      shown?.slice(offset, end).map(({ id, target, cause, clipping }) => {
        const row = doc.createElement('li')
        const button = doc.createElement('button')
        button.type = 'button'
        const caption = doc.createElement('strong')
        caption.textContent =
          previewElementText(target).slice(0, 120) || target.getAttribute('data-sigil-id')
        const amount = doc.createElement('small')
        const baseline = original?.get(id)
        const amounts = axes.flatMap((axis) => {
          const before = baseline?.[axis]
          const after = clipping[axis]
          if (before == null && after == null) return []
          const px = Math.ceil(after ?? 0)
          return [
            t(axis).replace('{px}', original ? `${Math.ceil(before ?? 0)} → ${px}` : String(px)),
          ]
        })
        amount.textContent = amounts.join(' · ')
        const classification = original ? t(change(baseline, clipping)) : undefined
        button.setAttribute(
          'aria-label',
          [caption.textContent, classification, amount.textContent, t('locate')]
            .filter(Boolean)
            .join(' · '),
        )
        button.append(caption)
        if (classification) {
          const label = doc.createElement('small')
          label.textContent = classification
          button.append(label)
        }
        button.append(amount)
        button.addEventListener('click', () => act(target, () => options.onLocate(target)))
        row.append(button)
        if (edit?.canEdit(target)) {
          const editButton = doc.createElement('button')
          editButton.type = 'button'
          editButton.textContent = t('edit')
          editButton.setAttribute(
            'aria-label',
            t('editTarget').replace('{name}', () => caption.textContent ?? ''),
          )
          editButton.addEventListener('click', () => {
            if (edit.canEdit(target)) act(target, () => edit.open(target, cause))
            else update(true)
          })
          row.append(editButton)
        }
        return row
      }) ?? []
    list.replaceChildren(...rows)
    list.scrollTop = 0
  }

  function act(target: Element, action: () => boolean) {
    if (target.ownerDocument !== frame.contentDocument || !previewSectionAvailable(target)) {
      update(true)
      return
    }
    finish(false)
    if (!action()) focusTrigger()
  }

  function measureAgain(changed = false) {
    measurement = measure()
    offset = 0
    stale = changed
    render()
  }
  function update(changed = false) {
    measureAgain(changed)
    refresh.focus({ preventScroll: true })
  }
  function page(direction: -1 | 1) {
    offset += direction * pageSize
    render()
    list.querySelector('button')?.focus({ preventScroll: true })
  }
  function focusTrigger() {
    if (trigger.isConnected && !trigger.closest('[hidden],[inert]'))
      trigger.focus({ preventScroll: true })
  }
  const stopLocale = subscribeLocale(i18n, render)
  function finish(restoreFocus = true) {
    if (closed) return
    closed = true
    stopLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    if (restoreFocus) focusTrigger()
    options.onClose({ compare: compare.checked, changedOnly: changedOnly.checked })
  }
  close.addEventListener('click', () => finish())
  compare.addEventListener('change', () => {
    if (!compare.checked) changedOnly.checked = false
    measureAgain()
  })
  changedOnly.addEventListener('change', () => {
    offset = 0
    render()
  })
  refresh.addEventListener('click', () => update())
  previous.addEventListener('click', () => page(-1))
  next.addEventListener('click', () => page(1))
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    finish()
  })
  dialog.addEventListener('close', () => finish())
  render()
  mount.append(dialog)
  try {
    dialog.showModal()
  } catch (error) {
    finish(false)
    throw error
  }
  ;(editedId ? status : close).focus({ preventScroll: true })
  return { close: finish }
}
