import type { ComponentNode, ResponsiveDevice, Style, SigilDoc } from '@cluion/sigil-core'
import { createDeviceCompareFrame } from './device-compare-frame.js'

interface StylePreviewOptions {
  canvasFrame: HTMLIFrameElement
  root: ComponentNode
  device: ResponsiveDevice
  changes: ReadonlyMap<string, Style>
  stylesheets?: SigilDoc['stylesheets']
  title: string
  unavailableLabel?: string
  onReady?(): void
  onEscape?(): void
}

/** A scriptless copy of the mounted canvas, with reversible style changes on the copy alone. */
export function createStyleChangesPreviewFrame(mount: HTMLElement, opts: StylePreviewOptions) {
  const { canvasFrame, root, device, changes } = opts
  // Media queries match the live viewport; the author may still be editing its desktop layer.
  const width = canvasFrame.contentWindow?.innerWidth || canvasFrame.clientWidth
  const preview = createDeviceCompareFrame(mount, {
    canvasFrame,
    root,
    device,
    viewportWidth: width > 0 ? width : undefined,
    draftStyles: changes,
    stylesheets: opts.stylesheets,
    title: opts.title,
    unavailableLabel: opts.unavailableLabel,
    onReady: opts.onReady,
    onEscape: opts.onEscape,
  })
  return {
    frame: preview.frame,
    setAfter: preview.setDraftStyles,
    setFit: preview.setFit,
    locate: preview.locateStyleTarget,
    destroy: preview.destroy,
  }
}
