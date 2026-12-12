import type {
  AssetStore,
  Engine,
  I18n,
  PageLinkCatalog,
  PropSchema,
  ReactiveI18n,
  ResponsiveDevice,
  RichTextResolver,
} from '@cluion/sigil-core'
import { createId, findNode, type ComponentNode } from '@cluion/sigil-core'
import { createComponentHeading } from './component-heading.js'
import type { CanvasHandle } from './canvas.js'
import { mountQuickStylePanel } from './quick-style-panel.js'
import {
  createDeviceVisibilityField,
  focusDeviceVisibility,
  preserveDeviceVisibilityFocus,
} from './device-visibility.js'
import type {
  DeclarationComparisonLaunch,
  DeclarationComparisonSession,
} from './device-declaration-comparison.js'
import {
  mountDeviceStyleDeclarations,
  type StyleDeclarationSearchOrigin,
} from './device-style-declarations.js'
import { createListFields } from './list-fields.js'
import { createSelectOptionsButton } from './select-option-editor.js'
import { createFormSubmissionButton } from './form-submission-settings.js'
import { createNativeInputSettingsButton } from './native-input-settings.js'
import { formFieldSettingsButton } from './form-field-settings-action.js'
import { createRadioGroupSettingsButton } from './radio-group-settings.js'
import { createNavigationSettingsButton } from './navigation-settings.js'
import type { CreateEventAgendaItem } from './event-agenda-fields.js'
import type { CreateContactDetail } from './contact-fields.js'
import type { CreateQuotation } from './quotation-fields.js'
import { createFAQFields, createFAQTools, type FAQEditingOptions } from './faq-fields.js'
import { createColorField, type PageColorFieldAction } from './color-field.js'
import type { ColorPins } from './color-pins.js'
import { createTypographyFields, preserveTypographyFocus } from './typography-fields.js'
import { createSizeFields, preserveSizeFocus } from './size-fields.js'
import { createAuthoredVisibilityFields, displayStyleChoices } from './display-style-field.js'
import { textAlignmentChoices, type AcceptsTypographyValue } from './typography.js'
import {
  bindBoxShorthand,
  createBoxSpacingField,
  preserveBoxSpacingFocus,
} from './box-spacing-field.js'
import { boxSides, readBoxSpacing, setBoxShorthand, type BoxProperty } from './box-spacing.js'
import { createAnchorField } from './anchor-field.js'
import { createComponentClassesField, type ClassUsageOrigin } from './component-classes-field.js'
import { createContentFieldFinder } from './content-field-finder.js'
import { createGridColumns, supportsGridColumns } from './grid-columns.js'
import { createGridItem } from './grid-item.js'
import { createFlexWrapField, readFlexDirection, setFlexDirection } from './flex-wrap-field.js'
import { flexDirectionChoices, flexMainAxisChoices, flexCrossAxisChoices } from './flex-options.js'
import {
  createLayoutGapField,
  gapValidationMessage,
  preserveLayoutFocus,
  readUniformGap,
} from './layout-gap-field.js'
import { setUniformGap } from './layout-gap.js'
import { bindStyleDraft } from './style-draft.js'
import {
  createStyleSearchPreferences,
  mountStyleSearch,
  type StyleSearchField,
  type StyleSearchPreferences,
} from './style-search.js'
import { createLayerRenameForm } from './layer-rename.js'
import { createImageFraming, supportsImageFraming } from './image-framing.js'
import { createPropForm } from './form.js'
import { subscribeLocale, uiText } from './i18n.js'
import { createImageFields, createImageReplacement, type ReplaceImage } from './image-fields.js'
import type { PreparePageImageLocation } from './page-images.js'
import { createFigureCaptionField } from './figure-caption-field.js'
import { createAlbumPhotoActions } from './album-order-dialog.js'
import type { FigureCaptionOptions } from './figure-caption.js'
import { createImageLinkField } from './image-link-field.js'
import { readImageLink } from './image-link.js'
import { richTextSummary } from './rich-text.js'
import { mountTextFormat } from './text-format.js'
import { canEditPlainContent, createTextContent } from './text-content.js'
import { createLinkFields, isNativeLink, supportsLinkSettings } from './link-fields.js'
import {
  createKeyboardFocusRingField,
  preserveKeyboardFocusRingField,
} from './keyboard-focus-ring-field.js'
import {
  createInteractionFeedbackField,
  preserveInteractionFeedbackFocus,
} from './interaction-feedback-field.js'
import type { LinkTargetVisit } from './link-target-visit.js'
import type { LinkTargetViewport } from './link-target-reveal.js'
import {
  createStyleTransfer,
  type PrepareStyleBrush,
  type StylePresetCommands,
} from './style-transfer.js'
import type { StyleTransferSnapshot } from './style-transfer-targets.js'
import {
  decorateStyleControl,
  deviceLabel,
  getDeviceStyleValue,
  inheritanceLabel,
  updateDeviceStyle,
  type DeviceStyleValue,
} from './style-device.js'

export type InspectorTab = 'content' | 'style' | 'advanced'

function hasAnchorShortcut(node: ComponentNode): boolean {
  return (
    !node.shortcode &&
    (node.type === 'section' ||
      Object.keys(node.attributes ?? {}).some((key) => key.toLowerCase() === 'id'))
  )
}

export interface InspectorOptions {
  preparePageImageLocation?: PreparePageImageLocation
  /** 同一引擎的編輯畫布，供預覽批次變更或直接刷樣式。 */
  canvasFrame?: HTMLIFrameElement
  canvasStyleTools?: CanvasHandle['styleTools']
  previewForm?: CanvasHandle['previewForm']
  previewInteractionFeedback?: CanvasHandle['previewInteractionFeedback']
  onInspectComponentFocus?: (id: string) => boolean
  acceptsStyleDeclaration?(property: string, value: string): boolean
  /** 開始刷樣式前暫時收起面板，可回傳在確認或取消後還原面板的函式。 */
  prepareStyleBrush?: PrepareStyleBrush
  /** 樣式預設的本機儲存範圍，false 僅保留在目前面板。 */
  stylePresetStorageKey?: string | false
  /** 樣式欄位釘選的本機儲存範圍。省略或設為 false 時保留於目前面板。 */
  styleFieldPinStorageKey?: string | false
  onStylePresetsChange?(): void
  /** 檢查文字樣式是否可在宿主儲存。 */
  acceptsTypographyValue?: AcceptsTypographyValue
  /** 檢查單邊間距是否可在宿主儲存。 */
  acceptsSpacingValue?: (value: string) => boolean
  /** 檢查色值是否可在宿主儲存。 */
  acceptsColorValue?: (value: string) => boolean
  pageColorAction?: PageColorFieldAction
  colorPins?: ColorPins
  /** 檢查通過瀏覽器語法驗證的自訂欄寬是否可在宿主儲存。 */
  acceptsCustomGridTracks?: (value: string) => boolean
  onRevealLinkTarget?: (visit: LinkTargetVisit) => void
  linkTargetViewport?: LinkTargetViewport
  linkPages?: PageLinkCatalog
  onInspectAnchorReferences?: (nodeId: string, trigger: HTMLButtonElement) => void
  onFindClassUsage?: (name: string, origin: ClassUsageOrigin) => boolean
  onFindStyleUsage?: (origin: StyleDeclarationSearchOrigin) => boolean
  onEditDocumentStylesheets?: (
    trigger: HTMLElement,
    className?: string,
    componentId?: string,
  ) => boolean
  onRenameClass?: (trigger: HTMLElement, className: string) => boolean
  /** 格式切換會重載內嵌頁面時，在寫入前顯示確認。 */
  mayReloadListFrames?: (listId: string) => boolean
  /** 從清單內容欄選取項目或返回清單時，在畫布捲動至選取處。 */
  revealListSelection?: () => void
  createEventAgendaItem?: CreateEventAgendaItem
  createContactDetail?: CreateContactDetail
  createQuotation?: CreateQuotation
  faq?: FAQEditingOptions
  getShortcodeSchema?: (name: string) => PropSchema[] | undefined
  richText?: RichTextResolver
  assets?: AssetStore
  /** 檢查手機版圖片網址是否可由宿主儲存。 */
  acceptsImageAttribute?: (name: 'src' | 'alt', value: string) => boolean
  acceptsGalleryCaption?: FigureCaptionOptions['acceptsGalleryCaption']
  validateGalleryDocument?: FigureCaptionOptions['validateGalleryDocument']
  onAlbumPhotosAdded?(count: number): void
  i18n?: I18n
  device?: ResponsiveDevice
  /** 宿主切換畫布後，應同步呼叫面板的 setDevice。 */
  onStyleDeviceRequest?: (device: ResponsiveDevice) => void
  /** select optionsFrom 用的非同步能力 */
  fetchJSON?: (url: string, signal?: AbortSignal) => Promise<unknown>
}

