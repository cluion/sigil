import type { ComponentNode, RichTextResolver } from '@cluion/sigil-core'
import { isOpaqueComponent } from './component-name.js'
import { documentTag, hasDocumentChildren } from './component-path.js'

const sectionTags = new Set([
  'section',
  'article',
  'main',
  'aside',
  'nav',
  'header',
  'footer',
  'form',
  'fieldset',
  'details',
  'figure',
])

interface Section {
  node: ComponentNode
  parent: Section | undefined
  order: number
}

export function indexPageQualitySections(
  root: ComponentNode,
  richText?: Pick<RichTextResolver, 'supports'>,
) {
  const sections = new Map<string, Section>()
  const containingSection = new Map<string, Section>()

  function visit(node: ComponentNode, enclosing?: Section) {
    const tag = documentTag(node)
    const opaque = isOpaqueComponent(node, { richText })
    let section = enclosing
    if (node !== root && !opaque && (node.type === 'section' || sectionTags.has(tag))) {
      section = { node, parent: enclosing, order: sections.size }
      sections.set(node.id, section)
    }
    if (section) containingSection.set(node.id, section)
    if (!opaque && hasDocumentChildren(tag)) {
      for (const child of node.children ?? []) visit(child, section)
    }
  }
  visit(root)

  function* containing(id: string) {
    let section = containingSection.get(id)
    while (section) {
      yield section.node.id
      section = section.parent
    }
  }

  return {
    read: (id: string) => sections.get(id),
    containing,
    includes(sectionId: string, nodeId: string) {
      for (const id of containing(nodeId)) if (id === sectionId) return true
      return false
    },
    label(id: string, name: (node: ComponentNode) => string): string {
      const path: string[] = []
      let section = sections.get(id)
      while (section) {
        path.push(name(section.node))
        section = section.parent
      }
      return path.reverse().join(' › ')
    },
  }
}
