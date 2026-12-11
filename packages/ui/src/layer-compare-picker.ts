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

const labels = {
  title: ['選擇比較圖層', 'Choose a layer to compare'],
  search: ['搜尋比較圖層', 'Search layers to compare'],
  results: ['圖層', 'Layers'],
  count: ['{count} 個圖層', '{count} layers'],
  one: ['1 個圖層', '1 layer'],
  empty: ['沒有符合的圖層', 'No matching layers'],
  none: ['目前沒有其他可比較的圖層', 'No other layers to compare'],
  more: ['顯示更多圖層', 'Show more layers'],
  range: ['第 {start}–{end} 個，共 {count} 個圖層', '{start}–{end} of {count} layers'],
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
    let catalog:
      | {
          items: readonly CommandPaletteItem[]
          document: Document | null
          candidates: CommandPaletteItem[]
        }
      | undefined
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
      if (!current()) return []
      const items = options.items()
      const canvas = frame!.contentDocument
      if (catalog?.items === items && catalog.document === canvas) return catalog.candidates
      const ids = new Set(
        Array.from(
          canvas?.querySelectorAll<HTMLElement>('[data-sigil-id]') ?? [],
          (element) => element.dataset.sigilId,
        ),
      )
      const candidates = items.filter(
        ({ id, disabled }) => !disabled && id !== fromId && ids.has(id),
      )
      catalog = { items, document: canvas, candidates }
      return candidates
    }
    function context() {
      if (!current() || !referenceId || !choices().some(({ id }) => id === referenceId)) return
      const root = engine.getTree()
      const source = findNode(root, fromId!)
      const reference = findNode(root, referenceId)
      if (!source || !reference) return
      const location = (id: string) =>
        catalog?.items.find((entry) => entry.id === id)?.description ?? ''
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
