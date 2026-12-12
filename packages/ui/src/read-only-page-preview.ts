import {
  findNode,
  type ComponentNode,
  type I18n,
  type ResponsiveDevice,
  type SigilDoc,
} from '@cluion/sigil-core'
import { createBlockPreviewFrame } from './block-preview-frame.js'

export { createBlockPreviewReadingLink as createPagePreviewReadingLink } from './block-preview-frame.js'

/** Render a detached page snapshot in the scriptless layout preview. */
export function createReadOnlyPagePreview(
  mount: HTMLElement,
  snapshot: SigilDoc,
  options: {
    device: ResponsiveDevice
    viewportWidth?: number
    viewportHeight?: number
    i18n?: I18n
    embeddedMediaOnly?: boolean
    focusId?: string
    focusIds?: readonly string[]
    canvasFrame?: HTMLIFrameElement
    keepLocatedComponentInView?: boolean
    onComponentVisibility?(visible: boolean): void
    onRendered?(document: Document): void
  },
) {
  const focus = options.focusId ? findNode(snapshot.root, options.focusId) : undefined
  const targetIds = new Set(options.focusIds)
  const targets: ComponentNode[] = []
  const positions = new Map<string, number>()
  function collectTargets(node: ComponentNode) {
    if (targetIds.delete(node.id)) {
      positions.set(node.id, targets.length)
      targets.push(node)
    }
    if (targetIds.size) for (const child of node.children ?? []) collectTargets(child)
  }
  if (targetIds.size) collectTargets(snapshot.root)
  const {
    setDevice,
    fitViewport,
    getViewportWidth,
    setReadingLink,
    readAnchor,
    followAnchor,
    locateBatchBlock,
    locateComponent,
    destroy,
  } = createBlockPreviewFrame(mount, snapshot.root, {
    device: options.device,
    viewportWidth: options.viewportWidth,
    viewportHeight: options.viewportHeight,
    i18n: options.i18n,
    canvasFrame: options.canvasFrame,
    preserveComponentIds: true,
    keepLocatedComponentInView: options.keepLocatedComponentInView,
    onComponentVisibility: options.onComponentVisibility,
    onRendered: options.onRendered,
    page: {
      meta: snapshot.meta,
      stylesheets: snapshot.stylesheets,
      embeddedMediaOnly: options.embeddedMediaOnly,
      focus: focus ? { node: focus, outline: true, openDisclosures: true } : undefined,
    },
    ...(targets.length && {
      batchBlocks: targets,
      batchLocation: { openDisclosures: true },
    }),
  })
  return {
    setDevice,
    fitViewport,
    getViewportWidth,
    setReadingLink,
    readAnchor,
    followAnchor,
    locateComponent,
    locate(id: string, reveal = true) {
      const index = positions.get(id)
      return index !== undefined && locateBatchBlock?.(index, reveal) === true
    },
    destroy,
  }
}