export interface InspectorHandle {
  setDevice(device: ResponsiveDevice): void
  stylePresetCommands?: StylePresetCommands
  readCopiedStyles?: () => StyleTransferSnapshot | undefined
  openClassUsageOrigin?(origin: ClassUsageOrigin): boolean
  openClasses?(id: string): boolean
  openStyleUsageOrigin?(origin: StyleDeclarationSearchOrigin): boolean
  /** Show responsive styles and optionally focus the search or a CSS property. */
  openStyles?: (id: string, focus?: 'search' | 'visibility' | { property: string }) => void
  openContentFinder?: (id: string) => boolean
  openDeclarationComparison?(id: string, trigger: HTMLButtonElement): void
  openDeclarationComparison?(
    id: string,
    trigger: HTMLButtonElement,
    launch: DeclarationComparisonLaunch,
  ): boolean | void
  /** Open the asset picker for the selected image and return its close callback. */
  replaceImage?: ReplaceImage
  canAddAlbumPhotos?: () => boolean
  addAlbumPhotos?: (trigger?: HTMLElement) => void
  openImageFraming?: (id: string) => void
  /** Open the content tab and focus the image picker for the specified device. */
  openImageSource?: (id: string, device: ResponsiveDevice) => void
  openImageLink?: (id: string) => void
  openLeadingText?: (id: string) => void
  openAnchor?: (id: string) => void
  openFormFieldSettings?: (
    id: string,
    settings?: 'field' | 'submission' | 'submit-button',
  ) => boolean
  openLinkSettings?: (id: string, focus?: 'kind' | 'address') => void
  openTypography?: (id: string) => void
  destroy(): void
}

/**
 * 產品殼 Inspector：分頁「內容｜樣式｜進階」
 */
