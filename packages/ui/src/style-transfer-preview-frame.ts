import type {
  ComponentNode,
  ComponentUpdate,
  ResponsiveDevice,
  Style,
  SigilDoc,
} from '@cluion/sigil-core'
import { createDeviceCompareFrame, type CompareImageSourceChange } from './device-compare-frame.js'

interface StylePreviewOptions {
  canvasFrame: HTMLIFrameElement
  root: ComponentNode
  device: ResponsiveDevice
  viewportWidth?: number
  viewportHeight?: number
  changes?: ReadonlyMap<string, Style>
  styleLayers?: ReadonlyMap<
    string,
    Pick<ComponentUpdate, 'style' | 'responsiveStyles' | 'appendStyleDeclarations'>
  >
  draftVisibility?: ReadonlyMap<string, Pick<ComponentNode, 'hidden' | 'hiddenOn'>>
  draftClasses?: ReadonlyMap<string, string>
  draftImageSources?: ReadonlyMap<string, CompareImageSourceChange>
  initialDraftActive?: boolean
  stylesheets?: SigilDoc['stylesheets']
  title: string
  unavailableLabel?: string
  onReady?(): void
  onEscape?(): void
  onReadingScroll?(): void
}

/** A scriptless copy of the mounted canvas, with reversible style changes on the copy alone. */
export function createStyleChangesPreviewFrame(mount: HTMLElement, opts: StylePreviewOptions) {
  const { canvasFrame, root, device, changes } = opts
  // Media queries match the live viewport; the author may still be editing its desktop layer.
  const width =
    opts.viewportWidth ?? (canvasFrame.contentWindow?.innerWidth || canvasFrame.clientWidth)
  const preview = createDeviceCompareFrame(mount, {
    canvasFrame,
    root,
    device,
    viewportWidth: width > 0 ? width : undefined,
    viewportHeight: opts.viewportHeight,
    draftStyles: changes,
    draftStyleLayers: opts.styleLayers,
    draftVisibility: opts.draftVisibility,
    draftClasses: opts.draftClasses,
    draftImageSources: opts.draftImageSources,
    initialDraftActive: opts.initialDraftActive,
    stylesheets: opts.stylesheets,
    title: opts.title,
    unavailableLabel: opts.unavailableLabel,
    onReady: opts.onReady,
    onEscape: opts.onEscape,
    onReadingScroll: opts.onReadingScroll,
  })
  return {
    frame: preview.frame,
    setAfter: preview.setDraftStyles,
    setFit: preview.setFit,
    setDevice(device: ResponsiveDevice, viewportWidth: number) {
      preview.setDevice(device, preview.frame.title, viewportWidth)
    },
    resizeForLayout() {
      preview.resizeForLayout(preview.capturePosition())
    },
    locate: preview.locateStyleTarget,
    readComponentBox: preview.readComponentBox,
    readComponentStyles: preview.readComponentStyles,
    observeComponentBox: preview.observeComponentBox,
    setScrollLinked: preview.setScrollLinked,
    readScrollAnchor: preview.readScrollAnchor,
    followScrollAnchor: preview.followScrollAnchor,
    capturePosition: preview.capturePosition,
    restorePosition: preview.restorePosition,
    destroy: preview.destroy,
  }
}
