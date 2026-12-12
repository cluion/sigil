import {
  createId,
  findNode,
  type ComponentNode,
  type Engine,
  type I18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { uiText } from './i18n.js'
import { faqImportText, openFAQImportDialog } from './faq-import-dialog.js'
import { canPositionFAQ } from './faq-position.js'
import { faqPositionText, openFAQPositionDialog } from './faq-position-dialog.js'
import { createFAQReview, faqParts, isFAQGroup, type FAQField } from './faq-review.js'
import { createFAQQuestionList, type FAQQuestion } from './faq-question-list.js'
import { matchRanges, normalizeSearchText } from './search-excerpt.js'
import { selectTextareaRange } from './select-textarea-range.js'

export interface FAQEditingOptions {
  createItem: (item: { question: string; answer: string }) => ComponentNode
  revealSelection?: () => void
}

export function createFAQTools(
  engine: Engine,
  panel: HTMLElement,
  options?: { faq?: FAQEditingOptions; i18n?: I18n; richText?: Pick<RichTextResolver, 'supports'> },
) {
  const factory = options?.faq
  const review = createFAQReview(engine, options?.richText)
  let close: (() => void) | undefined
  function editable(id: string) {
    const current = review.context(id)
    if (isFAQGroup(current?.node) && !current.locked) return current.node
  }
  return {
    review,
    canImport: !!factory && !!engine.insertChildren,
    openPosition(id: string, trigger: HTMLButtonElement) {
      if (
        close ||
        !engine.reorderChildren ||
        engine.getSelection() !== id ||
        !panel.contains(trigger) ||
        !trigger.isConnected ||
        trigger.closest('[hidden],[inert]')
      )
        return
      close = openFAQPositionDialog({
        panel,
        trigger,
        engine,
        id,
        richText: options?.richText,
        i18n: options?.i18n,
        sourceQuery: review.sourceQuery(id),
        onClose(movedTo) {
          close = undefined
          if (movedTo === undefined || engine.getSelection() !== id) return
          const status = panel.querySelector<HTMLElement>('[data-faq-position-status]')
          if (status)
            status.textContent = faqPositionText(
              panel.ownerDocument,
              options?.i18n,
              'moved',
            ).replace('{n}', String(movedTo))
          options?.faq?.revealSelection?.()
        },
      })
    },
    open(id: string) {
      if (
        !factory ||
        close ||
        !panel.isConnected ||
        panel.closest('[hidden],[inert]') ||
        !editable(id)
      )
        return
      close = openFAQImportDialog(
        panel,
        engine,
        id,
        () => editable(id),
        factory,
        options?.i18n,
        () => {
          close = undefined
        },
        review.focusInserted,
      )
    },
    destroy() {
      close?.()
      review.destroy()
    },
  }
}

export function createFAQFields(
  container: HTMLElement,
  engine: Engine,
  node: ComponentNode,
  tools: ReturnType<typeof createFAQTools>,
  options?: FAQEditingOptions,
  i18n?: I18n,
) {
  const { review } = tools
  const group = isFAQGroup(node)
  const pair = faqParts(node, review.richText)
  if (!group && !pair) return
  const owner = () =>
    engine.getSelection() === node.id ? findNode(engine.getTree(), node.id) : null
  const box = document.createElement('div')
  box.className = 'sigil-faq-fields'
  box.dataset.faqOwner = node.id
  container.appendChild(box)
  const listeners = new AbortController()
  const { signal } = listeners
  function button(run: () => void): HTMLButtonElement {
    const result = document.createElement('button')
    result.type = 'button'
    result.className = 'sigil-btn sigil-btn--ghost'
    result.addEventListener('click', run, { signal })
    return result
  }
  function selectItem(id: string, field?: FAQField, fromSearch = false): void {
    engine.select(id)
    if (engine.getSelection() !== id) return
    options?.revealSelection?.()
    const terms = fromSearch ? normalizeSearchText(review.query).split(' ').filter(Boolean) : []
    const question = container.querySelector<HTMLTextAreaElement>('[data-faq-field="question"]')
    const answer = container.querySelector<HTMLTextAreaElement>('[data-faq-field="answer"]')
    if (!question || !answer) return
    const questionText = normalizeSearchText(question.value)
    const answerTerms = terms.filter((term) => !questionText.includes(term))
    const useAnswer =
      field === 'answer' ||
      (!field && answerTerms.some((term) => normalizeSearchText(answer.value).includes(term)))
    const target = useAnswer ? answer : question
    if (target.disabled) {
      container.querySelector<HTMLButtonElement>('[data-faq-review-back]')?.focus()
      return
    }
    const searchable = useAnswer && answerTerms.length ? answerTerms : terms
    const match = matchRanges(target.value, searchable, true)[0]
    if (match) selectTextareaRange(target, match.start, match.end)
    else target.focus()
  }
  let sync: () => void
  let refreshAccess: (() => boolean) | undefined
  const importPath = new Set<string>()
  const watched = new Set<string>()
  if (group) {
    const state = review.group(node.id)
    const list = createFAQQuestionList(
      container.ownerDocument,
      state,
      (id, matches, field) => {
        const current = review.context(node.id)?.node
        const item = current?.children?.find((child) => child.id === id)
        if (!isFAQGroup(current) || !faqParts(item, review.richText) || owner() !== current) return
        review.begin(id, matches)
        selectItem(id, field, true)
      },
      signal,
      i18n,
    )
    review.mountList(list)
    signal.addEventListener('abort', () => review.unmountList(list), { once: true })
    const add = button(() => {
      const current = review.context(node.id)
      if (!options || !isFAQGroup(current?.node) || current.locked) return
      const item = options.createItem({
        question: uiText(i18n, 'faq.new_question', '新的問題'),
        answer: uiText(i18n, 'faq.new_answer', '請填寫答案。'),
      })
      const latest = review.context(node.id)
      if (!isFAQGroup(latest?.node) || latest.locked) return
      engine.insert(node.id, item)
      selectItem(item.id)
      container.querySelector<HTMLTextAreaElement>('[data-faq-field="question"]')?.select()
    })
    box.append(list.el)
    if (options) box.append(add)
    const batch = button(() => tools.open(node.id))
    if (tools.canImport) {
      batch.dataset.faqImportOpen = ''
      batch.setAttribute('aria-haspopup', 'dialog')
      box.prepend(batch)
    }
    let readable = false
    function access() {
      importPath.clear()
      const current = review.context(node.id, importPath)
      const group = isFAQGroup(current?.node) ? current.node : undefined
      add.disabled = batch.disabled = !group || !!current?.locked
      return group
    }
    refreshAccess = () => !!access() !== readable
    sync = () => {
      const current = access()
      readable = !!current
      add.textContent = uiText(i18n, 'faq.add', '新增問答')
      batch.textContent = faqImportText(container.ownerDocument, i18n, 'title')
      watched.clear()
      const items: FAQQuestion[] = []
      for (const item of current?.children ?? []) {
        watched.add(item.id)
        if (item.tagName?.toLowerCase() === 'details') {
          for (const child of (item.children ?? []).slice(0, 2)) watched.add(child.id)
        }
        const fields = faqParts(item, review.richText)
        if (!fields) continue
        items.push({
          id: item.id,
          question: fields.question.content ?? '',
          answer: fields.answer.content ?? '',
        })
      }
      list.update(items)
    }
  } else {
    function visitNeighbor(offset: -1 | 1) {
      const current = review.context(node.id)
      const run = review.members(current?.parent, node.id)
      const id = run && run.ids[run.index + offset]
      if (!id || owner() !== current?.node) return
      review.advance(id)
      selectItem(id, undefined, true)
    }
    const back = button(() => {
      const current = review.context(node.id)
      if (isFAQGroup(current?.parent))
        review.returnToGroup(current.parent.id, node.id, options?.revealSelection)
    })
    back.dataset.faqReviewBack = ''
    const position = button(() => tools.openPosition(node.id, position))
    position.dataset.faqPositionOpen = ''
    position.setAttribute('aria-haspopup', 'dialog')
    const positionStatus = document.createElement('span')
    positionStatus.id = 'sigil-faq-position-status-' + createId()
    positionStatus.dataset.faqPositionStatus = ''
    positionStatus.setAttribute('role', 'status')
    position.setAttribute('aria-describedby', positionStatus.id)
    const navigation = document.createElement('div')
    navigation.className = 'sigil-faq-review-nav'
    const previous = button(() => visitNeighbor(-1))
    const next = button(() => visitNeighbor(1))
    previous.dataset.faqReviewPrev = ''
    next.dataset.faqReviewNext = ''
    const progress = document.createElement('span')
    navigation.append(previous, progress, next)
    const fields = (['question', 'answer'] as const).map((key) => {
      const label = document.createElement('label')
      label.className = 'sigil-field'
      const caption = document.createElement('span')
      caption.className = 'sigil-field-label'
      const input = document.createElement('textarea')
      input.rows = key === 'question' ? 2 : 3
      input.className = 'sigil-input'
      input.dataset.faqField = key
      input.addEventListener(
        'input',
        () => {
          const current = review.context(node.id)
          const child = faqParts(current?.node, review.richText)?.[key]
          if (
            current &&
            !current.locked &&
            child &&
            !child.locked &&
            child.content !== input.value &&
            owner() === current.node
          )
            engine.update(child.id, { content: input.value })
        },
        { signal },
      )
      label.append(caption, input)
      box.append(label)
      return { key, input, caption }
    })
    const actions = document.createElement('div')
    actions.className = 'sigil-faq-item-actions'
    actions.append(back)
    if (engine.reorderChildren) actions.append(position)
    box.append(navigation, actions)
    if (engine.reorderChildren) box.append(positionStatus)
    sync = () => {
      watched.clear()
      positionStatus.textContent = ''
      const current = review.context(node.id, watched)
      const latest = faqParts(current?.node, review.richText)
      if (engine.reorderChildren) {
        position.textContent = faqPositionText(container.ownerDocument, i18n, 'title')
        position.hidden = !canPositionFAQ(engine.getTree(), node.id, review.richText, watched)
      }
      for (const leaf of (owner()?.children ?? []).slice(0, 2)) watched.add(leaf.id)
      const run = review.members(current?.parent, node.id, watched)
      navigation.hidden = !run || run.ids.length < 2
      if (run) {
        previous.disabled = run.index === 0
        next.disabled = run.index === run.ids.length - 1
        previous.textContent = uiText(i18n, 'faq.previous', '上一題')
        next.textContent = uiText(i18n, 'faq.next', '下一題')
        progress.textContent = run.index + 1 + ' / ' + run.ids.length
      }
      for (const { key, input, caption } of fields) {
        caption.textContent =
          key === 'question'
            ? uiText(i18n, 'faq.question', '問題')
            : uiText(i18n, 'faq.answer', '答案')
        const child = latest?.[key]
        if (child) watched.add(child.id)
        input.disabled = !child || !!current?.locked || !!child.locked
        if (input.value !== (child?.content ?? '')) input.value = child?.content ?? ''
      }
      back.hidden = !isFAQGroup(current?.parent)
      back.textContent = uiText(i18n, 'faq.back', '返回問答清單')
      actions.hidden = back.hidden && (!engine.reorderChildren || position.hidden)
    }
  }
  sync()
  const unsubscribe = engine.subscribe((event) => {
    if (event.type !== 'patch' || signal.aborted) return
    const patch = event.patch
    if (patch.type === 'update') {
      if (group && patch.id !== node.id && !watched.has(patch.id) && importPath.has(patch.id)) {
        if (refreshAccess?.()) sync()
        return
      }
      if (!watched.has(patch.id) && patch.id !== node.id) return
    }
    sync()
  })
  return {
    refreshLocale: sync,
    destroy() {
      listeners.abort()
      unsubscribe()
    },
  }
}