export function createInspector(
  engine: Engine,
  container: HTMLElement,
  opts?: InspectorOptions,
): InspectorHandle {
  container.classList.add('sigil-inspector')
  container.replaceChildren()

  const tabs = document.createElement('div')
  tabs.className = 'sigil-tabs'
  tabs.setAttribute('role', 'tablist')

  const body = document.createElement('div')
  body.className = 'sigil-inspector-body'
  body.id = `sigil-inspector-${createId()}`
  body.setAttribute('role', 'tabpanel')

  const head = document.createElement('h3')
  head.className = 'sigil-inspector-head'
  const heading = createComponentHeading(head, engine, opts)
  const contentFieldFinder = createContentFieldFinder(container.ownerDocument, opts?.i18n)
  const textPreferences = new Set<string>()
  let refreshTextStyles: (() => void) | undefined

  let tab: InspectorTab = 'content'
  let device: ResponsiveDevice = opts?.device ?? 'desktop'
  const declarationComparison: DeclarationComparisonSession = {}
  let declarations: ReturnType<typeof renderStyle> | undefined
  let destroyed = false
  const imageReplacement = createImageReplacement(engine, opts, () => device)
  const figureCaption = createFigureCaptionField(engine, opts)
  const albumActions = createAlbumPhotoActions(engine, container, opts)
  const tabBtns: Record<InspectorTab, HTMLButtonElement> = {
    content: makeTab('content', uiText(opts?.i18n, 'inspector.tab_content', '內容')),
    style: makeTab('style', uiText(opts?.i18n, 'inspector.tab_style', '樣式')),
    advanced: makeTab('advanced', uiText(opts?.i18n, 'inspector.tab_advanced', '進階')),
  }
  for (const b of Object.values(tabBtns)) tabs.appendChild(b)
  tabs.addEventListener('keydown', (event) => {
    if (destroyed) return
    const buttons = Object.values(tabBtns)
    const index = buttons.indexOf(event.target as HTMLButtonElement)
    if (index === -1) return
    let next: number
    switch (event.key) {
      case 'ArrowRight':
        next = (index + 1) % buttons.length
        break
      case 'ArrowLeft':
        next = (index + buttons.length - 1) % buttons.length
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = buttons.length - 1
        break
      default:
        return
    }
    event.preventDefault()
    buttons[next]!.focus()
    buttons[next]!.click()
  })
  container.append(tabs, body)

  function makeTab(id: InspectorTab, label: string): HTMLButtonElement {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'sigil-tab'
    btn.textContent = label
    btn.setAttribute('role', 'tab')
    btn.id = `${body.id}-${id}`
    btn.setAttribute('aria-controls', body.id)
    btn.addEventListener('click', () => {
      if (destroyed || tab === id) return
      tab = id
      render()
    })
    return btn
  }

  function syncTabs(): void {
    for (const [k, btn] of Object.entries(tabBtns) as [InspectorTab, HTMLButtonElement][]) {
      const on = k === tab
      btn.tabIndex = on ? 0 : -1
      btn.classList.toggle('sigil-tab--active', on)
      btn.setAttribute('aria-selected', String(on))
    }
    body.setAttribute('aria-labelledby', tabBtns[tab].id)
  }

  const openStyleSections = new Set(['layout'])
  const styleSearchPreferences = createStyleSearchPreferences(
    container.ownerDocument.defaultView,
    opts?.styleFieldPinStorageKey,
  )
  const styleTransfer = createStyleTransfer(engine, opts)
  const list = createListFields(engine, { ...opts, getDevice: () => device })
  const faqTools = createFAQTools(engine, container, opts)
  const componentClasses = createComponentClassesField(
    container.ownerDocument,
    engine,
    opts?.i18n,
    {
      findUses: opts?.onFindClassUsage,
      editCss: opts?.onEditDocumentStylesheets,
      renameClass: opts?.onRenameClass,
      canvas: opts?.canvasFrame && { frame: opts.canvasFrame, getDevice: () => device },
    },
  )
  const contentDisposers: (() => void)[] = []
  const contentLocaleRefreshers: (() => void)[] = []
  let rename: { id: string; form: ReturnType<typeof createLayerRenameForm> } | undefined

  function openImageFraming(id: string): void {
    if (destroyed || engine.getSelection() !== id) return
    const node = findNode(engine.getTree(), id)
    if (!node || !supportsImageFraming(node)) return
    tabBtns.style.click()
    body.querySelector<HTMLElement>('.sigil-image-framing')?.focus()
  }

  function openLinkSettings(id: string, focus: 'kind' | 'address' = 'kind'): void {
    if (destroyed || engine.getSelection() !== id) return
    const node = findNode(engine.getTree(), id)
    if (!node || !supportsLinkSettings(engine.getTree(), node, opts)) return
    tabBtns.content.click()
    const selector = focus === 'address' ? '.sigil-link-address input' : '[data-link-kind]'
    const field = body.querySelector<HTMLInputElement | HTMLSelectElement>(selector)
    if (field && !field.disabled) field.focus()
    else tabBtns.content.focus()
  }

  function openImageLink(id: string): void {
    if (destroyed || engine.getSelection() !== id) return
    if (!readImageLink(engine.getTree(), id, { richText: opts?.richText })?.canEdit) return
    tabBtns.content.click()
    body.querySelector<HTMLInputElement>('input[data-image-link-address]')?.focus()
  }

  function openLeadingText(id: string): void {
    if (destroyed || engine.getSelection() !== id) return
    const node = findNode(engine.getTree(), id)
    if (!node?.children?.length || node.locked || !canEditPlainContent(node)) return
    if (opts?.richText?.supports(node)) return
    tabBtns.content.click()
    body.querySelector<HTMLInputElement>('input[data-leading-text]:enabled')?.focus()
  }

  function openAnchor(id: string): void {
    if (destroyed || engine.getSelection() !== id) return
    tabBtns.advanced.click()
    const field = body.querySelector<HTMLElement>('.sigil-anchor-field')
    const target = field?.querySelector<HTMLElement>('[data-anchor-name]:enabled, button:enabled')
    ;(target ?? tabBtns.advanced).focus()
  }

  function openTypography(id: string): void {
    if (destroyed || engine.getSelection() !== id) return
    tabBtns.style.click()
    body
      .querySelector<HTMLButtonElement>(
        `button[aria-controls="${body.id}-style-typography"][aria-expanded="false"]`,
      )
      ?.click()
    const preset = body.querySelector<HTMLSelectElement>('[data-typography-preset]:enabled')
    ;(preset ?? tabBtns.style).focus()
  }

  function disposeContent(): void {
    refreshTextStyles = undefined
    list.detach()
    declarations = undefined
    for (const dispose of contentDisposers.splice(0)) dispose()
    contentLocaleRefreshers.length = 0
  }

  function addShortcut(
    className: string,
    key: string,
    fallback: string,
    open: () => void,
  ): HTMLButtonElement {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'sigil-btn sigil-btn--ghost ' + className
    const caption = () => {
      button.textContent = uiText(opts?.i18n, key, fallback)
    }
    caption()
    button.addEventListener('click', open)
    body.append(button)
    contentLocaleRefreshers.push(caption)
    contentDisposers.push(() => button.removeEventListener('click', open))
    return button
  }

  function stopRenaming(restoreFocus = false): void {
    if (!rename) return
    const { form } = rename
    rename = undefined
    form.destroy()
    const button = body.querySelector<HTMLButtonElement>('.sigil-rename-layer')
    if (!button) return
    button.hidden = false
    if (restoreFocus && button.isConnected && !button.closest('[hidden],[inert]'))
      button.focus({ preventScroll: true })
  }

  function render(): void {
    if (destroyed) return
    const id = engine.getSelection()
    const root = engine.getTree()
    styleSearchPreferences.updateTarget(root.id, id)
    const node = id ? findNode(root, id) : null
    const restoreFinderFocus = contentFieldFinder.hasFocus()
    if (tab !== 'content' || !node) contentFieldFinder.detach()
    const refocusCaption = figureCaption.preserveFocus()
    const refocusInteraction =
      preserveInteractionFeedbackFocus(body, id) ?? preserveKeyboardFocusRingField(body, id)
    figureCaption.bind(tab === 'content' ? node : null)
    albumActions.bind(tab === 'content' ? node : null)
    if (tab !== 'advanced' || rename?.id !== id) stopRenaming()
    const refocusFAQ = faqTools.review.preserveFocus(body)
    const refocusStyle =
      preserveTypographyFocus(body, engine.getSelection()) ??
      preserveSizeFocus(body, engine.getSelection()) ??
      preserveBoxSpacingFocus(body, engine.getSelection()) ??
      preserveLayoutFocus(body, engine.getSelection()) ??
      preserveDeviceVisibilityFocus(body, engine.getSelection())
    const active = document.activeElement
    const restoreFormat =
      active instanceof HTMLSelectElement &&
      body.contains(active) &&
      active.dataset.textFormat === engine.getSelection()
    syncTabs()
    styleTransfer.detach()
    disposeContent()
    // Keep the live input mounted while an undo or a tree update refreshes the other fields.
    if (rename) {
      for (const child of Array.from(body.children)) if (child !== rename.form.el) child.remove()
    } else body.replaceChildren()
    if (!id) {
      heading.show(null)
      const empty = document.createElement('div')
      empty.className = 'sigil-empty'
      const t = document.createElement('p')
      t.className = 'sigil-muted'
      t.textContent = uiText(opts?.i18n, 'inspector.empty', '尚未選取元件')
      const tip = document.createElement('p')
      tip.className = 'sigil-muted'
      tip.style.marginTop = '8px'
      tip.textContent = uiText(
        opts?.i18n,
        'inspector.empty_hint',
        '在畫布點一下區塊，即可編輯內容、樣式與進階屬性。',
      )
      empty.append(t, tip)
      body.appendChild(empty)
      contentLocaleRefreshers.push(() => {
        t.textContent = uiText(opts?.i18n, 'inspector.empty', '尚未選取元件')
        tip.textContent = uiText(
          opts?.i18n,
          'inspector.empty_hint',
          '在畫布點一下區塊，即可編輯內容、樣式與進階屬性。',
        )
      })
      return
    }
    if (!node) return

    heading.show(node)
    body.prepend(head)

    if (tab === 'content') {
      if (!list.mount(body, node))
        renderContent(
          body,
          engine,
          node,
          faqTools,
          opts,
          (fn) => contentDisposers.push(fn),
          (fn) => contentLocaleRefreshers.push(fn),
          imageReplacement.replaceImageAttributes,
          [figureCaption.el, ...albumActions.elements],
        )
      refocusCaption?.()
      refocusFAQ?.()
      refocusInteraction?.()
      if (restoreFormat)
        body.querySelector<HTMLSelectElement>('[data-text-format]')?.focus({ preventScroll: true })
      if (supportsImageFraming(node)) {
        addShortcut('sigil-framing-action', 'image.framing_action', '調整圖片構圖', () =>
          openImageFraming(node.id),
        )
      }
      if (hasAnchorShortcut(node)) {
        addShortcut('sigil-anchor-action', 'anchor.edit', '編輯頁內錨點', () => openAnchor(node.id))
      }
      contentFieldFinder.mount(
        head,
        JSON.stringify([root.id, node.id]),
        Array.from(body.children).filter((element) => element !== head),
        restoreFinderFocus,
      )
      const tools = opts?.canvasStyleTools
      if (tools && canEditPlainContent(node) && !opts?.richText?.supports(node)) {
        const slot = document.createElement('div')
        body.append(slot)
        let events: AbortController | undefined
        refreshTextStyles = () => {
          events?.abort()
          slot.replaceChildren()
          events = new AbortController()
          mountQuickStylePanel(
            slot,
            engine,
            id,
            device,
            tools,
            textPreferences,
            events.signal,
            opts.i18n,
            { textOnly: true },
          )
        }
        refreshTextStyles()
        contentLocaleRefreshers.push(refreshTextStyles)
        contentDisposers.push(() => events?.abort())
      }
    } else if (tab === 'style') {
      declarations = renderStyle(
        body,
        engine,
        node,
        device,
        openStyleSections,
        styleSearchPreferences,
        styleTransfer,
        (fn) => contentDisposers.push(fn),
        declarationComparison,
        opts,
        opts?.onStyleDeviceRequest &&
          ((target, property) => {
            if (device !== target) opts.onStyleDeviceRequest?.(target)
            if (device === target && tab === 'style' && engine.getSelection() === node.id)
              declarations?.reveal(property)
          }),
      )
      refocusStyle?.()
    } else {
      const button = addShortcut('sigil-rename-layer', 'layers.rename', '重新命名圖層', () => {
        if (
          destroyed ||
          rename ||
          engine.getSelection() !== id ||
          button.closest('[hidden],[inert]')
        )
          return
        const current = findNode(engine.getTree(), id)
        if (!current) return
        const form = createLayerRenameForm(engine, current, {
          document: body.ownerDocument,
          i18n: opts?.i18n,
          richText: opts?.richText,
          onClose: () => stopRenaming(true),
        })
        rename = { id, form }
        button.after(form.el)
        button.hidden = true
        form.focus()
      })
      button.hidden = !!rename
      if (!node.shortcode) {
        const anchor = createAnchorField(engine, node, opts?.i18n, opts?.onInspectAnchorReferences)
        body.append(anchor.el)
        contentDisposers.push(anchor.destroy)
        contentLocaleRefreshers.push(anchor.refreshLocale)
      }
      componentClasses.bind(node.id)
      contentLocaleRefreshers.push(componentClasses.refreshLocale)
      renderAdvanced(body, engine, node, componentClasses.element, opts?.i18n, (refresh) =>
        contentLocaleRefreshers.push(refresh),
      )
    }
  }

  const unsub = engine.subscribe((ev) => {
    if (ev.type === 'selection' && ev.id !== declarationComparison.current?.nodeId)
      declarationComparison.current = undefined
    if (ev.type === 'selection' || ev.type === 'tree') render()
    else if (ev.type === 'patch') {
      const selection = engine.getSelection()
      if (ev.patch.type === 'replace' && selection && findNode(ev.patch.node, selection)) render()
      else if (
        tab === 'content' &&
        ev.patch.type === 'update' &&
        ev.patch.id === selection &&
        ev.patch.tagName &&
        ([
          'a',
          'button',
          'fieldset',
          'form',
          'input',
          'label',
          'legend',
          'select',
          'span',
          'textarea',
        ].includes(ev.patch.tagName.toLowerCase()) ||
          body.querySelector(
            '[data-link-kind],[data-interaction-for],[data-select-options-for],[data-form-submission-for],[data-native-input-settings-for],[data-radio-group-settings-for]',
          ))
      )
        render()
      else heading.refresh(ev.patch)
    }
  })
  const unsubLocale = subscribeLocale(opts?.i18n, () => {
    tabBtns.content.textContent = uiText(opts?.i18n, 'inspector.tab_content', '內容')
    tabBtns.style.textContent = uiText(opts?.i18n, 'inspector.tab_style', '樣式')
    tabBtns.advanced.textContent = uiText(opts?.i18n, 'inspector.tab_advanced', '進階')
    if (tab !== 'style') {
      heading.refresh()
      list.refreshLocale()
      figureCaption.refreshLocale()
      for (const refresh of contentLocaleRefreshers) refresh()
      contentFieldFinder.refreshLocale()
    } else render()
  })
  render()
  return {
    replaceImage: imageReplacement.replaceImage,
    openContentFinder(id) {
      if (destroyed || engine.getSelection() !== id) return false
      tabBtns.content.click()
      return contentFieldFinder.open()
    },
    stylePresetCommands: styleTransfer.presetCommands(container.ownerDocument),
    readCopiedStyles: styleTransfer.readCopiedStyles,
    openClassUsageOrigin(origin) {
      if (destroyed || engine.getSelection() !== origin.componentId) return false
      tabBtns.advanced.click()
      return origin.restore()
    },
    openClasses(id) {
      if (destroyed || engine.getSelection() !== id) return false
      if (tab !== 'advanced') tabBtns.advanced.click()
      const field = componentClasses.reveal(id)
      if (!field) return false
      body.scrollTop +=
        componentClasses.element.getBoundingClientRect().top - body.getBoundingClientRect().top - 8
      field.focus({ preventScroll: true })
      return field.ownerDocument.activeElement === field
    },
    openStyleUsageOrigin(origin) {
      if (destroyed || engine.getSelection() !== origin.componentId) return false
      if (tab !== 'style') tabBtns.style.click()
      return declarations?.focusUsage(origin) ?? false
    },
    canAddAlbumPhotos: albumActions.canAdd,
    addAlbumPhotos: albumActions.addPhotos,
    openStyles(id, focus) {
      if (destroyed || engine.getSelection() !== id) return
      tabBtns.style.click()
      if (focus === 'visibility' && focusDeviceVisibility(body, device)) return
      if (typeof focus === 'object' && declarations) {
        declarations.reveal(focus.property)
        return
      }
      const search =
        focus === 'search' && body.querySelector<HTMLElement>('.sigil-style-search input')
      if (search) search.focus()
      else tabBtns.style.focus({ preventScroll: true })
    },
    openDeclarationComparison(
      id: string,
      trigger: HTMLButtonElement,
      launch?: DeclarationComparisonLaunch,
    ) {
      if (destroyed || engine.getSelection() !== id) return
      if (tab !== 'style') tabBtns.style.click()
      return declarations?.openComparison(trigger, launch)
    },
    openImageFraming,
    openImageSource(id, device) {
      if (destroyed || engine.getSelection() !== id) return
      tabBtns.content.click()
      const source = device === 'desktop' ? 'default' : device
      const field = body.querySelector<HTMLElement>(
        `[data-responsive-image-pick="${source}"]:enabled`,
      )
      ;(field ?? tabBtns.content).focus()
    },
    openImageLink,
    openLeadingText,
    openAnchor,
    openFormFieldSettings(id, settings) {
      if (destroyed || engine.getSelection() !== id) return false
      tabBtns.content.click()
      const control = formFieldSettingsButton(body, settings)
      if (!control) return false
      control.focus({ preventScroll: true })
      control.click()
      return true
    },
    openLinkSettings,
    openTypography,
    setDevice(next) {
      if (destroyed || device === next) return
      device = next
      if (tab === 'style') render()
      else refreshTextStyles?.()
    },
    destroy() {
      if (destroyed) return
      destroyed = true
      faqTools.destroy()
      componentClasses.destroy()
      stopRenaming()
      imageReplacement.destroy()
      figureCaption.destroy()
      albumActions.destroy()
      styleTransfer.destroy()
      disposeContent()
      contentFieldFinder.detach()
      styleSearchPreferences.pinned.destroy()
      list.destroy()
      unsub()
      unsubLocale()
    },
  }
}

