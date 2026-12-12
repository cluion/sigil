import {
  createId,
  findNode,
  type ComponentNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { isOpaqueComponent } from './component-name.js'
import { documentTag, findComponentPath } from './component-path.js'
import { uiText } from './i18n.js'
import { protectedNode } from './inline-list-edit.js'
import { attribute, attributeKey, destination } from './link-destination.js'

const copy = {
  title: ['引言內容', 'Quotation content'],
  quote: ['引言文字', 'Quote'],
  author: ['作者或講者', 'Author or speaker'],
  source: ['出處名稱', 'Source title'],
  href: ['出處連結', 'Source link'],
  apply: ['套用引言', 'Apply quotation'],
  reset: ['放棄草稿', 'Discard draft'],
  reload: ['載入目前引言', 'Load current quotation'],
  stale: [
    '引言內容已變更。可載入目前內容後再編輯。',
    'The quotation changed. Load the current text to continue.',
  ],
  unavailable: ['這段引言目前無法編輯。', 'This quotation cannot be edited right now.'],
  missingQuote: ['請填寫引言文字。', 'Enter the quotation text.'],
  missingSource: ['請填寫這個連結的出處名稱。', 'Enter a source title for this link.'],
  invalidLink: ['請輸入有效的連結網址。', 'Enter a valid link address.'],
  saved: ['已套用引言。', 'Quotation applied.'],
  failed: [
    '目前無法套用，草稿已保留。',
    'Could not apply the quotation. Your draft is still here.',
  ],
} as const

const fields = ['quote', 'author', 'source', 'href'] as const
type Field = (typeof fields)[number]
type Draft = Record<Field, string>
export type CreateQuotation = (values: Omit<Draft, 'href'> & { href?: string }) => ComponentNode
type Options = {
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  createQuotation?: CreateQuotation
}

function plainText(node: ComponentNode | undefined, tag: string): node is ComponentNode {
  return !!node && documentTag(node) === tag && node.type === 'text' && !node.children?.length
}

export function readQuotation(node: ComponentNode) {
  if (
    documentTag(node) !== 'figure' ||
    node.content ||
    !node.children?.length ||
    node.children.length > 2
  )
    return
  const [block, caption] = node.children
  const quote = block?.children?.[0]
  if (
    !block ||
    documentTag(block) !== 'blockquote' ||
    block.content ||
    block.children?.length !== 1 ||
    !plainText(quote, 'p')
  )
    return
  if (caption && (documentTag(caption) !== 'figcaption' || caption.content)) return
  const parts = caption?.children ?? []
  const author = plainText(parts[0], 'span') ? parts[0] : undefined
  const cite = parts[author ? 1 : 0]
  const source = cite?.children?.[0]
  if (parts.length > (author ? 2 : 1)) return
  if (
    cite &&
    (documentTag(cite) !== 'cite' ||
      cite.content ||
      cite.children?.length !== 1 ||
      !plainText(source, 'a'))
  )
    return
  return { node, block, quote, caption, author, cite, source }
}

type Quotation = NonNullable<ReturnType<typeof readQuotation>>
const partKeys = ['block', 'quote', 'caption', 'author', 'cite', 'source'] as const

function values({ quote, author, source }: Quotation): Draft {
  return {
    quote: quote.content ?? '',
    author: author?.content ?? '',
    source: source?.content ?? '',
    href: attribute(source, 'href') ?? '',
  }
}

function sameValues(previous: Draft, next: Draft) {
  return fields.every((key) => previous[key] === next[key])
}

function sameQuotation(previous: Quotation, next: Quotation) {
  return (
    partKeys.every((key) => previous[key]?.id === next[key]?.id) &&
    sameValues(values(previous), values(next))
  )
}

function hasAnchor(node?: ComponentNode): boolean {
  return (
    !!node &&
    (attribute(node, 'id') !== undefined ||
      (documentTag(node) === 'a' && attribute(node, 'name') !== undefined))
  )
}

function buildChildren(live: Quotation, draft: Draft, factory?: CreateQuotation) {
  const { quote, block } = live
  const nextBlock = { ...block, children: [{ ...quote, content: draft.quote }] }
  const keepAuthor = !!draft.author || hasAnchor(live.author)
  const keepSource =
    !!draft.source || !!draft.href || hasAnchor(live.cite) || hasAnchor(live.source)
  if (!keepAuthor && !keepSource && !hasAnchor(live.caption)) return [nextBlock]
  const needsParts = (keepAuthor && !live.author) || (keepSource && !live.source)
  const newParts =
    needsParts && factory && readQuotation(factory({ ...draft, href: draft.href || undefined }))
  const caption = live.caption || (newParts && newParts.caption)
  const author = live.author || (newParts && newParts.author)
  const cite = live.cite || (newParts && newParts.cite)
  const source = live.source || (newParts && newParts.source)
  if (!caption || (keepAuthor && !author) || (keepSource && (!cite || !source))) return
  const attribution: ComponentNode[] = []
  if (keepAuthor && author) attribution.push({ ...author, content: draft.author })
  if (keepSource && cite && source) {
    const attributes = { ...source.attributes }
    for (const key of Object.keys(attributes))
      if (key.toLowerCase() === 'href') delete attributes[key]
    if (draft.href) attributes[attributeKey(source, 'href')] = draft.href
    attribution.push({ ...cite, children: [{ ...source, content: draft.source, attributes }] })
  }
  return [nextBlock, { ...caption, children: attribution }]
}

export function createQuotationFields(
  doc: Document,
  engine: Engine,
  initial: Quotation,
  options?: Options,
) {
  const controller = new AbortController()
  const { signal } = controller
  let source = initial
  let baseline = values(initial)
  let shown = baseline
  let result: 'saved' | 'failed' | undefined
  let applying = false
  const el = doc.createElement('form')
  el.className = 'sigil-quotation-fields'
  const heading = doc.createElement('h4')
  heading.id = 'sigil-quotation-' + createId()
  el.setAttribute('aria-labelledby', heading.id)
  const style = doc.createElement('style')
  style.textContent = `
.sigil-quotation-fields { display:grid; gap:8px; min-inline-size:0; }
.sigil-quotation-fields :is(h4,p) { margin:0; overflow-wrap:anywhere; }
.sigil-quotation-fields label { display:grid; gap:4px; min-inline-size:0; }
.sigil-quotation-fields label span { font-weight:600; }
.sigil-quotation-fields :is(input,textarea) { box-sizing:border-box; inline-size:100%; min-inline-size:0; }
.sigil-quotation-fields textarea { min-block-size:5rem; resize:vertical; }
.sigil-quotation-fields footer { display:flex; flex-wrap:wrap; gap:8px; }
.sigil-quotation-fields small { color:var(--sigil-color-danger,#b42318); }
.sigil-quotation-fields [aria-invalid=true] { border-color:var(--sigil-color-danger,#b42318); }
@media (pointer:coarse),(max-width:520px) {
  .sigil-quotation-fields :is(input,button) { min-block-size:44px; }
  .sigil-quotation-fields :is(input,textarea) { font-size:16px; }
}
`
  el.append(style, heading)
  function t(key: keyof typeof copy) {
    const locale =
      (options?.i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ??
      doc.documentElement.lang
    return uiText(options?.i18n, 'quotation.' + key, copy[key][/^en(?:-|$)/i.test(locale) ? 1 : 0])
  }
  const rows = fields.map((key) => {
    const label = doc.createElement('label')
    const caption = doc.createElement('span')
    caption.id = heading.id + '-' + key
    const input = key === 'quote' ? doc.createElement('textarea') : doc.createElement('input')
    input.className = 'sigil-input'
    input.setAttribute('aria-labelledby', caption.id)
    if (key === 'href') {
      input.inputMode = 'url'
      input.spellcheck = false
    }
    const error = doc.createElement('small')
    error.id = caption.id + '-error'
    label.append(caption, input, error)
    el.append(label)
    return { key, caption, input, error }
  })
  const notice = doc.createElement('p')
  notice.className = 'sigil-muted'
  notice.setAttribute('role', 'status')
  const actions = doc.createElement('footer')
  const apply = doc.createElement('button')
  apply.type = 'submit'
  apply.className = 'sigil-btn sigil-btn--primary'
  const reset = doc.createElement('button')
  reset.type = 'button'
  reset.className = 'sigil-btn sigil-btn--ghost'
  actions.append(apply, reset)
  el.append(notice, actions)

  const unavailable = (node: ComponentNode) =>
    protectedNode(node) || isOpaqueComponent(node, options ?? {})
  function current() {
    if (signal.aborted || engine.getSelection() !== initial.node.id) return
    const root = engine.getTree()
    const path = findComponentPath(root, initial.node.id)
    const selected = path.at(-1)
    const quotation = selected && readQuotation(selected)
    if (!quotation) return
    const editable =
      !path.some(unavailable) &&
      !partKeys.some((key) => quotation[key] && unavailable(quotation[key]!))
    if (root === engine.getTree() && engine.getSelection() === initial.node.id)
      return { root, quotation, editable }
  }
  function readDraft(): Draft {
    return {
      quote: rows[0]!.input.value,
      author: rows[1]!.input.value,
      source: rows[2]!.input.value,
      href: rows[3]!.input.value,
    }
  }
  function load(next: Quotation) {
    source = next
    baseline = values(next)
    for (const { key, input } of rows) input.value = baseline[key]
    shown = readDraft()
  }
  function clearErrors() {
    for (const { input, error } of rows) {
      input.removeAttribute('aria-invalid')
      input.removeAttribute('aria-describedby')
      error.hidden = true
    }
  }
  function invalid(key: Field, message: keyof typeof copy) {
    const { input, error } = rows.find((row) => row.key === key)!
    error.textContent = t(message)
    error.hidden = false
    input.setAttribute('aria-invalid', 'true')
    input.setAttribute('aria-describedby', error.id)
    input.focus()
  }
  function sync() {
    if (applying) return
    const live = current()
    const modified = !sameValues(shown, readDraft())
    if (live?.editable && !modified && !sameQuotation(source, live.quotation)) load(live.quotation)
    const stale = !!live && !sameQuotation(source, live.quotation)
    for (const { key, input } of rows) {
      const available =
        key === 'quote' ||
        options?.createQuotation ||
        (key === 'author' ? source.author : source.source)
      input.disabled = !live?.editable || stale || !available
    }
    apply.disabled = !live?.editable || stale || !modified
    reset.hidden = !live?.editable || (!modified && !stale)
    reset.textContent = t(stale ? 'reload' : 'reset')
    notice.textContent = !live?.editable
      ? t('unavailable')
      : stale
        ? t('stale')
        : result
          ? t(result)
          : ''
    notice.hidden = !notice.textContent
  }
  const usable = () => el.isConnected && !el.closest('[hidden],[inert]')
  el.addEventListener(
    'input',
    () => {
      result = undefined
      clearErrors()
      sync()
    },
    { signal },
  )
  reset.addEventListener(
    'click',
    () => {
      const live = current()
      if (!usable() || !live?.editable) return
      load(live.quotation)
      result = undefined
      clearErrors()
      sync()
      rows[0]!.input.focus({ preventScroll: true })
    },
    { signal },
  )
  el.addEventListener(
    'submit',
    (event) => {
      event.preventDefault()
      const live = current()
      if (!usable() || applying || !live?.editable || !sameQuotation(source, live.quotation))
        return sync()
      const draft = readDraft()
      if (sameValues(shown, draft)) return
      for (const key of fields) {
        if (draft[key] === shown[key]) draft[key] = baseline[key]
        else if (key !== 'quote') draft[key] = draft[key].trim()
      }
      if (!draft.quote.trim()) return invalid('quote', 'missingQuote')
      if (
        draft.href &&
        !draft.source.trim() &&
        (draft.href !== baseline.href || draft.source !== baseline.source)
      )
        return invalid('source', 'missingSource')
      if (draft.href && draft.href !== baseline.href) {
        const href = destination('url', draft.href)
        if (!href) return invalid('href', 'invalidLink')
        draft.href = href
      }
      if (sameValues(baseline, draft)) {
        load(live.quotation)
        return sync()
      }
      const focus = doc.activeElement === apply
      applying = true
      try {
        const children = buildChildren(live.quotation, draft, options?.createQuotation)
        const candidate = children && readQuotation({ ...live.quotation.node, children })
        if (
          !candidate ||
          unavailable(candidate.node) ||
          partKeys.some((key) => candidate[key] && unavailable(candidate[key]!))
        )
          throw new Error('Invalid quotation')
        const ids = new Set([candidate.node.id])
        for (const key of partKeys) {
          const id = candidate[key]?.id
          if (!id) continue
          if (ids.has(id) || (id !== live.quotation[key]?.id && findNode(live.root, id)))
            throw new Error('Invalid quotation component ID')
          ids.add(id)
        }
        if (
          engine.getTree() !== live.root ||
          engine.getSelection() !== initial.node.id ||
          !usable()
        )
          return
        engine.update(initial.node.id, { children })
        const committed = findNode(engine.getTree(), initial.node.id)
        const next = committed && readQuotation(committed)
        if (next && sameValues(values(next), draft)) {
          load(next)
          clearErrors()
          result = 'saved'
        } else result = 'failed'
      } catch {
        result = 'failed'
      } finally {
        applying = false
        sync()
        if (focus && apply.disabled && usable()) rows[0]!.input.focus({ preventScroll: true })
      }
    },
    { signal },
  )
  load(initial)
  clearErrors()
  return {
    el,
    sync,
    translate() {
      heading.textContent = t('title')
      apply.textContent = t('apply')
      for (const { key, caption } of rows) caption.textContent = t(key)
      sync()
    },
    destroy: () => controller.abort(),
  }
}
