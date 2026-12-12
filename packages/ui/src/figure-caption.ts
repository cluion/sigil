import {
  createId,
  createTypeRegistry,
  findComponentPath,
  findNode,
  updateNode,
  type ComponentNode,
  type Engine,
  type RichTextResolver,
  type SigilDoc,
  type TypeRegistry,
} from '@cluion/sigil-core'
import { isOpaqueComponent } from './component-name.js'
import { hasDocumentChildren } from './component-path.js'
import { attribute } from './link-destination.js'

export interface FigureCaptionOptions {
  registry?: TypeRegistry
  richText?: Pick<RichTextResolver, 'supports'>
  acceptsGalleryCaption?(caption: string): boolean
  validateGalleryDocument?(
    doc: SigilDoc,
    operation: 'insert-album' | 'edit-caption',
  ): string | undefined
  canEdit?(): boolean
}

export interface FigureCaptionState {
  imageId: string
  imageSource: string
  figureId: string
  captionId: string | null
  text: string
}

export type CaptionResult =
  | { status: 'applied' | 'unchanged' | 'stale' | 'invalid' }
  | { status: 'rejected'; message: string }

type CaptionPlan =
  | { status: 'unchanged' | 'stale' | 'invalid' }
  | {
      status: 'ready'
      figure: ComponentNode
      caption?: ComponentNode
      next?: ComponentNode
      children: ComponentNode[]
    }

const nativeTypes = createTypeRegistry()
const outsideFlow = new Set(['svg', 'math', 'select', 'audio', 'video', 'object'])

export function photoSourceIdentity(image: ComponentNode, sources: readonly ComponentNode[]) {
  return JSON.stringify([
    attribute(image, 'src'),
    attribute(image, 'srcset'),
    attribute(image, 'sizes'),
    ...sources.map((source) =>
      ['srcset', 'media', 'sizes', 'type'].map((key) => attribute(source, key)),
    ),
  ])
}

function inspect(root: ComponentNode, imageId: string, options: FigureCaptionOptions) {
  const path = findComponentPath(root, imageId)
  const image = path.at(-1)
  const tag = (n: ComponentNode) =>
    (n.tagName ?? (options.registry ?? nativeTypes).get(n.type)?.tagName ?? 'div').toLowerCase()
  if (
    !image ||
    image.type !== 'image' ||
    tag(image) !== 'img' ||
    image.content ||
    image.children?.length
  )
    return null

  // A responsive picture and a dedicated photo link still belong to the same figure.
  let index = path.length - 2
  const picture = path[index]
  if (picture && tag(picture) === 'picture') {
    if (
      picture.content?.trim() ||
      picture.children?.at(-1) !== image ||
      picture.children
        .slice(0, -1)
        .some(
          (n) =>
            tag(n) !== 'source' || n.content || n.children?.length || isOpaqueComponent(n, options),
        )
    )
      return null
    index--
  }
  const link = path[index]
  if (link && tag(link) === 'a') {
    if (link.content?.trim() || link.children?.length !== 1) return null
    index--
  }
  const figure = path[index]
  if (
    !figure ||
    tag(figure) !== 'figure' ||
    !figure.children ||
    ['image', 'text', 'button'].includes(figure.type)
  )
    return null
  if (
    path.some((n) => n.locked || isOpaqueComponent(n, options)) ||
    path
      .slice(0, index)
      .some((n) => !hasDocumentChildren(tag(n)) || outsideFlow.has(tag(n)) || tag(n) === 'picture')
  )
    return null

  const captions = figure.children.filter((n) => tag(n) === 'figcaption')
  const caption = captions[0]
  if (
    caption &&
    (captions.length !== 1 ||
      !['text', 'section', 'element'].includes(caption.type) ||
      (caption !== figure.children[0] && caption !== figure.children.at(-1)) ||
      caption.children?.length ||
      caption.locked ||
      isOpaqueComponent(caption, options))
  )
    return null
  const containsPicture = (n: ComponentNode): boolean =>
    tag(n) === 'img' || !!n.children?.some(containsPicture)
  if (figure.children.some((n) => n !== path[index + 1] && containsPicture(n))) return null
  const sources = picture && tag(picture) === 'picture' ? picture.children!.slice(0, -1) : []
  return { figure, caption, imageSource: photoSourceIdentity(image, sources) }
}