function renderContent(
  container: HTMLElement,
  engine: Engine,
  node: ComponentNode,
  faqTools: ReturnType<typeof createFAQTools>,
  opts?: InspectorOptions,
  registerDestroy?: (fn: () => void) => void,
  registerLocaleRefresh?: (fn: () => void) => void,
  replaceImage?: InspectorHandle['replaceImage'],
  photoControls?: readonly HTMLElement[],
): void {
  const isRichText = opts?.richText?.supports(node) ?? false
  if (!isRichText) {
    const control =
      createFormSubmissionButton(
        engine,
        node,
        container,
        opts?.i18n,
        opts?.canvasFrame,
        opts?.richText,
        opts?.previewForm,
      ) ??
      createSelectOptionsButton(engine, node, container, opts?.i18n) ??
      createRadioGroupSettingsButton(engine, node, container, opts?.i18n) ??
      createNavigationSettingsButton(engine, node, container, opts) ??
      createNativeInputSettingsButton(engine, node, container, opts?.i18n)
    if (control) {
      registerDestroy?.(control.destroy)
      registerLocaleRefresh?.(control.refreshLocale)
    }
    const faq = createFAQFields(container, engine, node, faqTools, opts?.faq, opts?.i18n)
    if (faq) {
      registerDestroy?.(faq.destroy)
      registerLocaleRefresh?.(faq.refreshLocale)
      return
    }
  }
  if (isRichText && opts?.richText) {
    const wrap = document.createElement('div')
    wrap.className = 'sigil-field sigil-rich-text-field'
    const label = document.createElement('span')
    label.className = 'sigil-field-label'
    label.textContent = uiText(opts.i18n, 'rich_text.summary', '富文字摘要')
    const summary = document.createElement('p')
    summary.className = 'sigil-rich-text-summary'
    summary.textContent =
      richTextSummary(opts.richText.read(node)) ||
      uiText(opts.i18n, 'rich_text.empty', '空白富文字')
    const hint = document.createElement('p')
    hint.className = 'sigil-muted sigil-rich-text-hint'
    hint.textContent = uiText(opts.i18n, 'rich_text.canvas_hint', '請在畫布編輯富文字')
    wrap.append(label, summary, hint)
    container.appendChild(wrap)
    registerLocaleRefresh?.(() => {
      const currentNode = findNode(engine.getTree(), node.id) ?? node
      label.textContent = uiText(opts.i18n, 'rich_text.summary', '富文字摘要')
      summary.textContent =
        richTextSummary(opts.richText!.read(currentNode)) ||
        uiText(opts.i18n, 'rich_text.empty', '空白富文字')
      hint.textContent = uiText(opts.i18n, 'rich_text.canvas_hint', '請在畫布編輯富文字')
    })
  } else if (canEditPlainContent(node)) {
    const content = createTextContent(
      engine,
      node,
      opts?.i18n,
      () => uiText(opts?.i18n, 'inspector.tab_content', '內容'),
      undefined,
      opts?.canvasFrame,
    )
    content.input.classList.add('sigil-input')
    registerDestroy?.(content.destroy)
    field(container, content.caption, () => content.input)
    registerLocaleRefresh?.(content.refreshLocale)
    const format = mountTextFormat(container, engine, node, opts?.richText, opts?.i18n)
    if (format) {
      registerDestroy?.(format.destroy)
      registerLocaleRefresh?.(format.refreshLocale)
    }
  }
  if (supportsLinkSettings(engine.getTree(), node, opts)) {
    const link = createLinkFields(engine, node, opts)
    container.append(link.el)
    registerDestroy?.(link.destroy)
    registerLocaleRefresh?.(link.refreshLocale)
  }
  const focusRing = createKeyboardFocusRingField(
    engine,
    node,
    container.ownerDocument,
    opts?.i18n,
    opts?.onInspectComponentFocus,
  )
  if (focusRing) {
    container.append(focusRing.el)
    registerDestroy?.(focusRing.destroy)
    registerLocaleRefresh?.(focusRing.refreshLocale)
  }
  const interaction = createInteractionFeedbackField(
    engine,
    node,
    container.ownerDocument,
    opts?.i18n,
    opts?.previewInteractionFeedback,
  )
  if (interaction) {
    container.append(interaction.el)
    registerDestroy?.(interaction.destroy)
    registerLocaleRefresh?.(interaction.refreshLocale)
  }
  if (node.type === 'image' && !isRichText) {
    const pick = supportsImageFraming(node) || opts?.assets ? replaceImage : undefined
    const fields = createImageFields(engine, node, pick, opts, photoControls)
    container.append(...fields.elements)
    registerDestroy?.(fields.destroy)
    registerLocaleRefresh?.(fields.refreshLocale)
    if (supportsImageFraming(node)) {
      const imageLink = createImageLinkField(engine, node, opts?.i18n, opts?.richText, opts)
      container.append(imageLink.el)
      registerDestroy?.(imageLink.destroy)
      registerLocaleRefresh?.(imageLink.refreshLocale)
    }
  }
  if (node.shortcode) {
    const h = document.createElement('h4')
    h.className = 'sigil-section-title'
    h.textContent = `shortcode · ${node.shortcode.name}`
    container.appendChild(h)
    const schema = opts?.getShortcodeSchema?.(node.shortcode.name)
    if (schema?.length) {
      const formHandle = createPropForm({
        engine,
        node,
        schema,
        assets: opts?.assets,
        richText: opts?.richText,
        i18n: opts?.i18n,
        fetchJSON: opts?.fetchJSON,
      })
      registerDestroy?.(formHandle.destroy)
      container.appendChild(formHandle.el)
    } else {
      for (const [k, v] of Object.entries(node.shortcode.props)) {
        field(container, k, () => {
          const input = document.createElement('input')
          input.className = 'sigil-input'
          input.type = typeof v === 'number' ? 'number' : 'text'
          input.value = String(v ?? '')
          input.addEventListener('input', () => {
            const next = input.type === 'number' ? Number(input.value) : input.value
            engine.update(node.id, {
              shortcode: {
                name: node.shortcode!.name,
                props: { ...node.shortcode!.props, [k]: next },
              },
            })
          })
          return input
        })
      }
    }
  }
  if (
    !isRichText &&
    !hasAnchorShortcut(node) &&
    !isNativeLink(node) &&
    node.type !== 'text' &&
    node.type !== 'button' &&
    node.type !== 'image' &&
    node.tagName?.toLowerCase() !== 'a' &&
    !node.shortcode
  ) {
    const p = document.createElement('p')
    p.className = 'sigil-muted'
    p.textContent = uiText(
      opts?.i18n,
      'inspector.no_content',
      '此節點無可編輯內容欄位，可切到樣式分頁',
    )
    container.appendChild(p)
    registerLocaleRefresh?.(() => {
      p.textContent = uiText(
        opts?.i18n,
        'inspector.no_content',
        '此節點無可編輯內容欄位，可切到樣式分頁',
      )
    })
  }
}

