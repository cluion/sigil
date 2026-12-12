import {
  findNode,
  type ComponentNode,
  type Engine,
  type I18n,
  type ResponsiveDevice,
  type RichTextResolver,
  type TypeRegistry,
} from '@cluion/sigil-core'
import type { CanvasAppearanceTool } from './canvas-appearance-controls.js'
import {
  isCanvasStyleAction,
  quickWrapScope,
  type CanvasStyleAction,
  type CanvasStyleTools,
} from './quick-style-panel.js'
import type { CanvasColorContrastOptions } from './canvas-color-contrast.js'
import type { CanvasColorSource } from './canvas-color-sampler.js'
import { componentDisplayName } from './component-name.js'
import {
  createCanvasAnchorSpacingControls,
  createCanvasAnchorSpacingDraft,
  hasCanvasAnchor,
} from './canvas-anchor-spacing-edit.js'
import {
  createCanvasBackgroundColorControls,
  createCanvasBackgroundColorDraft,
  createCanvasTextColorControls,
  createCanvasTextColorDraft,
} from './canvas-color-edit.js'
import { createCanvasBorderControls, createCanvasBorderDraft } from './canvas-border-edit.js'
import { createCanvasFontSizeControls, createCanvasFontSizeDraft } from './canvas-font-size-edit.js'
import { createCanvasTypefaceControls, createCanvasTypefaceDraft } from './canvas-typeface-edit.js'
import { createCanvasGradientControls, createCanvasGradientDraft } from './canvas-gradient-edit.js'
import { createCanvasGridFlowControls, createCanvasGridFlowDraft } from './canvas-grid-flow-edit.js'
import { isGrid } from './grid-columns.js'
import { createCanvasImageWidthControls } from './canvas-image-width-controls.js'
import { canEditCanvasImageWidth, createCanvasImageWidthDraft } from './canvas-image-width-draft.js'
import { keepLayoutPreviewInFrame } from './canvas-layout-preview.js'
import { revealCanvasTarget, visibleCanvasTargetBounds } from './canvas-visibility.js'
import { createCanvasMaxWidthControls, createCanvasMaxWidthDraft } from './canvas-max-width-edit.js'
import {
  createCanvasMinHeightControls,
  createCanvasMinHeightDraft,
} from './canvas-min-height-edit.js'
import { createCanvasOpacityControls, createCanvasOpacityDraft } from './canvas-opacity-edit.js'
import { createCanvasOverflowControls, createCanvasOverflowDraft } from './canvas-overflow-edit.js'
import { createCanvasPositionControls, createCanvasPositionDraft } from './canvas-position-edit.js'
import { createCanvasStackingControls, createCanvasStackingDraft } from './canvas-stacking-edit.js'
import { findCanvasStackingReferences, hasStackingOrder } from './canvas-stacking-references.js'
import {
  createCanvasStickyControls,
  createCanvasStickyDraft,
  hasStickyLayout,
} from './canvas-sticky-edit.js'
import {
  createCanvasOrientationControls,
  createCanvasOrientationDraft,
} from './canvas-orientation-edit.js'
import { createCanvasSpacingControls } from './canvas-padding-controls.js'
import { createCanvasRadiusControls, createCanvasRadiusDraft } from './canvas-radius-edit.js'
import { createCanvasShadowControls, createCanvasShadowDraft } from './canvas-shadow-edit.js'
import {
  canEditCanvasSpacing,
  createCanvasSpacingDraft,
  hasCanvasSpacingBox,
} from './canvas-padding-draft.js'
import {
  createCanvasTextAlignmentControls,
  createCanvasTextAlignmentDraft,
} from './canvas-text-alignment-edit.js'
import {
  createCanvasTextSpacingControls,
  createCanvasTextSpacingDraft,
} from './canvas-text-spacing-edit.js'
import type { TextSpacingScope } from './canvas-text-spacing-grips.js'
import {
  createCanvasTextWrapControls,
  createCanvasTextWrapDraft,
  type CanvasTextWrapScope,
} from './canvas-text-wrap-edit.js'
import type { BoxProperty, BoxSide } from './box-spacing.js'
import { supportsImageFraming } from './image-framing.js'
import { acceptsFlowComponents } from './flow-container.js'
import { collectPageColors } from './page-colors.js'
import type { ColorPins } from './color-pins.js'
import type { AcceptsTypographyValue } from './typography.js'

