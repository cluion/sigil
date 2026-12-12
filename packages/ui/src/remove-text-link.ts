import {
  createTypeRegistry,
  findNode,
  updateNode,
  type ComponentNode,
  type ComponentUpdate,
  type Engine,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { isOpaqueComponent } from './component-name.js'
import { findComponentPath, hasDocumentChildren } from './component-path.js'
import { protectedNode } from './inline-list-edit.js'
import { adapterClaimsChange } from './inline-text-link.js'
import { attribute } from './link-destination.js'

export interface TextLinkRemovalOptions {
  richText?: Pick<RichTextResolver, 'supports'>
  registry?: TypeRegistry
}

const nativeTypes = createTypeRegistry()
const linkAttributes = new Set(
  'href target rel download ping referrerpolicy hreflang type attributionsrc charset coords rev shape methods urn aria-label'.split(
    ' ',
  ),
)
const textTags = new Set(
  'abbr b bdi bdo br cite code data del dfn em i ins kbd mark q rp rt ruby s samp small span strong sub sup time u var wbr'.split(
    ' ',
  ),
)
const blockedAncestors = new Set(
  'a audio button datalist head label math object optgroup option picture select summary svg video'.split(
    ' ',
  ),
)
const restrictedParents = new Set(
  'colgroup dl html menu ol table tbody tfoot thead tr ul'.split(' '),
)

export function planTextLinkRemoval(
  root: ComponentNode,
  id: string,
  options: TextLinkRemovalOptions = {},
): ComponentUpdate | undefined {
  const path = findComponentPath(root, id)
  const link = path.at(-1)
  const registry = options.registry ?? nativeTypes
  const tag = (node: ComponentNode) =>
    (node.tagName ?? registry.get(node.type)?.tagName ?? 'div').toLowerCase()
  // Imported JSON may contain several spellings of the same HTML attribute.
  const roles = (node: ComponentNode) =>
    Object.entries(node.attributes ?? {})
      .filter(([key]) => key.toLowerCase() === 'role')
      .map(([, value]) => value.trim().toLowerCase().split(/\s+/)[0])
  const hasInteractiveRole = (node: ComponentNode) =>
    roles(node).some((role) => role === 'link' || role === 'button')
  const protectedContent = (node: ComponentNode) =>
    protectedNode(node) || isOpaqueComponent(node, options)
  if (!link || link.type !== 'text' || tag(link) !== 'a' || attribute(link, 'href') === undefined)
    return
  const linkRoles = roles(link)
  if (linkRoles.some((role) => role && !['link', 'generic', 'none', 'presentation'].includes(role)))
    return
  if (
    path.some(protectedContent) ||
    path
      .slice(0, -1)
      .some(
        (node) =>
          !hasDocumentChildren(tag(node)) ||
          blockedAncestors.has(tag(node)) ||
          node.type === 'button' ||
          hasInteractiveRole(node),
      )
  )
    return
  const parent = path.at(-2)
  if (parent && restrictedParents.has(tag(parent))) return
  function textChild(node: ComponentNode): boolean {
    return (
      textTags.has(tag(node)) &&
      node.type !== 'button' &&
      !hasInteractiveRole(node) &&
      !protectedContent(node) &&
      (node.children ?? []).every(textChild)
    )
  }
  if (link.children && !link.children.every(textChild)) return

  const keepNamedAnchor = Object.entries(link.attributes ?? {}).some(
    ([key, value]) => key.toLowerCase() === 'name' && !!value,
  )
  const removeAttributes = Object.keys(link.attributes ?? {}).filter((key) => {
    const name = key.toLowerCase()
    return (
      linkAttributes.has(name) ||
      name === 'tabindex' ||
      (name === 'role' && linkRoles.includes('link')) ||
      (name === 'name' && !keepNamedAnchor)
    )
  })
  const patch: ComponentUpdate = { removeAttributes }
  // Legacy fragments resolve <a name> independently of any HTML id on the same node.
  if (!keepNamedAnchor) patch.tagName = 'span'
  if (options.richText && adapterClaimsChange(path, updateNode(link, id, patch), options.richText))
    return
  return patch
}

function removalPlan(engine: Engine, id: string, options: TextLinkRemovalOptions) {
  if (engine.getSelection() !== id) return
  const root = engine.getTree()
  const patch = planTextLinkRemoval(root, id, options)
  if (engine.getTree() === root && engine.getSelection() === id) return patch
}

export function canRemoveTextLink(
  engine: Engine,
  id: string,
  options: TextLinkRemovalOptions = {},
): boolean {
  return !!removalPlan(engine, id, options)
}

export function removeTextLink(
  engine: Engine,
  id: string,
  options: TextLinkRemovalOptions = {},
): boolean {
  const patch = removalPlan(engine, id, options)
  if (!patch) return false
  engine.update(id, patch)
  const result = findNode(engine.getTree(), id)
  return (
    result?.type === 'text' &&
    engine.getSelection() === id &&
    (result.tagName ?? options.registry?.get(result.type)?.tagName)?.toLowerCase() ===
      (patch.tagName ?? 'a') &&
    !!patch.removeAttributes?.every((name) => attribute(result, name.toLowerCase()) === undefined)
  )
}
