import { sectionResultKey, type PreviewSectionSearchResult } from './preview-sections.js'

export const sectionPeekStyles = `
.sigil-preview-sections-dialog[data-section-peek] {
  position:fixed;inset-inline:0;margin-inline:auto;margin-block:0;padding:12px;
}
.sigil-preview-sections-dialog[data-section-peek=top] {inset-block:12px auto;}
.sigil-preview-sections-dialog[data-section-peek=bottom] {inset-block:auto 12px;}
.sigil-preview-sections-dialog[data-section-peek]::backdrop {background:transparent;}
.sigil-preview-sections-dialog[data-section-peek] > :not(style,.sigil-section-peek) {display:none;}
.sigil-section-peek:not([hidden]) {display:grid;gap:8px;min-inline-size:0;}
.sigil-section-peek p {color:inherit;opacity:.85;}
.sigil-section-peek :is(h2,p) {display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;}
.sigil-section-peek-steps,.sigil-section-peek-actions {display:flex;gap:8px;align-items:center;flex-wrap:wrap;}
.sigil-section-peek-steps span {font-variant-numeric:tabular-nums;}
.sigil-section-peek-actions {justify-content:flex-end;}
.sigil-section-peek [aria-disabled=true] {opacity:.55;cursor:default;}
.sigil-section-peek [data-visit-section],.sigil-preview-sections-results [aria-pressed=true][data-peek-toggle] {
  background:color-mix(in srgb,currentColor 12%,transparent);border-color:var(--sigil-color-focus,#6366f1);
}
`

export interface CanvasSectionPeek {
  show(entry: PreviewSectionSearchResult): 'top' | 'bottom' | undefined
  clear(): void
}

export function createSectionPeekPanel(options: {
  dialog: HTMLDialogElement
  titleId: string
  peek: CanvasSectionPeek
  text(key: string, zh: string, en: string): string
  matches(): readonly PreviewSectionSearchResult[]
  context(entry: PreviewSectionSearchResult): string
  focusResult(key: string): void
  confirm(entry: PreviewSectionSearchResult): void
  unavailable(): void
}) {
  const { dialog, peek, text } = options
  const doc = dialog.ownerDocument
  const element = doc.createElement('section')
  element.className = 'sigil-section-peek'
  element.hidden = true
  const title = doc.createElement('h2')
  title.id = options.titleId + '-peek'
  const context = doc.createElement('p')
  const steps = doc.createElement('div')
  steps.className = 'sigil-section-peek-steps'
  const previous = doc.createElement('button')
  const position = doc.createElement('span')
  position.setAttribute('role', 'status')
  const next = doc.createElement('button')
  steps.append(previous, position, next)
  const actions = doc.createElement('div')
  actions.className = 'sigil-section-peek-actions'
  const back = doc.createElement('button')
  const visit = doc.createElement('button')
  previous.type = next.type = back.type = visit.type = 'button'
  visit.dataset.visitSection = ''
  actions.append(back, visit)
  element.append(title, context, steps, actions)
  dialog.append(element)
  let key: string | undefined

  function end(restoreFocus = false) {
    if (key === undefined) return false
    const leaving = key
    key = undefined
    peek.clear()
    element.hidden = true
    delete dialog.dataset.sectionPeek
    dialog.setAttribute('aria-labelledby', options.titleId)
    if (restoreFocus) options.focusResult(leaving)
    return true
  }
  function refresh() {
    if (key === undefined) return
    const entries = options.matches()
    const index = entries.findIndex((entry) => sectionResultKey(entry) === key)
    const entry = entries[index]
    if (!entry) {
      end(true)
      options.unavailable()
      return
    }
    title.textContent = text('peek_title', '暫覽「{name}」', 'Preview “{name}”').replace(
      '{name}',
      () => entry.title,
    )
    context.textContent = options.context(entry)
    context.hidden = !context.textContent
    steps.hidden = entries.length < 2
    previous.textContent = text('peek_previous', '上一筆', 'Previous result')
    next.textContent = text('peek_next', '下一筆', 'Next result')
    previous.setAttribute('aria-disabled', String(index === 0))
    next.setAttribute('aria-disabled', String(index === entries.length - 1))
    position.textContent = text('peek_position', '第 {index}／{count} 筆', '{index} of {count}')
      .replace('{index}', String(index + 1))
      .replace('{count}', String(entries.length))
    back.textContent = text('peek_back', '返回清單', 'Back to results')
    visit.textContent = text('peek_visit', '前往此處', 'Go to this section')
  }
  function show(entry: PreviewSectionSearchResult) {
    const dock = peek.show(entry)
    if (!dock) {
      end(true)
      options.unavailable()
      return
    }
    const opening = element.hidden
    key = sectionResultKey(entry)
    element.hidden = false
    dialog.dataset.sectionPeek = dock
    dialog.setAttribute('aria-labelledby', title.id)
    refresh()
    if (opening) back.focus({ preventScroll: true })
  }
  function step(direction: -1 | 1) {
    const entries = options.matches()
    const index = entries.findIndex((entry) => sectionResultKey(entry) === key)
    const target = index < 0 ? undefined : entries[index + direction]
    if (target) show(target)
  }
  previous.addEventListener('click', () => step(-1))
  next.addEventListener('click', () => step(1))
  back.addEventListener('click', () => end(true))
  visit.addEventListener('click', () => {
    const entry = options.matches().find((entry) => sectionResultKey(entry) === key)
    end()
    if (entry) options.confirm(entry)
  })
  return { show, end, refresh, active: () => key !== undefined }
}
