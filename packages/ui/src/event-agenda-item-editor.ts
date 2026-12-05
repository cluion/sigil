import {
  findNode,
  type ComponentNode,
  type Engine,
  type I18n,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { isOpaqueComponent } from './component-name.js'
import {
  createEventAgendaFields,
  eventAgendaText,
  isEventAgendaList,
  readEventAgendaItem,
  type CreateEventAgendaItem,
  type SessionDraft,
} from './event-agenda-fields.js'
import { uiText } from './i18n.js'
import { attribute } from './link-destination.js'
import { readNativeList } from './native-list.js'

type RichText = Pick<RichTextResolver, 'supports'>

type Parts = NonNullable<ReturnType<typeof readEventAgendaItem>>

function text(part?: ComponentNode): string {
  return part?.content ?? ''
}

function values(source: Parts): SessionDraft {
  return {
    time: text(source.time),
    title: text(source.title),
    description: text(source.description),
  }
}

function sameFields(a: Parts, b: Parts) {
  return (['time', 'title', 'description'] as const).every(
    (field) => a[field]?.id === b[field]?.id && text(a[field]) === text(b[field]),
  )
}

function withText(node: ComponentNode, value: string) {
  return text(node).trim() === value ? node : { ...node, content: value }
}

interface Options {
  doc: Document
  engine: Engine
  node: ComponentNode
  listId: string
  createItem: CreateEventAgendaItem
  goBack: () => void
  richText?: RichText
  i18n?: I18n
}

export function createEventAgendaItemEditor(opts: Options) {
  const { doc, engine, node, listId, createItem, richText, i18n } = opts
  const initial = readEventAgendaItem(node)
  if (
    !initial ||
    [initial.time, initial.title, initial.description].some(
      (part) => part && isOpaqueComponent(part, { richText }),
    )
  )
    return
  let source = initial
  let applying = false
  const events = new AbortController()
  const { signal } = events
  const form = createEventAgendaFields(doc, i18n, signal, apply, 'edit')
  const reload = doc.createElement('button')
  reload.type = 'button'
  reload.className = 'sigil-btn sigil-btn--ghost'
  const back = doc.createElement('button')
  back.type = 'button'
  back.className = 'sigil-btn sigil-btn--ghost sigil-list-back'
  back.addEventListener(
    'click',
    () => {
      if (back.isConnected && !back.closest('[hidden],[inert]')) opts.goBack()
    },
    { signal },
  )
  form.el.append(reload, back)
  form.setValues(values(source))

  function current() {
    if (signal.aborted || engine.getSelection() !== node.id) return
    const root = engine.getTree()
    const list = readNativeList(root, listId, richText)
    if (!list || !isEventAgendaList(list)) return
    const item = list.children?.find((child) => child.id === node.id)
    const current = item && readEventAgendaItem(item)
    if (!item || !current) return
    const { time, title, details, description } = current
    const editable = [item, time, title, details, description].every(
      (part) =>
        !part ||
        (!part.locked &&
          !part.hidden &&
          attribute(part, 'hidden') === undefined &&
          attribute(part, 'inert') === undefined &&
          attribute(part, 'aria-hidden')?.trim().toLowerCase() !== 'true' &&
          !isOpaqueComponent(part, { richText })),
    )
    if (engine.getTree() === root && engine.getSelection() === node.id) {
      return { root, item, parts: current, editable }
    }
  }
  function replaceValues(next: Parts) {
    source = next
    form.setValues(values(next))
  }
  function sync() {
    if (applying) return
    const live = current()
    const changed = !!live && !sameFields(source, live.parts)
    if (changed && live.editable && !form.hasChanges()) replaceValues(live.parts)
    const stale = !!live && !sameFields(source, live.parts)
    form.setBlocked(!live?.editable ? 'unavailable' : stale ? 'stale' : undefined)
    reload.hidden = !live?.editable || !stale
  }
  function apply(draft: SessionDraft) {
    const live = current()
    if (!live?.editable || !sameFields(source, live.parts)) {
      sync()
      return 'changed'
    }
    const { time, title, details, description } = live.parts
    const nextTime = withText(time, draft.time)
    const nextTitle = withText(title, draft.title)
    const content = draft.description ?? ''
    const newDescription =
      !description && content ? readEventAgendaItem(createItem(draft))?.description : undefined
    const paragraph = description ?? newDescription
    const nextDescription = paragraph && withText(paragraph, content)
    if (content && !nextDescription) return 'failed'
    if (!description && nextDescription && findNode(live.root, nextDescription.id)) return 'failed'
    const nextDetails = {
      ...details,
      children: nextDescription ? [nextTitle, nextDescription] : [nextTitle],
    }
    const children = [nextTime, nextDetails]
    if (
      [nextTime, nextTitle, nextDescription, nextDetails, { ...live.item, children }].some(
        (part) => part && isOpaqueComponent(part, { richText }),
      )
    )
      return 'failed'
    if (
      engine.getTree() !== live.root ||
      engine.getSelection() !== node.id ||
      !form.el.isConnected ||
      form.el.closest('[hidden],[inert]')
    ) {
      sync()
      return 'changed'
    }
    applying = true
    let failed = false
    try {
      engine.update(node.id, { children })
    } catch {
      failed = true
    } finally {
      applying = false
    }
    const saved = current()
    if (
      saved &&
      sameFields(
        { time: nextTime, title: nextTitle, details: nextDetails, description: nextDescription },
        saved.parts,
      )
    ) {
      replaceValues(saved.parts)
      sync()
      return 'saved'
    }
    sync()
    return failed ? 'failed' : 'changed'
  }
  reload.addEventListener(
    'click',
    () => {
      const live = current()
      if (
        reload.hidden ||
        !live?.editable ||
        !reload.isConnected ||
        reload.closest('[hidden],[inert]')
      )
        return
      replaceValues(live.parts)
      sync()
      form.focus()
    },
    { signal },
  )
  return {
    el: form.el,
    sync,
    translate() {
      form.translate()
      reload.textContent = eventAgendaText(doc, i18n, 'reload')
      back.textContent = uiText(i18n, 'list.back', eventAgendaText(doc, i18n, 'back'))
    },
    focus: form.focus,
    destroy: () => events.abort(),
  }
}
