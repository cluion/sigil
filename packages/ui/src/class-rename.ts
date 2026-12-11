import type { ComponentNode, PageFieldEdits, SigilDoc } from '@cluion/sigil-core'
import { componentClassValue, replaceClassName, splitClassNames } from './component-class-names.js'
import { renameStylesheetSelectors, type StylesheetSelectorChange } from './stylesheet-search.js'

export interface ClassRenameStylesheet {
  id: string
  source: string
  count: number
  selectors: readonly StylesheetSelectorChange[]
}

export function readClassRenameScope(root: ComponentNode, from: string) {
  const targets: {
    node: ComponentNode
    path: readonly ComponentNode[]
    before: string
    locked: boolean
  }[] = []
  const names = new Set<string>()
  const path: ComponentNode[] = []
  function visit(node: ComponentNode, ancestorLocked = false) {
    path.push(node)
    const before = componentClassValue(node)
    const classes = splitClassNames(before)
    const locked = ancestorLocked || !!node.locked
    for (const name of classes) names.add(name)
    if (classes.includes(from)) targets.push({ node, path: [...path], before, locked })
    node.children?.forEach((child) => visit(child, locked))
    path.pop()
  }
  visit(root)
  return { targets, names }
}

export function planClassRename(
  snapshot: SigilDoc,
  scope: ReturnType<typeof readClassRenameScope>,
  from: string,
  to: string,
  escapeName: (name: string) => string,
):
  | { issue: 'empty' | 'invalid' | 'used' | 'locked' | 'missing' }
  | { issue: 'attribute'; sheet: string }
  | { edits: PageFieldEdits; rules: readonly ClassRenameStylesheet[]; count: number } {
  if (!scope.targets.length) return { issue: 'missing' }
  if (scope.targets.some(({ locked }) => locked)) return { issue: 'locked' }
  if (!to || to === from) return { issue: 'empty' }
  if (to.includes('\0') || splitClassNames(to)[0] !== to) return { issue: 'invalid' }
  if (scope.names.has(to)) return { issue: 'used' }
  const changes = scope.targets.map(({ node, before }) => ({
    id: node.id,
    before,
    after: replaceClassName(before, from, to),
  }))
  const components = new Map(changes.map(({ id, after }) => [id, { className: after }]))
  const sheets: NonNullable<SigilDoc['stylesheets']> = []
  const rules: ClassRenameStylesheet[] = []
  for (const sheet of snapshot.stylesheets ?? []) {
    const result = renameStylesheetSelectors(sheet.rules, from, to, changes, escapeName)
    if ('issue' in result) {
      if (result.issue === 'attribute') return { issue: 'attribute', sheet: sheet.id }
      return { issue: 'used' }
    }
    if (result.count)
      rules.push({
        id: sheet.id,
        source: sheet.rules,
        count: result.count,
        selectors: result.selectors,
      })
    sheets.push({ ...sheet, rules: result.rules })
  }
  return {
    edits: { components, ...(rules.length && { stylesheets: sheets }) },
    rules,
    count: rules.reduce((total, rule) => total + rule.count, 0),
  }
}
