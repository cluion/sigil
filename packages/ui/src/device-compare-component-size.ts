import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import type { CompareComponentSize } from './device-compare-frame.js'
import { subscribeLocale, uiText } from './i18n.js'

interface SizeRow {
  pane: string
  viewport: string
  size: CompareComponentSize
}

const labels = {
  title: ['比較元件尺寸', 'Compare component size'],
  close: ['關閉', 'Close'],
  preview: ['預覽欄', 'Preview'],
  width: ['寬', 'Width'],
  height: ['高', 'Height'],
  difference: ['差值', 'Difference'],
  difference_direction: ['第二欄 − 第一欄', 'Second − first'],
  hidden: ['在此寬度隱藏', 'Hidden at this width'],
  collapsed: ['位於收合區塊', 'In a collapsed section'],
  no_box: ['元件本身沒有外框', 'Component has no box'],
  unavailable: ['無法量測', 'Unavailable'],
  unit_note: ['使用預覽內的 CSS px 量測外框。', 'Outer bounds in preview CSS px.'],
} as const

const css = `
.sigil-compare-component-size {
  box-sizing:border-box;position:fixed;inset:0 auto 0 var(--dc-center,50%);transform:translateX(-50%);margin:auto 0;
  inline-size:min(30rem,calc(100% - 1.5rem),var(--dc-host,100%));max-inline-size:100%;max-block-size:calc(100dvh - 1.5rem);
  overflow:auto;overscroll-behavior:contain;padding:12px;border:1px solid var(--dc-line);border-radius:10px;
  background:var(--dc-bg);color:var(--dc-text);font:inherit;box-shadow:0 16px 48px #0f172a45;
}
.sigil-compare-component-size::backdrop {background:#0f172a70;}
.sigil-compare-component-size header {display:flex;align-items:center;justify-content:space-between;gap:8px;}
.sigil-compare-component-size h2 {margin:0;font-size:1.125rem;line-height:1.2;overflow-wrap:anywhere;}
.sigil-compare-component-size .sigil-compare-size-name {margin:4px 0 12px;overflow-wrap:anywhere;}
.sigil-compare-component-size header button {flex:none;}
.sigil-compare-component-size table {border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums;}
.sigil-compare-component-size :is(th,td) {padding:8px 6px;text-align:start;border-block-end:1px solid var(--dc-line);}
.sigil-compare-component-size thead th {background:var(--dc-well);}
.sigil-compare-component-size :is(thead th:not(:first-child),td:not([colspan])) {text-align:end;}
.sigil-compare-component-size th small {display:block;color:var(--dc-muted);font-size:.875em;font-weight:400;}
.sigil-compare-component-size td {white-space:nowrap;}
.sigil-compare-component-size td[colspan] {text-align:start;white-space:normal;color:var(--dc-muted);}
.sigil-compare-component-size .sigil-compare-size-note {margin:8px 0 0;color:var(--dc-muted);font-size:.875em;}
`

export function openCompareComponentSize(options: {
  mount: HTMLElement
  i18n?: I18n
  name: string
  read(): readonly SizeRow[]
  onClose(): void
}): { close(): void } {
  const { mount, i18n } = options
  const doc = mount.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-compare-component-size'
  const style = doc.createElement('style')
  style.textContent = css
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-compare-size-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  dialog.setAttribute('aria-modal', 'true')
  const dismiss = doc.createElement('button')
  dismiss.type = 'button'
  header.append(title, dismiss)
  const name = doc.createElement('p')
  name.className = 'sigil-compare-size-name'
  name.textContent = options.name
  const table = doc.createElement('table')
  const headings = table.createTHead().insertRow()
  const body = table.createTBody()
  const note = doc.createElement('p')
  note.className = 'sigil-compare-size-note'
  dialog.append(style, header, name, table, note)

  function render(): void {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const english = /^en(?:-|$)/i.test(locale)
    const t = (key: keyof typeof labels) =>
      uiText(i18n, 'device_compare.component_size_' + key, labels[key][english ? 1 : 0])
    const decimal = new Intl.NumberFormat(english ? 'en' : 'zh-TW', {
      maximumFractionDigits: 1,
      useGrouping: false,
    })
    const signed = new Intl.NumberFormat(english ? 'en' : 'zh-TW', {
      maximumFractionDigits: 1,
      useGrouping: false,
      signDisplay: 'exceptZero',
    })
    title.textContent = t('title')
    dismiss.textContent = t('close')
    note.textContent = t('unit_note')
    headings.replaceChildren(
      ...(['preview', 'width', 'height'] as const).map((label) => {
        const th = doc.createElement('th')
        th.scope = 'col'
        th.textContent = t(label)
        return th
      }),
    )
    body.replaceChildren()
    function row(label: string, detail: string) {
      const tr = body.insertRow()
      const th = doc.createElement('th')
      th.scope = 'row'
      th.textContent = label
      const small = doc.createElement('small')
      small.textContent = detail
      th.append(small)
      tr.append(th)
      return tr
    }
    const rows = options.read()
    for (const { pane, viewport, size } of rows) {
      const tr = row(pane, viewport)
      if (size.kind === 'box') {
        for (const value of [size.width, size.height])
          tr.insertCell().textContent = decimal.format(value) + ' px'
      } else {
        const state = tr.insertCell()
        state.colSpan = 2
        state.textContent = t(size.kind)
      }
    }
    const [first, second] = rows
    if (first?.size.kind === 'box' && second?.size.kind === 'box') {
      const difference = row(t('difference'), t('difference_direction'))
      for (const value of [
        second.size.width - first.size.width,
        second.size.height - first.size.height,
      ])
        difference.insertCell().textContent = signed.format(value) + ' px'
    }
  }

  let closed = false
  const stopLocale = subscribeLocale(i18n, render)
  function close(): void {
    if (closed) return
    closed = true
    stopLocale()
    if (dialog.open) dialog.close()
    dialog.remove()
    options.onClose()
  }
  dismiss.addEventListener('click', close)
  dialog.addEventListener('close', close)
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    close()
  })
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Tab') event.preventDefault()
  })
  render()
  mount.append(dialog)
  try {
    dialog.showModal()
    dismiss.focus({ preventScroll: true })
  } catch (error) {
    close()
    throw error
  }
  return { close }
}
