import {
  createId,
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
import { splitsSurrogate } from './plain-text-selection.js'
import { findComponentPath, hasDocumentChildren } from './component-path.js'
import { protectedNode, type InlineListSelection } from './inline-list-edit.js'
import { attribute, attributeKey, destination, linkKind } from './link-destination.js'
import { resolveInlineLinkSection } from './inline-link-sections.js'
export { collectInlineLinkSections, type InlineLinkSection } from './inline-link-sections.js'

interface Options {
  richText?: Pick<RichTextResolver, 'supports'>
  registry?: TypeRegistry
}

export interface InlineTextLinkCapture {
  readonly root: ComponentNode
  readonly source: ComponentNode
  readonly selection: Readonly<InlineListSelection>
  readonly options: Options
}

const defaults = createTypeRegistry()
const textHosts = new Set(
  'abbr address article aside b bdi bdo blockquote caption cite code data dd del dfn div dt em figcaption footer h1 h2 h3 h4 h5 h6 header i ins kbd li main mark nav p pre q s samp section small span strong sub sup td th time u var'.split(
    ' ',
  ),
)
const blockedBranches = new Set(
  'a audio button colgroup datalist frameset head label math meter object optgroup option picture progress select summary svg video'.split(
    ' ',
  ),
)
const structuralChildren: Record<string, readonly string[]> = {
  dl: ['dt', 'dd', 'div'],
  html: ['body'],
  menu: ['li'],
  ol: ['li'],
  table: ['caption', 'thead', 'tbody', 'tfoot', 'tr'],
  tbody: ['tr'],
  tfoot: ['tr'],
  thead: ['tr'],
  tr: ['td', 'th'],
  ul: ['li'],
}

const markHosts = new Set(['a', 'button', 'label', 'summary'])

export function editableInlineTextPath(
  root: ComponentNode,
  id: string,
  options: Options,
  action: 'link' | 'mark' = 'link',
) {
  const path = findComponentPath(root, id)
  const source = path.at(-1)
  if (
    !source ||
    (source.type !== 'text' && !(action === 'mark' && source.type === 'button')) ||
    path.some(protectedNode)
  )
    return
  const registry = options.registry ?? defaults
  let parentTag = ''
  for (const node of path) {
    const tag = (node.tagName ?? registry.get(node.type)?.tagName ?? 'div').toLowerCase()
    const role = attribute(node, 'role')?.trim().toLowerCase().split(/\s+/)[0]
    if (
      (action === 'link' && (node.type === 'button' || role === 'button' || role === 'link')) ||
      !hasDocumentChildren(tag) ||
      (blockedBranches.has(tag) && !(action === 'mark' && markHosts.has(tag))) ||
      (Object.hasOwn(structuralChildren, parentTag) &&
        !structuralChildren[parentTag]!.includes(tag)) ||
      isOpaqueComponent(node, options)
    )
      return
    parentTag = tag
  }
  if (textHosts.has(parentTag) || (action === 'mark' && markHosts.has(parentTag))) return path
}

export function canLinkInlineText(root: ComponentNode, id: string, options: Options = {}): boolean {
  return !!editableInlineTextPath(root, id, options)
}

export function canFormatTextSelection({ text, start, end }: InlineListSelection): boolean {
  return (
    Number.isInteger(start) &&
    Number.isInteger(end) &&
    start >= 0 &&
    end <= text.length &&
    start < end &&
    !splitsSurrogate(text, start) &&
    !splitsSurrogate(text, end) &&
    !!text.slice(start, end).trim()
  )
}

/** Offsets refer only to the editable leading text, excluding any child components. */
export function captureInlineTextLink(
  root: ComponentNode,
  id: string,
  selection: InlineListSelection,
  options: Options = {},
): InlineTextLinkCapture | undefined {
  if (!canFormatTextSelection(selection)) return
  const source = editableInlineTextPath(root, id, options)?.at(-1)
  const { text, start, end } = selection
  if (source) return { root, source, selection: { text, start, end }, options }
}

export function adapterClaimsChange(
  path: ComponentNode[],
  replacement: ComponentNode,
  richText: NonNullable<Options['richText']>,
): boolean {
  let next = replacement
  for (let i = path.length - 1; i >= 0; i--) {
    if (richText.supports(next)) return true
    const parent = path[i - 1]
    if (parent) {
      const children = parent.children!.map((child) => (child === path[i] ? next : child))
      next = { ...parent, children }
    }
  }
  return false
}

export function sameDraft(source: ComponentNode, live: ComponentNode, text: string): boolean {
  if (live.content !== text) return false
  const keys = new Set([...Object.keys(source), ...Object.keys(live)] as (keyof ComponentNode)[])
  for (const key of keys) if (key !== 'content' && source[key] !== live[key]) return false
  return true
}

export function sameDraftPath(
  before: ComponentNode[],
  after: ComponentNode[],
  checkSiblings: boolean,
): boolean {
  if (before.length !== after.length) return false
  return before.every((old, i) => {
    const next = after[i]!
    if (old.id !== next.id) return false
    if (!checkSiblings || i === before.length - 1) return true
    const keys = new Set([...Object.keys(old), ...Object.keys(next)] as (keyof ComponentNode)[])
    return (
      [...keys].every((key) => key === 'children' || old[key] === next[key]) &&
      old.children?.length === next.children?.length &&
      old.children!.every((child, j) => child === before[i + 1] || child === next.children![j])
    )
  })
}

/** Stage the link and the new anchor in the same immutable tree before notifying any host. */
function planAnchoredEdit(
  tree: ComponentNode,
  sourcePath: ComponentNode[],
  sourcePatch: ComponentUpdate,
  targetId: string,
  anchor: string,
  options: Options,
) {
  const source = sourcePath.at(-1)!
  const targetPath = findComponentPath(tree, targetId)
  const target = targetPath.at(-1)
  if (!target || attribute(target, 'id') || targetPath.some((n) => isOpaqueComponent(n, options)))
    return
  const attributes = { [attributeKey(target, 'id')]: anchor }
  const projected = updateNode(updateNode(tree, source.id, sourcePatch), target.id, { attributes })
  const sourceAfter = findComponentPath(projected, source.id)
  const targetAfter = findComponentPath(projected, targetId)
  if (
    options.richText &&
    [...new Set([...sourceAfter, ...targetAfter])].some((n) => options.richText!.supports(n))
  )
    return
  let i = 0
  while (sourcePath[i + 1] && sourcePath[i + 1] === targetPath[i + 1]) i++
  const common = sourceAfter[i]!
  const patch: ComponentUpdate = { children: common.children }
  if (common.id === targetId) patch.attributes = attributes
  if (common.id === source.id) patch.content = sourcePatch.content
  return { id: common.id, patch, expectedSource: sourceAfter.at(-1)! }
}

/** Keep pending typing as the undo destination for the single structural edit. */
export function applyInlineTextLink(
  engine: Engine,
  capture: InlineTextLinkCapture,
  href: string,
  newTab = false,
  targetId?: string,
): string | undefined {
  const {
    root,
    source,
    options,
    selection: { text, start, end },
  } = capture
  if (root !== engine.getTree() || engine.getSelection() !== source.id) return
  const section = targetId !== undefined ? resolveInlineLinkSection(capture, targetId) : undefined
  const value = targetId !== undefined ? section?.href : destination('url', href)
  // Absolute Unicode addresses travel through the same ASCII form a browser uses for navigation.
  const url =
    value && /^https?:\/\//i.test(value) && /[^\p{ASCII}]/u.test(value)
      ? new URL(value).href
      : value
  if (!url || root !== engine.getTree() || engine.getSelection() !== source.id) return
  const link: ComponentNode = {
    id: createId(),
    type: 'text',
    tagName: 'a',
    attributes:
      newTab && linkKind(url) === 'url'
        ? { href: url, target: '_blank', rel: 'noopener' }
        : { href: url },
    content: text.slice(start, end),
  }
  const added = [link]
  if (end < text.length)
    added.push({ id: createId(), type: 'text', tagName: 'span', content: text.slice(end) })
  const patch = { content: text.slice(0, start), children: [...added, ...(source.children ?? [])] }
  const draftChanged = text !== (source.content ?? '')
  const path = editableInlineTextPath(root, source.id, options)
  if (!path || path.at(-1) !== source) return
  let writeId = source.id
  let writePatch: ComponentUpdate = patch
  let expectedChildren = patch.children
  function approved(tree: ComponentNode, currentPath: ComponentNode[], checkDraft: boolean) {
    const adapter = options.richText
    if (
      adapter &&
      ((checkDraft && adapterClaimsChange(currentPath, { ...source, content: text }, adapter)) ||
        added.some((node) => adapter.supports(node)) ||
        adapterClaimsChange(currentPath, { ...source, ...patch }, adapter))
    )
      return false
    if (section?.assign && targetId) {
      const plan = planAnchoredEdit(tree, currentPath, patch, targetId, section.anchor, options)
      if (!plan) return false
      writeId = plan.id
      writePatch = plan.patch
      expectedChildren = plan.expectedSource.children!
    }
    return tree === engine.getTree() && engine.getSelection() === source.id
  }
  if (!approved(root, path, draftChanged)) return
  if (draftChanged) {
    engine.update(source.id, { content: text })
    const tree = engine.getTree()
    const livePath = editableInlineTextPath(tree, source.id, options)
    const live = livePath?.at(-1)
    if (
      !livePath ||
      !live ||
      !sameDraft(source, live, text) ||
      !sameDraftPath(path, livePath, !!section) ||
      !approved(tree, livePath, false)
    )
      return
  }
  engine.update(writeId, writePatch)
  const result = findNode(engine.getTree(), source.id)
  if (
    result?.children === expectedChildren &&
    result.content === patch.content &&
    (!section ||
      attribute(findNode(engine.getTree(), targetId!) ?? undefined, 'id') === section.anchor) &&
    engine.getSelection() === source.id
  )
    return link.id
}
