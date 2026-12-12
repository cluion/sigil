import {
  findNode,
  type Engine,
  type I18n,
  type ReactiveI18n,
  type ResponsiveDevice,
  type RichTextResolver,
} from '@cluion/sigil-core'
import { openCommandPalette, type CommandPaletteItem } from './command-palette.js'
import { uiText } from './i18n.js'
import { openLayerCompareDialog } from './layer-compare-dialog.js'
import { createLayerReferenceChoices, layerResultLabels } from './layer-reference-choices.js'

const labels = {
  ...layerResultLabels,
  title: ['選擇比較圖層', 'Choose a layer to compare'],
  search: ['搜尋比較圖層', 'Search layers to compare'],
  none: ['目前沒有其他可比較的圖層', 'No other layers to compare'],
  keys: ['↑ ↓ 選擇 · Enter 比較', '↑ ↓ to select · Enter to compare'],
} as const

export function createLayerComparePicker(options: {
  engine: Engine
  i18n?: I18n
  richText?: Pick<RichTextResolver, 'supports'>
  acceptsStyleDeclaration?(property: string, value: string): boolean
  canvasDocument(): Document | null | undefined
  device(): ResponsiveDevice
  items(): readonly CommandPaletteItem[]
  canChoose(): boolean
}) {
  const { engine, i18n, richText } = options
  let closeSession: (() => void) | undefined

  function canvasFrame() {
    const frame = options.canvasDocument()?.defaultView?.frameElement
    if (
      frame instanceof HTMLIFrameElement &&
      frame.isConnected &&
      !frame.closest('[hidden],[inert]')
    )
      return frame
  }
  function canOpen(): boolean {
    const root = engine.getTree()
    const selected = engine.getSelection()
    return (
      !closeSession &&
      !!selected &&
      options.canChoose() &&
      !!canvasFrame() &&
      (root.children?.some(({ id, children }) => id !== selected || !!children?.length) ?? false)
    )
  }
  function open(trigger: HTMLElement): boolean {
    const frame = canvasFrame()
    const fromId = engine.getSelection()
    const rootId = engine.getTree().id
    if (!frame || !fromId || !canOpen() || trigger.closest('[hidden],[inert]')) return false
    const doc = trigger.ownerDocument
    const mount = trigger.closest<HTMLElement>('.sigil-app,.sigil-sdk') ?? doc.body
    const references = createLayerReferenceChoices(frame, options.items, fromId)
    let picker: ReturnType<typeof openCommandPalette> | undefined
    let closeComparison: (() => void) | undefined
    let referenceId: string | undefined
    let query = ''
    let closed = false
    let pending = false

    function current() {
      return (
        !closed &&
        options.canChoose() &&
        engine.getSelection() === fromId &&
        engine.getTree().id === rootId &&
        canvasFrame() === frame
      )
    }
    function choices() {
      return current() ? references() : []
    }
    function context() {
      if (!current() || !referenceId || !choices().some(({ id }) => id === referenceId)) return
      const root = engine.getTree()
      const source = findNode(root, fromId!)
      const reference = findNode(root, referenceId)
      if (!source || !reference) return
      const location = (id: string) =>
        options.items().find((entry) => entry.id === id)?.description ?? ''
      return {
        nodes: [source, reference] as const,
        device: options.device(),
        locations: [location(source.id), location(reference.id)] as const,
      }
    }
    function finish() {
      if (closed) return
      closed = true
      closeSession = undefined
      unsubscribe()
      picker?.close()
      closeComparison?.()
    }
    function pick(opener: HTMLElement, changed?: () => void) {
      if (picker || !current()) return false
      picker = openCommandPalette({
        mount,
        trigger: opener,
        i18n,
        initialQuery: query,
        initialResultId: referenceId,
        label(key) {
          const copy = labels[key as keyof typeof labels]
          if (!copy) return
          const locale =
            (i18n as Partial<ReactiveI18n> | undefined)?.getLocale?.() ?? doc.documentElement.lang
          return uiText(
            i18n,
            `layers.compare_pick_${key}`,
            copy[/^en(?:-|$)/i.test(locale) ? 1 : 0],
          )
        },
        getCommands: choices,
        run(id) {
          if (!choices().some((entry) => entry.id === id)) return
          referenceId = id
          if (changed) changed()
          else
            closeComparison = openLayerCompareDialog({
              trigger,
              engine,
              frame: frame!,
              i18n,
              richText,
              acceptsStyleDeclaration: options.acceptsStyleDeclaration,
              context,
              chooseReference(nextTrigger, refresh) {
                pick(nextTrigger, refresh)
              },
              onClose: finish,
            })
        },
        onClose(value) {
          query = value
          picker = undefined
          queueMicrotask(() => {
            if (!picker && !closeComparison) finish()
          })
        },
      })
      return true
    }
    const unsubscribe = engine.subscribe((event) => {
      if (!current()) finish()
      else if (picker && event.type !== 'history' && !pending) {
        pending = true
        queueMicrotask(() => {
          pending = false
          picker?.refresh()
        })
      }
    })
    closeSession = finish
    if (pick(trigger)) return true
    finish()
    return false
  }
  return { canOpen, open, close: () => closeSession?.() }
}
