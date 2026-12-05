import { createId, type I18n, type ReactiveI18n } from '@cluion/sigil-core'
import { subscribeLocale, uiText } from './i18n.js'
import type { OverflowCause } from './device-compare-overflow.js'

type OverflowTarget = {
  id: string
  name: string
  excess: number
  editable: boolean
  cause: OverflowCause
}
type OverflowEdit = Omit<OverflowTarget, 'editable'> & { side: number; paneExcess: number }
interface OverflowReview {
  side: number
  id: string
  name: string
  paneExcess: number
  targetExcess: number
}
interface OverflowPane {
  side: number
  label: string
  report?: { excess: number; targets: readonly OverflowTarget[] }
}

const labels = {
  title: ['檢查橫向溢出', 'Check horizontal overflow'],
  close: ['關閉', 'Close'],
  fits: ['符合預覽寬度', 'Fits the viewport'],
  spill: ['超出 {width} px', '{width} px overflow'],
  unavailable: ['目前無法檢查這一欄', 'This preview is unavailable'],
  unknown: [
    '這一欄有溢出，未能定位到個別元件。',
    'Overflow detected. No matching component found.',
  ],
  more: ['顯示其餘 {count} 個元件', 'Show {count} more components'],
  edit: ['編輯 {name}', 'Edit {name}'],
  box: ['外框超出預覽', 'Box exceeds the viewport'],
  nowrap: ['文字禁止換行', 'Text cannot wrap'],
  text: ['文字行超出預覽', 'Text extends past the viewport'],
  recheck: ['重新檢查結果', 'Recheck result'],
  cleared: ['已不在溢出清單中', 'No longer listed as an overflow source'],
  remaining: ['仍列為溢出來源', 'Still listed as an overflow source'],
  target_change: [
    '元件超出 {before} px → {after} px',
    'Component overflow {before} px → {after} px',
  ],
  pane_change: ['本欄超出 {before} px → {after} px', 'Preview overflow {before} px → {after} px'],
} as const

const css = `
.sigil-compare-overflow {
  box-sizing:border-box;position:fixed;inset:0 auto 0 var(--dc-center,50%);transform:translateX(-50%);margin:auto 0;
  inline-size:min(38rem,calc(100% - 1.5rem),var(--dc-host,100%));max-inline-size:100%;max-block-size:calc(100dvh - 1.5rem);
  overflow:auto;overscroll-behavior:contain;padding:12px;border:1px solid var(--dc-line);border-radius:10px;
  background:var(--dc-bg);color:var(--dc-text);font:inherit;box-shadow:0 16px 48px #0f172a45;
}
.sigil-compare-overflow::backdrop {background:#0f172a70;}
.sigil-compare-overflow header {display:flex;align-items:center;justify-content:space-between;gap:8px;margin-block-end:12px;}
.sigil-compare-overflow header button {flex:none;}
.sigil-compare-overflow h2 {margin:0;font-size:1.125rem;line-height:1.2;overflow-wrap:anywhere;}
.sigil-compare-overflow section {border:1px solid var(--dc-line);border-radius:8px;padding:8px;}
.sigil-compare-overflow section + section {margin-block-start:8px;}
.sigil-compare-overflow h3 {margin:0;font-size:1rem;}
.sigil-compare-overflow p {margin:4px 0;color:var(--dc-muted);}
.sigil-compare-overflow ul {margin:8px 0 0;padding:0;list-style:none;display:grid;gap:4px;}
.sigil-compare-overflow li {overflow-wrap:anywhere;}
.sigil-compare-overflow li > button {display:flex;gap:6px;align-items:center;justify-content:space-between;width:100%;text-align:start;}
.sigil-compare-overflow li > p {display:flex;justify-content:space-between;gap:6px;}
.sigil-compare-overflow li small {color:var(--dc-muted);}
.sigil-compare-overflow .sigil-overflow-name > small {display:block;font-weight:400;line-height:1.3;}
.sigil-compare-overflow .sigil-overflow-amount {flex:none;white-space:nowrap;font-variant-numeric:tabular-nums;}
.sigil-compare-overflow .sigil-overflow-more {margin-block-start:8px;}
.sigil-overflow-review {
  display:grid;gap:4px;margin-block-start:8px;padding:8px;border-inline-start:2px solid var(--dc-accent);
  border-radius:4px;background:var(--dc-well);overflow-wrap:anywhere;
}
.sigil-overflow-review p {margin:0;}
.sigil-overflow-review small {color:var(--dc-muted);font-variant-numeric:tabular-nums;}
`