const formDrafts = {
  'adjust-radius': createCanvasRadiusDraft,
  'adjust-shadow': createCanvasShadowDraft,
  'adjust-border': createCanvasBorderDraft,
  'adjust-background-color': createCanvasBackgroundColorDraft,
  'adjust-text-color': createCanvasTextColorDraft,
  'adjust-gradient': createCanvasGradientDraft,
  'adjust-grid-flow': createCanvasGridFlowDraft,
  'adjust-opacity': createCanvasOpacityDraft,
  'adjust-overflow': createCanvasOverflowDraft,
  'adjust-sticky': createCanvasStickyDraft,
  'adjust-stacking': createCanvasStackingDraft,
  'adjust-position': createCanvasPositionDraft,
  'adjust-anchor-spacing': createCanvasAnchorSpacingDraft,
  'adjust-orientation': createCanvasOrientationDraft,
  'adjust-min-height': createCanvasMinHeightDraft,
  'adjust-max-width': createCanvasMaxWidthDraft,
  'adjust-font-size': createCanvasFontSizeDraft,
  'adjust-typeface': createCanvasTypefaceDraft,
  'adjust-text-spacing': createCanvasTextSpacingDraft,
  'adjust-text-wrap': createCanvasTextWrapDraft,
  'adjust-text-alignment': createCanvasTextAlignmentDraft,
}

type FormAction = keyof typeof formDrafts
type AppearanceAction = Exclude<
  FormAction,
  | 'adjust-min-height'
  | 'adjust-max-width'
  | 'adjust-font-size'
  | 'adjust-typeface'
  | 'adjust-text-spacing'
  | 'adjust-text-wrap'
  | 'adjust-text-alignment'
  | 'adjust-text-color'
  | 'adjust-grid-flow'
  | 'adjust-overflow'
  | 'adjust-sticky'
  | 'adjust-stacking'
  | 'adjust-position'
  | 'adjust-anchor-spacing'
>
export type LayoutAction = 'adjust-padding' | 'adjust-margin' | 'resize-image' | FormAction

const appearanceActions: Record<CanvasAppearanceTool, AppearanceAction> = {
  border: 'adjust-border',
  radius: 'adjust-radius',
  shadow: 'adjust-shadow',
  'background-color': 'adjust-background-color',
  gradient: 'adjust-gradient',
  opacity: 'adjust-opacity',
  orientation: 'adjust-orientation',
}
const appearanceTools = Object.keys(appearanceActions) as CanvasAppearanceTool[]

function isFormAction(id: string): id is FormAction {
  return Object.hasOwn(formDrafts, id)
}

export function isLayoutAction(id: string): id is LayoutAction {
  return (
    id === 'adjust-padding' || id === 'adjust-margin' || id === 'resize-image' || isFormAction(id)
  )
}

interface Options {
  container: HTMLElement
  iframe: HTMLIFrameElement
  pan: CanvasColorSource['pan']
  mount: HTMLElement
  i18n?: I18n
  registry: TypeRegistry
  richText?: Pick<RichTextResolver, 'supports'>
  acceptsSpacingValue?: (value: string) => boolean
  acceptsColorValue?: (value: string) => boolean
  colorPins?: ColorPins
  acceptsTypographyValue?: AcceptsTypographyValue
  acceptsStyleDeclaration?: (property: string, value: string) => boolean
  device(): ResponsiveDevice
  editable(): boolean
  target(id: string): HTMLElement | null
  overlapPoint?(
    id: string,
    target: Element,
    bounds: Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>,
  ): { x: number; y: number } | undefined
  prepare(): void
  fitPreview?(): (() => void) | undefined
  repaint(): void
  focusAction(action: LayoutAction): void
  unavailable(action: LayoutAction): void
}

