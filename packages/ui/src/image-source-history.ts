import {
  findComponentPath,
  type ComponentNode,
  type Patch,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { isOpaqueComponent } from './component-name.js'
import { sameOwnFields, singleChangedNode } from './single-changed-node.js'

function sourceAttributes(node: ComponentNode) {
  const entries = Object.entries(node.attributes ?? {})
  const isSource = ([key]: [string, string]) => key.toLowerCase() === 'src'
  return {
    sources: entries.filter(isSource),
    retained: entries.filter((entry) => !isSource(entry)),
  }
}

/** Restore a native image's source without remounting nearby disclosures or embedded content. */
export function imageSourceHistoryPatch(
  before: ComponentNode,
  after: ComponentNode,
  options: { registry: TypeRegistry; richText?: Pick<RichTextResolver, 'supports'> },
): Extract<Patch, { type: 'update' }> | undefined {
  const ancestors: ComponentNode[] = []
  const image = singleChangedNode(before, after, ancestors)
  if (!image || image.type !== 'image' || image.children?.length) return
  const tag = image.tagName ?? options.registry.get(image.type)?.tagName
  if (tag?.toLowerCase() !== 'img') return
  const oldPath = findComponentPath(before, image.id)
  const old = oldPath.at(-1)
  if (
    !old ||
    old.children !== image.children ||
    !sameOwnFields({ ...old, attributes: image.attributes }, image)
  )
    return
  const managed = (node: ComponentNode) => node.locked || isOpaqueComponent(node, options)
  if (oldPath.some(managed) || ancestors.some(managed) || managed(image)) return
  const previous = sourceAttributes(old)
  const next = sourceAttributes(image)
  if (
    previous.sources.length > 1 ||
    next.sources.length > 1 ||
    previous.sources[0]?.[1] === next.sources[0]?.[1] ||
    previous.retained.length !== next.retained.length ||
    previous.retained.some(([key, value], i) => {
      const entry = next.retained[i]!
      return key !== entry[0] || value !== entry[1]
    })
  )
    return
  const source = next.sources[0]
  return source
    ? { type: 'update', id: image.id, attrs: { [source[0]]: source[1] } }
    : { type: 'update', id: image.id, removeAttributes: [previous.sources[0]![0]] }
}