export function openCompareOverflow(options: {
  mount: HTMLElement
  i18n?: I18n
  read(): readonly OverflowPane[]
  review?: OverflowReview
  onClose(target?: OverflowEdit): void
}): { close(): void } {
  const { mount, i18n } = options
  const doc = mount.ownerDocument
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-compare-overflow'
  const style = doc.createElement('style')
  style.textContent = css
  const header = doc.createElement('header')
  const title = doc.createElement('h2')
  title.id = 'sigil-compare-overflow-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  dialog.setAttribute('aria-modal', 'true')
  const dismiss = doc.createElement('button')
  dismiss.type = 'button'
  header.append(title, dismiss)
  const reports = doc.createElement('div')
  dialog.append(style, header, reports)

  const limit = 12
  let closed = false
  let reviewFocus: HTMLElement | undefined
  function render() {
    const locale =
      (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
    const t = (key: keyof typeof labels) =>
      uiText(
        i18n,
        'device_compare.overflow_' + key,
        labels[key][/^en(?:-|$)/i.test(locale) ? 1 : 0],
      )
    const spill = (n: number) => t('spill').replace('{width}', String(Math.round(n)))
    const change = (key: 'target_change' | 'pane_change', before: number, after: number) =>
      t(key)
        .replace('{before}', String(Math.round(before)))
        .replace('{after}', String(Math.round(after)))
    title.textContent = t('title')
    dismiss.textContent = t('close')
    reviewFocus = undefined
    reports.replaceChildren()
    for (const { side, label, report } of options.read()) {
      const group = doc.createElement('section')
      const heading = doc.createElement('h3')
      heading.textContent = label
      heading.id = title.id + '-pane-' + side
      group.setAttribute('aria-labelledby', heading.id)
      const summary = doc.createElement('p')
      summary.textContent = report
        ? report.excess
          ? spill(report.excess)
          : t('fits')
        : t('unavailable')
      group.append(heading, summary)
      reports.append(group)
      const review = options.review?.side === side ? options.review : undefined
      const remaining = review && report?.targets.find((target) => target.id === review.id)
      if (review) {
        const recheck = doc.createElement('div')
        recheck.className = 'sigil-overflow-review'
        recheck.tabIndex = -1
        recheck.setAttribute('role', 'group')
        recheck.setAttribute('aria-label', t('recheck'))
        const name = doc.createElement('strong')
        name.textContent = remaining?.name ?? review.name
        const state = doc.createElement('p')
        state.textContent = t(!report ? 'unavailable' : remaining ? 'remaining' : 'cleared')
        recheck.append(name, state)
        if (remaining) {
          const difference = doc.createElement('small')
          difference.textContent = change('target_change', review.targetExcess, remaining.excess)
          recheck.append(difference)
        }
        if (report) {
          const difference = doc.createElement('small')
          difference.textContent = change('pane_change', review.paneExcess, report.excess)
          recheck.append(difference)
        }
        const description = Array.from(recheck.children, (child, index) => {
          child.id = heading.id + '-recheck-' + index
          return child.id
        })
        recheck.setAttribute('aria-describedby', description.join(' '))
        group.append(recheck)
        reviewFocus = recheck
      }
      if (!report?.excess) continue
      if (!report.targets.length) {
        const detail = doc.createElement('p')
        detail.textContent = t('unknown')
        group.append(detail)
        continue
      }
      const list = doc.createElement('ul')
      const more = doc.createElement('button')
      more.type = 'button'
      more.className = 'sigil-overflow-more'
      group.append(list, more)
      const entries = remaining
        ? [remaining, ...report.targets.filter((target) => target !== remaining)]
        : report.targets
      const paneExcess = report.excess
      function appendBatch(start: number, focus: boolean) {
        const end = Math.min(start + limit, entries.length)
        let firstEdit: HTMLButtonElement | undefined
        for (const { id, name, excess, editable, cause } of entries.slice(start, end)) {
          const row = doc.createElement('li')
          const information = doc.createElement('span')
          information.className = 'sigil-overflow-name'
          const label = doc.createElement('span')
          const reason = doc.createElement('small')
          label.textContent = name
          reason.textContent = t(cause)
          information.append(label, reason)
          const amount = doc.createElement('small')
          amount.className = 'sigil-overflow-amount'
          amount.textContent = '+' + Math.round(excess) + ' px'
          if (editable) {
            const edit = doc.createElement('button')
            edit.type = 'button'
            edit.title = t('edit').replace('{name}', () => name)
            edit.setAttribute('aria-label', edit.title)
            edit.setAttribute('aria-description', `${reason.textContent} · ${spill(excess)}`)
            edit.append(information, amount)
            edit.addEventListener('click', () =>
              close({ side, id, name, excess, cause, paneExcess }),
            )
            firstEdit ??= edit
            row.append(edit)
          } else {
            const text = doc.createElement('p')
            text.append(information, amount)
            row.append(text)
          }
          list.append(row)
        }
        more.hidden = end === entries.length
        more.textContent = t('more').replace('{count}', String(entries.length - end))
        if (focus && (firstEdit || more.hidden)) (firstEdit ?? dismiss).focus()
      }
      more.addEventListener('click', () => appendBatch(list.children.length, true))
      appendBatch(0, false)
    }
  }
  const unsubscribe = subscribeLocale(i18n, () => {
    render()
    dismiss.focus({ preventScroll: true })
  })
  function close(target?: OverflowEdit) {
    if (closed) return
    closed = true
    unsubscribe()
    if (dialog.open) dialog.close()
    dialog.remove()
    options.onClose(target)
  }
  dismiss.addEventListener('click', () => close())
  dialog.addEventListener('close', () => close())
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault()
    close()
  })
  render()
  mount.append(dialog)
  try {
    dialog.showModal()
    if (reviewFocus) reviewFocus.focus()
    else dismiss.focus({ preventScroll: true })
  } catch (error) {
    close()
    throw error
  }
  return { close }
}