type StyleCaption = readonly [zh: string, en: string]
type StyleChoice = readonly [value: string, zh: string, en: string]
type LayoutStyleValue = DeviceStyleValue & {
  fromFlow?: boolean
  gap?: ReturnType<typeof readUniformGap>['gap']
}

const styleLabels: Record<string, StyleCaption> = {
  display: ['顯示方式', 'Display'],
  'flex-direction': ['排列方向', 'Direction'],
  'justify-content': ['排列對齊', 'Main axis alignment'],
  'align-items': ['項目對齊', 'Item alignment'],
  gap: ['項目間距', 'Item gap'],
  margin: ['外距', 'Margin'],
  padding: ['內距', 'Padding'],
  'text-align': ['文字對齊', 'Text alignment'],
  color: ['文字顏色', 'Text color'],
  'background-color': ['背景顏色', 'Background color'],
  border: ['邊框', 'Border'],
  'border-radius': ['圓角', 'Corner radius'],
  'box-shadow': ['陰影', 'Shadow'],
}

const styleChoices: Record<string, readonly StyleChoice[]> = {
  display: displayStyleChoices,
  'flex-direction': flexDirectionChoices,
  'justify-content': flexMainAxisChoices,
  'align-items': flexCrossAxisChoices,
  gap: [
    ['0', '無間距', 'None'],
    ['0.5rem', '緊湊', 'Compact'],
    ['1rem', '標準', 'Standard'],
    ['2rem', '寬鬆', 'Spacious'],
  ],
  'text-align': textAlignmentChoices,
}

