import type { SigilApp } from '@cluion/sigil-app'
import {
  createId,
  findComponentPath,
  isLinkDestination,
  readPageMetadataUrl,
  updateNode,
  type ComponentNode,
  type ResponsiveDevice,
  type SigilDoc,
} from '@cluion/sigil-core'
import {
  collectLinkPageSections,
  createIncomingPageLinkFinder,
  type IncomingPageLink,
} from '@cluion/sigil-ui'
import { readDraftDocument } from './photo-draft'

export const repairParameter = 'review-link-repair'
const repairStoragePrefix = 'sigil-demo-incoming-link-repair:'
const devices: readonly ResponsiveDevice[] = ['desktop', 'tablet', 'mobile']

export interface DraftLinkRepairPlan {
  sourceKey: string
  targetKey: string
  sourceId: string
  oldHref: string
  anchor: string
}

export function hasRepairableDestination(link: IncomingPageLink) {
  return (
    (link.status === 'missing' || link.status === 'ambiguous' || link.status === 'hidden') &&
    !link.href.includes(':~:')
  )
}

export function draftLinkHref(oldHref: string, anchor: string) {
  const page = oldHref.trim().split('#', 1)[0]!
  return anchor ? page + '#' + encodeURIComponent(anchor).replaceAll("'", '%27') : page
}

function editableHref(root: ComponentNode, id: string, href: string) {
  const path = findComponentPath(root, id)
  const node = path.at(-1)
  if (
    node?.tagName?.toLowerCase() !== 'a' ||
    path.some(
      (part) =>
        part.locked || part.shortcode || part.type === 'shortcode' || part.type === 'rich-text',
    )
  )
    return
  const names = Object.keys(node.attributes ?? {}).filter((name) => name.toLowerCase() === 'href')
  if (names.length === 1 && node.attributes?.[names[0]!] === href) return names[0]
}

export function draftLinkRepairChoices(target: SigilDoc, source: SigilDoc, link: IncomingPageLink) {
  if (!hasRepairableDestination(link) || !editableHref(source.root, link.sourceId, link.href))
    return []
  const finder = createIncomingPageLinkFinder(target)
  const page = readPageMetadataUrl(target.meta?.canonicalUrl)
  if (!finder || !page) return []
  if (
    !finder(source).some(
      (item) => item.sourceId === link.sourceId && hasRepairableDestination(item),
    )
  )
    return []
  const choices = [{ anchor: '', title: '整頁' }, ...collectLinkPageSections(target.root)]
  const hiddenOn = devices.filter((device) => !link.devices.includes(device))
  const probe: SigilDoc = {
    version: 1,
    root: {
      id: 'root',
      type: 'section',
      children: choices.map(({ anchor }, index) => ({
        id: String(index),
        type: 'text',
        tagName: 'a',
        attributes: { href: draftLinkHref(page, anchor) },
        hiddenOn,
      })),
    },
  }
  return finder(probe).flatMap(({ sourceId, fragment, status }) => {
    const option = choices[Number(sourceId)]
    return option && option.anchor === fragment && (status === 'page' || status === 'section')
      ? [option]
      : []
  })
}

export function stageDraftLinkRepair(url: URL, plan: DraftLinkRepairPlan) {
  const token = createId()
  sessionStorage.setItem(repairStoragePrefix + token, JSON.stringify(plan))
  url.searchParams.set(repairParameter, token)
}

export function takeDraftLinkRepair(sourceKey: string, targetKey?: string) {
  const url = new URL(location.href)
  const token = url.searchParams.get(repairParameter)
  if (token === null) return
  url.searchParams.delete(repairParameter)
  history.replaceState(history.state, '', url)
  if (!targetKey || !/^c-[a-z0-9-]{4,60}$/.test(token)) return
  try {
    const key = repairStoragePrefix + token
    const saved = sessionStorage.getItem(key)
    sessionStorage.removeItem(key)
    const plan: DraftLinkRepairPlan | null = JSON.parse(saved ?? 'null')
    if (
      plan?.sourceKey === sourceKey &&
      plan.targetKey === targetKey &&
      typeof plan.sourceId === 'string' &&
      typeof plan.oldHref === 'string' &&
      typeof plan.anchor === 'string' &&
      isLinkDestination(plan.oldHref.trim())
    )
      return plan
  } catch {
    // Navigation still selects the source when a repair draft cannot be read.
  }
}

