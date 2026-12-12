import { createId, type ComponentNode, type ResponsiveDevice } from '@cluion/sigil-core'
import { componentDisplayName, isOpaqueComponent } from './component-name.js'
import { hasDocumentChildren, pageDevices } from './component-path.js'
import { protectedNode } from './inline-list-edit.js'
import type { InlineTextLinkCapture } from './inline-text-link.js'
import {
  authoredHeadingTitle,
  visibleSectionDevices,
  indexLayerSections,
  layerSectionTitles,
} from './layer-section.js'
import { attribute, targetDevices, pageTargets, sectionHref } from './link-destination.js'

export interface InlineLinkSection {
  id: string
  label: string
  anchor?: string
  devices?: readonly ResponsiveDevice[]
}

function sectionIndex(capture: InlineTextLinkCapture) {
  const { root, source, options } = capture
  const anchors = pageTargets(root, source.id)
  const { headingTitles, sections } = indexLayerSections(root, options.richText)
  const choices: InlineLinkSection[] = []
  const parents = new Map<string, readonly string[]>()
  function visit(
    node: ComponentNode,
    writable: boolean,
    groups: readonly string[],
    inherited = pageDevices,
  ) {
    const tag = (node.tagName ?? options.registry?.get(node.type)?.tagName ?? '').toLowerCase()
    const visible = visibleSectionDevices(node, targetDevices(node, inherited))
    if (
      !visible.length ||
      attribute(node, 'aria-hidden')?.trim().toLowerCase() === 'true' ||
      isOpaqueComponent(node, options) ||
      attribute(node, 'inert') !== undefined ||
      ['head', 'script', 'style', 'template', 'noscript', 'meta', 'link', 'base', 'title'].includes(
        tag,
      )
    )
      return
    writable &&= !protectedNode(node)
    const anchor = attribute(node, 'id')
    const namedSection = (node.type === 'section' || tag === 'section') && node.name?.trim()
    const heading =
      /^h[1-6]$/.test(tag) &&
      (headingTitles.get(node.id) || authoredHeadingTitle(node, node.content ?? ''))
    if (
      node !== source &&
      (anchor
        ? anchors.counts.get(anchor) === 1 && sectionHref(anchor, anchors.hasTarget)
        : writable && hasDocumentChildren(tag) && (heading || namedSection))
    ) {
      const label = heading || componentDisplayName(node, options)
      choices.push({ id: node.id, label, anchor: anchor || undefined, devices: visible })
      parents.set(node.id, groups)
    }
    if (hasDocumentChildren(tag)) {
      const next = namedSection ? [...groups, namedSection] : groups
      for (const child of node.children ?? []) visit(child, writable, next, visible)
    }
  }
  visit(root, true, [], anchors.sourceDevices)
  const groups = new Map<string, InlineLinkSection[]>()
  function groupChoices() {
    groups.clear()
    for (const choice of choices) {
      const peers = groups.get(choice.label)
      if (peers) peers.push(choice)
      else groups.set(choice.label, [choice])
    }
  }
  groupChoices()
  for (const peers of groups.values()) {
    if (peers.length === 1) continue
    for (const item of peers) {
      const detail = item.anchor
        ? '#' + item.anchor
        : [
            ...new Set([...parents.get(item.id)!, ...layerSectionTitles(sections.get(item.id))]),
          ].join(' › ')
      if (detail) item.label += ' · ' + detail
    }
  }
  groupChoices()
  for (const peers of groups.values()) {
    if (peers.length > 1)
      peers.forEach((item, i) => {
        item.label += ` (${i + 1}/${peers.length})`
      })
  }
  return { choices, anchors }
}

export function collectInlineLinkSections(capture: InlineTextLinkCapture): InlineLinkSection[] {
  return sectionIndex(capture).choices
}

export function resolveInlineLinkSection(capture: InlineTextLinkCapture, targetId: string) {
  const { choices, anchors } = sectionIndex(capture)
  const target = choices.find((item) => item.id === targetId)
  if (!target) return
  let anchor = target.anchor
  if (!anchor) {
    do {
      anchor = 'section-' + createId()
    } while (anchors.hasTarget(anchor))
  }
  const href = sectionHref(anchor, anchors.hasTarget)
  if (href) return { href, anchor, assign: !target.anchor }
}
