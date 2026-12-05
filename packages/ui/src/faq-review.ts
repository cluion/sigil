import {
  findComponentPath,
  type ComponentNode,
  type Engine,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { isOpaqueComponent } from './component-name.js'
import { createFAQQuestionListState, type createFAQQuestionList } from './faq-question-list.js'

type Resolver = Pick<RichTextResolver, 'supports'>
export type FAQField = 'question' | 'answer'
type QuestionList = ReturnType<typeof createFAQQuestionList>

export function isFAQGroup(
  node: ComponentNode | null | undefined,
): node is ComponentNode & { type: 'section' } {
  return (
    node?.type === 'section' &&
    !node.shortcode &&
    node.attributes?.['data-faq-accordion'] === 'true'
  )
}

export function faqParts(node: ComponentNode | null | undefined, richText?: Resolver) {
  if (
    node?.type !== 'section' ||
    node.tagName?.toLowerCase() !== 'details' ||
    isOpaqueComponent(node, { richText })
  )
    return
  const [question, answer] = node.children ?? []
  if (
    question?.tagName?.toLowerCase() === 'summary' &&
    question.type === 'text' &&
    !question.children?.length &&
    !isOpaqueComponent(question, { richText }) &&
    answer?.tagName?.toLowerCase() === 'p' &&
    answer.type === 'text' &&
    !answer.children?.length &&
    !isOpaqueComponent(answer, { richText })
  )
    return { question, answer }
}

/** Keep a proofreading pass local to its panel while the author edits its original matches. */
export function createFAQReview(engine: Engine, richText?: Resolver) {
  let groupId: string | undefined
  let state = createFAQQuestionListState()
  let list: QuestionList | undefined
  let pass: { ids: readonly string[]; included: Set<string>; current: string } | undefined
  const unsubscribe = engine.subscribe((event) => {
    if (event.type === 'selection' && event.id !== pass?.current) pass = undefined
  })
  function context(id: string, watched?: Set<string>) {
    if (engine.getSelection() !== id) return
    const tree = engine.getTree()
    const path = findComponentPath(tree, id)
    const node = path.at(-1)
    if (watched) for (const part of path) watched.add(part.id)
    if (!node || path.some((part) => isOpaqueComponent(part, { richText }))) return
    if (engine.getTree() !== tree || engine.getSelection() !== id) return
    return { node, parent: path.at(-2), locked: path.some((part) => part.locked) }
  }
  function members(parent: ComponentNode | undefined, id: string, watched?: Set<string>) {
    const activePass = pass
    if (!activePass || id !== activePass.current || !isFAQGroup(parent) || parent.id !== groupId)
      return
    const tree = engine.getTree()
    const available = new Set<string>()
    for (const item of parent.children ?? []) {
      if (!activePass.included.has(item.id)) continue
      if (watched) {
        watched.add(item.id)
        for (const child of (item.children ?? []).slice(0, 2)) watched.add(child.id)
      }
      if (faqParts(item, richText)) available.add(item.id)
    }
    if (pass !== activePass || tree !== engine.getTree() || id !== engine.getSelection()) return
    const ids = activePass.ids.filter((key) => available.has(key))
    const index = ids.indexOf(id)
    if (index !== -1) return { ids, index }
  }
  return {
    richText,
    context,
    members,
    group(id: string) {
      if (groupId !== id) {
        state = createFAQQuestionListState()
        groupId = id
        pass = undefined
      }
      return state
    },
    get query() {
      return state.query
    },
    sourceQuery(id: string) {
      return pass?.current === id ? state.query : ''
    },
    mountList(value: QuestionList) {
      list = value
    },
    unmountList(value: QuestionList) {
      if (list === value) list = undefined
    },
    focusInserted(id: string) {
      return list?.revealItem(id) ?? false
    },
    preserveFocus(panel: HTMLElement) {
      const active = panel.ownerDocument.activeElement
      if (!(active instanceof HTMLElement) || !panel.contains(active)) return
      const id = active.closest<HTMLElement>('[data-faq-owner]')?.dataset.faqOwner
      if (!id || id !== engine.getSelection()) return
      const row = active.dataset.faqItem
      const selector = [
        'data-faq-search',
        'data-faq-review-back',
        'data-faq-review-next',
        'data-faq-review-prev',
        'data-faq-position-open',
        'data-faq-clear',
      ].find((key) => active.hasAttribute(key))
      const field = active.dataset.faqField
      if (!row && !selector && !field) return
      const position =
        active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement
          ? {
              start: active.selectionStart,
              end: active.selectionEnd,
              direction: active.selectionDirection,
              scroll: active.scrollTop,
            }
          : undefined
      return () => {
        if (active.isConnected || engine.getSelection() !== id) return
        if (row) {
          if (list && !list.focusItem(row)) list.focusSearch()
          return
        }
        const target = panel.querySelector<
          HTMLButtonElement | HTMLInputElement | HTMLTextAreaElement
        >(field ? '[data-faq-field="' + field + '"]' : '[' + selector + ']')
        if (!target || target.disabled || target.closest('[hidden],[inert]')) return
        target.focus({ preventScroll: true })
        if (
          position &&
          (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement)
        ) {
          target.setSelectionRange(position.start, position.end, position.direction ?? undefined)
          target.scrollTop = position.scroll
        }
      }
    },
    begin(id: string, ids: readonly string[]) {
      pass = { current: id, ids, included: new Set(ids) }
    },
    advance(id: string) {
      if (pass) pass.current = id
    },
    returnToGroup(parentId: string, id: string, reveal?: () => void) {
      const ids = pass?.current === id && parentId === groupId ? pass.ids : [id]
      const index = ids.indexOf(id)
      engine.select(parentId)
      if (engine.getSelection() !== parentId) return
      reveal?.()
      if (engine.getSelection() !== parentId || !list || list.focusItem(id)) return
      for (let offset = index + 1; offset < ids.length; offset++)
        if (list.focusItem(ids[offset]!)) return
      for (let offset = index - 1; offset >= 0; offset--) if (list.focusItem(ids[offset]!)) return
      list.focusSearch()
    },
    destroy: unsubscribe,
  }
}
