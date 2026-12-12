import type { ComponentNode } from '@cluion/sigil-core'
import { attribute } from './link-destination.js'

export function splitClassNames(value: string): string[] {
  return [...new Set(value.split(/[\t\n\f\r ]+/u).filter(Boolean))]
}

export function componentClassNames(node: ComponentNode | undefined): string[] {
  return splitClassNames(componentClassValue(node))
}

export function componentClassValue(node: ComponentNode | undefined): string {
  return node?.className || attribute(node, 'class') || ''
}

export function replaceClassName(value: string, from: string, to: string): string {
  return value
    .split(/([\t\n\f\r ]+)/u)
    .map((word) => (word === from ? to : word))
    .join('')
}
