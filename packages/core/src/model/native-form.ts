import type { ComponentNode } from './types.js'
import { isLinkDestination } from './link-destination.js'

type FormBranch = Pick<ComponentNode, 'tagName' | 'children' | 'shortcode'> & {
  type?: ComponentNode['type']
}

function isNativeForm(node: FormBranch) {
  return (
    node.tagName?.toLowerCase() === 'form' &&
    !node.shortcode &&
    node.type !== 'shortcode' &&
    node.type !== 'rich-text'
  )
}

export function containsNativeForm(node: FormBranch): boolean {
  return isNativeForm(node) || (node.children?.some(containsNativeForm) ?? false)
}

export function wouldNestForm(parentPath: readonly ComponentNode[], node: FormBranch): boolean {
  return parentPath.some(isNativeForm) && containsNativeForm(node)
}

export function isFormSubmissionAction(value: unknown): value is string {
  return isLinkDestination(value) && /^(?:\/|https?:\/\/)/i.test(value)
}
