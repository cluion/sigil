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
import { createCanvasBorderControls, createCanvasBorderDraft } from './canvas-border-edit.js'
import { createCanvasGradientControls, createCanvasGradientDraft } from './canvas-gradient-edit.js'
import { createCanvasImageWidthControls } from './canvas-image-width-controls.js'
import { canEditCanvasImageWidth, createCanvasImageWidthDraft } from './canvas-image-width-draft.js'
import { keepLayoutPreviewInFrame } from './canvas-layout-preview.js'
import { createCanvasOpacityControls, createCanvasOpacityDraft } from './canvas-opacity-edit.js'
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
import type { BoxProperty } from './box-spacing.js'
import { supportsImageFraming } from './image-framing.js'
import { acceptsFlowComponents } from './flow-container.js'
import { collectPageColors } from './page-colors.js'

const appearanceDrafts = {
  'adjust-radius': createCanvasRadiusDraft,
  'adjust-shadow': createCanvasShadowDraft,
  'adjust-border': createCanvasBorderDraft,
  'adjust-gradient': createCanvasGradientDraft,
  'adjust-opacity': createCanvasOpacityDraft,
  'adjust-orientation': createCanvasOrientationDraft,
}

type AppearanceAction = keyof typeof appearanceDrafts
export type LayoutAction = 'adjust-padding' | 'adjust-margin' | 'resize-image' | AppearanceAction

const appearanceActions: Record<CanvasAppearanceTool, AppearanceAction> = {
  border: 'adjust-border',
  radius: 'adjust-radius',
  shadow: 'adjust-shadow',
  gradient: 'adjust-gradient',
  opacity: 'adjust-opacity',
  orientation: 'adjust-orientation',
}
const appearanceTools = Object.keys(appearanceActions) as CanvasAppearanceTool[]

function isAppearanceAction(id: string): id is AppearanceAction {
  return Object.hasOwn(appearanceDrafts, id)
}

export function isLayoutAction(id: string): id is LayoutAction {
  return (
    id === 'adjust-padding' ||
    id === 'adjust-margin' ||
    id === 'resize-image' ||
    isAppearanceAction(id)
  )
}

interface Options {
  container: HTMLElement
  iframe: HTMLIFrameElement
  mount: HTMLElement
  i18n?: I18n
  registry: TypeRegistry
  richText?: Pick<RichTextResolver, 'supports'>
  acceptsSpacingValue?: (value: string) => boolean
  acceptsStyleDeclaration?: (property: string, value: string) => boolean
  device(): ResponsiveDevice
  editable(): boolean
  target(id: string): HTMLElement | null
  prepare(): void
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
  }
  let session: Session | undefined
  let applying = false
  const interactive = () =>
    iframe.isConnected &&
    mount.isConnected &&
    !container.closest('[hidden],[inert]') &&
    !mount.closest('[hidden],[inert]')

  function available(action: LayoutAction, node: ComponentNode, target: Element) {
    const device = options.device()
    if (isAppearanceAction(action))
      return (
        (node.type === 'button' ||
          (action === 'adjust-opacity' && node.type === 'text') ||
          (action !== 'adjust-gradient' && target.localName === 'img') ||
          target.localName === 'button' ||
          acceptsFlowComponents(node, richText, registry)) &&
        canEditCanvasSpacing(engine.getTree(), node.id, richText, registry, device, 'margin') &&
        hasCanvasSpacingBox(target as HTMLElement)
      )
    if (action === 'resize-image')
      return (
        supportsImageFraming(node) &&
        target.localName === 'img' &&
        canEditCanvasImageWidth(engine.getTree(), node.id, { richText, registry, device })
      )
    const property = action === 'adjust-margin' ? 'margin' : 'padding'
    return (
      canEditCanvasSpacing(engine.getTree(), node.id, richText, registry, device, property) &&
      hasCanvasSpacingBox(target as HTMLElement, property)
    )
  }

  function canOpen(action: LayoutAction) {
    if (!options.editable() || session || !iframe.isConnected) return false
    const id = engine.getSelection()
    const node = id && findNode(engine.getTree(), id)
    const target = node && options.target(node.id)
    return !!node && !!target && available(action, node, target)
  }

  function stop() {
    const current = session
    session = undefined
    current?.controls?.destroy()
    current?.draft.destroy()
  }

  function open(action: LayoutAction, trigger?: HTMLElement, returnTo = action): boolean {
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
    const draft = isAppearanceAction(action)
      ? appearanceDrafts[action](
          engine,
          target,
          device,
          canContinue,
          options.acceptsStyleDeclaration,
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
    const current: Session = { action, draft }
    session = current
    const usable = () => session === current && options.editable() && interactive()
    const apply = () => {
      if (!usable()) return false
      applying = true
      try {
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
      else options.focusAction(returnTo)
    }
    const onClose = () => {
      if (session !== current) return
      stop()
      options.repaint()
      restoreFocus()
    }
    function onSwitch(tool: CanvasAppearanceTool) {
      if (!usable()) return
      stop()
      if (!open(appearanceActions[tool], trigger, returnTo)) {
        options.repaint()
        restoreFocus()
      }
    }
    const shared = { container, iframe, mount, device, i18n, onClose }
    const pageColors = () => collectPageColors(engine.getTree(), device)
    const appearance = {
      ...shared,
      onSwitch,
      revealPreview: () => keepLayoutPreviewInFrame(target),
      availableTools: appearanceTools.filter((tool) =>
        available(appearanceActions[tool], node, target),
      ),
    }
    try {
      options.prepare()
      if (usable() && draft.valid()) {
        let controls: NonNullable<Session['controls']>
        if ('kind' in draft) {
          switch (draft.kind) {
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
            case 'orientation':
              controls = createCanvasOrientationControls({
                ...appearance,
                editable: draft.editable,
                draft: { ...draft, apply },
              })
              break
            case 'radius':
              controls = createCanvasRadiusControls({ ...appearance, draft: { ...draft, apply } })
              break
          }
        } else if ('values' in draft) {
          controls = createCanvasSpacingControls({
            ...shared,
            target,
            property,
            draft: {
              ...draft,
              apply,
              set: (scope, px) => usable() && draft.set(scope, px),
              inherit: (enabled) => usable() && draft.inherit(enabled),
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
        if (session === current && isAppearanceAction(action)) appearance.revealPreview()
      }
    } finally {
      if (session === current && (!current.controls || !usable() || !draft.valid())) {
        stop()
        options.repaint()
      }
    }
    return session === current
  }
  return {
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