function reviewRepair(source: SigilDoc, plan: DraftLinkRepairPlan) {
  const draft = localStorage.getItem(plan.targetKey)
  if (!draft) return
  const target = readDraftDocument(draft)
  const find = createIncomingPageLinkFinder(target)
  const name = editableHref(source.root, plan.sourceId, plan.oldHref)
  const oldLink = find?.(source).find(({ sourceId }) => sourceId === plan.sourceId)
  if (!name || !oldLink || !hasRepairableDestination(oldLink)) return
  const candidate = draftLinkHref(plan.oldHref, plan.anchor)
  const section =
    plan.anchor && collectLinkPageSections(target.root).find(({ anchor }) => anchor === plan.anchor)
  if (plan.anchor && !section) return
  const updated = updateNode(source.root, plan.sourceId, { attributes: { [name]: candidate } })
  const link = find?.({ ...source, root: updated }).find(
    ({ sourceId }) => sourceId === plan.sourceId,
  )
  if (!link || link.status !== (plan.anchor ? 'section' : 'page') || link.fragment !== plan.anchor)
    return
  return { name, candidate, title: section ? section.title : '整頁', sourceName: oldLink.name }
}

export function openDraftLinkRepair(
  app: SigilApp,
  plan: DraftLinkRepairPlan,
  trigger: HTMLElement,
  onApplied: () => void,
) {
  const dialog = document.querySelector<HTMLDialogElement>('#draft-link-repair-confirmation')!
  const current = dialog.querySelector<HTMLElement>('#draft-link-repair-current')!
  const replacement = dialog.querySelector<HTMLElement>('#draft-link-repair-replacement')!
  const context = dialog.querySelector<HTMLElement>('#draft-link-repair-context')!
  const feedback = dialog.querySelector<HTMLElement>('#draft-link-repair-status')!
  const cancel = dialog.querySelector<HTMLButtonElement>('#draft-link-repair-cancel')!
  const apply = dialog.querySelector<HTMLButtonElement>('#draft-link-repair-apply')!
  let initial: ReturnType<typeof reviewRepair>
  try {
    initial = reviewRepair(app.toJSON(), plan)
  } catch {
    initial = undefined
  }
  current.textContent = plan.oldHref
  replacement.textContent = initial?.candidate ?? ''
  context.textContent = initial
    ? [initial.sourceName, initial.title].filter(Boolean).join(' · ')
    : ''
  feedback.textContent = initial ? '' : '連結或目的章節已變更。請返回連入連結檢查。'
  apply.disabled = !initial
  const pending = new AbortController()
  const { signal } = pending
  cancel.addEventListener('click', () => dialog.close(), { signal })
  dialog.addEventListener(
    'close',
    () => {
      pending.abort()
      if (trigger instanceof HTMLElement && trigger.getClientRects().length) trigger.focus()
    },
    { once: true, signal },
  )
  apply.addEventListener(
    'click',
    () => {
      if (!dialog.open || !initial) return
      try {
        const root = app.engine.getTree()
        const change = reviewRepair(app.toJSON(), plan)
        const saved = localStorage.getItem(plan.sourceKey)
        const savedSource = saved && readDraftDocument(saved)
        if (
          !change ||
          change.title !== initial.title ||
          change.candidate !== initial.candidate ||
          !savedSource ||
          !editableHref(savedSource.root, plan.sourceId, plan.oldHref)
        ) {
          feedback.textContent = '連結或目的章節已變更。請返回連入連結檢查。'
          return
        }
        const updated = app.engine.updateLinkDestinations?.(
          root,
          new Map([[plan.sourceId, { name: change.name, value: change.candidate }]]),
        )
        if (updated) {
          dialog.close()
          onApplied()
        } else {
          feedback.textContent = '目前無法更新這條連結。請確認來源仍可編輯。'
        }
      } catch {
        feedback.textContent = '無法核對來源或目的草稿。請返回清單後再試。'
      }
    },
    { signal },
  )
  dialog.showModal()
  cancel.focus()
}
