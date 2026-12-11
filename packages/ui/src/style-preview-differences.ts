import { createId } from '@cluion/sigil-core'

export const styleDifferenceCaptions = {
  differences: ['樣式差異', 'Style differences'],
  differences_short: ['樣式差異', 'Styles'],
  property: ['CSS 屬性', 'CSS property'],
  close: ['關閉', 'Close'],
  close_differences: ['關閉樣式差異', 'Close style differences'],
  matching_styles: ['這個寬度下的樣式值相同。', 'Style values match at this width.'],
  unavailable_styles: [
    '目前無法核對這個元件的樣式。',
    'Styles are unavailable for this component.',
  ],
} as const

export const styleDifferenceStyles = `
.sigil-style-preview-differences:not([hidden]) {position:absolute;inset:4px 4px auto auto;z-index:4;box-sizing:border-box;
  display:flex;flex-direction:column;gap:6px;inline-size:min(30rem,calc(100% - 8px));max-block-size:calc(100% - 8px);padding:8px;
  border:1px solid var(--st-line);border-radius:8px;background:var(--st-bg);color:var(--st-text);box-shadow:0 4px 16px #0f172a38;}
.sigil-style-preview-differences > div:first-child {display:flex;align-items:center;justify-content:space-between;gap:8px;}
.sigil-style-difference-scroll {min-block-size:0;overflow:auto;overscroll-behavior:contain;}
.sigil-style-difference-scroll:focus-visible {outline:2px solid var(--st-accent);outline-offset:-2px;}
.sigil-style-preview-differences table {inline-size:100%;table-layout:fixed;border-collapse:collapse;text-align:start;}
.sigil-style-preview-differences :is(th,td) {padding:4px;border-block-end:1px solid var(--st-line);text-align:start;overflow-wrap:anywhere;}
.sigil-style-preview-differences thead th {background:var(--st-soft);}
.sigil-style-preview-differences th[scope=col]:first-child {inline-size:44%;}
.sigil-style-preview-differences td {font-variant-numeric:tabular-nums;}
.sigil-style-preview-differences code {font-size:.875em;}
.sigil-style-differences-short {display:none;}
@media (max-width:520px) {
  .sigil-style-preview-toolbar > :is(.sigil-style-preview-size,.sigil-style-preview-sync,.sigil-style-differences-trigger) {padding-inline:4px;}
  .sigil-style-differences-label {display:none;}
  .sigil-style-differences-short {display:inline;}
}
`

type DifferenceCaption = keyof typeof styleDifferenceCaptions | 'before' | 'after'

export function revealStylePreviewViewport(viewport: HTMLElement): (() => void) | undefined {
  const preview = viewport.parentElement
  if (!preview || preview.scrollHeight <= preview.clientHeight) return
  const overflow = viewport.ownerDocument.defaultView?.getComputedStyle(preview).overflowY
  if (overflow !== 'auto' && overflow !== 'scroll') return
  const container = preview.getBoundingClientRect()
  const target = viewport.getBoundingClientRect()
  const distance = Math.min(target.top - container.top, target.bottom - container.bottom)
  if (distance <= 0) return
  const previous = preview.scrollTop
  preview.scrollTop += Math.ceil(distance)
  return () => {
    preview.scrollTop = previous
  }
}

export function createStylePreviewDifferences(
  viewport: HTMLElement,
  trigger: HTMLButtonElement,
  properties: readonly string[],
  text: (key: DifferenceCaption) => string,
) {
  const doc = viewport.ownerDocument
  const panel = doc.createElement('div')
  panel.id = 'sigil-preview-differences-' + createId()
  panel.className = 'sigil-style-preview-differences'
  panel.hidden = true
  panel.setAttribute('role', 'region')
  trigger.className = 'sigil-style-differences-trigger'
  trigger.setAttribute('aria-controls', panel.id)
  trigger.setAttribute('aria-expanded', 'false')
  const triggerLabel = doc.createElement('span')
  triggerLabel.className = 'sigil-style-differences-label'
  const compactLabel = doc.createElement('span')
  compactLabel.className = 'sigil-style-differences-short'
  trigger.append(triggerLabel, compactLabel)
  const head = doc.createElement('div')
  const title = doc.createElement('strong')
  title.id = panel.id + '-title'
  panel.setAttribute('aria-labelledby', title.id)
  const close = doc.createElement('button')
  close.type = 'button'
  head.append(title, close)
  const scroll = doc.createElement('div')
  scroll.className = 'sigil-style-difference-scroll'
  scroll.tabIndex = 0
  const table = doc.createElement('table')
  const headers = table.createTHead().insertRow()
  const columns = (['property', 'before', 'after'] as const).map((name) => {
    const field = doc.createElement('th')
    field.scope = 'col'
    headers.append(field)
    return { name, field }
  })
  const rows = table.createTBody()
  const empty = doc.createElement('p')
  empty.setAttribute('role', 'status')
  scroll.append(table, empty)
  panel.append(head, scroll)
  viewport.append(panel)
  let signature = ''
  let restoreScroll: (() => void) | undefined

  function translate() {
    title.textContent = triggerLabel.textContent = text('differences')
    trigger.setAttribute('aria-label', title.textContent)
    compactLabel.textContent = text('differences_short')
    close.textContent = text('close')
    close.setAttribute('aria-label', text('close_differences'))
    for (const { name, field } of columns) field.textContent = text(name)
  }
  function setOpen(open: boolean, restoreFocus: boolean) {
    if (open === !panel.hidden) return false
    panel.hidden = !open
    trigger.setAttribute('aria-expanded', String(open))
    if (open) {
      restoreScroll = revealStylePreviewViewport(viewport)
      close.focus({ preventScroll: true })
    } else {
      restoreScroll?.()
      restoreScroll = undefined
      if (restoreFocus) trigger.focus({ preventScroll: true })
    }
    return true
  }
  close.addEventListener('click', () => setOpen(false, true))
  return {
    translate,
    isOpen: () => !panel.hidden,
    open: () => setOpen(true, false),
    close: (restoreFocus = false) => setOpen(false, restoreFocus),
    update(before: readonly string[] | undefined, after: readonly string[] | undefined) {
      if (panel.hidden) return
      const differences = properties.flatMap((property, index) => {
        const original = before?.[index]
        const changed = after?.[index]
        return original !== undefined && changed !== undefined && original !== changed
          ? [{ property, original, changed }]
          : []
      })
      const next = JSON.stringify(differences)
      if (next !== signature) {
        signature = next
        rows.replaceChildren(
          ...differences.map(({ property, original, changed }) => {
            const row = doc.createElement('tr')
            const name = doc.createElement('th')
            name.scope = 'row'
            const identifier = doc.createElement('code')
            identifier.textContent = property
            name.append(identifier)
            row.append(name)
            row.insertCell().textContent = original || '—'
            row.insertCell().textContent = changed || '—'
            return row
          }),
        )
      }
      table.hidden = !differences.length
      empty.hidden = !!differences.length
      const message = differences.length
        ? ''
        : text(before && after ? 'matching_styles' : 'unavailable_styles')
      if (empty.textContent !== message) empty.textContent = message
    },
  }
}
