import {
  createId,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import {
  applyFAQPosition,
  previewFAQPosition,
  readFAQPosition,
  sameFAQPosition,
} from './faq-position.js'
import {
  createFAQQuestionList,
  createFAQQuestionListState,
  type FAQQuestion,
} from './faq-question-list.js'
import { subscribeLocale, uiText } from './i18n.js'
import { highlightSearchText, normalizeSearchText, searchExcerpt } from './search-excerpt.js'

const captions = {
  title: ['移動問答', 'Move question'],
  source: ['目前為第 {n} 題，共 {total} 題', 'Currently question {n} of {total}'],
  number: ['移至第幾題', 'Move to question number'],
  range: ['可移至第 {min} 到 {max} 題', 'Available positions: {min} to {max}'],
  first: ['最前', 'First'],
  last: ['最後', 'Last'],
  find: ['依問答找位置', 'Find a question'],
  reference: ['參照原第 {n} 題', 'Relative to original question {n}'],
  before: ['排在此題前', 'Place before'],
  after: ['排在此題後', 'Place after'],
  preview: ['移動後的順序', 'Order after the move'],
  moving: ['移動的問答', 'Moving question'],
  previous: ['前一題', 'Previous question'],
  next: ['後一題', 'Following question'],
  question: ['問題', 'Question'],
  expand: ['完整問答', 'Full question and answer'],
  invalid: ['請輸入可移動範圍內的整數。', 'Enter a whole number within the available range.'],
  stale: ['問答順序或可移動範圍已變更。', 'The question order or available positions changed.'],
  refresh: ['重新選擇位置', 'Choose a new position'],
  failed: ['暫時無法移動問答，請再試一次。', 'Could not move the question. Try again.'],
  cancel: ['取消', 'Cancel'],
  apply: ['移動到第 {n} 題', 'Move to position {n}'],
  moved: ['已移至第 {n} 題', 'Moved to position {n}'],
} as const

export function faqPositionText(doc: Document, i18n: I18n | undefined, key: keyof typeof captions) {
  const locale =
    (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
  return uiText(i18n, 'faq.position_' + key, captions[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
}

const styles = `
.sigil-faq-position {
  --fp-bg:var(--sigil-color-surface,#fff);--fp-fg:var(--sigil-color-text,#172033);--fp-muted:var(--sigil-color-muted,#475569);
  --fp-edge:var(--sigil-color-border-strong,#94a3b8);--fp-rule:var(--sigil-color-border,#cbd5e1);--fp-accent:var(--sigil-color-accent,#4f46e5);
  --fp-soft:var(--sigil-color-accent-soft,#eef2ff);--fp-on:#fff;--fp-error:var(--sigil-color-danger,#b42318);
  position:fixed;inset:0 auto 0 var(--fp-center,50%);transform:translateX(-50%);margin:auto 0;
  box-sizing:border-box;inline-size:min(32rem,calc(100% - 20px),var(--fp-width,100%));max-block-size:calc(100dvh - 20px);
  padding:0;overflow:hidden;color-scheme:light;background:var(--fp-bg);color:var(--fp-fg);
  border:1px solid var(--fp-edge);border-radius:var(--sigil-radius-md,10px);box-shadow:0 16px 48px #0f172a38;font:14px/1.4 var(--sigil-font-sans,system-ui,sans-serif);
}
.sigil-faq-position.sigil-theme-dark {color-scheme:dark;--fp-bg:var(--sigil-color-surface,#1e293b);--fp-fg:var(--sigil-color-text,#f1f5f9);--fp-muted:var(--sigil-color-muted,#cbd5e1);--fp-edge:var(--sigil-color-border-strong,#64748b);--fp-rule:var(--sigil-color-border,#475569);--fp-accent:var(--sigil-color-accent,#a5b4fc);--fp-soft:var(--sigil-color-accent-soft,#343557);--fp-on:#101827;--fp-error:#fda4af;}
.sigil-faq-position[open] {display:flex;flex-direction:column;}
.sigil-faq-position::backdrop {background:#0f172a70;}
.sigil-faq-position [hidden] {display:none;}
.sigil-faq-position h2 {margin:0;padding:12px 16px 0;font-size:1.12rem;}
.sigil-faq-position h3,.sigil-faq-position p,.sigil-faq-position ol {margin:0;}
.sigil-faq-position h3,.sigil-faq-position label {font-size:inherit;font-weight:650;}
.sigil-faq-position-body {min-block-size:0;overflow:auto;overscroll-behavior:contain;display:grid;grid-auto-rows:max-content;align-content:start;gap:8px;padding:8px 16px 12px;}
.sigil-faq-position :is(button,input,summary) {box-sizing:border-box;min-width:0;min-height:44px;font:inherit;}
.sigil-faq-position :is(button,input) {padding:6px 10px;border:1px solid var(--fp-edge);border-radius:6px;background:var(--fp-bg);color:inherit;}
.sigil-faq-position input {font-size:1rem;}
.sigil-faq-position button,.sigil-faq-position summary {cursor:pointer;}
.sigil-faq-position button:disabled {opacity:.55;cursor:default;}
.sigil-faq-position button[aria-pressed=true] {border-color:var(--fp-accent);background:var(--fp-soft);}
.sigil-faq-position :is(input,button,summary):focus-visible {outline:2px solid var(--sigil-color-focus,var(--fp-accent));outline-offset:-2px;}
.sigil-faq-position-number,.sigil-faq-position-side {display:flex;align-items:center;flex-wrap:wrap;gap:6px;}
.sigil-faq-position-number input {inline-size:5.5em;}
.sigil-faq-position-body small,.sigil-faq-position-source,.sigil-faq-position-side span {color:var(--fp-muted);}
.sigil-faq-position .sigil-faq-questions {max-block-size:min(29dvh,15rem);overflow:auto;overscroll-behavior:contain;}
.sigil-faq-position [data-faq-position-preview] {padding:0;list-style:none;border:1px solid var(--fp-rule);border-radius:7px;overflow:hidden;}
.sigil-faq-position [data-faq-position-row] {padding:6px 10px;overflow-wrap:anywhere;}
.sigil-faq-position [data-faq-position-row]+li {border-top:1px solid var(--fp-rule);}
.sigil-faq-position [data-faq-position-row=moving] {border-inline-start:3px solid var(--fp-accent);background:var(--fp-soft);}
.sigil-faq-position [data-faq-position-row] :is(small,strong) {display:block;}
.sigil-faq-position details p {white-space:pre-wrap;}
.sigil-faq-position summary {align-content:center;color:var(--fp-muted);}
.sigil-faq-position mark {color:var(--fp-fg);background:var(--fp-soft);font-weight:700;text-decoration:underline;text-decoration-color:var(--fp-accent);}
.sigil-faq-position .sigil-faq-position-error {color:var(--fp-error);}
.sigil-faq-position-error:empty {display:none;}
.sigil-faq-position footer {display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;padding:8px 16px;border-top:1px solid var(--fp-rule);}
.sigil-faq-position [data-faq-position-apply] {border-color:transparent;background:var(--fp-accent);color:var(--fp-on);font-weight:650;}
`

interface FAQPositionDialogOptions {
  panel: HTMLElement
  trigger: HTMLButtonElement
  engine: Engine
  id: string
  richText?: Pick<RichTextResolver, 'supports'>
  i18n?: I18n
  sourceQuery?: string
  onClose: (movedTo?: number) => void
}

export function openFAQPositionDialog(options: FAQPositionDialogOptions): (() => void) | undefined {
  const { panel, trigger, engine, id, richText, i18n, sourceQuery = '', onClose } = options
  const doc = panel.ownerDocument
  const read = () => {
    if (
      !panel.isConnected ||
      panel.closest('[hidden],[inert]') ||
      !engine.reorderChildren ||
      engine.getSelection() !== id
    )
      return
    const tree = engine.getTree()
    const result = readFAQPosition(tree, id, richText)
    if (tree === engine.getTree() && engine.getSelection() === id) return result
  }
  const initial = read()
  if (!initial || !panel.contains(trigger) || trigger.disabled) return
  let scope = initial
  const host = panel.closest<HTMLElement>('.sigil-app,.sigil-sdk')
  const t = (key: keyof typeof captions) => faqPositionText(doc, i18n, key)
  const events = new AbortController()
  const { signal } = events
  const dialog = doc.createElement('dialog')
  dialog.className = 'sigil-faq-position'
  dialog.dataset.faqPositionDialog = ''
  dialog.classList.toggle('sigil-theme-dark', !!panel.closest('.sigil-theme-dark'))
  const style = doc.createElement('style')
  style.textContent = styles
  const title = doc.createElement('h2')
  title.id = 'sigil-faq-position-' + createId()
  dialog.setAttribute('aria-labelledby', title.id)
  dialog.setAttribute('aria-modal', 'true')
  const body = doc.createElement('div')
  body.className = 'sigil-faq-position-body'
  function button(run: () => void) {
    const btn = doc.createElement('button')
    btn.type = 'button'
    btn.addEventListener('click', run, { signal })
    return btn
  }
  const source = doc.createElement('p')
  source.className = 'sigil-faq-position-source'
  const label = doc.createElement('label')
  const number = doc.createElement('input')
  number.type = 'number'
  number.inputMode = 'numeric'
  number.step = '1'
  number.dataset.faqPositionNumber = ''
  number.id = label.htmlFor = title.id + '-number'
  number.value = String(scope.current)
  const range = doc.createElement('small')
  range.id = title.id + '-range'
  const status = doc.createElement('p')
  status.className = 'sigil-faq-position-error'
  status.setAttribute('role', 'status')
  status.id = title.id + '-status'
  number.setAttribute('aria-describedby', range.id + ' ' + status.id)
  const first = button(() => setNumber(scope.min))
  const last = button(() => setNumber(scope.max))
  const positions = doc.createElement('div')
  positions.className = 'sigil-faq-position-number'
  positions.append(number, first, last)
  const find = button(() => showFinder(!finderOpen, true))
  find.dataset.faqPositionFind = ''
  const query = createFAQQuestionListState()
  const directory = createFAQQuestionList(doc, query, chooseAnchor, signal, i18n, true)
  directory.el.id = title.id + '-choices'
  find.setAttribute('aria-controls', directory.el.id)
  const side = doc.createElement('div')
  side.className = 'sigil-faq-position-side'
  const reference = doc.createElement('span')
  const before = button(() => placeRelative(false))
  const after = button(() => placeRelative(true))
  before.dataset.faqPositionBefore = ''
  after.dataset.faqPositionAfter = ''
  side.append(reference, before, after)
  const previewTitle = doc.createElement('h3')
  previewTitle.id = title.id + '-preview'
  const preview = doc.createElement('ol')
  preview.dataset.faqPositionPreview = ''
  preview.setAttribute('aria-labelledby', previewTitle.id)
  const refresh = button(reload)
  refresh.dataset.faqPositionRefresh = ''
  const cancel = button(() => finish(true))
  cancel.dataset.faqPositionCancel = ''
  const apply = button(commit)
  apply.dataset.faqPositionApply = ''
  const footer = doc.createElement('footer')
  footer.append(cancel, apply)
  body.append(
    source,
    label,
    positions,
    range,
    find,
    directory.el,
    side,
    previewTitle,
    preview,
    status,
    refresh,
  )
  dialog.append(style, title, body, footer)
  ;(host ?? doc.body).append(dialog)

  let stale = false
  let failed = false
  let busy = false
  let finderOpen = false
  let anchorId: string | undefined
  let placeAfter = false
  const sourceTerms = normalizeSearchText(sourceQuery).split(' ').filter(Boolean)

  function position() {
    return Number.isInteger(number.valueAsNumber) ? number.valueAsNumber : NaN
  }
  function setNumber(n: number) {
    failed = false
    anchorId = undefined
    number.value = String(n)
    finderOpen = false
    render()
    number.focus()
  }
  function updateDirectory() {
    directory.update(
      scope.questions
        .slice(scope.min - 1, scope.max)
        .map((item, index) => ({ ...item, order: scope.min + index }))
        .filter((item) => item.id !== id),
    )
  }
  function showFinder(open: boolean, focus = false) {
    finderOpen = open && !stale
    if (finderOpen) updateDirectory()
    render()
    if (focus && finderOpen) directory.focusSearch()
  }
  function chooseAnchor(targetId: string) {
    if (stale || !finderOpen) return
    const original = scope.questions.findIndex((item) => item.id === targetId) + 1
    if (original < scope.min || original > scope.max || targetId === id) return
    anchorId = targetId
    finderOpen = false
    placeRelative(original === scope.current + 1)
    ;(placeAfter ? after : before).focus({ preventScroll: true })
  }
  function placeRelative(afterAnchor: boolean) {
    if (!anchorId || stale) return
    const original = scope.questions.findIndex((item) => item.id === anchorId) + 1
    if (original < scope.min || original > scope.max) return
    placeAfter = afterAnchor
    number.value = String(original - (scope.current < original ? 1 : 0) + (placeAfter ? 1 : 0))
    render()
    const bounds = body.getBoundingClientRect()
    const top = side.getBoundingClientRect().top - bounds.top - 4
    const lastExcerpt = preview.lastElementChild?.querySelector(':scope > span')
    if (lastExcerpt) {
      const bottom = lastExcerpt.getBoundingClientRect().bottom - bounds.bottom + 6
      body.scrollTop += Math.min(top, Math.max(0, bottom))
    }
  }
  function row(kind: 'previous' | 'moving' | 'next', item: FAQQuestion, n: number) {
    const el = doc.createElement('li')
    el.dataset.faqPositionRow = kind
    el.dataset.faqItemId = item.id
    const caption = doc.createElement('small')
    caption.textContent = t(kind)
    const question = doc.createElement('strong')
    const answer = doc.createElement('span')
    const terms =
      kind === 'moving'
        ? sourceTerms
        : anchorId
          ? normalizeSearchText(query.query).split(' ').filter(Boolean)
          : []
    const q = item.question.trim() || t('question')
    const distinctive = terms.filter((term) => !normalizeSearchText(q).includes(term))
    const qExcerpt = searchExcerpt(q, terms, true)
    const aExcerpt = searchExcerpt(item.answer, distinctive.length ? distinctive : terms, true)
    question.append(n + '. ')
    highlightSearchText(question, qExcerpt, terms)
    highlightSearchText(answer, aExcerpt, terms)
    el.append(caption, question, answer)
    if (qExcerpt !== q || aExcerpt !== item.answer.trim()) {
      const details = doc.createElement('details')
      const summary = doc.createElement('summary')
      summary.textContent = t('expand')
      const full = doc.createElement('p')
      full.textContent = q + '\n' + item.answer
      details.append(summary, full)
      el.append(details)
    }
    return el
  }
  function render() {
    const n = position()
    const neighbors = stale ? undefined : previewFAQPosition(scope, n)
    title.textContent = t('title')
    source.textContent = stale
      ? ''
      : t('source')
          .replace('{n}', String(scope.current))
          .replace('{total}', String(scope.questions.length))
    if (finderOpen) {
      const item = scope.questions[scope.current - 1]!
      source.append(' · ')
      highlightSearchText(source, searchExcerpt(item.question, sourceTerms, true), sourceTerms)
      source.append(' · ')
      highlightSearchText(source, searchExcerpt(item.answer, sourceTerms, true), sourceTerms)
    }
    label.textContent = t('number')
    number.min = String(scope.min)
    number.max = String(scope.max)
    number.setAttribute('aria-invalid', String(!stale && !neighbors))
    range.textContent = t('range').replace('{min}', number.min).replace('{max}', number.max)
    first.textContent = t('first')
    last.textContent = t('last')
    first.disabled = n === scope.min
    last.disabled = n === scope.max
    find.textContent = t('find')
    find.setAttribute('aria-expanded', String(finderOpen))
    directory.el.hidden = !finderOpen
    before.textContent = t('before')
    after.textContent = t('after')
    before.setAttribute('aria-pressed', String(!placeAfter))
    after.setAttribute('aria-pressed', String(placeAfter))
    if (anchorId)
      reference.textContent = t('reference').replace(
        '{n}',
        String(scope.questions.findIndex((item) => item.id === anchorId) + 1),
      )
    side.hidden = stale || finderOpen || !anchorId
    const expanded = new Set(
      [...preview.querySelectorAll('details[open]')].map(
        (el) => el.closest<HTMLElement>('[data-faq-item-id]')?.dataset.faqItemId,
      ),
    )
    const active = doc.activeElement
    const focused =
      active?.tagName === 'SUMMARY' && preview.contains(active)
        ? active.closest<HTMLElement>('[data-faq-item-id]')?.dataset.faqItemId
        : undefined
    preview.replaceChildren()
    previewTitle.textContent = t('preview')
    previewTitle.hidden = preview.hidden = !neighbors || finderOpen
    if (neighbors && !finderOpen) {
      if (neighbors.previous) preview.append(row('previous', neighbors.previous, n - 1))
      preview.append(row('moving', scope.questions[scope.current - 1]!, n))
      if (neighbors.next) preview.append(row('next', neighbors.next, n + 1))
      for (const item of preview.children) {
        const id = (item as HTMLElement).dataset.faqItemId
        const details = item.querySelector('details')
        if (details && expanded.has(id)) details.open = true
        if (focused && focused === id)
          details?.querySelector('summary')?.focus({ preventScroll: true })
      }
    }
    for (const el of [source, label, positions, range, find]) el.hidden = stale
    status.textContent = stale ? t('stale') : failed ? t('failed') : !neighbors ? t('invalid') : ''
    refresh.textContent = t('refresh')
    refresh.hidden = !stale
    cancel.textContent = t('cancel')
    apply.textContent = neighbors ? t('apply').replace('{n}', String(n)) : t('title')
    apply.disabled = !neighbors || finderOpen || busy || n === scope.current
  }
  function reload() {
    const updated = read()
    if (!updated) return
    scope = updated
    failed = stale = false
    setNumber(scope.current)
    number.select()
  }
  function invalidate() {
    stale = true
    anchorId = undefined
    finderOpen = false
    directory.update([])
    render()
    refresh.disabled = !read()
    if (dialog.open) (refresh.disabled ? cancel : refresh).focus()
  }
  function commit() {
    if (busy || stale || finderOpen || !dialog.open || signal.aborted) return
    if (!panel.isConnected || panel.closest('[hidden],[inert]')) return finish(false)
    const n = position()
    if (n === scope.current || !previewFAQPosition(scope, n)) return
    busy = true
    try {
      const result = applyFAQPosition(engine, scope, n, richText)
      if (result === 'moved') finish(true, n)
      else if (result === 'stale' && !signal.aborted) invalidate()
    } catch {
      failed = true
    } finally {
      busy = false
      if (!signal.aborted) render()
    }
  }
  function finish(restore: boolean, movedTo?: number) {
    if (signal.aborted) return
    events.abort()
    stopEngine()
    stopLocale()
    observer?.disconnect()
    if (dialog.open) dialog.close()
    dialog.remove()
    onClose(movedTo)
    if (
      !restore ||
      engine.getSelection() !== id ||
      !panel.isConnected ||
      panel.closest('[hidden],[inert]')
    )
      return
    const target = panel.querySelector<HTMLButtonElement>('[data-faq-position-open]')
    if (target && !target.disabled && !target.closest('[hidden],[inert]')) target.focus()
  }
  number.addEventListener(
    'input',
    () => {
      failed = false
      anchorId = undefined
      finderOpen = false
      render()
    },
    { signal },
  )
  number.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault()
        if (!apply.disabled) commit()
      }
    },
    { signal },
  )
  dialog.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Tab') {
        const targets = [
          ...dialog.querySelectorAll<HTMLElement>(
            'input:not(:disabled),button:not(:disabled),summary',
          ),
        ].filter((el) => !el.closest('[hidden],[inert]'))
        const edge = event.shiftKey ? targets[0] : targets.at(-1)
        if (edge && doc.activeElement === edge) {
          event.preventDefault()
          ;(event.shiftKey ? targets.at(-1) : targets[0])?.focus()
        }
        return
      }
      if (
        event.key === 'Escape' &&
        !event.defaultPrevented &&
        !event.isComposing &&
        event.keyCode !== 229
      ) {
        event.preventDefault()
        event.stopPropagation()
        finish(true)
      }
    },
    { signal },
  )
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault()
      finish(true)
    },
    { signal },
  )
  dialog.addEventListener('close', () => finish(true), { signal })
  const stopEngine = engine.subscribe((event) => {
    if (event.type === 'selection' && event.id !== id) return finish(false)
    if (busy || event.type === 'history' || event.type === 'selection') return
    const next = read()
    if (stale) {
      refresh.disabled = !next
      return
    }
    if (!next || !sameFAQPosition(scope, next)) return invalidate()
    if (
      next.questions.every(
        (item, i) =>
          item.question === scope.questions[i]!.question &&
          item.answer === scope.questions[i]!.answer,
      )
    )
      return
    scope = next
    if (finderOpen) updateDirectory()
    render()
  })
  const stopLocale = subscribeLocale(i18n, () => {
    if (finderOpen) updateDirectory()
    render()
  })
  function fit() {
    if (!host) return
    const bounds = host.getBoundingClientRect()
    const left = Math.max(0, bounds.left)
    const right = Math.min(
      doc.documentElement.clientWidth || doc.defaultView!.innerWidth,
      bounds.right,
    )
    if (right > left) {
      dialog.style.setProperty('--fp-width', Math.max(1, right - left - 20) + 'px')
      dialog.style.setProperty('--fp-center', (left + right) / 2 + 'px')
    }
  }
  const observer = host && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null
  if (host) observer?.observe(host)
  doc.defaultView?.addEventListener('resize', fit, { signal })
  fit()
  render()
  dialog.showModal()
  number.focus()
  number.select()
  return () => finish(false)
}