function styleCaption(i18n: I18n | undefined, key: string, [zh, en]: StyleCaption): string {
  return uiText(i18n, key, (i18n as Partial<ReactiveI18n>)?.getLocale?.() === 'en' ? en : zh)
}

function renderStyle(
  container: HTMLElement,
  engine: Engine,
  node: ComponentNode,
  device: ResponsiveDevice,
  expanded: Set<string>,
  styleSearchPreferences: StyleSearchPreferences,
  styleTransfer: ReturnType<typeof createStyleTransfer>,
  registerDestroy: (dispose: () => void) => void,
  declarationComparison: DeclarationComparisonSession,
  options?: InspectorOptions,
  onRevealDeclaration?: (device: ResponsiveDevice, property: string) => void,
): ReturnType<typeof mountDeviceStyleDeclarations> {
  const i18n = options?.i18n
  const listeners = new AbortController()
  const { signal } = listeners
  registerDestroy(() => listeners.abort())
  const refreshers: ((current: ComponentNode) => void)[] = []
  const sections = new Map<HTMLElement, HTMLButtonElement>()
  const nestedSearchFields: StyleSearchField[] = []
  function watch(refresh: (current: ComponentNode) => void): void {
    refresh(node)
    refreshers.push(refresh)
  }
  registerDestroy(
    engine.subscribe((event) => {
      if (event.type !== 'patch' || event.patch.type !== 'update' || event.patch.id !== node.id)
        return
      const { style, responsiveStyles, locked } = event.patch
      if (!style && !responsiveStyles && locked === undefined) return
      const current = findNode(engine.getTree(), node.id)
      if (current) for (const refresh of refreshers) refresh(current)
    }),
  )

  const context = document.createElement('div')
  context.className = 'sigil-responsive-style-context'
  context.dataset.styleDevice = device
  const contextTitle = document.createElement('strong')
  contextTitle.textContent = deviceLabel(device, i18n)
  const contextHint = document.createElement('span')
  contextHint.textContent = inheritanceLabel(device, i18n)
  context.append(contextTitle, contextHint)
  container.appendChild(context)
  if (options?.canvasStyleTools)
    mountQuickStylePanel(
      container,
      engine,
      node.id,
      device,
      options.canvasStyleTools,
      expanded,
      signal,
      i18n,
    )
  const visibility = createDeviceVisibilityField(engine, node, i18n)
  container.appendChild(visibility.el)
  registerDestroy(visibility.destroy)
  if (supportsImageFraming(node)) {
    const framing = createImageFraming(engine, node, device, i18n, options?.canvasFrame)
    container.appendChild(framing.el)
    registerDestroy(framing.destroy)
  }
  styleTransfer.mount(container, node, device)

  function section(key: string, title: string): HTMLElement {
    const heading = document.createElement('h4')
    heading.className = 'sigil-section-title sigil-style-section-title'
    const toggle = document.createElement('button')
    toggle.type = 'button'
    toggle.textContent = uiText(i18n, `inspector.${key}`, title)
    const body = document.createElement('div')
    body.id = `${container.id}-style-${key}`
    body.className = 'sigil-style-section'
    toggle.setAttribute('aria-controls', body.id)
    function show(open: boolean): void {
      body.hidden = !open
      toggle.setAttribute('aria-expanded', String(open))
    }
    show(expanded.has(key))
    toggle.addEventListener(
      'click',
      () => {
        if (expanded.has(key)) expanded.delete(key)
        else expanded.add(key)
        show(expanded.has(key))
      },
      { signal },
    )
    heading.appendChild(toggle)
    container.append(heading, body)
    sections.set(body, toggle)
    return body
  }

  function label(prop: string): string {
    return styleCaption(i18n, `style.property.${prop}`, styleLabels[prop]!)
  }
  function writeStyle(prop: string, value: string): void {
    if (prop === 'gap') setUniformGap(engine, node.id, device, value)
    else if (prop === 'flex-direction') setFlexDirection(engine, node.id, device, value)
    else updateDeviceStyle(engine, node.id, device, prop, value)
  }
  function bind(
    prop: string,
    input: HTMLInputElement | HTMLSelectElement,
    refresh: (value: LayoutStyleValue) => void,
  ): HTMLElement {
    input.className = 'sigil-input'
    input.dataset.styleProperty = prop
    function read(current: ComponentNode): LayoutStyleValue {
      if (prop === 'flex-direction') return readFlexDirection(current, device)
      if (prop === 'gap') return readUniformGap(current, device)
      return getDeviceStyleValue(current, device, prop)
    }
    let describe!: (value: DeviceStyleValue) => void
    const control = decorateStyleControl(
      input,
      engine,
      node,
      device,
      prop,
      read(node),
      i18n,
      (refreshMetadata) => {
        describe = refreshMetadata
      },
      signal,
      () => writeStyle(prop, ''),
    )
    watch((current) => {
      const value = read(current)
      input.disabled = !!current.locked
      refresh(value)
      describe(value)
      if (value.gap) {
        if (value.gap.mixed || value.gap.sources.length > 1) input.dataset.styleEffective = ''
        const source = control.querySelector<HTMLElement>('[data-style-source-label]')
        const reset = control.querySelector<HTMLButtonElement>('[data-style-reset]')
        if (reset) {
          if (value.override === undefined && document.activeElement === reset)
            input.focus({ preventScroll: true })
          reset.hidden = value.override === undefined
          reset.textContent = value.gap.hasOwnAxis
            ? uiText(i18n, 'layout.clear_uniform_gap', '清除共用間距')
            : uiText(i18n, 'style.use_inheritance', '使用繼承')
        }
        const local = value.source === device
        if (source) {
          source.hidden = local && value.gap.mixed
          if (source.hidden) input.removeAttribute('aria-describedby')
          else input.setAttribute('aria-describedby', source.id)
        }
        if (local) {
          input.title = value.gap.mixed
            ? uiText(i18n, 'layout.mixed_gaps', '分別設定')
            : uiText(i18n, 'style.override', '覆寫')
          if (source) source.textContent = input.title
        } else if (value.gap.sources.length > 1) {
          input.title =
            uiText(i18n, 'style.inherit', '繼承') +
            ' ' +
            value.gap.sources.map((at) => deviceLabel(at, i18n)).join(' / ')
          if (source) source.textContent = input.title
        }
      }
      if (value.fromFlow && value.source === device) {
        input.title = uiText(i18n, 'layout.from_flow', '來自 flex-flow')
        const source = control.querySelector('[data-style-source-label]')
        if (source) source.textContent = input.title
      }
    })
    return control
  }

  function textField(parent: HTMLElement, prop: string): HTMLElement {
    const input = document.createElement('input')
    input.type = 'text'
    const spacing =
      prop === 'padding' || prop === 'margin'
        ? bindBoxShorthand(
            input,
            engine,
            node,
            device,
            prop,
            signal,
            i18n,
            options?.acceptsSpacingValue,
          )
        : undefined
    if (spacing) input.placeholder = '16px'
    else
      input.addEventListener(
        'input',
        () => updateDeviceStyle(engine, node.id, device, prop, input.value),
        { signal },
      )
    const row = bind(prop, input, (value) => {
      const next = value.override ?? ''
      if (spacing) spacing.sync(next, input.disabled)
      else if (input.value !== next) input.value = next
    })
    const wrap = field(parent, label(prop), () => row)
    spacing?.appendError(wrap)
    return wrap
  }

  function choiceField(parent: HTMLElement, prop: string): void {
    const select = document.createElement('select')
    const custom = document.createElement('input')
    custom.className = 'sigil-input sigil-style-custom'
    const customLabel = styleCaption(i18n, 'style.custom_value', [
      '自訂 CSS 值',
      'Custom CSS value',
    ])
    custom.setAttribute('aria-label', `${customLabel} · ${label(prop)}`)
    const customMode = '__sigil_custom__'
    const empty = document.createElement('option')
    empty.value = ''
    select.appendChild(empty)
    const captions = new Map<string, string>()
    for (const [value, zh, en] of styleChoices[prop]!) {
      const option = document.createElement('option')
      option.value = value
      option.textContent = styleCaption(i18n, `style.option.${prop}.${value}`, [zh, en])
      captions.set(value, option.textContent)
      select.appendChild(option)
    }
    const separate = document.createElement('option')
    separate.value = '__sigil_separate__'
    separate.textContent = uiText(i18n, 'layout.mixed_gaps', '分別設定')
    separate.disabled = true
    if (prop === 'gap') select.append(separate)
    const other = document.createElement('option')
    other.value = customMode
    other.textContent = customLabel
    select.appendChild(other)
    let editing = false
    let lastOverride: string | undefined
    const gapDraft =
      prop === 'gap'
        ? bindStyleDraft(custom, signal, {
            live: true,
            editable: () => engine.getSelection() === node.id,
            errorClass: 'sigil-box-spacing-error sigil-layout-gap-error',
            validate: (value) =>
              gapValidationMessage(undefined, value, i18n, options?.acceptsSpacingValue),
            write(value) {
              lastOverride = value || undefined
              setUniformGap(engine, node.id, device, value)
            },
          })
        : undefined
    const row = bind(prop, select, (value) => {
      if (value.override !== lastOverride) editing = false
      lastOverride = value.override
      const explicit = value.override ?? ''
      let inherited = value.effective ?? ''
      let selection = explicit
      const inherits = value.inherited
      if (value.gap) {
        const common = value.effective ?? ''
        inherited = value.gap.mixed ? uiText(i18n, 'layout.mixed_gaps', '分別設定') : common
        separate.textContent = inherited
        const customAxes = !!common && common !== explicit && !captions.has(common)
        selection =
          value.source === device ? (value.gap.mixed || customAxes ? separate.value : common) : ''
        separate.hidden = selection !== separate.value
        for (const option of select.options) {
          if (captions.has(option.value))
            option.disabled = options?.acceptsSpacingValue?.(option.value) === false
        }
      }
      const caption = captions.get(inherited) ?? inherited
      empty.textContent = inherits
        ? `${uiText(i18n, 'style.inherit', '繼承')} ${caption}`
        : uiText(i18n, 'style.unset_short', '未設')
      if (prop === 'flex-direction' && value.source === device && (value.fromFlow || !explicit)) {
        selection = ''
        empty.textContent = value.fromFlow
          ? uiText(i18n, 'layout.from_flow', '來自 flex-flow') + ' · ' + caption
          : caption
      }
      const showCustom =
        editing || (!!selection && selection !== separate.value && !captions.has(selection))
      select.value = showCustom ? customMode : selection
      custom.hidden = !showCustom
      custom.disabled = select.disabled
      if (gapDraft) gapDraft.sync(explicit, custom.disabled)
      else if (custom.value !== explicit) custom.value = explicit
      custom.placeholder = inherits ? inherited : ''
    })
    const fieldBox = field(parent, label(prop), () => row)
    fieldBox.appendChild(custom)
    gapDraft?.appendError(fieldBox)
    select.addEventListener(
      'change',
      () => {
        editing = select.value === customMode
        custom.hidden = !editing
        if (editing) custom.focus()
        else if (
          !select.disabled &&
          select.value !== separate.value &&
          (prop !== 'gap' ||
            !select.value ||
            options?.acceptsSpacingValue?.(select.value) !== false)
        ) {
          gapDraft?.restore()
          writeStyle(prop, select.value)
        }
      },
      { signal },
    )
    if (!gapDraft)
      custom.addEventListener(
        'input',
        () => {
          lastOverride = custom.value || undefined
          editing = true
          writeStyle(prop, custom.value)
        },
        { signal },
      )
  }

  const layout = section('layout', '版面')
  if (node.id !== engine.getTree().id) {
    const item = createGridItem(engine, node, device, i18n, options?.richText)
    layout.appendChild(item.el)
    registerDestroy(item.destroy)
  }
  choiceField(layout, 'display')
  for (const field of createAuthoredVisibilityFields(
    engine,
    node,
    device,
    signal,
    i18n,
    options?.acceptsStyleDeclaration,
  )) {
    layout.append(field.el)
    refreshers.push(field.refresh)
  }
  const layoutContainer = supportsGridColumns(node) && !options?.richText?.supports(node)
  if (layoutContainer) {
    const columns = createGridColumns(engine, node, device, i18n, options?.acceptsCustomGridTracks)
    layout.appendChild(columns.el)
    registerDestroy(columns.destroy)
  }
  const flex = document.createElement('div')
  flex.dataset.layoutNode = node.id
  for (const prop of ['flex-direction', 'justify-content', 'align-items']) choiceField(flex, prop)
  const gaps = document.createElement('div')
  choiceField(gaps, 'gap')
  if (layoutContainer) {
    const wrapping = createFlexWrapField(engine, node, device, i18n)
    wrapping.el.dataset.layoutNode = node.id
    flex.append(wrapping.el)
    registerDestroy(wrapping.destroy)
    const separate = createLayoutGapField(
      engine,
      node,
      device,
      expanded,
      i18n,
      options?.acceptsSpacingValue,
    )
    gaps.append(separate.el)
    nestedSearchFields.push(...separate.searchFields)
    registerDestroy(separate.destroy)
  }
  layout.append(flex, gaps)
  watch((current) => {
    const tokens = (getDeviceStyleValue(current, device, 'display').effective ?? '')
      .toLowerCase()
      .split(/\s+/)
    flex.hidden = !tokens.some((token) => token === 'flex' || token === 'inline-flex')
    gaps.hidden =
      flex.hidden && !tokens.some((token) => token === 'grid' || token === 'inline-grid')
  })

  const padding = textField(layout, 'padding')
  const presets = document.createElement('div')
  presets.className = 'sigil-padding-presets'
  presets.setAttribute('role', 'group')
  presets.setAttribute('aria-label', label('padding'))
  for (const [key, value, zh, en] of [
    ['compact', '0.5rem', '緊湊', 'Compact'],
    ['standard', '1rem', '標準', 'Standard'],
    ['spacious', '2rem', '寬鬆', 'Spacious'],
  ] as const) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'sigil-btn sigil-btn--ghost'
    button.value = value
    button.textContent = styleCaption(i18n, `style.spacing.${key}`, [zh, en])
    button.title = `${button.textContent} (${value})`
    button.addEventListener(
      'click',
      () => setBoxShorthand(engine, node.id, device, 'padding', value),
      { signal },
    )
    presets.appendChild(button)
  }
  padding.insertBefore(presets, padding.children[1]!)
  watch((current) => {
    const values = readBoxSpacing(current, device, 'padding')
    for (const button of presets.querySelectorAll('button')) {
      button.setAttribute(
        'aria-pressed',
        String(
          boxSides.every(
            (side) => values[side].source === device && values[side].value === button.value,
          ),
        ),
      )
      button.disabled = !!current.locked || options?.acceptsSpacingValue?.(button.value) === false
    }
  })
  function addSides(prop: BoxProperty): void {
    const spacing = createBoxSpacingField(
      engine,
      node,
      device,
      prop,
      expanded,
      i18n,
      options?.acceptsSpacingValue,
    )
    layout.append(spacing.el)
    nestedSearchFields.push(...spacing.searchFields)
    watch(spacing.refresh)
    registerDestroy(spacing.destroy)
  }
  addSides('padding')
  textField(layout, 'margin')
  addSides('margin')
  const sizes = createSizeFields({
    engine,
    node,
    device,
    signal,
    expanded,
    i18n,
    accepts: options?.acceptsStyleDeclaration,
    liveSize: true,
  })
  layout.append(sizes.el)
  nestedSearchFields.push(...sizes.searchFields)
  watch(sizes.refresh)

  function colorField(parent: HTMLElement, property: 'color' | 'background-color'): void {
    const control = createColorField(
      engine,
      node,
      device,
      property,
      label(property),
      i18n,
      options?.acceptsColorValue,
      options?.pageColorAction,
      options?.colorPins,
    )
    parent.append(control.el)
    registerDestroy(control.destroy)
  }
  const typography = section('typography', '文字')
  const typeFields = createTypographyFields(
    engine,
    node,
    device,
    signal,
    i18n,
    options?.acceptsTypographyValue,
    options?.acceptsStyleDeclaration,
    options?.canvasFrame,
  )
  typography.append(typeFields.el)
  watch(typeFields.refresh)
  choiceField(typography, 'text-align')
  colorField(typography, 'color')
  const appearance = section('appearance', '外觀')
  colorField(appearance, 'background-color')
  for (const prop of ['border', 'border-radius', 'box-shadow']) textField(appearance, prop)

  const styleSearch = mountStyleSearch(
    context,
    sections,
    nestedSearchFields,
    styleSearchPreferences,
    signal,
    device,
    i18n,
  )
  watch(styleSearch.refresh)
  const declarations = mountDeviceStyleDeclarations(
    context,
    engine,
    node,
    device,
    expanded,
    styleSearch.findField,
    {
      signal,
      i18n,
      canvasFrame: options?.canvasFrame,
      onReveal: onRevealDeclaration,
      onFindUsage: options?.onFindStyleUsage,
      comparison: declarationComparison,
      acceptsStyleDeclaration: options?.acceptsStyleDeclaration,
    },
  )
  watch(declarations.refresh)

  container.appendChild(declarations.clearStyles)
  return declarations
}

