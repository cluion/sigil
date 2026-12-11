import {
  createId,
  updateNode,
  type ComponentNode,
  type ComponentUpdate,
  type Engine,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { isOpaqueComponent } from './component-name.js'
import { findComponentPath } from './component-path.js'
import { protectedNode, type InlineListSelection } from './inline-list-edit.js'
import {
  adapterClaimsChange,
  canFormatTextSelection,
  editableInlineTextPath,
  sameDraft,
  sameDraftPath,
} from './inline-text-link.js'

export type InlineTextMark = 'strong' | 'em' | 'u' | 's' | 'mark' | 'sup' | 'sub'
export type InlineTextFormatAction = InlineTextMark | 'clear'
type MarkState = 'on' | 'off' | undefined
interface Options {
  registry?: TypeRegistry
  richText?: Pick<RichTextResolver, 'supports'>
}
export interface InlineTextMarkResult {
  id: string
  selection: InlineListSelection
  before: ComponentNode
  after: ComponentNode
  changedId: string
}

function tag(node: ComponentNode, options: Options) {
  return (node.tagName ?? options.registry?.get(node.type)?.tagName ?? '').toLowerCase()
}

function markFor(tag: string): InlineTextMark | undefined {
  if (tag === 'strong' || tag === 'b') return 'strong'
  if (tag === 'em' || tag === 'i') return 'em'
  if (tag === 'u' || tag === 's' || tag === 'mark' || tag === 'sup' || tag === 'sub') return tag
}

function oppositeScript(action: InlineTextFormatAction): 'sup' | 'sub' | undefined {
  if (action === 'sup') return 'sub'
  if (action === 'sub') return 'sup'
}

const phrasing = new Set(
  'a abbr b bdi bdo br button cite code data del dfn em i img ins kbd label mark q rp rt ruby s samp small span strong sub sup time u var wbr'.split(
    ' ',
  ),
)

// Clearing inherited emphasis can move siblings into a formatting wrapper.
function canRedistribute(node: ComponentNode, options: Options): boolean {
  return (
    phrasing.has(tag(node, options)) &&
    !protectedNode(node) &&
    !isOpaqueComponent(node, options) &&
    (!node.children || node.children.every((child) => canRedistribute(child, options)))
  )
}

function stateFor(path: ComponentNode[], mark: InlineTextMark, options: Options): MarkState {
  const opposite = oppositeScript(mark)
  const owner = path.find((node) => {
    const applied = markFor(tag(node, options))
    return applied === mark || (opposite !== undefined && applied === opposite)
  })
  if (!owner) return 'off'
  if (!canRedistribute(owner, options)) return
  return path.some((node) => markFor(tag(node, options)) === mark) ? 'on' : 'off'
}

export function inlineTextMarkStates(
  root: ComponentNode,
  id: string,
  selection: InlineListSelection,
  options: Options = {},
): Record<InlineTextMark, MarkState> {
  const path =
    canFormatTextSelection(selection) && editableInlineTextPath(root, id, options, 'mark')
  return {
    strong: path ? stateFor(path, 'strong', options) : undefined,
    em: path ? stateFor(path, 'em', options) : undefined,
    u: path ? stateFor(path, 'u', options) : undefined,
    s: path ? stateFor(path, 's', options) : undefined,
    mark: path ? stateFor(path, 'mark', options) : undefined,
    sup: path ? stateFor(path, 'sup', options) : undefined,
    sub: path ? stateFor(path, 'sub', options) : undefined,
  }
}

function plan(
  path: ComponentNode[],
  selection: InlineListSelection,
  action: InlineTextFormatAction,
  options: Options,
) {
  const source = path.at(-1)!
  const { text, start, end } = selection
  const words = text.slice(start, end)
  const prefix = text.slice(0, start)
  const suffix = text.slice(end)
  const touched: ComponentNode[] = []
  let selectedId = source.id
  function run(tagName: string, content: string, children?: ComponentNode[]) {
    const node: ComponentNode = { id: createId(), type: 'text', tagName }
    if (content) node.content = content
    if (children?.length) node.children = children
    touched.push(node)
    return node
  }

  const opposite = oppositeScript(action)
  function matchesMark(tagName: string): boolean {
    const mark = markFor(tagName)
    return mark !== undefined && (action === 'clear' || mark === action || mark === opposite)
  }
  const at = path.findIndex((node) => matchesMark(tag(node, options)))
  let owner = path[at] ?? source
  let next: ComponentNode
  if (at < 0) {
    if (action === 'clear') return
    let neutral: ComponentNode | undefined
    if (!prefix && !suffix && !source.children?.length) {
      for (let i = path.length - 1; i >= 0; i--) {
        const node = path[i]!
        if (tag(node, options) === 'span' && node.type === 'text') {
          neutral = node
          break
        }
        const parent = path[i - 1]
        if (!markFor(tag(node, options)) || parent?.content || parent?.children?.length !== 1) break
      }
    }
    if (neutral) {
      // Reuse the same component when toggling formats on a whole word.
      owner = neutral
      const draft =
        source.content === text ? owner : updateNode(owner, source.id, { content: text })
      next = { ...draft, tagName: action }
    } else {
      const selected = run(action, words)
      selectedId = selected.id
      const children = [selected]
      if (suffix) children.push(run('span', suffix))
      next = { ...source, content: prefix, children: [...children, ...(source.children ?? [])] }
    }
  } else {
    if (!canRedistribute(owner, options)) return
    const replacement =
      opposite && !path.some((node) => markFor(tag(node, options)) === action) ? action : undefined
    // Move inherited marks onto the text before and after the selection, retaining each authored node.
    function clear(index: number, inherited: string[]): ComponentNode {
      const node = path[index]!
      const tagName = tag(node, options)
      const matches = matchesMark(tagName)
      const marks = matches ? [...inherited, tagName] : inherited
      const result = { ...node }
      if (matches) result.tagName = 'span'
      touched.push(result)
      function marked(content: string, children: ComponentNode[] = []): ComponentNode[] {
        if (!content && !children.length) return []
        let group = run(marks.at(-1)!, content, children)
        for (let n = marks.length - 2; n >= 0; n--) group = run(marks[n]!, '', [group])
        return [group]
      }
      if (
        node === source &&
        !prefix &&
        !suffix &&
        !source.children?.length &&
        (!replacement || matches)
      ) {
        if (!matches && source.content === words) return source
        if (replacement) result.tagName = replacement
        result.content = words
        return result
      }
      if (node === source) {
        const selected = run(replacement ?? 'span', words)
        selectedId = selected.id
        result.children = [...marked(prefix), selected, ...marked(suffix, node.children)]
      } else {
        const child = path[index + 1]!
        const children = node.children!
        const position = children.indexOf(child)
        const cleared = clear(index + 1, marks)
        if (children.length !== 1 || node.content || cleared !== child) {
          result.children = [
            ...marked(node.content ?? '', children.slice(0, position)),
            cleared,
            ...marked('', children.slice(position + 1)),
          ]
        } else if (!matches) return node
      }
      if (node.content) result.content = ''
      return result
    }
    next = clear(at, [])
  }
  const adapter = options.richText
  if (
    adapter &&
    (touched.some((node) => adapter.supports(node)) ||
      adapterClaimsChange(path.slice(0, path.indexOf(owner) + 1), next, adapter))
  )
    return
  const patch: ComponentUpdate = {}
  if (next.tagName !== owner.tagName) patch.tagName = next.tagName
  if (next.content !== owner.content) patch.content = next.content
  if (next.children !== owner.children) patch.children = next.children
  return { patch, owner, next, selectedId, words }
}

/** Apply one semantic change, keeping pending typing as its undo destination. */
export function applyInlineTextMark(
  engine: Engine,
  id: string,
  selection: InlineListSelection,
  action: InlineTextFormatAction,
  options: Options = {},
): InlineTextMarkResult | undefined {
  if (engine.getSelection() !== id || !canFormatTextSelection(selection)) return
  let before = engine.getTree()
  let path = editableInlineTextPath(before, id, options, 'mark')
  if (!path) return
  const source = path.at(-1)!
  let change = plan(path, selection, action, options)
  const draft = selection.text !== (source.content ?? '')
  if (
    !change ||
    (draft &&
      options.richText &&
      adapterClaimsChange(path, { ...source, content: selection.text }, options.richText)) ||
    engine.getTree() !== before ||
    engine.getSelection() !== id
  )
    return
  if (draft) {
    engine.update(id, { content: selection.text })
    before = engine.getTree()
    const livePath = editableInlineTextPath(before, id, options, 'mark')
    if (
      !livePath ||
      !sameDraft(source, livePath.at(-1)!, selection.text) ||
      !sameDraftPath(path, livePath, true)
    )
      return
    path = livePath
    change = plan(path, selection, action, options)
    if (!change || engine.getTree() !== before || engine.getSelection() !== id) return
  }
  const changedId = change.owner.id
  engine.update(changedId, change.patch)
  const after = engine.getTree()
  const resultPath = findComponentPath(after, changedId)
  const live = resultPath.at(-1)
  const ownerPath = path.slice(0, path.indexOf(change.owner) + 1)
  if (
    after === before ||
    engine.getSelection() !== id ||
    !live ||
    !sameDraftPath(ownerPath, resultPath, true) ||
    (Object.keys(change.next) as (keyof ComponentNode)[]).some(
      (key) => live[key] !== change.next[key],
    ) ||
    Object.keys(live).length !== Object.keys(change.next).length
  )
    return
  return {
    before,
    after,
    changedId,
    id: change.selectedId,
    selection: { text: change.words, start: 0, end: change.words.length },
  }
}