export function createCanvasLayoutEdit(engine: Engine, options: Options) {
  const { container, iframe, mount, i18n, registry, richText } = options
  type Session = {
    action: LayoutAction
    draft: { valid(): boolean; destroy(): void }
    controls?: { destroy(): void }
    onStop?: () => void
    onFinish?: (restoreFocus: boolean) => boolean
  }
  let session: Session | undefined
  const toolListeners = new Set<() => void>()
  function notifyTools() {
    for (const listener of toolListeners) listener()
  }
  let applying = false
  const interactive = () =>
    iframe.isConnected &&
    mount.isConnected &&
    !container.closest('[hidden],[inert]') &&
    !mount.closest('[hidden],[inert]')

  function inspectTarget(node: ComponentNode, target: Element) {
    const device = options.device()
    const root = engine.getTree()
    // Each inspector refresh checks several tools against the same path and box.
    const editable: Partial<Record<BoxProperty, boolean>> = {}
    const visible: Partial<Record<BoxProperty, boolean>> = {}
    function canEdit(property: BoxProperty = 'margin', box: BoxProperty = 'padding') {
      return (
        (editable[property] ??= canEditCanvasSpacing(
          root,
          node.id,
          richText,
          registry,
          device,
          property,
        )) && (visible[box] ??= hasCanvasSpacingBox(target as HTMLElement, box))
      )
    }
    return (action: LayoutAction) => {
      if (action === 'adjust-grid-flow') {
        return (
          !!node.children?.length &&
          isGrid(target.ownerDocument.defaultView?.getComputedStyle(target).display) &&
          acceptsFlowComponents(node, richText, registry) &&
          canEdit()
        )
      }
      if (action === 'adjust-stacking' || action === 'adjust-position') {
        return (
          node.id !== root.id &&
          canEdit() &&
          (action !== 'adjust-stacking' || hasStackingOrder(target))
        )
      }
      if (action === 'adjust-anchor-spacing') {
        return node.id !== root.id && hasCanvasAnchor(target) && canEdit()
      }
      if (
        action === 'adjust-font-size' ||
        action === 'adjust-typeface' ||
        action === 'adjust-text-spacing' ||
        action === 'adjust-text-wrap' ||
        action === 'adjust-text-alignment' ||
        action === 'adjust-text-color'
      ) {
        const text =
          node.type === 'text' ||
          node.type === 'button' ||
          target.matches('h1,h2,h3,h4,h5,h6,p,a,button,label,li,summary,figcaption,legend,dt,dd') ||
          ((action === 'adjust-text-alignment' || action === 'adjust-text-color') &&
            acceptsFlowComponents(node, richText, registry))
        return text && !!target.textContent?.trim() && canEdit()
      }
      if (
        action === 'adjust-min-height' ||
        action === 'adjust-max-width' ||
        action === 'adjust-overflow' ||
        action === 'adjust-sticky'
      ) {
        return (
          node.id !== root.id &&
          (action !== 'adjust-sticky' || hasStickyLayout(target)) &&
          acceptsFlowComponents(node, richText, registry) &&
          canEdit('margin', 'margin')
        )
      }
      if (isFormAction(action))
        return (
          (node.type === 'button' ||
            ((action === 'adjust-opacity' || action === 'adjust-background-color') &&
              node.type === 'text') ||
            (action !== 'adjust-gradient' && target.localName === 'img') ||
            target.localName === 'button' ||
            target.localName === 'hr' ||
            acceptsFlowComponents(node, richText, registry)) &&
          canEdit()
        )
      if (action === 'resize-image')
        return (
          supportsImageFraming(node) &&
          target.localName === 'img' &&
          canEditCanvasImageWidth(engine.getTree(), node.id, { richText, registry, device })
        )
      const property = action === 'adjust-margin' ? 'margin' : 'padding'
      return canEdit(property, property)
    }
  }

  function available(action: LayoutAction, node: ComponentNode, target: Element) {
    return inspectTarget(node, target)(action)
  }

  function canOpen(action: LayoutAction) {
    if (!options.editable() || session || !iframe.isConnected) return false
    const id = engine.getSelection()
    const node = id && findNode(engine.getTree(), id)
    const target = node && options.target(node.id)
    return !!node && !!target && available(action, node, target)
  }

  function endSession() {
    const current = session
    session = undefined
    current?.controls?.destroy()
    current?.draft.destroy()
    current?.onStop?.()
    if (current) notifyTools()
    return current?.onFinish
  }

  function stop() {
    endSession()?.(false)
  }

  function open(
    action: LayoutAction,
    trigger?: HTMLElement,
    context?: {
      returnTo?: LayoutAction
      wrapScope?: CanvasTextWrapScope
      spacingScope?: TextSpacingScope
      maxWidthTrial?: true
      fitToWidth?: boolean
      retest?: true
      side?: BoxSide
      onSpacingPreview?: () => void
      onStop?: () => void
      onFinish?: Session['onFinish']
    },
  ): boolean {
    const id = engine.getSelection()
    if (!id || !canOpen(action) || !interactive() || trigger?.closest('[inert]')) return false
    const target = options.target(id)
    if (!target) return false
    const node = findNode(engine.getTree(), id)
    if (!node) return false
    const device = options.device()
    const property: BoxProperty = action === 'adjust-margin' ? 'margin' : 'padding'
    const canContinue = () =>
      options.editable() &&
      interactive() &&
      device === options.device() &&
      id === engine.getSelection() &&
      target === options.target(id)
    const acceptsDeclaration = (name: string, value: string) =>
      options.acceptsStyleDeclaration?.(name, value) !== false &&
      ((action !== 'adjust-background-color' && action !== 'adjust-text-color') ||
        options.acceptsColorValue?.(value) !== false) &&
      ((name !== 'font-size' &&
        name !== 'line-height' &&
        name !== 'letter-spacing' &&
        name !== 'font-weight') ||
        options.acceptsTypographyValue?.(name, value) !== false)
    const draft = isFormAction(action)
      ? formDrafts[action](
          engine,
          target,
          device,
          canContinue,
          acceptsDeclaration,
          (beforeScroll) =>
            revealCanvasTarget(
              container,
              iframe,
              target,
              action === 'adjust-anchor-spacing' ? 'reveal-fragment' : 'reveal-entire',
              beforeScroll,
            ) !== 'unreachable',
        )
      : action === 'resize-image'
        ? createCanvasImageWidthDraft(engine, id, device, target as HTMLImageElement, {
            richText,
            registry,
          })
        : createCanvasSpacingDraft(engine, id, device, target, {
            richText,
            registry,
            property,
            acceptsValue: options.acceptsSpacingValue,
          })
    if (!draft) {
      options.unavailable(action)
      return false
    }
    const current: Session = { action, draft, onStop: context?.onStop }
    session = current
    const usable = () => session === current && options.editable() && interactive()
    const apply = () => {
      if (!usable()) return false
      applying = true
      try {
        if ('kind' in draft && (draft.kind === 'color' || draft.kind === 'background-color'))
          return draft.apply(options.colorPins?.recordRecent)
        return draft.apply()
      } finally {
        applying = false
      }
    }
    function restoreFocus() {
      if (!options.editable() || engine.getSelection() !== id || !interactive()) return
      if (
        trigger?.isConnected &&
        !trigger.closest('[hidden],[inert]') &&
        !trigger.hasAttribute('data-overflow-hidden') &&
        !trigger.matches(':disabled')
      )
        trigger.focus({ preventScroll: true })
      else options.focusAction(context?.returnTo ?? action)
    }
    const onClose = () => {
      if (session !== current) return
      const finish = endSession()
      options.repaint()
      if (!finish?.(true)) restoreFocus()
    }
    function onSwitch(tool: CanvasAppearanceTool) {
      if (!usable()) return
      const finish = endSession()
      if (
        !open(appearanceActions[tool], trigger, {
          returnTo: context?.returnTo ?? action,
          onFinish: finish,
        })
      ) {
        options.repaint()
        if (!finish?.(true)) restoreFocus()
      }
    }
    const shared = { container, iframe, mount, device, i18n, onClose }
    const pageColors = () => collectPageColors(engine.getTree(), device)
    const supports = inspectTarget(node, target)
    const appearance = {
      ...shared,
      applyAndRetest: context?.retest,
      colorPins: options.colorPins,
      acceptsColorValue: options.acceptsColorValue,
      pageColorSearch: { root: engine.getTree, device },
      colorSource: {
        container,
        iframe,
        target,
        pan: options.pan,
        valid: () => usable() && draft.valid(),
        name(id: string) {
          const root = engine.getTree()
          const source = findNode(root, id)
          return source
            ? componentDisplayName(source, { root: source === root, i18n, richText })
            : ''
        },
      },
      onSwitch,
      revealPreview: () => keepLayoutPreviewInFrame(target),
      availableTools: context?.retest
        ? []
        : appearanceTools.filter((tool) => supports(appearanceActions[tool])),
    }
    const colorContrast = (projectedColor: CanvasColorContrastOptions['projectedColor']) => ({
      mount,
      iframe,
      device,
      i18n,
      id,
      root: engine.getTree(),
      stylesheets: engine.toJSON().stylesheets,
      projectedColor,
    })
    try {
      if (
        (action === 'adjust-radius' || action === 'adjust-padding' || action === 'adjust-margin') &&
        context?.fitToWidth !== false
      ) {
        const restore = options.fitPreview?.()
        if (restore)
          current.onStop = () => {
            restore()
            context?.onStop?.()
          }
      }
      options.prepare()
      if (usable() && draft.valid()) {
        let controls: NonNullable<Session['controls']>
        if ('kind' in draft) {
          switch (draft.kind) {
            case 'background-color':
              controls = createCanvasBackgroundColorControls({
                ...appearance,
                acceptsColorValue: draft.accepts,
                pageColors: () => collectPageColors(engine.getTree(), device, draft.accepts),
                contrast: colorContrast(draft.projectedColor),
                draft: { ...draft, apply },
              })
              break
            case 'color':
              controls = createCanvasTextColorControls({
                ...appearance,
                acceptsColorValue: draft.accepts,
                pageColors: () => collectPageColors(engine.getTree(), device, draft.accepts),
                contrast: colorContrast(draft.projectedColor),
                draft: { ...draft, apply },
              })
              break
            case 'font-size':
              controls = createCanvasFontSizeControls({
                ...appearance,
                target,
                draft: { ...draft, apply },
              })
              break
            case 'typeface':
              controls = createCanvasTypefaceControls({ ...appearance, draft: { ...draft, apply } })
              break
            case 'grid-flow':
              controls = createCanvasGridFlowControls({ ...appearance, draft: { ...draft, apply } })
              break
            case 'text-spacing':
              controls = createCanvasTextSpacingControls({
                ...appearance,
                target,
                initialScope: context?.spacingScope,
                draft: { ...draft, apply },
              })
              break
            case 'text-wrap':
              controls = createCanvasTextWrapControls({
                ...appearance,
                trialScope: context?.wrapScope,
                draft: { ...draft, apply },
              })
              break
            case 'text-align':
              controls = createCanvasTextAlignmentControls({
                ...appearance,
                draft: { ...draft, apply },
              })
              break
            case 'gradient':
              controls = createCanvasGradientControls({
                ...appearance,
                pageColors,
                unsupportedBackground: draft.unsupportedBackground,
                draft: { ...draft, apply },
              })
              break
            case 'border':
              controls = createCanvasBorderControls({
                ...appearance,
                pageColors,
                mixed: draft.mixed,
                initialScope: context?.side && `border-${context.side}`,
                draft: { ...draft, apply },
              })
              break
            case 'shadow':
              controls = createCanvasShadowControls({
                ...appearance,
                pageColors,
                draft: { ...draft, apply },
              })
              break
            case 'opacity':
              controls = createCanvasOpacityControls({ ...appearance, draft: { ...draft, apply } })
              break
            case 'overflow':
              controls = createCanvasOverflowControls({ ...appearance, draft: { ...draft, apply } })
              break
            case 'sticky':
              controls = createCanvasStickyControls({ ...appearance, draft: { ...draft, apply } })
              break
            case 'stacking': {
              const bounds = visibleCanvasTargetBounds(container, iframe, target)
              const references = bounds
                ? findCanvasStackingReferences(
                    engine.getTree(),
                    target,
                    bounds,
                    options.overlapPoint?.(id, target, bounds),
                  )
                : []
              controls = createCanvasStackingControls({
                ...appearance,
                draft: { ...draft, apply },
                target,
                references,
              })
              break
            }
            case 'position':
              controls = createCanvasPositionControls({
                ...appearance,
                target,
                draft: { ...draft, apply },
              })
              break
            case 'anchor-spacing':
              controls = createCanvasAnchorSpacingControls({
                ...appearance,
                target,
                draft: { ...draft, apply },
              })
              break
            case 'orientation':
              controls = createCanvasOrientationControls({
                ...appearance,
                editable: draft.editable,
                draft: { ...draft, apply },
              })
              break
            case 'min-height':
              controls = createCanvasMinHeightControls({
                ...appearance,
                target,
                draft: { ...draft, apply },
              })
              break
            case 'max-width':
              controls = createCanvasMaxWidthControls({
                ...appearance,
                target,
                trial: context?.maxWidthTrial,
                draft: { ...draft, apply },
              })
              break
            case 'radius':
              controls = createCanvasRadiusControls({
                ...appearance,
                target,
                draft: { ...draft, apply },
              })
              break
          }
        } else if ('values' in draft) {
          const previewSpacing = (accepted: boolean) => {
            if (accepted) {
              context?.onSpacingPreview?.()
              notifyTools()
            }
            return accepted
          }
          controls = createCanvasSpacingControls({
            ...shared,
            target,
            property,
            initialSide: context?.side,
            draft: {
              ...draft,
              apply,
              set: (scope, px) => usable() && previewSpacing(draft.set(scope, px)),
              compare: (enabled) => usable() && previewSpacing(draft.compare(enabled)),
              checkpoint() {
                const restore = draft.checkpoint()
                return () => usable() && previewSpacing(restore())
              },
              inherit: (enabled) => usable() && previewSpacing(draft.inherit(enabled)),
            },
          })
        } else {
          controls = createCanvasImageWidthControls({
            ...shared,
            draft: {
              ...draft,
              get source() {
                return draft.source
              },
              apply,
              set: (percent) => usable() && draft.set(percent),
              inherit: () => (usable() ? draft.inherit() : undefined),
            },
          })
        }
        if (session === current) current.controls = controls
        else controls.destroy()
        if (session === current && isFormAction(action)) appearance.revealPreview()
      }
    } finally {
      if (session === current && (!current.controls || !usable() || !draft.valid())) {
        stop()
        options.repaint()
      }
    }
    if (session !== current) return false
    current.onFinish = context?.onFinish
    notifyTools()
    return true
  }
  const quickAction = (action: CanvasStyleAction) =>
    action === 'adjust-letter-spacing' ? 'adjust-text-spacing' : action
  const styleTools: CanvasStyleTools = {
    inspect(id, device) {
      if (!iframe.isConnected || engine.getSelection() !== id || options.device() !== device) return
      const target = options.target(id)
      if (!target) return
      const node = findNode(engine.getTree(), id)
      if (!node || node.locked) return
      const supports = inspectTarget(node, target)
      return {
        target,
        busy: !!session,
        available: (action) => isCanvasStyleAction(action) && supports(quickAction(action)),
      }
    },
    open(id, device, action, onFinish) {
      if (
        !isCanvasStyleAction(action) ||
        engine.getSelection() !== id ||
        options.device() !== device
      )
        return false
      const target = action === 'adjust-text-wrap' && options.target(id)
      return open(quickAction(action), undefined, {
        onFinish,
        spacingScope: action === 'adjust-letter-spacing' ? 'letter-spacing' : undefined,
        wrapScope: target
          ? quickWrapScope(target.ownerDocument.defaultView!.getComputedStyle(target))
          : undefined,
      })
    },
    subscribe(listener) {
      toolListeners.add(listener)
      iframe.addEventListener('load', listener)
      return () => {
        toolListeners.delete(listener)
        iframe.removeEventListener('load', listener)
      }
    },
  }
  return {
    styleTools,
    active: () => session?.action,
    available,
    canOpen,
    open,
    stop,
    validate() {
      if (session && !applying && !session.draft.valid()) stop()
    },
  }
}
