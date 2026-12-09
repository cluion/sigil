import { findNode, updateNode, type ComponentNode, type Engine } from '@cluion/sigil-core'
import { readAlbumPhoto, readReorderPhoto, type AlbumPhotoTarget } from './album-order.js'
import {
  planFigureCaption,
  readFigureCaption,
  validateFigureCaptionDocument,
  type CaptionResult,
  type FigureCaptionOptions,
  type FigureCaptionState,
} from './figure-caption.js'

export function readAlbumCaptions(
  root: ComponentNode,
  imageId: string,
  options: FigureCaptionOptions,
) {
  const target = readAlbumPhoto(root, imageId, options)
  const figures = target && findNode(root, target.albumId)?.children
  if (!target || !figures || figures.length < 2) return
  const photos = figures.flatMap((figure, index) => {
    const photo = readReorderPhoto(figure, options)
    return photo
      ? [{ ...photo, index, figure, state: readFigureCaption(figure, photo.image.id, options) }]
      : []
  })
  return { target, photos }
}

export function applyAlbumCaptions(
  engine: Engine,
  target: AlbumPhotoTarget,
  edits: readonly { state: FigureCaptionState; text: string }[],
  options: FigureCaptionOptions,
): CaptionResult & { imageId?: string } {
  const root = engine.getTree()
  const live = () =>
    options.canEdit?.() !== false &&
    engine.getTree() === root &&
    engine.getSelection() === target.imageId
  try {
    if (!live()) return { status: 'stale' }
    const album = readAlbumPhoto(root, target.imageId, options)
    if (
      album?.albumId !== target.albumId ||
      album.figureId !== target.figureId ||
      album.imageSource !== target.imageSource
    )
      return { status: 'stale' }
    const figures = findNode(root, target.albumId)?.children
    if (!figures) return { status: 'stale' }
    const byId = new Map(figures.map((figure) => [figure.id, figure]))
    const replacements = new Map<string, ComponentNode>()
    for (const { state, text } of edits) {
      const figure = byId.get(state.figureId)
      if (!figure || replacements.has(figure.id)) return { status: 'stale', imageId: state.imageId }
      const plan = planFigureCaption(figure, state, text, options)
      if (plan.status === 'unchanged') continue
      if (plan.status !== 'ready') return { status: plan.status, imageId: state.imageId }
      replacements.set(figure.id, { ...figure, children: plan.children })
    }
    if (!replacements.size) return { status: 'unchanged' }
    const children = figures.map((figure) => replacements.get(figure.id) ?? figure)
    const candidate = updateNode(root, target.albumId, { children })
    const rejection = validateFigureCaptionDocument(
      engine,
      candidate,
      options.validateGalleryDocument,
    )
    if (rejection) return rejection
    if (!live()) return { status: 'stale' }
    engine.update(target.albumId, { children })
    const stored = findNode(engine.getTree(), target.albumId)
    const applied =
      stored &&
      edits.every(({ state, text }) => {
        const caption = readFigureCaption(stored, state.imageId, options)
        return (
          caption?.figureId === state.figureId &&
          caption.imageSource === state.imageSource &&
          (text.trim() ? caption.text === text : caption.captionId === null)
        )
      })
    return applied ? { status: 'applied' } : { status: 'stale' }
  } catch {
    return { status: 'invalid' }
  }
}
