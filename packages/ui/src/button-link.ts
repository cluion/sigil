import {
  createTypeRegistry,
  findComponentPath,
  type ComponentNode,
  type ComponentUpdate,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { isOpaqueComponent } from './component-name.js'
import { hasDocumentChildren } from './component-path.js'
import { protectedNode } from './inline-list-edit.js'
import { attributeKey } from './link-destination.js'

const native = createTypeRegistry()
const marker = 'data-button-link'
const blockedAncestors = new Set(
  'a button form label select option optgroup summary audio video svg math object map menu ol ul dl table tbody thead tfoot tr'.split(
    ' ',
  ),
)
const actionAttributes = new Set(
  'disabled role name value popover popovertarget popovertargetaction aria-pressed aria-expanded aria-haspopup aria-controls'.split(
    ' ',
  ),
)
const linkAttributes = new Set(
  'href target rel download ping referrerpolicy hreflang type attributionsrc charset coords rev shape methods urn'.split(
    ' ',
  ),
)

export interface ButtonLinkOptions {
  richText?: Pick<RichTextResolver, 'supports'>
  registry?: TypeRegistry
}

export function isConvertedButton(node: ComponentNode): boolean {
  return (
    node.type === 'button' &&
    node.tagName?.toLowerCase() === 'a' &&
    node.attributes?.[marker] === 'v1'
  )
}

export function canLinkButton(
  root: ComponentNode,
  button: ComponentNode,
  options: ButtonLinkOptions = {},
): boolean {
  if (
    button.type !== 'button' ||
    (button.tagName ?? 'button').toLowerCase() !== 'button' ||
    !button.content?.trim()
  )
    return false
  if (
    Object.entries(button.attributes ?? {}).some(([key, value]) => {
      const name = key.toLowerCase()
      return (
        actionAttributes.has(name) ||
        (name !== 'type' && linkAttributes.has(name)) ||
        name === marker ||
        /^(on|form|command)/.test(name) ||
        (name === 'type' && value.trim().toLowerCase() !== 'button')
      )
    })
  )
    return false
  return editableButtonPath(root, button, options)
}

export function editableButtonPath(
  root: ComponentNode,
  button: ComponentNode,
  options: ButtonLinkOptions,
): boolean {
  const path = findComponentPath(root, button.id)
  if (
    button.children?.length ||
    path.length < 2 ||
    path.at(-1) !== button ||
    path.some((node) => protectedNode(node) || isOpaqueComponent(node, options))
  )
    return false
  const registry = options.registry ?? native
  return path.slice(0, -1).every((node) => {
    const tag = (node.tagName ?? registry.get(node.type)?.tagName ?? 'div').toLowerCase()
    if (!hasDocumentChildren(tag) || blockedAncestors.has(tag)) return false
    return !Object.entries(node.attributes ?? {}).some(
      ([key, value]) => key.toLowerCase() === 'role' && /\b(?:button|link)\b/i.test(value),
    )
  })
}

export function buttonLinkUpdate(button: ComponentNode, href: string): ComponentUpdate {
  return {
    tagName: 'a',
    attributes: { href, [marker]: 'v1' },
    removeAttributes: ['type'],
    style: {
      display: button.style?.display ?? 'inline-block',
      'box-sizing': button.style?.['box-sizing'] ?? 'border-box',
      'text-align': button.style?.['text-align'] ?? 'center',
      'text-decoration': button.style?.['text-decoration'] ?? 'none',
    },
  }
}

export function restoreButtonUpdate(link: ComponentNode): ComponentUpdate {
  return {
    tagName: 'button',
    removeAttributes: Object.keys(link.attributes ?? {}).filter((key) => {
      const name = key.toLowerCase()
      return name === marker || (name !== 'type' && linkAttributes.has(name))
    }),
    attributes: { [attributeKey(link, 'type')]: 'button' },
  }
}