function renderAdvanced(
  container: HTMLElement,
  engine: Engine,
  node: ComponentNode,
  classes: HTMLElement,
  i18n: I18n | undefined,
  registerLocaleRefresh: (refresh: () => void) => void,
): void {
  const internalId = field(container, uiText(i18n, 'inspector.component_id', '元件內部 ID'), () => {
    const input = document.createElement('input')
    input.className = 'sigil-input'
    input.value = node.id
    input.readOnly = true
    return input
  })
  registerLocaleRefresh(() => {
    internalId.querySelector('label')!.textContent = uiText(
      i18n,
      'inspector.component_id',
      '元件內部 ID',
    )
  })
  field(container, 'type', () => {
    const input = document.createElement('input')
    input.className = 'sigil-input'
    input.value = node.type
    input.readOnly = true
    return input
  })
  container.append(classes)
  if (node.id !== engine.getTree().id) {
    const del = document.createElement('button')
    del.type = 'button'
    del.className = 'sigil-btn sigil-btn--danger'
    del.textContent = uiText(i18n, 'inspector.delete_component', '刪除元件')
    registerLocaleRefresh(() => {
      del.textContent = uiText(i18n, 'inspector.delete_component', '刪除元件')
    })
    del.addEventListener('click', () => engine.remove(node.id))
    container.appendChild(del)
  }
}

function field(
  container: HTMLElement,
  label: string | Text,
  control: () => HTMLElement,
): HTMLElement {
  const wrap = document.createElement('div')
  wrap.className = 'sigil-field'
  const caption = document.createElement('label')
  caption.className = 'sigil-field-label'
  caption.append(label)
  const content = control()
  const input = content.matches('input,select,textarea')
    ? content
    : content.querySelector('input,select,textarea')
  if (input) {
    input.id = `sigil-field-${createId()}`
    caption.htmlFor = input.id
  }
  wrap.append(caption, content)
  container.appendChild(wrap)
  return wrap
}