export function readFigureCaption(
  root: ComponentNode,
  imageId: string,
  options: FigureCaptionOptions = {},
): FigureCaptionState | null {
  try {
    const current = inspect(root, imageId, options)
    return (
      current && {
        imageId,
        imageSource: current.imageSource,
        figureId: current.figure.id,
        captionId: current.caption?.id ?? null,
        text: current.caption?.content ?? '',
      }
    )
  } catch {
    return null
  }
}

export function planFigureCaption(
  root: ComponentNode,
  expected: FigureCaptionState,
  value: string,
  options: FigureCaptionOptions = {},
): CaptionPlan {
  try {
    const current = inspect(root, expected.imageId, options)
    if (
      !current ||
      current.imageSource !== expected.imageSource ||
      current.figure.id !== expected.figureId ||
      (current.caption?.id ?? null) !== expected.captionId ||
      (current.caption?.content ?? '') !== expected.text
    )
      return { status: 'stale' }
    const { figure, caption } = current
    const text = value.trim() ? value : ''
    if (text === expected.text && (!!text || !caption)) return { status: 'unchanged' }
    if (text && options.acceptsGalleryCaption?.(text) === false) return { status: 'invalid' }
    const next = text
      ? caption
        ? { ...caption, content: text }
        : {
            id: createId(),
            type: 'text',
            tagName: 'figcaption',
            content: text,
            style: {
              'margin-top': '0.5rem',
              'white-space': 'pre-wrap',
              'overflow-wrap': 'anywhere',
            },
          }
      : undefined
    const currentChildren = figure.children!
    const children = !caption
      ? [...currentChildren, next!]
      : next
        ? currentChildren.map((node) => (node === caption ? next : node))
        : currentChildren.filter((node) => node !== caption)
    if (
      options.richText &&
      !inspect(updateNode(root, figure.id, { children }), expected.imageId, options)
    )
      return { status: 'invalid' }
    return { status: 'ready', figure, caption, next, children }
  } catch {
    return { status: 'invalid' }
  }
}

export function validateFigureCaptionDocument(
  engine: Engine,
  root: ComponentNode,
  validate?: FigureCaptionOptions['validateGalleryDocument'],
): CaptionResult | undefined {
  if (!validate) return
  try {
    const message = validate(structuredClone({ ...engine.toJSON(), root }), 'edit-caption')
    if (message === undefined) return
    return typeof message === 'string' && message.trim()
      ? { status: 'rejected', message }
      : { status: 'invalid' }
  } catch {
    return { status: 'invalid' }
  }
}

export function applyFigureCaption(
  engine: Engine,
  expected: FigureCaptionState,
  value: string,
  options: FigureCaptionOptions = {},
): CaptionResult {
  const root = engine.getTree()
  const live = () =>
    options.canEdit?.() !== false &&
    engine.getTree() === root &&
    engine.getSelection() === expected.imageId
  let plan: CaptionPlan
  try {
    if (!live()) return { status: 'stale' }
    plan = planFigureCaption(root, expected, value, options)
    if (!live()) return { status: 'stale' }
    if (plan.status !== 'ready') return plan
    const { figure, children } = plan
    if (options.validateGalleryDocument) {
      const rejection = validateFigureCaptionDocument(
        engine,
        updateNode(root, figure.id, { children }),
        options.validateGalleryDocument,
      )
      if (rejection) return rejection
    }
    if (!live()) return { status: 'stale' }
  } catch {
    return { status: 'invalid' }
  }
  const { figure, caption, next } = plan

  if (caption) {
    if (next) engine.batch(() => engine.update(caption.id, { content: next.content! }))
    else engine.remove(caption.id)
  } else if (engine.insertChildren) {
    if (!engine.insertChildren(figure.id, [next!], figure.children!.length))
      return { status: 'stale' }
  } else engine.insert(figure.id, next!)

  const actual = findNode(engine.getTree(), (next ?? caption)!.id)
  return engine.getSelection() === expected.imageId &&
    (next ? actual?.content === next.content : !actual)
    ? { status: 'applied' }
    : { status: 'stale' }
}
